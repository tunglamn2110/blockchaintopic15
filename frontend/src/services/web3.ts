import { BrowserProvider, Contract, JsonRpcProvider, parseEther, formatEther } from 'ethers';

// Contract configuration - update these for your deployment
const RIDE_CHAIN_ADDRESS = import.meta.env.VITE_CONTRACT_ADDRESS || '0x998abeb3E57409262aE5b751f60747921B33613E';
const ZERO_ADDRESS = '0x0000000000000000000000000000000000000000';

// Minimal ABI for RideChain contract
const RIDE_CHAIN_ABI = [
  // User functions
  "function registerUser(string memory name, uint8 role) external",
  "function getUser(address userAddress) external view returns (tuple(string name, uint8 role, bool isVerified, uint256 rating, uint256 totalRatings, bool exists))",
  "function verifyDriver(address driver, bool verified) external",
  "function users(address) view returns (tuple(bool exists, uint8 role, bool isVerified, uint256 rating, uint256 totalRatings))",

  // Ride functions
  "function createRide(string memory pickupLocation, string memory dropoffLocation, int256 pickupLat, int256 pickupLng, int256 dropoffLat, int256 dropoffLng, uint256 scheduledTime, uint8 seatsNeeded, uint256 fare) external payable returns (uint256)",
  "function acceptRide(uint256 rideId) external",
  "function startRide(uint256 rideId) external",
  "function confirmCompletion(uint256 rideId) external",
  "function cancelRide(uint256 rideId) external",
  "function raiseDispute(uint256 rideId, string memory reason) external",
  "function getRide(uint256 rideId) external view returns (tuple(address passenger, address driver, string pickupLocation, string dropoffLocation, int256 pickupLat, int256 pickupLng, int256 dropoffLat, int256 dropoffLng, uint256 scheduledTime, uint8 seatsNeeded, uint256 fare, uint8 status, uint256 createdAt, uint256 completedAt, bool passengerConfirmed, bool driverConfirmed))",
  "function getOpenRides(uint256 offset, uint256 limit) external view returns (tuple(address passenger, address driver, string pickupLocation, string dropoffLocation, int256 pickupLat, int256 pickupLng, int256 dropoffLat, int256 dropoffLng, uint256 scheduledTime, uint8 seatsNeeded, uint256 fare, uint8 status, uint256 createdAt, uint256 completedAt, bool passengerConfirmed, bool driverConfirmed)[] memory)",
  "function getOpenRidesCount() external view returns (uint256)",
  "function getContractBalance() external view returns (uint256)",
  "function admins(address) view returns (bool)",
  "function rideCounter() view returns (uint256)",

  // Payment functions
  "function getPaymentStatus(uint256 rideId) external view returns (string status, uint256 fare, uint256 platformFee, uint256 driverPayment, uint256 refundAmount)",
  "function platformFeePercent() external view returns (uint256)",
  "function cancellationFeePercent() external view returns (uint256)",

  // Events
  "event RideCreated(uint256 indexed rideId, address indexed passenger, string pickupLocation, string dropoffLocation, uint256 fare)",
  "event RideAccepted(uint256 indexed rideId, address indexed driver)",
  "event RideStarted(uint256 indexed rideId)",
  "event RideCompleted(uint256 indexed rideId, uint256 driverPayment, uint256 platformFee)",
  "event RideCancelled(uint256 indexed rideId, address indexed canceller, uint256 refundAmount)",
  "event PaymentReleased(uint256 indexed rideId, address indexed driver, uint256 amount)",
  "event RefundIssued(uint256 indexed rideId, address indexed passenger, uint256 amount)",
  "event DriverVerified(address indexed driver, bool verified)"
];

// Role enum values
export const Role = {
  None: 0,
  Passenger: 1,
  Driver: 2,
  Admin: 3
};

// RideStatus enum values
export const RideStatus = {
  Open: 0,
  Assigned: 1,
  InProgress: 2,
  Completed: 3,
  Disputed: 4,
  Cancelled: 5
};

