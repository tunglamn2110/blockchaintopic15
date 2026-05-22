import type { ApiResponse, User, Ride, Rating, Dispute, PlatformStats, RideHistory } from '@/types';

const API_BASE = (import.meta.env.VITE_API_URL || 'http://localhost:3001') + '/api';

async function fetchApi<T>(
  endpoint: string,
  options: RequestInit = {}
): Promise<ApiResponse<T>> {
  const headers: HeadersInit = {
    'Content-Type': 'application/json',
    ...options.headers,
  };

  // Add wallet address header if available
  // Try localStorage first, then fallback to Zustand store
  let walletAddress = localStorage.getItem('ridechain-wallet');
  
  // If not in localStorage, try to get from window (for pages that use the store directly)
  if (!walletAddress && typeof window !== 'undefined') {
    try {
      // Try to get from Zustand store via sessionStorage sync
      const storeData = localStorage.getItem('ridechain-storage');
      if (storeData) {
        const parsed = JSON.parse(storeData);
        walletAddress = parsed?.state?.wallet?.address || null;
      }
    } catch {
      // Ignore parse errors
    }
  }

  if (walletAddress) {
    (headers as Record<string, string>)['X-Wallet-Address'] = walletAddress.toLowerCase();
  }

  try {
    const response = await fetch(`${API_BASE}${endpoint}`, {
      ...options,
      headers,
      cache: 'no-store',
    });

    if (response.status === 304) {
      return {
        success: true,
        data: [] as T,
      };
    }

    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.error || 'Request failed');
    }

    return data;
  } catch (error: any) {
    throw new Error(error.message || 'Network error');
  }
}

