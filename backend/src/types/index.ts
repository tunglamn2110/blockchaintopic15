import { z } from 'zod';
import bcrypt from 'bcryptjs';

// Enums
export enum Role {
  None = 'none',
  Passenger = 'passenger',
  Driver = 'driver',
  Admin = 'admin'
}

export enum RideStatus {
  Open = 'open',
  Assigned = 'assigned',
  InProgress = 'in_progress',
  Completed = 'completed',
  Disputed = 'disputed',
  Cancelled = 'cancelled'
}

// Zod Schemas for validation
export const RoleSchema = z.enum(['passenger', 'driver', 'admin']);
export const RideStatusSchema = z.enum(['open', 'assigned', 'in_progress', 'completed', 'disputed', 'cancelled']);

export const RegisterUserSchema = z.object({
  walletAddress: z.string().regex(/^0x[a-fA-F0-9]{40}$/, 'Invalid Ethereum address').optional().nullable(),
  email: z.string().email('Invalid email address'),
  password: z.string().min(6, 'Password must be at least 6 characters'),
  name: z.string().min(2, 'Name must be at least 2 characters'),
  role: RoleSchema
});

export const LoginSchema = z.object({
  email: z.string().email('Invalid email address'),
  password: z.string().min(1, 'Password is required')
});

export const RegisterVehicleSchema = z.object({
  driverAddress: z.string().regex(/^0x[a-fA-F0-9]{40}$/, 'Invalid Ethereum address'),
  plateNumber: z.string().min(1, 'Plate number required'),
  vehicleType: z.enum(['car', 'motorcycle', 'van', 'truck']),
  licenseImageHash: z.string().optional()
});

export const CreateRideSchema = z.object({
  rideId: z.number().int().optional(), // Blockchain ride ID
  pickupLocation: z.string().min(1, 'Pickup location required'),
  dropoffLocation: z.string().min(1, 'Dropoff location required'),
  pickupLat: z.number(),
  pickupLng: z.number(),
  dropoffLat: z.number(),
  dropoffLng: z.number(),
  scheduledTime: z.number().min(0).optional().default(0),
  seatsNeeded: z.number().int().min(1).max(8).default(1),
  fare: z.number().positive('Fare must be positive')
});

export const SubmitRatingSchema = z.object({
  rideId: z.number().int().positive(),
  score: z.number().int().min(1).max(5),
  comment: z.string().optional().default('')
});

export const RaiseDisputeSchema = z.object({
  reason: z.string().min(1, 'Reason required')
});

export const ResolveDisputeSchema = z.object({
  passengerShare: z.number().int().min(0).max(100),
  driverShare: z.number().int().min(0).max(100),
  resolution: z.string().optional()
});

// Helper function to hash password
export const hashPassword = async (password: string): Promise<string> => {
  return bcrypt.hash(password, 10);
};

// Helper function to verify password
export const verifyPassword = async (password: string, hash: string): Promise<boolean> => {
  return bcrypt.compare(password, hash);
};

// Types
export interface User {
  id?: number;
  wallet_address: string;
  email: string;
  name: string;
  role: string;
  is_verified: number;
  rating: number;
  total_ratings: number;
  created_at?: string;
  updated_at?: string;
}

export interface Vehicle {
  id?: number;
  driver_address: string;
  plate_number: string;
  vehicle_type: string;
  license_image_hash?: string;
  is_verified: number;
  created_at?: string;
  updated_at?: string;
}

export interface Ride {
  id?: number;
  ride_id: number;
  passenger_address: string;
  driver_address?: string;
  pickup_location: string;
  dropoff_location: string;
  pickup_lat: number;
  pickup_lng: number;
  dropoff_lat: number;
  dropoff_lng: number;
  scheduled_time?: string;
  seats_needed: number;
  fare: number;
  status: string;
  tx_hash?: string;
  block_number?: number;
  created_at?: string;
  completed_at?: string;
  updated_at?: string;
}

export interface Rating {
  id?: number;
  ride_id: number;
  from_address: string;
  to_address: string;
  score: number;
  comment?: string;
  tx_hash?: string;
  created_at?: string;
}

export interface Dispute {
  id?: number;
  ride_id: number;
  raised_by: string;
  reason: string;
  evidence?: string;
  status: string;
  resolution?: string;
  resolved_by?: string;
  resolved_at?: string;
  tx_hash?: string;
  created_at?: string;
}

export interface Transaction {
  id?: number;
  tx_hash: string;
  block_number?: number;
  block_hash?: string;
  from_address: string;
  to_address?: string;
  value: number;
  gas_used?: number;
  gas_price?: number;
  status?: string;
  event_type?: string;
  ride_id?: number;
  event_data?: string;
  created_at?: string;
}

// API Response Types
export interface ApiResponse<T = any> {
  success: boolean;
  data?: T;
  error?: string;
  message?: string;
}

export interface PaginatedResponse<T> {
  success: boolean;
  data: T[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

export interface RideWithDetails extends Ride {
  passenger_info?: User;
  driver_info?: User;
  ratings?: Rating[];
}

export interface UserStats {
  totalRides: number;
  completedRides: number;
  averageRating: number;
  totalEarnings?: number;
}

export interface PlatformStats {
  totalUsers: number;
  totalDrivers: number;
  totalPassengers: number;
  totalRides: number;
  completedRides: number;
  disputedRides: number;
  totalVolume: string;
  averageFare: string;
}
