import { Contract, JsonRpcProvider } from 'ethers';
import dotenv from 'dotenv';
import { getDb } from './database';

dotenv.config();

const CONTRACT_ADDRESS = process.env.CONTRACT_ADDRESS || '0x998abeb3E57409262aE5b751f60747921B33613E';
const NETWORK = process.env.BLOCKCHAIN_NETWORK || 'localhost';
const ZERO_ADDRESS = '0x0000000000000000000000000000000000000000';

const normalizeAddress = (address?: string | null) => address ? address.toLowerCase() : null;

const isUsableBlockchainRide = (ride: any) => {
  const passengerAddress = normalizeAddress(ride?.passenger);
  return passengerAddress !== null && passengerAddress !== ZERO_ADDRESS;
};

const canApplyBlockchainSync = (existingRide: any, blockchainRide: any) => {
  if (!isUsableBlockchainRide(blockchainRide)) {
    return false;
  }

  if (!existingRide) {
    return true;
  }

  const existingPassenger = normalizeAddress(existingRide.passenger_address);
  const blockchainPassenger = normalizeAddress(blockchainRide.passenger);

  return !existingPassenger || existingPassenger === blockchainPassenger;
};

class BlockchainEventListener {
  private provider: JsonRpcProvider | null = null;
  private contract: Contract | null = null;
  private isListening: boolean = false;
  private lastBlockNumber: number = 0;
  private pollInterval: NodeJS.Timeout | null = null;

  async initialize(): Promise<void> {
    try {
      let rpcUrl = 'http://127.0.0.1:8545';
      
      if (NETWORK === 'sepolia' || NETWORK === 'worldchain-sepolia') {
        rpcUrl = process.env.SEPOLIA_RPC_URL || 'https://eth-sepolia.g.alchemy.com/v2/demo';
      }

      this.provider = new JsonRpcProvider(rpcUrl);
      this.lastBlockNumber = await this.provider.getBlockNumber();

      this.contract = new Contract(CONTRACT_ADDRESS, this.getMinimalABI(), this.provider);
    } catch (error) {
      console.error('Failed to initialize BlockchainEventListener:', error);
    }
  }

  private getMinimalABI(): any[] {
    return [
      "event RideCreated(uint256 indexed rideId, address indexed passenger, string pickupLocation, string dropoffLocation, uint256 fare)",
      "event RideAccepted(uint256 indexed rideId, address indexed driver)",
      "event RideStarted(uint256 indexed rideId)",
      "event RideCompleted(uint256 indexed rideId, uint256 driverPayment, uint256 platformFee)",
      "event RideCancelled(uint256 indexed rideId, address indexed canceller, uint256 refundAmount)",
      "event RideDisputed(uint256 indexed rideId, address indexed raisedBy, string reason)",
      "event DisputeResolved(uint256 indexed rideId, address resolver, string resolution)",
      "function getRide(uint256 rideId) view returns (tuple(address passenger, address driver, string pickupLocation, string dropoffLocation, uint256 pickupLat, uint256 pickupLng, uint256 dropoffLat, uint256 dropoffLng, uint256 scheduledTime, uint8 seatsNeeded, uint256 fare, uint8 status, uint256 createdAt, uint256 completedAt, bool passengerConfirmed, bool driverConfirmed))",
      "function rideCounter() view returns (uint256)"
    ];
  }

  async startListening(): Promise<void> {
    if (!this.provider || !this.contract) {
      console.warn('Event listener cannot start: provider or contract not initialized');
      return;
    }
    
    if (this.isListening) return;

    this.isListening = true;
    
    // Initial sync of all existing rides
    await this.syncExistingRides();
    
    // Poll every 2 seconds
    this.pollInterval = setInterval(async () => {
      await this.poll();
    }, 2000);
  }

  private async syncExistingRides(): Promise<void> {
    try {
      const db = getDb();
      const rideCounter = await this.contract!.rideCounter();
      
      const startId = Math.max(1, Number(rideCounter) - 99);
      
      for (let i = startId; i <= Number(rideCounter); i++) {
        try {
          const ride = await this.contract!.getRide(i) as any;
          await this.syncSingleRide(db, i, ride);
        } catch (e) {
          // Ride might not exist
        }
      }
    } catch (error) {
      console.error('Failed to sync existing rides:', error);
    }
  }