// Auth API
export const authApi = {
  login: (email: string, password: string) =>
    fetchApi<User>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    }),

  register: (walletAddress: string | undefined, email: string, password: string, name: string, role: string) =>
    fetchApi<User>('/auth/register', {
      method: 'POST',
      body: JSON.stringify({ walletAddress, email, password, name, role }),
    }),

  linkWallet: (email: string, walletAddress: string) =>
    fetchApi<User>('/auth/link-wallet', {
      method: 'POST',
      body: JSON.stringify({ email, walletAddress }),
    }),

  getProfile: (walletAddress: string) =>
    fetchApi<User>(`/auth/profile/${walletAddress}`),

  updateProfile: (walletAddress: string, name: string) =>
    fetchApi<User>(`/auth/profile/${walletAddress}`, {
      method: 'PUT',
      body: JSON.stringify({ name }),
    }),

  verifyDriver: (driverAddress: string, isVerified: boolean) =>
    fetchApi('/auth/verify-driver', {
      method: 'POST',
      body: JSON.stringify({ driverAddress, isVerified }),
    }),

  getPendingVerifications: () =>
    fetchApi<User[]>('/auth/pending-verifications'),

  getStats: (walletAddress: string) =>
    fetchApi<{ user: User; stats: any }>(`/auth/stats/${walletAddress}`),

  // User management (admin)
  getUsers: (params?: { role?: string; search?: string }) => {
    const query = new URLSearchParams();
    if (params?.role) query.set('role', params.role);
    if (params?.search) query.set('search', params.search);
    const queryString = query.toString();
    return fetchApi<User[]>(`/auth/users${queryString ? `?${queryString}` : ''}`);
  },

  createUser: (data: {
    walletAddress: string;
    email: string;
    password: string;
    name: string;
    role: string;
  }) =>
    fetchApi<User>('/auth/users', {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  updateUser: (walletAddress: string, data: {
    name?: string;
    email?: string;
    is_verified?: boolean;
  }) =>
    fetchApi<User>(`/auth/users/${walletAddress}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    }),

  deleteUser: (walletAddress: string) =>
    fetchApi(`/auth/users/${walletAddress}`, {
      method: 'DELETE',
    }),
};

// Rides API
export const ridesApi = {
  create: (rideData: {
    rideId?: number;
    pickupLocation: string;
    dropoffLocation: string;
    pickupLat: number;
    pickupLng: number;
    dropoffLat: number;
    dropoffLng: number;
    scheduledTime?: number;
    seatsNeeded: number;
    fare: number;
  }) =>
    fetchApi<Ride>('/rides', {
      method: 'POST',
      body: JSON.stringify(rideData),
    }),

  getAll: (params?: {
    status?: string;
    passenger?: string;
    driver?: string;
    page?: number;
    limit?: number;
  }) => {
    const query = new URLSearchParams();
    if (params?.status) query.set('status', params.status);
    if (params?.passenger) query.set('passenger', params.passenger);
    if (params?.driver) query.set('driver', params.driver);
    if (params?.page) query.set('page', params.page.toString());
    if (params?.limit) query.set('limit', params.limit.toString());
    const queryString = query.toString();
    return fetchApi<{ data: Ride[]; pagination: any }>(`/rides${queryString ? `?${queryString}` : ''}`);
  },

  getOpen: (limit = 50) =>
    fetchApi<Ride[]>(`/rides/open?limit=${limit}`),

  getById: (rideId: number) =>
    fetchApi<Ride>(`/rides/${rideId}`),

  getUserRides: (walletAddress: string) =>
    fetchApi<Ride[]>(`/rides/user/${walletAddress}`),

  accept: (rideId: number) =>
    fetchApi<Ride>(`/rides/${rideId}/accept`, { method: 'POST' }),

  start: (rideId: number) =>
    fetchApi<Ride>(`/rides/${rideId}/start`, { method: 'POST' }),

  complete: (rideId: number) =>
    fetchApi<Ride>(`/rides/${rideId}/complete`, { method: 'POST' }),

  cancel: (rideId: number) =>
    fetchApi<Ride>(`/rides/${rideId}/cancel`, { method: 'POST' }),

  dispute: (rideId: number, reason: string) =>
    fetchApi(`/rides/${rideId}/dispute`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    }),
};

// Ratings API
export const ratingsApi = {
  submit: (rideId: number, score: number, comment?: string) =>
    fetchApi<Rating>('/ratings', {
      method: 'POST',
      body: JSON.stringify({ rideId, score, comment }),
    }),

  getUserRatings: (walletAddress: string) =>
    fetchApi<{ ratings: Rating[]; user: User }>(`/ratings/user/${walletAddress}`),

  getRideRatings: (rideId: number) =>
    fetchApi<Rating[]>(`/ratings/ride/${rideId}`),

  getAverage: (walletAddress: string) =>
    fetchApi<{ rating: number; total_ratings: number }>(`/ratings/average/${walletAddress}`),
};

// Disputes API
export const disputesApi = {
  getAll: (params?: { status?: string; page?: number; limit?: number }) => {
    const query = new URLSearchParams();
    if (params?.status) query.set('status', params.status);
    if (params?.page) query.set('page', params.page.toString());
    if (params?.limit) query.set('limit', params.limit.toString());
    const queryString = query.toString();
    return fetchApi<{ data: Dispute[]; pagination: any }>(`/disputes${queryString ? `?${queryString}` : ''}`);
  },

  getById: (id: number) =>
    fetchApi<Dispute>(`/disputes/${id}`),

  getByRide: (rideId: number) =>
    fetchApi<Dispute[]>(`/disputes/ride/${rideId}`),

  resolve: (id: number, passengerShare: number, driverShare: number, resolution?: string) =>
    fetchApi(`/disputes/${id}/resolve`, {
      method: 'POST',
      body: JSON.stringify({ passengerShare, driverShare, resolution }),
    }),

  getPendingCount: () =>
    fetchApi<{ pendingCount: number }>('/disputes/stats/pending'),
};

// Vehicles API
export const vehiclesApi = {
  register: (data: {
    driverAddress: string;
    plateNumber: string;
    vehicleType: string;
    licenseImageHash?: string;
  }) =>
    fetchApi('/vehicles', {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  getByDriver: (driverAddress: string) =>
    fetchApi<any>(`/vehicles/driver/${driverAddress}`),

  getAll: (params?: { verified?: boolean; page?: number; limit?: number }) => {
    const query = new URLSearchParams();
    if (params?.verified !== undefined) query.set('verified', params.verified.toString());
    if (params?.page) query.set('page', params.page.toString());
    if (params?.limit) query.set('limit', params.limit.toString());
    const queryString = query.toString();
    return fetchApi<{ data: any[]; pagination: any }>(`/vehicles${queryString ? `?${queryString}` : ''}`);
  },

  verify: (id: number, isVerified: boolean) =>
    fetchApi(`/vehicles/${id}/verify`, {
      method: 'POST',
      body: JSON.stringify({ isVerified }),
    }),
};

// Explorer API
export const explorerApi = {
  getRideHistory: (rideId: number) =>
    fetchApi<RideHistory>(`/explorer/ride/${rideId}`),

  getAddressHistory: (address: string) =>
    fetchApi<any>(`/explorer/address/${address}`),

  getTransaction: (hash: string) =>
    fetchApi<any>(`/explorer/tx/${hash}`),

  getStats: () =>
    fetchApi<PlatformStats>('/explorer/stats'),

  getStatsHistory: (days = 7) =>
    fetchApi<any[]>(`/explorer/stats/history?days=${days}`),

  getActivity: (limit = 20) =>
    fetchApi<any>(`/explorer/activity?limit=${limit}`),

  verifyTransaction: (hash: string) =>
    fetchApi<any>(`/explorer/verify/${hash}`),
};