export interface RideInfo {
  passenger: string;
  driver: string;
  pickupLocation: string;
  dropoffLocation: string;
  pickupLat: number;
  pickupLng: number;
  dropoffLat: number;
  dropoffLng: number;
  scheduledTime: number;
  seatsNeeded: number;
  fare: bigint;
  status: number;
  createdAt: number;
  completedAt: number;
  passengerConfirmed: boolean;
  driverConfirmed: boolean;
}

export interface OpenRideInfo extends RideInfo {
  rideId: number;
}

export interface PaymentStatus {
  status: string;
  fare: string;
  platformFee: string;
  driverPayment: string;
  refundAmount: string;
}

export interface FeeInfo {
  platformFeePercent: number;
  cancellationFeePercent: number;
}

// Helper to get status text
export const getStatusText = (status: string): string => {
  const statusMap: Record<string, string> = {
    'FUNDS_HELD_IN_ESCROW': 'Tiền đang được giữ trong ví thông minh',
    'DRIVER_ACCEPTED_FUNDS_LOCKED': 'Tài xế đã nhận chuyến - Tiền đang bị khóa',
    'RIDE_IN_PROGRESS_PENDING_CONFIRMATION': 'Chuyến đang diễn ra - Chờ xác nhận hoàn thành',
    'PAYMENT_RELEASED_TO_DRIVER': 'Thanh toán đã chuyển cho tài xế',
    'RIDE_CANCELLED_REFUND_ISSUED': 'Chuyến đã hủy - Tiền đã hoàn lại',
    'DISPUTE_PENDING_RESOLUTION': 'Đang tranh chấp - Chờ giải quyết'
  };
  return statusMap[status] || status;
};

class Web3Service {
  private provider: BrowserProvider | null = null;
  private contract: Contract | null = null;

  private getReadOnlyRpcUrl(): string {
    const networkId = import.meta.env.VITE_NETWORK_ID;
    if (networkId === '31337') {
      return 'http://127.0.0.1:8545';
    }
    return import.meta.env.VITE_RPC_URL || 'http://127.0.0.1:8545';
  }

  // FIX: Always create a new read-only contract, never return signer contract
  private getReadableContract(): Contract {
    const provider = new JsonRpcProvider(this.getReadOnlyRpcUrl());
    return new Contract(RIDE_CHAIN_ADDRESS, RIDE_CHAIN_ABI, provider);
  }

  isConnected(): boolean {
    return this.provider !== null && this.contract !== null;
  }

  isMetaMaskInstalled(): boolean {
    return typeof window !== 'undefined' && !!(window as any).ethereum;
  }

  async connect(provider?: any): Promise<string> {
    try {
      // If no provider passed, try MetaMask
      if (!provider) {
        const ethereum = (window as any).ethereum;
        if (!ethereum) {
          throw new Error('MetaMask chưa được cài đặt');
        }
        provider = ethereum;
      }

      // Always recreate provider/signer from the live MetaMask provider.
      // Cached signer/provider can point at an old account after the user switches accounts.
      this.contract = null;
      this.provider = new BrowserProvider(provider);

      // Check and switch network if needed
      const networkId = import.meta.env.VITE_NETWORK_ID;
      if (networkId) {
        const targetChainId = '0x' + parseInt(networkId).toString(16);
        try {
          await provider.request({
            method: 'wallet_switchEthereumChain',
            params: [{ chainId: targetChainId }],
          });
        } catch (switchError: any) {
          // This error code indicates that the chain has not been added to MetaMask.
          if (switchError.code === 4902) {
            try {
              await provider.request({
                method: 'wallet_addEthereumChain',
                params: [
                  {
                    chainId: targetChainId,
                    chainName: import.meta.env.VITE_CHAIN_NAME || 'Hardhat Localhost',
                    rpcUrls: [networkId === '31337' ? 'http://127.0.0.1:8545' : ''], // Add appropriate RPC URL
                    nativeCurrency: {
                      name: 'ETH',
                      symbol: 'ETH',
                      decimals: 18,
                    },
                  },
                ],
              });
            } catch (addError) {
              console.error('Failed to add network:', addError);
            }
          }
          console.error('Failed to switch network:', switchError);
        }
      }
      
      // Request accounts if using MetaMask
      if ((window as any).ethereum) {
        try {
          await (window as any).ethereum.request({ method: 'eth_requestAccounts' });
        } catch (e: any) {
          this.provider = null;
          throw e;
        }
      }
      
      const signer = await this.provider.getSigner();
      
      this.contract = new Contract(RIDE_CHAIN_ADDRESS, RIDE_CHAIN_ABI, signer);
      
      const address = await signer.getAddress();
      return address;
    } catch (error) {
      console.error('Failed to connect:', error);
      this.provider = null;
      this.contract = null;
      throw error; // Re-throw so UI can handle it
    }
  }