  private async logTransaction(db: any, txHash: string, eventType: string, rideId?: number): Promise<void> {
    try {
      const existing = db.prepare('SELECT id FROM transactions WHERE tx_hash = ?').get(txHash);
      if (existing) return;

      if (!this.provider) return;

      const tx = await this.provider.getTransaction(txHash);
      if (!tx) return;

      const receipt = await this.provider.getTransactionReceipt(txHash);
      const block = tx.blockNumber ? await this.provider.getBlock(tx.blockNumber) : null;

      db.prepare(`
        INSERT OR IGNORE INTO transactions (
          tx_hash, block_number, block_hash, from_address, to_address,
          value, gas_used, gas_price, status, event_type, ride_id,
          event_data, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        txHash,
        tx.blockNumber,
        tx.blockHash,
        tx.from.toLowerCase(),
        tx.to ? tx.to.toLowerCase() : null,
        Number(tx.value),
        receipt ? Number(receipt.gasUsed) : null,
        tx.gasPrice ? Number(tx.gasPrice) : null,
        receipt && receipt.status === 1 ? 'success' : 'failed',
        eventType,
        rideId || null,
        JSON.stringify({ nonce: tx.nonce, gasLimit: tx.gasLimit.toString() }),
        block?.timestamp ? new Date(block.timestamp * 1000).toISOString() : new Date().toISOString()
      );
      console.log(`Successfully logged transaction ${txHash} for event ${eventType}`);
    } catch (error) {
      console.error(`Failed to log transaction ${txHash}:`, error);
    }
  }

  private async syncSingleRide(db: any, rideId: number, ride: any): Promise<void> {
    const existing = db.prepare('SELECT id, passenger_address FROM rides WHERE ride_id = ?').get(rideId) as any;

    if (!canApplyBlockchainSync(existing, ride)) {
      console.warn(`Skipped blockchain sync for ride ${rideId} because on-chain passenger does not match local ride.`);
      return;
    }

    const passengerAddress = normalizeAddress(ride.passenger);
    const driverAddress = normalizeAddress(ride.driver) === ZERO_ADDRESS
      ? null
      : normalizeAddress(ride.driver);
    
    const statusMap: Record<number, string> = {
      0: 'open',
      1: 'assigned',
      2: 'in_progress',
      3: 'completed',
      4: 'disputed',
      5: 'cancelled',
    };
    const status = statusMap[Number(ride.status)] || 'open';

    // Ensure passenger exists
    const existingPassenger = db.prepare('SELECT id FROM users WHERE wallet_address = ?').get(passengerAddress);
    if (!existingPassenger) {
      db.prepare(`
        INSERT OR IGNORE INTO users (wallet_address, email, password_hash, name, role, is_verified)
        VALUES (?, ?, 'blockchain_sync', 'User', 'passenger', 1)
      `).run(passengerAddress, `passenger_${passengerAddress}@blockchain.local`);
    }

    // Ensure driver exists if assigned
    if (driverAddress) {
      const existingDriver = db.prepare('SELECT id FROM users WHERE wallet_address = ?').get(driverAddress);
      if (!existingDriver) {
        db.prepare(`
          INSERT OR IGNORE INTO users (wallet_address, email, password_hash, name, role, is_verified)
          VALUES (?, ?, 'blockchain_sync', 'Driver', 'driver', 1)
        `).run(driverAddress, `driver_${driverAddress}@blockchain.local`);
      }
    }

    if (existing) {
      db.prepare(`
        UPDATE rides SET
          driver_address = ?,
          status = ?,
          passenger_confirmed = ?,
          driver_confirmed = ?,
          completed_at = ?
        WHERE ride_id = ?
      `).run(
        driverAddress,
        status,
        ride.passengerConfirmed ? 1 : 0,
        ride.driverConfirmed ? 1 : 0,
        Number(ride.completedAt) > 0 ? new Date(Number(ride.completedAt) * 1000).toISOString() : null,
        rideId
      );
    } else {
      db.prepare(`
        INSERT INTO rides (
          ride_id, passenger_address, pickup_location, dropoff_location,
          pickup_lat, pickup_lng, dropoff_lat, dropoff_lng,
          fare, status, driver_address, completed_at,
          passenger_confirmed, driver_confirmed
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        rideId,
        passengerAddress,
        ride.pickupLocation || 'Unknown',
        ride.dropoffLocation || 'Unknown',
        Number(ride.pickupLat || 0) / 1e6,
        Number(ride.pickupLng || 0) / 1e6,
        Number(ride.dropoffLat || 0) / 1e6,
        Number(ride.dropoffLng || 0) / 1e6,
        Number(ride.fare || 0) / 1e18,
        status,
        driverAddress,
        Number(ride.completedAt) > 0 ? new Date(Number(ride.completedAt) * 1000).toISOString() : null,
        ride.passengerConfirmed ? 1 : 0,
        ride.driverConfirmed ? 1 : 0
      );
    }
  }

  private async poll(): Promise<void> {
    if (!this.provider || !this.contract) return;
    
    try {
      const currentBlock = await this.provider.getBlockNumber();
      
      if (currentBlock < this.lastBlockNumber) {
        console.warn(`Blockchain node reset detected. Resetting event listener last block number from ${this.lastBlockNumber} to ${currentBlock}`);
        this.lastBlockNumber = currentBlock;
      }
      
      if (currentBlock > this.lastBlockNumber) {
        // Scan new blocks
        for (let blockNum = this.lastBlockNumber + 1; blockNum <= currentBlock; blockNum++) {
          await this.scanBlock(blockNum);
        }
        this.lastBlockNumber = currentBlock;
      }
    } catch (error) {
      // Silently ignore polling errors
    }
  }

  private async scanBlock(blockNumber: number): Promise<void> {
    if (!this.contract) return;
    
    const db = getDb();
    
    try {
      // Query for RideCreated events
      const createFilter = this.contract.filters.RideCreated();
      const createEvents = await this.contract.queryFilter(createFilter, blockNumber, blockNumber);
      
      for (const event of createEvents) {
        if ('args' in event && event.args) {
          const rideId = Number(event.args[0]);
          const ride = await this.contract.getRide(rideId) as any;
          await this.syncSingleRide(db, rideId, ride);
          await this.logTransaction(db, event.transactionHash, 'RideCreated', rideId);
        }
      }

      // Query for RideAccepted events
      const acceptFilter = this.contract.filters.RideAccepted();
      const acceptEvents = await this.contract.queryFilter(acceptFilter, blockNumber, blockNumber);
      
      for (const event of acceptEvents) {
        if ('args' in event && event.args) {
          const rideId = Number(event.args[0]);
          const ride = await this.contract.getRide(rideId) as any;
          await this.syncSingleRide(db, rideId, ride);
          await this.logTransaction(db, event.transactionHash, 'RideAccepted', rideId);
        }
      }

      // Query for RideStarted events
      const startFilter = this.contract.filters.RideStarted();
      const startEvents = await this.contract.queryFilter(startFilter, blockNumber, blockNumber);
      
      for (const event of startEvents) {
        if ('args' in event && event.args) {
          const rideId = Number(event.args[0]);
          const ride = await this.contract.getRide(rideId) as any;
          await this.syncSingleRide(db, rideId, ride);
          await this.logTransaction(db, event.transactionHash, 'RideStarted', rideId);
        }
      }

      // Query for RideCompleted events
      const completeFilter = this.contract.filters.RideCompleted();
      const completeEvents = await this.contract.queryFilter(completeFilter, blockNumber, blockNumber);
      
      for (const event of completeEvents) {
        if ('args' in event && event.args) {
          const rideId = Number(event.args[0]);
          const ride = await this.contract.getRide(rideId) as any;
          await this.syncSingleRide(db, rideId, ride);
          await this.logTransaction(db, event.transactionHash, 'RideCompleted', rideId);
        }
      }

      // Query for RideCancelled events
      const cancelFilter = this.contract.filters.RideCancelled();
      const cancelEvents = await this.contract.queryFilter(cancelFilter, blockNumber, blockNumber);
      
      for (const event of cancelEvents) {
        if ('args' in event && event.args) {
          const rideId = Number(event.args[0]);
          const ride = await this.contract.getRide(rideId) as any;
          await this.syncSingleRide(db, rideId, ride);
          await this.logTransaction(db, event.transactionHash, 'RideCancelled', rideId);
        }
      }

      // Query for RideDisputed events
      const disputeFilter = this.contract.filters.RideDisputed();
      const disputeEvents = await this.contract.queryFilter(disputeFilter, blockNumber, blockNumber);
      
      for (const event of disputeEvents) {
        if ('args' in event && event.args) {
          const rideId = Number(event.args[0]);
          const raisedBy = normalizeAddress(event.args[1] as string);
          const reason = event.args[2] as string;
          const ride = await this.contract.getRide(rideId) as any;
          await this.syncSingleRide(db, rideId, ride);
          await this.logTransaction(db, event.transactionHash, 'RideDisputed', rideId);
          
          // Sync dispute to database if not exists
          const existingDispute = db.prepare('SELECT id FROM disputes WHERE ride_id = ?').get(rideId);
          if (!existingDispute && raisedBy) {
            db.prepare(`
              INSERT INTO disputes (ride_id, raised_by, reason, status)
              VALUES (?, ?, ?, 'pending')
            `).run(rideId, raisedBy, reason || 'Khiếu nại trên Blockchain');
          }
        }
      }

      // Query for DisputeResolved events
      const resolveFilter = this.contract.filters.DisputeResolved();
      const resolveEvents = await this.contract.queryFilter(resolveFilter, blockNumber, blockNumber);
      
      for (const event of resolveEvents) {
        if ('args' in event && event.args) {
          const rideId = Number(event.args[0]);
          const resolver = normalizeAddress(event.args[1] as string);
          const resolution = event.args[2] as string;
          const ride = await this.contract.getRide(rideId) as any;
          await this.syncSingleRide(db, rideId, ride);
          await this.logTransaction(db, event.transactionHash, 'DisputeResolved', rideId);
          
          // Update dispute status in database
          db.prepare(`
            UPDATE disputes 
            SET status = 'resolved',
                resolution = ?,
                resolved_by = ?,
                resolved_at = CURRENT_TIMESTAMP
            WHERE ride_id = ? AND status = 'pending'
          `).run(resolution || 'Đã giải quyết trên Blockchain', resolver, rideId);
        }
      }

    } catch (error) {
      console.error(`Error scanning block ${blockNumber}:`, error);
    }
  }

  stopListening(): void {
    if (this.pollInterval) {
      clearInterval(this.pollInterval);
      this.pollInterval = null;
    }
    this.isListening = false;
  }

  isActive(): boolean {
    return this.isListening;
  }
}

export const blockchainEventListener = new BlockchainEventListener();
