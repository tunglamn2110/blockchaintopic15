import { ethers, Contract, JsonRpcProvider, Wallet } from 'ethers';
import fs from 'fs';
import path from 'path';
import dotenv from 'dotenv';

// Load env vars
dotenv.config();

const CONTRACT_ADDRESS = process.env.CONTRACT_ADDRESS || '';
const NETWORK = process.env.BLOCKCHAIN_NETWORK || 'localhost';
const SEPOLIA_RPC_URL = process.env.SEPOLIA_RPC_URL || '';
const PRIVATE_KEY = process.env.PRIVATE_KEY || '';

interface PaymentStatus {
  status: string;
  fare: string;
  platformFee: string;
  driverPayment: string;
  refundAmount: string;
}

class BlockchainService {
  private provider: JsonRpcProvider | null = null;
  private wallet: Wallet | null = null;
  private contract: Contract | null = null;

  async initialize(): Promise<void> {
    try {
      let rpcUrl: string;

      switch (NETWORK) {
        case 'sepolia':
          rpcUrl = SEPOLIA_RPC_URL || `https://eth-sepolia.g.alchemy.com/v2/demo`;
          break;
        case 'worldchain-sepolia':
          rpcUrl = SEPOLIA_RPC_URL;
          break;
        case 'goerli':
          rpcUrl = SEPOLIA_RPC_URL || `https://goerli.infura.io/v3/demo`;
          break;
        case 'mainnet':
          rpcUrl = SEPOLIA_RPC_URL || `https://mainnet.infura.io/v3/demo`;
          break;
        default:
          rpcUrl = 'http://127.0.0.1:8545';
      }

      this.provider = new JsonRpcProvider(rpcUrl);
      
      if (PRIVATE_KEY) {
        this.wallet = new Wallet(PRIVATE_KEY, this.provider);
      }

    if (CONTRACT_ADDRESS) {
      await this.loadContract();
    }
  } catch (error) {
    console.error('Failed to initialize blockchain service:', error);
    throw error;
  }
}

  private async loadContract(): Promise<void> {
    const possiblePaths = [
      path.join(__dirname, '../../contracts/artifacts/contracts/RideChain.sol/RideChain.json'),
      path.join(__dirname, '../../../contracts/artifacts/contracts/RideChain.sol/RideChain.json'),
      path.join(process.cwd(), '../contracts/artifacts/contracts/RideChain.sol/RideChain.json'),
      path.join(process.cwd(), '../../contracts/artifacts/contracts/RideChain.sol/RideChain.json'),
    ];
    
    let artifactFound = false;
    let abi: any[] = [];
    
    for (const p of possiblePaths) {
      if (fs.existsSync(p)) {
        try {
          const artifact = JSON.parse(fs.readFileSync(p, 'utf-8'));
          abi = artifact.abi;
          artifactFound = true;
          break;
        } catch {}
      }
    }

    if (!artifactFound) {
      abi = this.getMinimalABI();
    }

    if (this.wallet) {
      this.contract = new Contract(CONTRACT_ADDRESS, abi, this.wallet);
    } else if (this.provider) {
      this.contract = new Contract(CONTRACT_ADDRESS, abi, this.provider);
    }
  }