  async getChainId(): Promise<number | null> {
    if (!this.provider) return null;
    try {
      const network = await this.provider.getNetwork();
      return Number(network.chainId);
    } catch {
      return null;
    }
  }

  disconnect(): void {
    this.provider = null;
    this.contract = null;
  }

  getContract(): Contract | null {
    return this.contract;
  }

  getProvider(): BrowserProvider | null {
    return this.provider;
  }

  async getBalance(address: string): Promise<string> {
    if (!this.provider) return '0';
    try {
      const balance = await this.provider.getBalance(address);
      return formatEther(balance);
    } catch {
      return '0';
    }
  }

  async registerUser(name: string, role: 'passenger' | 'driver'): Promise<boolean> {
    if (!this.contract) throw new Error('Wallet not connected');
    
    // Check if already registered first
    try {
      const existingUser = await this.checkUserExists();
      if (existingUser) {
        return true;
      }
    } catch (e) {
      // Proceed with registration
    }
    
    try {
      const roleValue = role === 'driver' ? Role.Driver : Role.Passenger;
      
      const tx = await this.contract.registerUser(name, roleValue);
      await tx.wait();
      return true;
    } catch (error: any) {
      console.error('Blockchain registration error:', error);
      const errorMsg = error.reason || error.message || '';
      
      // If already registered, that's fine
      if (errorMsg.includes('already registered') || error.code === 'CALL_EXCEPTION') {
        return true;
      }
      
      throw new Error(errorMsg || 'Đăng ký blockchain thất bại');
    }
  }

  async checkUserExists(): Promise<boolean> {
    if (!this.contract || !this.provider) {
      return false;
    }
    
    try {
      const accounts = await this.provider.listAccounts();
      if (accounts.length === 0) {
        return false;
      }
      
      const address = await accounts[0].getAddress();
      const user = await this.contract.getUser(address);
      
      // Contract returns: (string name, Role role, bool isVerified, uint256 rating, uint256 totalRatings, bool exists)
      if (Array.isArray(user)) {
        const exists = user.length > 0 && user[user.length - 1] === true;
        return exists;
      }
      const exists = user && (user as any).exists === true;
      return exists;
    } catch {
      return false;
    }
  }

  async getUserRole(): Promise<string | null> {
    if (!this.contract || !this.provider) return null;
    
    try {
      const accounts = await this.provider.listAccounts();
      if (accounts.length === 0) return null;
      
      const address = await accounts[0].getAddress();
      const user = await this.contract.getUser(address);
      
      if (Array.isArray(user)) {
        // Role is index 1
        const exists = Boolean(user[user.length - 1]);
        if (!exists) return null;
        const roleIndex = Number(user[1]);
        if (roleIndex === 1) return 'Passenger';
        if (roleIndex === 2) return 'Driver';
        return null;
      }
      if (!(user as any)?.exists) {
        return null;
      }
      if ((user as any).role === 1) return 'Passenger';
      if ((user as any).role === 2) return 'Driver';
      return null;
    } catch (error) {
      return null;
    }
  }

