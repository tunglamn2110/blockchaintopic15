import { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { MapContainer, TileLayer, Marker, Popup } from 'react-leaflet';
import { useAppStore } from '@/stores/appStore';
import { ridesApi, ratingsApi, explorerApi } from '@/services/api';
import { web3Service } from '@/services/web3';
import { 
  Star, User, Car, AlertTriangle, 
  CheckCircle, XCircle, Loader2, ArrowLeft, Shield
} from 'lucide-react';
import toast from 'react-hot-toast';
import L from 'leaflet';

delete (L.Icon.Default.prototype as any)._getIconUrl;
L.Icon.Default.mergeOptions({
  iconRetinaUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/images/marker-icon-2x.png',
  iconUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/images/marker-icon.png',
  shadowUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/images/marker-shadow.png',
});

const createIcon = (color: string) => L.divIcon({
  className: 'custom-marker',
  html: `<div style="background-color: ${color}; width: 32px; height: 32px; border-radius: 50%; border: 3px solid white; display: flex; align-items: center; justify-content: center; box-shadow: 0 2px 10px rgba(0,0,0,0.3);"><div style="width: 8px; height: 8px; background: white; border-radius: 50%;"></div></div>`,
  iconSize: [32, 32],
  iconAnchor: [16, 32],
  popupAnchor: [0, -32],
});

// Normalize status to number (blockchain uses numbers 0-5)
const normalizeStatus = (status: any): number => {
  if (typeof status === 'number') return status;
  if (typeof status === 'string') {
    const statusMap: Record<string, number> = {
      'open': 0,
      'Open': 0,
      'assigned': 1,
      'Assigned': 1,
      'in_progress': 2,
      'InProgress': 2,
      'completed': 3,
      'Completed': 3,
      'disputed': 4,
      'Disputed': 4,
      'cancelled': 5,
      'Cancelled': 5,
    };
    return statusMap[status] ?? 0;
  }
  return 0;
};

const isSameAddress = (left?: string | null, right?: string | null) =>
  !!left && !!right && left.toLowerCase() === right.toLowerCase();

const ZERO_ADDRESS = '0x0000000000000000000000000000000000000000';

const canUseBlockchainRide = (apiRide: any, blockchainRide: any) => {
  const blockchainPassenger = blockchainRide?.passenger?.toLowerCase?.();
  if (!blockchainPassenger || blockchainPassenger === ZERO_ADDRESS) {
    return false;
  }

  const apiPassenger = apiRide?.passenger_address?.toLowerCase?.();
  return !apiPassenger || apiPassenger === blockchainPassenger;
};

// Status config using numeric keys (0-5)
const statusConfig: Record<number, { label: string; class: string; icon: string; description: string }> = {
  0: { 
    label: 'Đang tìm tài xế', 
    class: 'badge-warning', 
    icon: '🔍',
    description: 'Đang chờ tài xế nhận chuyến'
  },
  1: { 
    label: 'Đã có tài xế', 
    class: 'badge-info', 
    icon: '✅',
    description: 'Tài xế đã nhận chuyến, đang di chuyển đến'
  },
  2: { 
    label: 'Đang di chuyển', 
    class: 'badge-success', 
    icon: '🚗',
    description: 'Chuyến đi đang thực hiện'
  },
  3: { 
    label: 'Hoàn thành', 
    class: 'bg-slate-600/20 text-slate-400', 
    icon: '✨',
    description: 'Chuyến đi đã hoàn thành'
  },
  4: { 
    label: 'Tranh chấp', 
    class: 'badge-error', 
    icon: '⚠️',
    description: 'Chuyến đi đang có tranh chấp'
  },
  5: { 
    label: 'Đã hủy', 
    class: 'badge-error', 
    icon: '❌',
    description: 'Chuyến đi đã bị hủy'
  },
};

export default function RideDetailPage() {
  const { rideId } = useParams<{ rideId: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { wallet, userState, setWallet } = useAppStore();
  const [showDisputeModal, setShowDisputeModal] = useState(false);
  const [disputeReason, setDisputeReason] = useState('');
  const [ratingScore, setRatingScore] = useState(5);
  const [ratingComment, setRatingComment] = useState('');
  const [isConfirming, setIsConfirming] = useState(false);

  // Ensure wallet address is in localStorage for API calls
  useEffect(() => {
    if (wallet.address && localStorage.getItem('ridechain-wallet') !== wallet.address) {
      localStorage.setItem('ridechain-wallet', wallet.address);
    }
  }, [wallet.address]);

  // Fetch from API first, fallback to blockchain
  const { data: rideResponse, isLoading, refetch } = useQuery({
    queryKey: ['ride', rideId],
    queryFn: async () => {
      let apiRide: any = null;
      
      // Try API first
      try {
        const apiResponse = await ridesApi.getById(Number(rideId));
        if (apiResponse.success && apiResponse.data) {
          apiRide = apiResponse.data;
        }
      } catch {
        // Try sync from blockchain
      }
      
      // If not found in API, try to sync from blockchain
      if (!apiRide) {
        try {
          const syncResponse = await fetch(`${import.meta.env.VITE_API_URL || 'http://localhost:3001'}/api/rides/${rideId}/sync`, {
            method: 'POST',
          });
          if (syncResponse.ok) {
            const syncData = await syncResponse.json();
            if (syncData.success && syncData.data) {
              apiRide = syncData.data;
            }
          }
        } catch {
          // Continue with other data sources
        }
      }
      
      // Prefer blockchain state when available because local DB can be stale after Hardhat reset.
      try {
        const blockchainRide = await web3Service.getRide(Number(rideId));
        if (blockchainRide && canUseBlockchainRide(apiRide, blockchainRide)) {
          return {
            success: true,
            data: {
              ...apiRide,
              ride_id: Number(rideId),
              passenger_address: blockchainRide.passenger,
              driver_address: blockchainRide.driver === '0x0000000000000000000000000000000000000000' ? null : blockchainRide.driver,
              pickup_location: blockchainRide.pickupLocation,
              dropoff_location: blockchainRide.dropoffLocation,
              pickup_lat: blockchainRide.pickupLat,
              pickup_lng: blockchainRide.pickupLng,
              dropoff_lat: blockchainRide.dropoffLat,
              dropoff_lng: blockchainRide.dropoffLng,
              status: blockchainRide.status,
              fare: blockchainRide.fare.toString(),
              created_at: new Date(blockchainRide.createdAt * 1000).toISOString(),
              completed_at: blockchainRide.completedAt ? new Date(blockchainRide.completedAt * 1000).toISOString() : null,
              passenger_confirmed: blockchainRide.passengerConfirmed,
              driver_confirmed: blockchainRide.driverConfirmed,
            }
          };
        }
      } catch (e) {
        // Continue - blockchain data is most important
      }

      if (apiRide) {
        return { success: true, data: apiRide };
      }

      return { success: false, data: null };
    },
    refetchInterval: 3000, // Auto-refresh every 3 seconds to get latest status
  });

  const { data: ratingsResponse } = useQuery({
    queryKey: ['ratings', 'ride', rideId],
    queryFn: () => ratingsApi.getRideRatings(Number(rideId)),
    enabled: !!rideId,
  });

  const { data: historyResponse } = useQuery({
    queryKey: ['history', 'ride', rideId],
    queryFn: () => explorerApi.getRideHistory(Number(rideId)),
    enabled: !!rideId,
  });

  const ride = rideResponse?.data;
  const ratings = ratingsResponse?.data || [];
  const history = historyResponse?.data;
  
  // Normalize status to number
  const rideStatus = ride ? normalizeStatus(ride.status) : 0;

  const isPassenger = isSameAddress(ride?.passenger_address, wallet.address);
  const isDriver = isSameAddress(ride?.driver_address, wallet.address);
  const isParticipant = isPassenger || isDriver;

  const acceptMutation = useMutation({
    mutationFn: async () => {
      // BLOCKCHAIN IS SOURCE OF TRUTH - Only accept on blockchain
      // API sync is handled by backend event listener
      
      if (!web3Service.isConnected()) {
        throw new Error('Vui lòng kết nối MetaMask trước');
      }
      
      try {
        // Try blockchain first
        await web3Service.acceptRide(Number(rideId));
        
        // Backend event listener will sync automatically
        // Optional: Force sync to API after blockchain success
        try {
          await ridesApi.accept(Number(rideId));
        } catch {
          // Ignore sync error
        }
        
        return true;
      } catch (blockchainError: any) {
        // Re-throw blockchain errors - do NOT fallback to API
        const errorMsg = blockchainError.message || '';
        
        if (errorMsg.includes('user rejected') || errorMsg.includes('User denied')) {
          throw new Error('Bạn đã hủy giao dịch');
        }
        if (errorMsg.includes('not verified') || errorMsg.includes('chưa xác minh')) {
          throw new Error('Tài khoản của bạn chưa được xác minh. Vui lòng chờ quản trị xác minh.');
        }
        if (errorMsg.includes('not open') || errorMsg.includes('không khả dụng')) {
          throw new Error('Chuyến này không còn khả dụng.');
        }
        if (errorMsg.includes('already')) {
          throw new Error('Bạn đã nhận chuyến này rồi.');
        }
        
        throw blockchainError;
      }
    },
    onSuccess: () => {
      toast.success('Nhận chuyến thành công!');
      refetch();
      queryClient.invalidateQueries({ queryKey: ['rides'] });
    },
    onError: (error: any) => toast.error(error.message || 'Không thể nhận chuyến'),
  });

  const startMutation = useMutation({
    mutationFn: async () => {
      // BLOCKCHAIN IS SOURCE OF TRUTH
      if (!web3Service.isConnected()) {
        throw new Error('Vui lòng kết nối MetaMask trước');
      }
      
      try {
        await web3Service.startRide(Number(rideId));
        
        // Optional API sync
        try {
          await ridesApi.start(Number(rideId));
        } catch {
          // Ignore sync error
        }
        
        return true;
      } catch (blockchainError: any) {
        const errorMsg = blockchainError.message || '';
        
        if (errorMsg.includes('user rejected') || errorMsg.includes('User denied')) {
          throw new Error('Bạn đã hủy giao dịch');
        }
        if (errorMsg.includes('not assigned') || errorMsg.includes('chưa được nhận')) {
          throw new Error('Chuyến chưa được nhận. Vui lòng nhận chuyến trước.');
        }
        if (errorMsg.includes('not verified')) {
          throw new Error('Tài khoản của bạn chưa được xác minh.');
        }
        
        throw blockchainError;
      }
    },
    onSuccess: () => {
      toast.success('Bắt đầu chuyến đi!');
      refetch();
    },
    onError: (error: any) => toast.error(error.message || 'Không thể bắt đầu chuyến'),
  });

  const handleConfirmCompletion = async () => {
    setIsConfirming(true);
    try {
      if (!web3Service.isConnected()) {
        throw new Error('Vui lòng kết nối MetaMask trước');
      }
      
      let completedAfterConfirmation = false;

      try {
        // Call blockchain to confirm completion
        // This will release funds ONLY after BOTH parties confirm
        await web3Service.confirmCompletion(Number(rideId));
        
        // After blockchain confirmation, sync to backend API
        try {
          await ridesApi.complete(Number(rideId));
        } catch {
          // Ignore sync error - blockchain is source of truth
        }
        
        // Wait a moment for blockchain to process and check status
        await new Promise(resolve => setTimeout(resolve, 2000));
        
        // Check if ride is completed on blockchain (source of truth)
        const updatedRide = await web3Service.getRide(Number(rideId));
        if (updatedRide && Number(updatedRide.status) === 3) {
          completedAfterConfirmation = true;
        }
      } catch (blockchainError: any) {
        const errorMsg = blockchainError.message || '';
        
        if (errorMsg.includes('user rejected') || errorMsg.includes('User denied')) {
          throw new Error('Bạn đã hủy giao dịch');
        }
        if (errorMsg.includes('not in progress')) {
          throw new Error('Chuyến không trong trạng thái đang diễn ra.');
        }
        if (errorMsg.includes('already confirmed')) {
          // Already confirmed by this user - check if ride completed
          await new Promise(resolve => setTimeout(resolve, 2000));
          const updatedRide = await web3Service.getRide(Number(rideId));
          if (updatedRide && Number(updatedRide.status) === 3) {
            completedAfterConfirmation = true;
          } else {
            throw new Error('Bạn đã xác nhận rồi. Đang chờ bên còn lại xác nhận...');
          }
        }
        
        throw blockchainError;
      }

      // Refresh data and wallet balance
      toast.success(completedAfterConfirmation 
        ? 'Hoàn thành! Tiền đã được giải phóng cho tài xế!' 
        : 'Đã xác nhận. Đang chờ bên còn lại xác nhận...');
      refetch();
      queryClient.invalidateQueries({ queryKey: ['rides'] });
      
      // Refresh wallet balance after completion
      if (completedAfterConfirmation && wallet.isConnected) {
        const newBalance = await web3Service.getBalance(wallet.address!);
        setWallet({
          ...wallet,
          balance: newBalance,
        });
      }
    } catch (error: any) {
      toast.error(error.message || 'Không thể xác nhận');
    } finally {
      setIsConfirming(false);
    }
  };

  const cancelMutation = useMutation({
    mutationFn: async () => {
      // BLOCKCHAIN IS SOURCE OF TRUTH
      if (!web3Service.isConnected()) {
        throw new Error('Vui lòng kết nối MetaMask trước');
      }
      
      try {
        await web3Service.cancelRide(Number(rideId));
        
        // Optional API sync
        try {
          await ridesApi.cancel(Number(rideId));
        } catch {
          // Ignore sync error
        }
        
        return true;
      } catch (blockchainError: any) {
        const errorMsg = blockchainError.message || '';
        
        if (errorMsg.includes('user rejected') || errorMsg.includes('User denied')) {
          throw new Error('Bạn đã hủy giao dịch');
        }
        if (errorMsg.includes('cannot cancel')) {
          throw new Error('Chuyến này không thể hủy ở trạng thái hiện tại');
        }
        if (errorMsg.includes('not authorized')) {
          throw new Error('Bạn không có quyền hủy chuyến này');
        }
        
        throw blockchainError;
      }
    },
    onSuccess: () => {
      toast.success('Hủy chuyến thành công!');
      refetch();
      queryClient.invalidateQueries({ queryKey: ['rides'] });

      // Refresh wallet balance after cancellation to show refund
      if (wallet.isConnected) {
        web3Service.getBalance(wallet.address!).then((newBalance) => {
          setWallet({
            ...wallet,
            balance: newBalance,
          });
        });
      }
    },
    onError: (error: any) => toast.error(error.message || 'Không thể hủy chuyến'),
  });

  const disputeMutation = useMutation({
    mutationFn: async () => {
      // BLOCKCHAIN IS SOURCE OF TRUTH
      if (!web3Service.isConnected()) {
        throw new Error('Vui lòng kết nối MetaMask trước');
      }
      
      try {
        // Raise dispute on blockchain
        await web3Service.raiseDispute(Number(rideId), disputeReason);
        
        // Sync to API for record
        try {
          await ridesApi.dispute(Number(rideId), disputeReason);
        } catch {
          // Ignore sync error
        }
        
        return true;
      } catch (blockchainError: any) {
        const errorMsg = blockchainError.message || '';
        
        if (errorMsg.includes('user rejected') || errorMsg.includes('User denied')) {
          throw new Error('Bạn đã hủy giao dịch');
        }
        if (errorMsg.includes('cannot dispute')) {
          throw new Error('Không thể khiếu nại ở trạng thái hiện tại.');
        }
        
        throw blockchainError;
      }
    },
    onSuccess: () => {
      toast.success('Đã gửi khiếu nại!');
      setShowDisputeModal(false);
      setDisputeReason('');
      refetch();
    },
    onError: (error: any) => toast.error(error.message),
  });

  const submitRatingMutation = useMutation({
    mutationFn: () => ratingsApi.submit(Number(rideId), ratingScore, ratingComment),
    onSuccess: () => {
      toast.success('Đánh giá đã được gửi!');
      setRatingScore(5);
      setRatingComment('');
      refetch();
      queryClient.invalidateQueries({ queryKey: ['ratings'] });
    },
    onError: (error: any) => toast.error(error.message || 'Không thể gửi đánh giá'),
  });

  const formatFare = (fare: number | string) => {
    const n = Number(fare);
    return `${n > 1e12 ? (n / 1e18) : n} ETH`;
  };
  const formatDate = (dateStr?: string) => {
    if (!dateStr) return '-';
    return new Date(dateStr).toLocaleString('vi-VN');
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-64">
        <Loader2 className="w-8 h-8 animate-spin text-primary" />
      </div>
    );
  }

  if (!ride) {
    return (
      <div className="text-center py-12">
        <p className="text-slate-400 mb-4">Không tìm thấy chuyến đi</p>
        <button onClick={() => navigate(-1)} className="btn-secondary">
          Quay lại
        </button>
      </div>
    );
  }

  const status = statusConfig[rideStatus] || statusConfig[0];
  const passengerConfirmed = ride.passenger_confirmed || false;
  const driverConfirmed = ride.driver_confirmed || false;

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex items-center gap-4">
        <button onClick={() => navigate(-1)} className="p-2 hover:bg-surface-light rounded-lg transition-colors">
          <ArrowLeft className="w-5 h-5 text-slate-400" />
        </button>
        <div className="flex-1">
          <div className="flex items-center gap-3">
            <h1 className="text-2xl font-bold text-white">Chuyến đi #{ride.ride_id}</h1>
            <span className={`badge ${status.class}`}>
              {status.icon} {status.label}
            </span>
          </div>
          <p className="text-sm text-slate-400">{status.description}</p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Left Column */}
        <div className="space-y-6">
          {/* Route Info */}
          <div className="card p-6 space-y-4">
            <h2 className="text-lg font-semibold text-white">Thông tin lộ trình</h2>
            <div className="space-y-4">
              <div className="flex gap-4">
                <div className="flex flex-col items-center">
                  <div className="w-3 h-3 rounded-full bg-secondary"></div>
                  <div className="w-0.5 h-12 bg-slate-600"></div>
                  <div className="w-3 h-3 rounded-full bg-red-500"></div>
                </div>
                <div className="flex-1 space-y-4">
                  <div>
                    <p className="text-xs text-slate-400 uppercase mb-1">Điểm đón</p>
                    <p className="text-white">{ride.pickup_location}</p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-400 uppercase mb-1">Điểm đến</p>
                    <p className="text-white">{ride.dropoff_location}</p>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Confirmation Status */}
          {rideStatus === 2 && (
            <div className="card p-6 space-y-4">
              <h2 className="text-lg font-semibold text-white flex items-center gap-2">
                <Shield className="w-5 h-5 text-accent" />
                Xác nhận hoàn thành
              </h2>
              <p className="text-sm text-slate-400">
                Cả hai bên phải xác nhận để tiền được chuyển cho tài xế
              </p>
              
              <div className="space-y-3">
                {/* Passenger confirmation */}
                <div className={`flex items-center gap-3 p-3 rounded-lg ${
                  isPassenger 
                    ? 'bg-surface-light border border-primary/30' 
                    : 'bg-surface-light/50'
                }`}>
                  <div className={`w-8 h-8 rounded-full flex items-center justify-center ${
                    passengerConfirmed ? 'bg-secondary' : 'bg-slate-600'
                  }`}>
                    {passengerConfirmed ? (
                      <CheckCircle className="w-5 h-5 text-white" />
                    ) : (
                      <User className="w-5 h-5 text-white" />
                    )}
                  </div>
                  <div className="flex-1">
                    <p className="text-sm font-medium text-white">
                      Hành khách
                      {passengerConfirmed && <span className="text-secondary ml-2">(Đã xác nhận)</span>}
                      {!passengerConfirmed && <span className="text-slate-400 ml-2">(Đang chờ)</span>}
                    </p>
                    <p className="text-xs text-slate-400">
                      {isPassenger ? 'Bạn' : (ride.passenger_name || 'Khách')}
                    </p>
                  </div>
                </div>

                {/* Driver confirmation */}
                <div className={`flex items-center gap-3 p-3 rounded-lg ${
                  isDriver 
                    ? 'bg-surface-light border border-primary/30' 
                    : 'bg-surface-light/50'
                }`}>
                  <div className={`w-8 h-8 rounded-full flex items-center justify-center ${
                    driverConfirmed ? 'bg-secondary' : 'bg-slate-600'
                  }`}>
                    {driverConfirmed ? (
                      <CheckCircle className="w-5 h-5 text-white" />
                    ) : (
                      <Car className="w-5 h-5 text-white" />
                    )}
                  </div>
                  <div className="flex-1">
                    <p className="text-sm font-medium text-white">
                      Tài xế
                      {driverConfirmed && <span className="text-secondary ml-2">(Đã xác nhận)</span>}
                      {!driverConfirmed && <span className="text-slate-400 ml-2">(Đang chờ)</span>}
                    </p>
                    <p className="text-xs text-slate-400">
                      {isDriver ? 'Bạn' : (ride.driver_name || 'Đang chờ tài xế')}
                    </p>
                  </div>
                </div>
              </div>

              {/* Payment info */}
              <div className="bg-accent/10 border border-accent/30 rounded-lg p-3">
                <p className="text-sm text-slate-300">
                  <span className="text-accent font-semibold">{formatFare(ride.fare)}</span> đang được giữ trong smart contract
                </p>
                <p className="text-xs text-slate-400 mt-1">
                  {passengerConfirmed && driverConfirmed 
                    ? 'Đã đủ 2 xác nhận - Tiền sẽ được chuyển cho tài xế!'
                    : 'Đang chờ cả hai bên xác nhận...'}
                </p>
              </div>
            </div>
          )}

          {/* Participants */}
          <div className="card p-6 space-y-4">
            <h2 className="text-lg font-semibold text-white">Người tham gia</h2>
            <div className="space-y-4">
              {isDriver && ride.passenger_name && (
                <div className="flex items-center gap-4 p-3 bg-surface-light rounded-lg">
                  <div className="w-12 h-12 bg-primary rounded-full flex items-center justify-center">
                    <User className="w-6 h-6 text-white" />
                  </div>
                  <div className="flex-1">
                    <p className="font-medium text-white">{ride.passenger_name}</p>
                    <p className="text-sm text-slate-400">Hành khách</p>
                    {ride.passenger_rating && (
                      <div className="flex items-center gap-1 text-sm">
                        <Star className="w-4 h-4 text-yellow-500" />
                        <span>{ride.passenger_rating.toFixed(1)}</span>
                        <span className="text-slate-500">({ride.passenger_total_ratings} đánh giá)</span>
                      </div>
                    )}
                  </div>
                </div>
              )}
              {isPassenger && ride.driver_name && (
                <div className="flex items-center gap-4 p-3 bg-surface-light rounded-lg">
                  <div className="w-12 h-12 bg-secondary rounded-full flex items-center justify-center">
                    <Car className="w-6 h-6 text-white" />
                  </div>
                  <div className="flex-1">
                    <p className="font-medium text-white">{ride.driver_name}</p>
                    <p className="text-sm text-slate-400">Tài xế</p>
                    {ride.driver_rating && (
                      <div className="flex items-center gap-1 text-sm">
                        <Star className="w-4 h-4 text-yellow-500" />
                        <span>{ride.driver_rating.toFixed(1)}</span>
                        <span className="text-slate-500">({ride.driver_total_ratings} đánh giá)</span>
                      </div>
                    )}
                  </div>
                </div>
              )}
              {!ride.driver_name && isPassenger && (
                <div className="text-center py-4 text-slate-400">
                  Đang tìm tài xế...
                </div>
              )}
            </div>
          </div>

          {/* Trip Details */}
          <div className="card p-6 space-y-4">
            <h2 className="text-lg font-semibold text-white">Chi tiết</h2>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <p className="text-xs text-slate-400 uppercase mb-1">Số ghế</p>
                <p className="text-white">{ride.seats_needed}</p>
              </div>
              <div>
                <p className="text-xs text-slate-400 uppercase mb-1">Giá tiền</p>
                <p className="text-xl font-bold text-accent">{formatFare(ride.fare)}</p>
              </div>
              <div>
                <p className="text-xs text-slate-400 uppercase mb-1">Tạo lúc</p>
                <p className="text-white">{formatDate(ride.created_at)}</p>
              </div>
              {ride.completed_at && (
                <div>
                  <p className="text-xs text-slate-400 uppercase mb-1">Hoàn thành</p>
                  <p className="text-white">{formatDate(ride.completed_at)}</p>
                </div>
              )}
            </div>
          </div>

          {/* Ratings */}
          <div className="card p-6 space-y-4">
            <h2 className="text-lg font-semibold text-white">Đánh giá chuyến đi</h2>

            {/* Existing ratings */}
            {ratings.length > 0 && (
              <div className="space-y-3">
                <p className="text-sm text-slate-400">Đánh giá đã gửi:</p>
                {ratings.map((rating, index) => (
                  <div key={index} className="p-3 bg-surface-light rounded-lg">
                    <div className="flex items-center justify-between mb-2">
                      <div className="flex items-center gap-2">
                        {rating.from_address?.toLowerCase() === wallet.address?.toLowerCase() ? (
                          <>
                            <span className="text-xs px-2 py-1 bg-primary/20 text-primary rounded">Bạn đã đánh giá</span>
                          </>
                        ) : (
                          <>
                            <User className="w-4 h-4 text-slate-400" />
                            <span className="text-sm text-slate-300">{rating.from_name || rating.from_address?.slice(0, 8)}...</span>
                          </>
                        )}
                      </div>
                      <div className="flex items-center gap-1">
                        {[...Array(5)].map((_, i) => (
                          <Star key={i} className={`w-4 h-4 ${i < rating.score ? 'text-yellow-500 fill-yellow-500' : 'text-slate-600'}`} />
                        ))}
                      </div>
                    </div>
                    {rating.comment && (
                      <p className="text-sm text-slate-400">{rating.comment}</p>
                    )}
                  </div>
                ))}
              </div>
            )}

            {/* Rating form for completed rides */}
            {rideStatus === 3 && (
              <div className="border-t border-slate-700 pt-4 mt-4">
                {!wallet.address ? (
                  <div className="bg-accent/10 border border-accent/30 rounded-lg p-4 text-center">
                    <AlertTriangle className="w-6 h-6 text-accent mx-auto mb-2" />
                    <p className="text-sm text-accent">Vui lòng kết nối ví MetaMask để đánh giá chuyến đi</p>
                  </div>
                ) : (() => {
                  const hasRated = ratings.some((r: any) =>
                    r.from_address?.toLowerCase() === wallet.address?.toLowerCase()
                  );

                  if (hasRated) {
                    return (
                      <div className="bg-secondary/10 border border-secondary/20 rounded-lg p-3 text-center">
                        <CheckCircle className="w-5 h-5 text-secondary mx-auto mb-1" />
                        <p className="text-sm text-secondary">Bạn đã đánh giá chuyến đi này</p>
                      </div>
                    );
                  }

                  return (
                    <div>
                      <p className="text-sm text-slate-400 mb-3">
                        {isPassenger
                          ? 'Đánh giá tài xế để giúp cộng đồng có thêm thông tin'
                          : 'Đánh giá hành khách để giúp cộng đồng có thêm thông tin'
                        }
                      </p>
                      <div className="flex items-center justify-center gap-2 mb-3">
                        {[1, 2, 3, 4, 5].map((score) => (
                          <button
                            key={score}
                            onClick={() => setRatingScore(score)}
                            className="p-1 hover:scale-110 transition-transform"
                          >
                            <Star className={`w-8 h-8 ${score <= ratingScore ? 'text-yellow-500 fill-yellow-500' : 'text-slate-600 hover:text-yellow-500'}`} />
                          </button>
                        ))}
                      </div>
                      <textarea
                        value={ratingComment}
                        onChange={(e) => setRatingComment(e.target.value)}
                        placeholder="Nhận xét của bạn (tùy chọn)..."
                        className="input-field h-20 resize-none mb-3 text-sm"
                      />
                      <button
                        onClick={() => submitRatingMutation.mutate()}
                        disabled={submitRatingMutation.isPending}
                        className="btn-primary w-full flex items-center justify-center gap-2"
                      >
                        {submitRatingMutation.isPending ? (
                          <Loader2 className="w-5 h-5 animate-spin" />
                        ) : (
                          <Star className="w-5 h-5" />
                        )}
                        <span>Gửi đánh giá</span>
                      </button>
                    </div>
                  );
                })()}
              </div>
            )}
          </div>
        </div>

        {/* Right Column */}
        <div className="space-y-6">
          {/* Map */}
          <div className="card overflow-hidden h-[300px]">
            <MapContainer
              center={[ride.pickup_lat, ride.pickup_lng]}
              zoom={13}
              className="h-full w-full"
            >
              <TileLayer url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
              <Marker position={[ride.pickup_lat, ride.pickup_lng]} icon={createIcon('#10B981')}>
                <Popup>Điểm đón</Popup>
              </Marker>
              {ride.dropoff_lat && ride.dropoff_lng && (
                <Marker position={[ride.dropoff_lat, ride.dropoff_lng]} icon={createIcon('#EF4444')}>
                  <Popup>Điểm đến</Popup>
                </Marker>
              )}
            </MapContainer>
          </div>

          {/* Action Buttons */}
          {isParticipant && (
            <div className="card p-6 space-y-4">
              <h2 className="text-lg font-semibold text-white">Hành động</h2>
              
              {/* Open Ride - Driver can accept */}
              {rideStatus === 0 && !isDriver && userState.user?.role === 'driver' && userState.user?.is_verified === 1 && (
                <button
                  onClick={() => acceptMutation.mutate()}
                  disabled={acceptMutation.isPending}
                  className="btn-success w-full flex items-center justify-center gap-2"
                >
                  {acceptMutation.isPending ? <Loader2 className="w-5 h-5 animate-spin" /> : <Car className="w-5 h-5" />}
                  <span>Nhận chuyến</span>
                </button>
              )}

              {/* Assigned - Driver can start */}
              {rideStatus === 1 && isDriver && (
                <button
                  onClick={() => startMutation.mutate()}
                  disabled={startMutation.isPending}
                  className="btn-primary w-full flex items-center justify-center gap-2"
                >
                  {startMutation.isPending ? <Loader2 className="w-5 h-5 animate-spin" /> : <CheckCircle className="w-5 h-5" />}
                  <span>Bắt đầu chuyến đi</span>
                </button>
              )}

              {/* In Progress - Confirm completion */}
              {rideStatus === 2 && (
                <div className="space-y-3">
                  {/* Check if current user already confirmed */}
                  {(isPassenger && passengerConfirmed) || (isDriver && driverConfirmed) ? (
                    <div className="bg-secondary/20 border border-secondary/30 rounded-lg p-4 text-center">
                      <CheckCircle className="w-8 h-8 text-secondary mx-auto mb-2" />
                      <p className="text-secondary font-medium">Bạn đã xác nhận hoàn thành</p>
                      <p className="text-sm text-slate-400 mt-1">Đang chờ bên kia xác nhận...</p>
                    </div>
                  ) : (
                    <button
                      onClick={handleConfirmCompletion}
                      disabled={isConfirming}
                      className="btn-success w-full flex items-center justify-center gap-2"
                    >
                      {isConfirming ? (
                        <Loader2 className="w-5 h-5 animate-spin" />
                      ) : (
                        <CheckCircle className="w-5 h-5" />
                      )}
                      <span>Xác nhận hoàn thành</span>
                    </button>
                  )}
                </div>
              )}

              {/* Completed - Show payment info */}
              {rideStatus === 3 && (
                <div className="bg-secondary/20 border border-secondary/30 rounded-lg p-4">
                  <CheckCircle className="w-8 h-8 text-secondary mx-auto mb-2" />
                  <p className="text-secondary font-medium text-center">Chuyến đi hoàn thành!</p>
                  <div className="mt-3 space-y-2 text-sm">
                    <div className="flex justify-between">
                      <span className="text-slate-400">Giá chuyến:</span>
                      <span className="text-white font-medium">{formatFare(ride.fare)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-400">Phí nền tảng (2%):</span>
                      <span className="text-red-400">-{((Number(ride.fare) > 1e12 ? (Number(ride.fare) / 1e18) : Number(ride.fare)) * 0.02).toFixed(6)} ETH</span>
                    </div>
                    <div className="border-t border-secondary/30 pt-2 flex justify-between font-semibold">
                      <span className="text-white">Tài xế nhận được:</span>
                      <span className="text-secondary">+{((Number(ride.fare) > 1e12 ? (Number(ride.fare) / 1e18) : Number(ride.fare)) * 0.98).toFixed(6)} ETH</span>
                    </div>
                  </div>
                </div>
              )}

              {/* Cancelled - Show refund info */}
              {rideStatus === 5 && (
                <div className="bg-red-500/20 border border-red-500/30 rounded-lg p-4">
                  <XCircle className="w-8 h-8 text-red-500 mx-auto mb-2" />
                  <p className="text-red-400 font-medium text-center">Chuyến đã bị hủy</p>
                  <div className="mt-3 space-y-2 text-sm">
                    <div className="flex justify-between">
                      <span className="text-slate-400">Giá chuyến đã cọc:</span>
                      <span className="text-white font-medium">{formatFare(ride.fare)}</span>
                    </div>
                    {isPassenger ? (
                      <>
                        <div className="flex justify-between">
                          <span className="text-slate-400">Phí hủy chuyến (5%):</span>
                          <span className="text-red-400">-{((Number(ride.fare) > 1e12 ? (Number(ride.fare) / 1e18) : Number(ride.fare)) * 0.05).toFixed(6)} ETH</span>
                        </div>
                        <div className="border-t border-secondary/30 pt-2 flex justify-between font-semibold">
                          <span className="text-white">Bạn nhận lại:</span>
                          <span className="text-secondary">+{((Number(ride.fare) > 1e12 ? (Number(ride.fare) / 1e18) : Number(ride.fare)) * 0.95).toFixed(6)} ETH</span>
                        </div>
                        <p className="text-xs text-slate-500 mt-2 text-center">
                          Tiền đã được hoàn về ví của bạn qua blockchain
                        </p>
                      </>
                    ) : isDriver ? (
                      <>
                        <p className="text-slate-400 text-center mt-2">
                          Tiền cọc đã được hoàn về cho khách hàng.
                        </p>
                        <p className="text-xs text-slate-500 mt-1 text-center">
                          Bạn không nhận được tiền vì chuyến đã bị hủy.
                        </p>
                      </>
                    ) : (
                      <div className="border-t border-red-500/30 pt-2 flex justify-between font-semibold">
                        <span className="text-white">Khách nhận lại:</span>
                        <span className="text-secondary">+{((Number(ride.fare) > 1e12 ? (Number(ride.fare) / 1e18) : Number(ride.fare)) * 0.95).toFixed(6)} ETH</span>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* Can cancel */}
              {(rideStatus === 0 || rideStatus === 1) && (
                <button
                  onClick={() => cancelMutation.mutate()}
                  disabled={cancelMutation.isPending}
                  className="btn-danger w-full flex items-center justify-center gap-2"
                >
                  {cancelMutation.isPending ? <Loader2 className="w-5 h-5 animate-spin" /> : <XCircle className="w-5 h-5" />}
                  <span>Hủy chuyến</span>
                </button>
              )}

              {/* Can dispute */}
              {(rideStatus === 2 || rideStatus === 3) && (
                <button
                  onClick={() => setShowDisputeModal(true)}
                  className="btn-secondary w-full flex items-center justify-center gap-2"
                >
                  <AlertTriangle className="w-5 h-5" />
                  <span>Khiếu nại</span>
                </button>
              )}
            </div>
          )}

          {/* Timeline */}
          {history?.timeline && history.timeline.length > 0 && (
            <div className="card p-6 space-y-4">
              <h2 className="text-lg font-semibold text-white">Lịch sử chuyến đi</h2>
              <div className="space-y-4">
                {history.timeline.map((event: any, index: number) => (
                  <div key={index} className="flex gap-3">
                    <div className="flex flex-col items-center">
                      <div className={`w-3 h-3 rounded-full ${
                        event.type === 'completed' ? 'bg-secondary' :
                        event.type === 'dispute' ? 'bg-red-500' :
                        'bg-slate-600'
                      }`}></div>
                      {index < history.timeline.length - 1 && <div className="w-0.5 h-full bg-slate-700 mt-1"></div>}
                    </div>
                    <div className="pb-4">
                      <p className="text-sm text-white">{event.description}</p>
                      <p className="text-xs text-slate-500">{formatDate(event.timestamp)}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Dispute Modal */}
      {showDisputeModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="card p-6 w-full max-w-md">
            <h3 className="text-xl font-semibold text-white mb-4">Khiếu nại chuyến đi</h3>
            <textarea
              value={disputeReason}
              onChange={(e) => setDisputeReason(e.target.value)}
              placeholder="Mô tả lý do khiếu nại..."
              className="input-field h-32 resize-none mb-4"
            />
            <div className="flex gap-3">
              <button
                onClick={() => setShowDisputeModal(false)}
                className="btn-secondary flex-1"
              >
                Hủy
              </button>
              <button
                onClick={() => disputeMutation.mutate()}
                disabled={!disputeReason.trim() || disputeMutation.isPending}
                className="btn-primary flex-1 flex items-center justify-center gap-2"
              >
                {disputeMutation.isPending ? <Loader2 className="w-5 h-5 animate-spin" /> : <AlertTriangle className="w-5 h-5" />}
                <span>Gửi khiếu nại</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
