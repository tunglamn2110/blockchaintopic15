export enum Role {
  None = 'none',
  Passenger = 'passenger',
  Driver = 'driver',
  Admin = 'admin'
}

export enum RideStatus {
  Open = 0,
  Assigned = 1,
  InProgress = 2,
  Completed = 3,
  Disputed = 4,
  Cancelled = 5
}

export interface User {
  id?: number;
  wallet_address: string | null;
  email: string;
  password_hash?: string;
  name: string;
  role: Role;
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
  vehicle_type: 'car' | 'motorcycle' | 'van' | 'truck';
  license_image_hash?: string;
  is_verified: number;
  created_at?: string;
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
  status: number | string;
  tx_hash?: string;
  block_number?: number;
  created_at?: string;
  completed_at?: string;
  updated_at?: string;
  // Joined fields
  passenger_name?: string;
  passenger_rating?: number;
  passenger_total_ratings?: number;
  driver_name?: string;
  driver_rating?: number;
  driver_total_ratings?: number;
  // Computed/extended fields (from API responses)
  passenger_confirmed?: boolean;
  driver_confirmed?: boolean;
  ratings?: Rating[];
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
  from_name?: string;
  to_name?: string;
}

export interface Dispute {
  id?: number;
  ride_id: number;
  raised_by: string;
  reason: string;
  evidence?: string;
  status: 'pending' | 'resolved';
  resolution?: string;
  resolved_by?: string;
  resolved_at?: string;
  tx_hash?: string;
  created_at?: string;
  // Joined fields
  pickup_location?: string;
  dropoff_location?: string;
  fare?: number;
  passenger_name?: string;
  driver_name?: string;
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

export interface TimelineEvent {
  type: 'created' | 'assigned' | 'started' | 'completed' | 'dispute' | 'rating' | 'transaction';
  timestamp: string;
  description: string;
  details?: Record<string, any>;
}

export interface RideHistory {
  ride: Ride;
  timeline: TimelineEvent[];
  transactions: Transaction[];
  ratings: Rating[];
  disputes: Dispute[];
}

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

export interface PlatformStats {
  users: {
    total_users: number;
    total_drivers: number;
    total_passengers: number;
    verified_users: number;
  };
  rides: {
    total_rides: number;
    completed_rides: number;
    disputed_rides: number;
    open_rides: number;
    average_fare: number;
    total_volume: number;
  };
  disputes: {
    total_disputes: number;
    pending_disputes: number;
    resolved_disputes: number;
  };
  blockchain?: {
    chainId?: number;
    blockNumber?: number;
    contractBalance?: string;
  };
}

export interface CreateRideRequest {
  pickupLocation: string;
  dropoffLocation: string;
  pickupLat: number;
  pickupLng: number;
  dropoffLat: number;
  dropoffLng: number;
  scheduledTime?: number;
  seatsNeeded: number;
  fare: number;
}

export interface Location {
  lat: number;
  lng: number;
  address?: string;
}