  async createRide(params: {
    pickupLocation: string;
    dropoffLocation: string;
    pickupLat: number;
    pickupLng: number;
    dropoffLat: number;
    dropoffLng: number;
    scheduledTime: number;
    seatsNeeded: number;
    fare: string; // ETH as string
  }): Promise<number> {
    if (!this.contract) throw new Error('Wallet not connected');
    
    try {
      const fareWei = parseEther(params.fare);
      
      const tx = await this.contract.createRide(
        params.pickupLocation,
        params.dropoffLocation,
        Math.floor(params.pickupLat * 1e6), // Convert to int256 (multiply by 10^6 for precision)
        Math.floor(params.pickupLng * 1e6),
        Math.floor(params.dropoffLat * 1e6),
        Math.floor(params.dropoffLng * 1e6),
        params.scheduledTime,
        params.seatsNeeded,
        fareWei,
        { value: fareWei }
      );
      
      const receipt = await tx.wait();

      if (!receipt) {
        throw new Error('Transaction failed - no receipt');
      }

      const rideCreatedFragment = this.contract.interface.getEvent('RideCreated');
      if (!rideCreatedFragment) {
        throw new Error('RideCreated event is missing from ABI');
      }

      const rideCreatedTopic = rideCreatedFragment.topicHash;

      for (const log of receipt.logs) {
        try {
          if ('fragment' in log && 'args' in log && log.fragment?.name === 'RideCreated') {
            return Number(log.args[0]);
          }

          if (log.topics?.[0] === rideCreatedTopic) {
            const parsed = this.contract.interface.decodeEventLog(
              'RideCreated',
              log.data,
              log.topics
            );
            return Number(parsed[0]);
          }
        } catch {
          // Continue checking remaining logs and fallback strategies below.
        }
      }

      const rideEvents = await this.contract.queryFilter(
        this.contract.filters.RideCreated(),
        receipt.blockNumber,
        receipt.blockNumber
      );

      const matchedEvent = rideEvents.find((event) => event.transactionHash === receipt.hash);
      if (matchedEvent && 'args' in matchedEvent) {
        return Number(matchedEvent.args[0]);
      }

      throw new Error('Could not find RideCreated event in transaction receipt');
    } catch (error: any) {
      const errorMsg = error.reason || error.message || '';
      
      // Map blockchain errors to user-friendly messages
      if (errorMsg.includes('Not a passenger')) {
        throw new Error('Tài khoản phải là hành khách để tạo chuyến. Vui lòng đăng ký lại với vai trò hành khách.');
      }
      if (errorMsg.includes('User not registered') || errorMsg.includes('not registered')) {
        throw new Error('Bạn chưa đăng ký trên blockchain. Vui lòng đăng nhập lại.');
      }
      if (errorMsg.includes('Insufficient')) {
        throw new Error('Số dư ETH không đủ để thanh toán');
      }
      if (errorMsg.includes('execution reverted')) {
        throw new Error('Giao dịch bị từ chối bởi smart contract');
      }
      if (errorMsg.includes('user rejected') || errorMsg.includes('User denied')) {
        throw new Error('Bạn đã hủy giao dịch');
      }
      
      // Check for CALL_EXCEPTION (blockchain revert)
      if (error.code === 'CALL_EXCEPTION') {
        throw new Error('Smart contract từ chối giao dịch. Kiểm tra xem bạn đã đăng ký trên blockchain chưa.');
      }
      
      throw new Error(errorMsg || 'Không thể tạo chuyến trên blockchain');
    }
  }

  async acceptRide(rideId: number): Promise<boolean> {
    if (!this.contract) throw new Error('Wallet not connected');
    
    try {
      const tx = await this.contract.acceptRide(rideId);
      const receipt = await tx.wait(1);
      if (!receipt) throw new Error('Transaction failed - no receipt');
      return true;
    } catch (error: any) {
      const errorMsg = error.reason || error.message || 'Failed to accept ride';
      if (errorMsg.includes('user rejected')) throw new Error('Bạn đã hủy giao dịch');
      throw new Error(errorMsg);
    }
  }