  private getMinimalABI(): any[] {
    return [
      // Events
      "event UserRegistered(address indexed user, string name, uint8 role)",
      "event DriverVerified(address indexed driver, bool verified)",
      "event RideCreated(uint256 indexed rideId, address indexed passenger, string pickupLocation, string dropoffLocation, uint256 fare)",
      "event RideAccepted(uint256 indexed rideId, address indexed driver)",
      "event RideStarted(uint256 indexed rideId)",
      "event RideCompleted(uint256 indexed rideId, uint256 driverPayment, uint256 platformFee)",
      "event RideCancelled(uint256 indexed rideId, address indexed canceller, uint256 refundAmount)",
      "event RideDisputed(uint256 indexed rideId, address indexed raisedBy, string reason)",
      "event DisputeResolved(uint256 indexed rideId, address resolver, string resolution)",
      "event RatingSubmitted(uint256 indexed rideId, address indexed from, address indexed to, uint8 score)",
      "event FundsDeposited(address indexed user, uint256 amount)",
      "event FundsWithdrawn(address indexed user, uint256 amount)",
      "event PaymentReleased(uint256 indexed rideId, address indexed driver, uint256 amount)",
      "event RefundIssued(uint256 indexed rideId, address indexed passenger, uint256 amount)",
      "event PaymentStatusUpdated(uint256 indexed rideId, string status)",
      
      // View functions
      "function getUser(address userAddress) view returns (tuple(string name, uint8 role, bool isVerified, uint256 rating, uint256 totalRatings, bool exists))",
      "function getVehicle(address driverAddress) view returns (tuple(string plateNumber, string vehicleType, string licenseImageHash, bool isVerified, bool exists))",
      "function getRide(uint256 rideId) view returns (tuple(address passenger, address driver, string pickupLocation, string dropoffLocation, uint256 pickupLat, uint256 pickupLng, uint256 dropoffLat, uint256 dropoffLng, uint256 scheduledTime, uint8 seatsNeeded, uint256 fare, uint8 status, uint256 createdAt, uint256 completedAt, bool passengerConfirmed, bool driverConfirmed))",
      "function rideCounter() view returns (uint256)",
      "function owner() view returns (address)",
      "function getContractBalance() view returns (uint256)",
      "function getPaymentStatus(uint256 rideId) view returns (string status, uint256 fare, uint256 platformFee, uint256 driverPayment, uint256 refundAmount)",
      "function platformFeePercent() view returns (uint256)",
      "function cancellationFeePercent() view returns (uint256)",
      
      // Write functions
      "function registerUser(string name, uint8 role)",
      "function registerVehicle(string plateNumber, string vehicleType, string licenseImageHash)",
      "function verifyDriver(address driver, bool verified)",
      "function createRide(string pickupLocation, string dropoffLocation, uint256 pickupLat, uint256 pickupLng, uint256 dropoffLat, uint256 dropoffLng, uint256 scheduledTime, uint8 seatsNeeded, uint256 fare) payable",
      "function acceptRide(uint256 rideId)",
      "function startRide(uint256 rideId)",
      "function confirmCompletion(uint256 rideId)",
      "function cancelRide(uint256 rideId)",
      "function raiseDispute(uint256 rideId, string reason)",
      "function resolveDispute(uint256 rideId, uint8 passengerShare, uint8 driverShare)",
      "function submitRating(uint256 rideId, uint8 score, string comment)",
      "function withdrawFees()"
    ];
  }

  getProvider(): JsonRpcProvider | null {
    return this.provider;
  }

  getContract(): Contract | null {
    return this.contract;
  }

  isConnected(): boolean {
    return this.provider !== null;
  }

  async getNetworkInfo(): Promise<{ chainId: number; blockNumber: number } | null> {
    if (!this.provider) return null;
    
    try {
      const network = await this.provider.getNetwork();
      const blockNumber = await this.provider.getBlockNumber();
      return {
        chainId: Number(network.chainId),
        blockNumber
      };
    } catch {
      return null;
    }
  }

  async getBalance(address: string): Promise<string> {
    if (!this.provider) return '0';
    
    try {
      const balance = await this.provider.getBalance(address);
      return ethers.formatEther(balance);
    } catch {
      return '0';
    }
  }

  async getContractBalance(): Promise<string> {
    if (!this.contract) return '0';
    
    try {
      const balance = await this.contract.getContractBalance();
      return ethers.formatEther(balance);
    } catch {
      return '0';
    }
  }

  // ============================================
  // Payment Status Helpers
  // ============================================

  async getPaymentStatus(rideId: number): Promise<PaymentStatus | null> {
    if (!this.contract) return null;

    try {
      const [status, fare, platformFee, driverPayment, refundAmount] = 
        await this.contract.getPaymentStatus(rideId);

      return {
        status,
        fare: ethers.formatEther(fare),
        platformFee: ethers.formatEther(platformFee),
        driverPayment: ethers.formatEther(driverPayment),
        refundAmount: ethers.formatEther(refundAmount)
      };
    } catch (error) {
      console.error('Error getting payment status:', error);
      return null;
    }
  }

  async getFees(): Promise<{ platformFeePercent: number; cancellationFeePercent: number }> {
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
    const amountWei = ethers.parseEther(amount);
    
    const platformFee = (amountWei * BigInt(fees.platformFeePercent)) / BigInt(100);
    const driverPayment = amountWei - platformFee;

    return {
      platformFee: ethers.formatEther(platformFee),
      driverPayment: ethers.formatEther(driverPayment),
      total: amount
    };
  }

  async calculateRefund(rideId: number): Promise<string> {
    const paymentStatus = await this.getPaymentStatus(rideId);
    return paymentStatus?.refundAmount || '0';
  }
}

export const blockchainService = new BlockchainService();