  async startRide(rideId: number): Promise<boolean> {
    if (!this.contract) throw new Error('Wallet not connected');
    
    try {
      const tx = await this.contract.startRide(rideId);
      const receipt = await tx.wait(1);
      if (!receipt) throw new Error('Transaction failed - no receipt');
      return true;
    } catch (error: any) {
      const errorMsg = error.reason || error.message || 'Failed to start ride';
      if (errorMsg.includes('user rejected')) throw new Error('Bạn đã hủy giao dịch');
      throw new Error(errorMsg);
    }
  }

  async confirmCompletion(rideId: number): Promise<boolean> {
    if (!this.contract) throw new Error('Wallet not connected');
    
    try {
      const tx = await this.contract.confirmCompletion(rideId);
      console.log('Transaction sent, waiting for confirmation...', tx.hash);
      
      // Wait for 1 confirmation block
      const receipt = await tx.wait(1);
      
      if (!receipt) {
        throw new Error('Transaction failed - no receipt');
      }
      
      console.log('Transaction confirmed!', receipt.hash);
      return true;
    } catch (error: any) {
      console.error('confirmCompletion error:', error);
      const errorMsg = error.reason || error.message || 'Failed to confirm completion';
      
      // Map specific errors to user-friendly messages
      if (errorMsg.includes('user rejected') || errorMsg.includes('User denied') || errorMsg.includes('user rejected')) {
        throw new Error('Bạn đã hủy giao dịch');
      }
      if (errorMsg.includes('not in progress')) {
        throw new Error('Chuyến không trong trạng thái đang diễn ra');
      }
      if (errorMsg.includes('not a ride participant')) {
        throw new Error('Bạn không phải là người tham gia chuyến đi này');
      }
      if (errorMsg.includes('already confirmed')) {
        throw new Error('Bạn đã xác nhận rồi');
      }
      if (errorMsg.includes('Ride not in progress')) {
        throw new Error('Chuyến không trong trạng thái đang diễn ra. Có thể đã bị hủy hoặc hoàn thành.');
      }
      
      throw new Error(errorMsg);
    }
  }

  async cancelRide(rideId: number): Promise<boolean> {
    if (!this.contract) throw new Error('Wallet not connected');
    
    try {
      const tx = await this.contract.cancelRide(rideId);
      const receipt = await tx.wait(1);
      if (!receipt) throw new Error('Transaction failed - no receipt');
      return true;
    } catch (error: any) {
      const errorMsg = error.reason || error.message || 'Failed to cancel ride';
      if (errorMsg.includes('user rejected')) throw new Error('Bạn đã hủy giao dịch');
      throw new Error(errorMsg);
    }
  }

  async raiseDispute(rideId: number, reason: string): Promise<boolean> {
    if (!this.contract) throw new Error('Wallet not connected');
    
    try {
      const tx = await this.contract.raiseDispute(rideId, reason);
      const receipt = await tx.wait(1);
      if (!receipt) throw new Error('Transaction failed - no receipt');
      return true;
    } catch (error: any) {
      const errorMsg = error.reason || error.message || 'Failed to raise dispute';
      if (errorMsg.includes('user rejected')) throw new Error('Bạn đã hủy giao dịch');
      throw new Error(errorMsg);
    }
  }

  async getRide(rideId: number): Promise<RideInfo | null> {
    try {
      const contract = this.getReadableContract();
      const ride = await contract.getRide(rideId);
      if (!ride || String(ride.passenger).toLowerCase() === ZERO_ADDRESS) {
        return null;
      }
      return {
        ...ride,
        fare: ride.fare,
        pickupLat: Number(ride.pickupLat) / 1e6,
        pickupLng: Number(ride.pickupLng) / 1e6,
        dropoffLat: Number(ride.dropoffLat) / 1e6,
        dropoffLng: Number(ride.dropoffLng) / 1e6,
      };
    } catch {
      return null;
    }
  }

  async getOpenRidesCount(): Promise<number> {
    try {
      const contract = this.getReadableContract();
      const count = await contract.getOpenRidesCount();
      return Number(count);
    } catch {
      return 0;
    }
  }

  async getOpenRides(): Promise<OpenRideInfo[]> {
    try {
      const contract = this.getReadableContract();
      const rideCreatedEvents = await contract.queryFilter(contract.filters.RideCreated());
      const rides = await Promise.all(
        rideCreatedEvents.map(async (event) => {
          if (!('args' in event)) return null;

          const rideId = Number(event.args[0]);
          const ride = await this.getRide(rideId);
          if (!ride || Number(ride.status) !== RideStatus.Open) {
            return null;
          }

          return {
            rideId,
            ...ride,
          };
        })
      );

      return rides
        .filter((ride): ride is OpenRideInfo => ride !== null)
        .sort((a, b) => b.rideId - a.rideId);
    } catch {
      return [];
    }
  }

  async getContractBalance(): Promise<string> {
    if (!this.contract) return '0';
    
    try {
      const balance = await this.contract.getContractBalance();
      return formatEther(balance);
    } catch {
      return '0';
    }
  }

  // ============================================
  // Payment Status Functions
  // ============================================

  async getPaymentStatus(rideId: number): Promise<PaymentStatus | null> {
    if (!this.contract) return null;

    try {
      const [status, fare, platformFee, driverPayment, refundAmount] =
        await this.contract.getPaymentStatus(rideId);

      return {
        status,
        fare: formatEther(fare),
        platformFee: formatEther(platformFee),
        driverPayment: formatEther(driverPayment),
        refundAmount: formatEther(refundAmount)
      };
    } catch {
      return null;
    }
  }

  async getFees(): Promise<FeeInfo> {
    if (!this.contract) {
      return { platformFeePercent: 2, cancellationFeePercent: 5 };
    }

    try {
      const platformFeePercent = await this.contract.platformFeePercent();
      const cancellationFeePercent = await this.contract.cancellationFeePercent();
      return {
        platformFeePercent: Number(platformFeePercent),
        cancellationFeePercent: Number(cancellationFeePercent)
      };
    } catch {
      return { platformFeePercent: 2, cancellationFeePercent: 5 };
    }
  }

  async calculatePayment(amount: string): Promise<{
    platformFee: string;
    driverPayment: string;
    total: string;
  }> {
    const fees = await this.getFees();
    const amountWei = parseEther(amount);

    const platformFee = (amountWei * BigInt(fees.platformFeePercent)) / BigInt(100);
    const driverPayment = amountWei - platformFee;

    return {
      platformFee: formatEther(platformFee),
      driverPayment: formatEther(driverPayment),
      total: amount
    };
  }

  // ============================================
  // Event Listeners
  // ============================================

  onPaymentReleased(callback: (rideId: number, driver: string, amount: string) => void): () => void {
    if (!this.contract) return () => {};

    const filter = this.contract.filters.PaymentReleased();
    const handler = (rideId: bigint, driver: string, amount: bigint) => {
      callback(Number(rideId), driver, formatEther(amount));
    };

    this.contract.on(filter, handler);
    return () => {
      this.contract?.off(filter, handler);
    };
  }

  onRefundIssued(callback: (rideId: number, passenger: string, amount: string) => void): () => void {
    if (!this.contract) return () => {};

    const filter = this.contract.filters.RefundIssued();
    const handler = (rideId: bigint, passenger: string, amount: bigint) => {
      callback(Number(rideId), passenger, formatEther(amount));
    };

    this.contract.on(filter, handler);
    return () => {
      this.contract?.off(filter, handler);
    };
  }
}

export const web3Service = new Web3Service();
