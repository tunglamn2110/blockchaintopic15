import { useState, useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useNavigate } from 'react-router-dom';
import { MapContainer, TileLayer, Marker, Popup } from 'react-leaflet';
import { useAppStore } from '@/stores/appStore';
import { ridesApi, vehiclesApi } from '@/services/api';
import { web3Service } from '@/services/web3';
import { 
  Car, MapPin, Clock, DollarSign, Navigation, Loader2, CheckCircle, 
  Crosshair, AlertTriangle, Wallet, TrendingUp, Award, Route, Zap
} from 'lucide-react';
import toast from 'react-hot-toast';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

delete (L.Icon.Default.prototype as any)._getIconUrl;
L.Icon.Default.mergeOptions({
  iconRetinaUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/images/marker-icon-2x.png',
  iconUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/images/marker-icon.png',
  shadowUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/images/marker-shadow.png',
});

const createPickupIcon = () => L.divIcon({
  className: 'custom-marker',
  html: `<div style="background-color: #10B981; width: 32px; height: 32px; border-radius: 50%; border: 3px solid white; display: flex; align-items: center; justify-content: center; box-shadow: 0 4px 20px rgba(16, 185, 129, 0.4);">
    <div style="width: 8px; height: 8px; background: white; border-radius: 50%;"></div>
  </div>`,
  iconSize: [32, 32],
  iconAnchor: [16, 32],
  popupAnchor: [0, -32],
});

const createDropoffIcon = () => L.divIcon({
  className: 'custom-marker',
  html: `<div style="background-color: #EF4444; width: 32px; height: 32px; border-radius: 50%; border: 3px solid white; display: flex; align-items: center; justify-content: center; box-shadow: 0 4px 20px rgba(239, 68, 68, 0.4);">
    <div style="width: 8px; height: 8px; background: white; border-radius: 50%;"></div>
  </div>`,
  iconSize: [32, 32],
  iconAnchor: [16, 32],
  popupAnchor: [0, -32],
});

const normalizeStatus = (status: any): number => {
  if (typeof status === 'number') return status;
  if (typeof status === 'string') {
    const statusMap: Record<string, number> = {
      'open': 0, 'Open': 0,
      'assigned': 1, 'Assigned': 1,
      'in_progress': 2, 'InProgress': 2,
      'completed': 3, 'Completed': 3,
      'disputed': 4, 'Disputed': 4,
      'cancelled': 5, 'Cancelled': 5,
    };
    return statusMap[status] ?? 0;
  }
  return 0;
};

const statusConfig: Record<number, { label: string; class: string; gradient: string }> = {
  0: { label: 'Đang mở', class: 'bg-amber-500/20 text-amber-400', gradient: 'from-amber-500 to-orange-500' },
  1: { label: 'Đã nhận', class: 'bg-blue-500/20 text-blue-400', gradient: 'from-blue-500 to-cyan-500' },
  2: { label: 'Đang chạy', class: 'bg-emerald-500/20 text-emerald-400', gradient: 'from-emerald-500 to-teal-500' },
  3: { label: 'Hoàn thành', class: 'bg-slate-500/20 text-slate-400', gradient: 'from-slate-500 to-slate-600' },
  4: { label: 'Tranh chấp', class: 'bg-red-500/20 text-red-400', gradient: 'from-red-500 to-rose-500' },
  5: { label: 'Đã hủy', class: 'bg-red-500/20 text-red-400', gradient: 'from-red-500 to-red-600' },
};

export default function DriverDashboardPage() {
  const navigate = useNavigate();
  const { wallet, userState } = useAppStore();
  const user = userState.user;
  const [mapCenter, setMapCenter] = useState<[number, number]>([10.762622, 106.660172]);
  const [selectedRide, setSelectedRide] = useState<number | null>(null);
  const [isGettingLocation, setIsGettingLocation] = useState(false);

  const { data: vehicleData } = useQuery({
    queryKey: ['vehicle', wallet.address],
    queryFn: () => vehiclesApi.getByDriver(wallet.address!),
    enabled: !!wallet.address && user?.role === 'driver',
  });

  const hasVehicle = vehicleData?.success && vehicleData?.data;
  const isVehicleVerified = vehicleData?.data?.is_verified === 1;
  const needsVerification = hasVehicle && !isVehicleVerified;

  const { data: openRidesResponse, isLoading: loadingOpen, refetch: refetchOpen } = useQuery({
    queryKey: ['rides', 'open'],
    queryFn: async () => {
      try {
        const response = await ridesApi.getOpen(50);
        if (response.success && response.data && response.data.length > 0) {
          return response;
        }
      } catch {}

      try {
        await fetch(`${import.meta.env.VITE_API_URL || 'http://localhost:3001'}/api/rides/sync-all`, {
          method: 'POST',
        });
      } catch {}

      try {
        const response = await ridesApi.getOpen(50);
        if (response.success && response.data && response.data.length > 0) {
          return response;
        }
      } catch {}

      const blockchainRides = await web3Service.getOpenRides();
      return {
        success: true,
        data: blockchainRides.map((ride) => ({
          ride_id: ride.rideId,
          passenger_address: ride.passenger,
          driver_address: ride.driver === '0x0000000000000000000000000000000000000000' ? undefined : ride.driver,
          pickup_location: ride.pickupLocation,
          dropoff_location: ride.dropoffLocation,
          pickup_lat: ride.pickupLat,
          pickup_lng: ride.pickupLng,
          dropoff_lat: ride.dropoffLat,
          dropoff_lng: ride.dropoffLng,
          scheduled_time: ride.scheduledTime ? new Date(ride.scheduledTime * 1000).toISOString() : undefined,
          seats_needed: ride.seatsNeeded,
          fare: ride.fare.toString(),
          status: Number(ride.status),
          created_at: ride.createdAt ? new Date(ride.createdAt * 1000).toISOString() : undefined,
          completed_at: ride.completedAt ? new Date(ride.completedAt * 1000).toISOString() : undefined,
          passenger_confirmed: ride.passengerConfirmed,
          driver_confirmed: ride.driverConfirmed,
          passenger_name: undefined,
          driver_name: undefined,
        })),
      };
    },
    refetchInterval: 5000,
  });

  const { data: myRidesResponse, refetch: refetchMy } = useQuery({
    queryKey: ['rides', 'driver', wallet.address],
    queryFn: () => ridesApi.getUserRides(wallet.address!),
    enabled: !!wallet.address,
    refetchInterval: 5000,
  });

  const openRides = openRidesResponse?.data || [];
  const myRides = myRidesResponse?.data || [];
  
  const myActiveRides = myRides.filter(r => {
    const status = normalizeStatus(r.status);
    return status === 1 || status === 2;
  });
  const completedRides = myRides.filter(r => normalizeStatus(r.status) === 3);
  
  const totalEarnings = completedRides.reduce((sum, r) => sum + Number(r.fare), 0);

  const getCurrentLocation = () => {
    if (!navigator.geolocation) {
      toast.error('Trình duyệt không hỗ trợ định vị');
      return;
    }

    setIsGettingLocation(true);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const { latitude, longitude } = position.coords;
        setMapCenter([latitude, longitude]);
        setIsGettingLocation(false);
        toast.success('Đã cập nhật vị trí');
      },
      (error) => {
        setIsGettingLocation(false);
        toast.error('Không thể lấy vị trí: ' + error.message);
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  useEffect(() => {
    if (selectedRide) {
      const ride = openRides.find(r => r.ride_id === selectedRide) || 
                   myRides.find(r => r.ride_id === selectedRide);
      if (ride && ride.pickup_lat && ride.pickup_lng) {
        setMapCenter([ride.pickup_lat, ride.pickup_lng]);
      }
    }
  }, [selectedRide, openRides, myRides]);

  useEffect(() => {
    const healDriverState = async () => {
      if (!wallet.isConnected || !wallet.address || !user || user.role !== 'driver') return;
      
      try {
        const contract = web3Service.getContract();
        if (!contract) return;

        const onChainUser = await contract.getUser(wallet.address);
        const exists = onChainUser && (Array.isArray(onChainUser) ? onChainUser[onChainUser.length - 1] : (onChainUser as any).exists);
        const isVerifiedOnChain = onChainUser && (Array.isArray(onChainUser) ? onChainUser[2] : (onChainUser as any).isVerified);
        
        if (!exists) {
          await web3Service.registerUser(user.name, 'driver');
          toast.success('Đã đồng bộ tài khoản tài xế lên blockchain!');
        }

        if (user.is_verified === 1 && !isVerifiedOnChain) {
          const vehicleResponse = await vehiclesApi.getByDriver(wallet.address);
          if (vehicleResponse.success && vehicleResponse.data) {
            const v = vehicleResponse.data;
            try {
              await contract.registerVehicle(v.plate_number, v.vehicle_type, v.license_image_hash || 'placeholder');
            } catch (vErr) {}
          }

          const response = await fetch(`${import.meta.env.VITE_API_URL || 'http://localhost:3001'}/api/auth/verify-driver`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ driverAddress: wallet.address, isVerified: true })
          });
          
          if (response.ok) {
            toast.success('Đã đồng bộ trạng thái xác minh tài xế!');
          }
        }
      } catch (err) {}
    };

    healDriverState();
  }, [wallet.isConnected, wallet.address, user]);

  const handleAcceptRide = async (rideId: number) => {
    if (!hasVehicle) {
      toast.error('Bạn cần đăng ký xe trước khi nhận chuyến');
      return;
    }
    if (!isVehicleVerified) {
      toast.error('Xe của bạn chưa được xác minh. Vui lòng chờ admin duyệt.');
      return;
    }

    if (!web3Service.isConnected()) {
      toast.error('Vui lòng kết nối MetaMask trước');
      return;
    }
    
    try {
      await web3Service.acceptRide(rideId);
      
      try {
        await ridesApi.accept(rideId);
      } catch {}
      
      toast.success('Nhận chuyến thành công!');
      refetchOpen();
      refetchMy();
      setSelectedRide(rideId);
      
    } catch (blockchainError: any) {
      const errorMsg = blockchainError.message || '';
      
      if (errorMsg.includes('user rejected') || errorMsg.includes('User denied')) {
        toast.error('Bạn đã hủy giao dịch MetaMask');
        return;
      }
      if (errorMsg.includes('not verified') || errorMsg.includes('chưa xác minh')) {
        toast.error('Tài khoản của bạn chưa được xác minh.');
        return;
      }
      if (errorMsg.includes('not open') || errorMsg.includes('không khả dụng')) {
        toast.error('Chuyến này không còn khả dụng.');
        return;
      }
      if (errorMsg.includes('already')) {
        toast.error('Bạn đã nhận chuyến này rồi.');
        return;
      }
      if (errorMsg.includes('not assigned')) {
        toast.error('Chuyến chưa được nhận.');
        return;
      }
      if (errorMsg.includes('Ride expired')) {
        toast.error('Chuyến đã hết hạn.');
        return;
      }
      
      toast.error(errorMsg || 'Không thể nhận chuyến. Thử lại sau.');
    }
  };

  const formatFare = (fare: number | string) => {
    const n = Number(fare);
    return `${n > 1e12 ? (n / 1e18) : n} ETH`;
  };

  const formatDate = (dateStr?: string) => {
    if (!dateStr) return '-';
    const date = new Date(dateStr);
    return date.toLocaleDateString('vi-VN', { 
      day: '2-digit', 
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit'
    });
  };

  const getStatusConfig = (status: any) => {
    const s = normalizeStatus(status);
    return statusConfig[s] || statusConfig[0];
  };

  const statsCards = [
    { 
      label: 'Chuyến khả dụng', 
      value: openRides.length, 
      icon: Car, 
      gradient: 'from-violet-500 to-purple-600',
      color: 'violet'
    },
    { 
      label: 'Đang chạy', 
      value: myActiveRides.length, 
      icon: Navigation, 
      gradient: 'from-emerald-500 to-teal-600',
      color: 'emerald'
    },
    { 
      label: 'Thu nhập', 
      value: `${(totalEarnings / 1e18).toFixed(4)} ETH`, 
      icon: DollarSign, 
      gradient: 'from-amber-500 to-orange-600',
      color: 'amber'
    },
    { 
      label: 'Hoàn thành', 
      value: completedRides.length, 
      icon: Award, 
      gradient: 'from-blue-500 to-cyan-600',
      color: 'blue'
    },
  ];

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-900 via-slate-800 to-slate-900">
      {/* Animated background */}
      <div className="fixed inset-0 overflow-hidden pointer-events-none">
        <div className="absolute top-0 -right-40 w-80 h-80 bg-emerald-500/10 rounded-full blur-3xl animate-pulse"></div>
        <div className="absolute bottom-0 -left-40 w-96 h-96 bg-violet-500/10 rounded-full blur-3xl animate-pulse" style={{ animationDelay: '1s' }}></div>
      </div>

      <div className="max-w-screen-xl mx-auto px-4 sm:px-6 py-6 space-y-6">
        {/* Welcome Header */}
        <div className="relative">
          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
            <div className="flex items-center gap-4">
              <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-600 flex items-center justify-center shadow-lg shadow-emerald-500/25">
                <Car className="w-7 h-7 text-white" />
              </div>
              <div>
                <h1 className="text-2xl font-bold text-white">
                  Dashboard Tài xế, {user?.name}!
                </h1>
                <div className="flex items-center gap-2 mt-1">
                  {user?.is_verified === 1 ? (
                    <span className="flex items-center gap-1 text-sm text-emerald-400">
                      <CheckCircle className="w-4 h-4" />
                      Đã xác minh
                    </span>
                  ) : (
                    <span className="flex items-center gap-1 text-sm text-amber-400">
                      <Clock className="w-4 h-4" />
                      Đang chờ xác minh
                    </span>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Alerts */}
        {!hasVehicle && (
          <div className="relative rounded-2xl bg-gradient-to-r from-amber-500/10 to-orange-500/10 backdrop-blur-sm border border-amber-500/30 p-5">
            <div className="flex flex-col md:flex-row md:items-center gap-4">
              <div className="w-12 h-12 rounded-xl bg-amber-500/20 flex items-center justify-center flex-shrink-0">
                <AlertTriangle className="w-6 h-6 text-amber-400" />
              </div>
              <div className="flex-1">
                <h3 className="font-semibold text-white mb-1">Bạn chưa đăng ký xe!</h3>
                <p className="text-sm text-slate-400">Để bắt đầu nhận chuyến, bạn cần đăng ký phương tiện.</p>
              </div>
              <button
                onClick={() => navigate('/register-vehicle')}
                className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-amber-500 to-orange-600 text-white font-medium shadow-lg shadow-amber-500/25 hover:shadow-amber-500/40 transition-all hover:scale-105"
              >
                Đăng ký xe ngay
              </button>
            </div>
          </div>
        )}

        {needsVerification && (
          <div className="relative rounded-2xl bg-gradient-to-r from-blue-500/10 to-cyan-500/10 backdrop-blur-sm border border-blue-500/30 p-5">
            <div className="flex items-center gap-4">
              <div className="w-12 h-12 rounded-xl bg-blue-500/20 flex items-center justify-center">
                <Clock className="w-6 h-6 text-blue-400" />
              </div>
              <div className="flex-1">
                <h3 className="font-semibold text-white mb-1">Đang chờ xác minh xe</h3>
                <p className="text-sm text-slate-400">Xe của bạn đang chờ admin xác minh. Bạn sẽ có thể nhận chuyến sau khi được duyệt.</p>
              </div>
            </div>
          </div>
        )}

        {/* Stats Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {statsCards.map((stat, index) => (
            <div 
              key={stat.label}
              className="group relative overflow-hidden rounded-2xl bg-slate-800/50 backdrop-blur-sm border border-slate-700/50 p-5 hover:border-slate-600/50 transition-all"
              style={{ animationDelay: `${index * 100}ms` }}
            >
              <div className={`absolute inset-0 bg-gradient-to-br ${stat.gradient} opacity-5 group-hover:opacity-10 transition-opacity`}></div>
              <div className="relative">
                <div className="flex items-start justify-between mb-3">
                  <div className={`w-11 h-11 rounded-xl bg-gradient-to-br ${stat.gradient} flex items-center justify-center shadow-lg`}>
                    <stat.icon className="w-5 h-5 text-white" />
                  </div>
                </div>
                <p className="text-2xl font-bold bg-gradient-to-r from-white to-slate-300 bg-clip-text text-transparent mb-1">
                  {stat.value}
                </p>
                <p className="text-sm text-slate-400">{stat.label}</p>
              </div>
            </div>
          ))}
        </div>

        {/* Map + Rides */}
        <div className="grid grid-cols-1 xl:grid-cols-5 gap-6">
          {/* Map */}
          <div className="xl:col-span-3 rounded-2xl bg-slate-800/50 backdrop-blur-sm border border-slate-700/50 overflow-hidden">
            <div className="p-4 border-b border-slate-700/50 bg-gradient-to-r from-slate-800/80 to-slate-800/40 flex items-center justify-between">
              <div className="flex items-center gap-4">
                <div className="flex items-center gap-2">
                  <div className="w-3 h-3 rounded-full bg-emerald-500 shadow-lg shadow-emerald-500/50"></div>
                  <span className="text-xs text-slate-400">Điểm đón</span>
                </div>
                <div className="flex items-center gap-2">
                  <div className="w-3 h-3 rounded-full bg-red-500 shadow-lg shadow-red-500/50"></div>
                  <span className="text-xs text-slate-400">Điểm đến</span>
                </div>
              </div>
              <button
                onClick={getCurrentLocation}
                disabled={isGettingLocation}
                className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-400 text-sm transition-colors"
              >
                {isGettingLocation ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Crosshair className="w-4 h-4" />
                )}
                Vị trí tôi
              </button>
            </div>
            <div className="h-[400px]">
              <MapContainer
                center={mapCenter}
                zoom={13}
                className="h-full w-full"
                scrollWheelZoom={true}
              >
                <TileLayer
                  attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
                  url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
                />
                {openRides.map((ride) => (
                  ride.pickup_lat && ride.pickup_lng && (
                    <Marker
                      key={`pickup-${ride.ride_id}`}
                      position={[ride.pickup_lat, ride.pickup_lng]}
                      icon={createPickupIcon()}
                      eventHandlers={{
                        click: () => setSelectedRide(ride.ride_id),
                      }}
                    >
                      <Popup>
                        <div className="text-sm p-1">
                          <p className="font-bold">#{ride.ride_id}</p>
                          <p className="text-slate-600">{ride.pickup_location}</p>
                          <p className="font-semibold text-emerald-600">{formatFare(ride.fare)}</p>
                        </div>
                      </Popup>
                    </Marker>
                  )
                ))}
                {openRides.map((ride) => (
                  ride.dropoff_lat && ride.dropoff_lng && (
                    <Marker
                      key={`dropoff-${ride.ride_id}`}
                      position={[ride.dropoff_lat, ride.dropoff_lng]}
                      icon={createDropoffIcon()}
                      eventHandlers={{
                        click: () => setSelectedRide(ride.ride_id),
                      }}
                    >
                      <Popup>
                        <div className="text-sm p-1">
                          <p className="font-bold">#{ride.ride_id} - Điểm đến</p>
                          <p className="text-slate-600">{ride.dropoff_location}</p>
                        </div>
                      </Popup>
                    </Marker>
                  )
                ))}
              </MapContainer>
            </div>
          </div>

          {/* Rides List */}
          <div className="xl:col-span-2 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold text-white flex items-center gap-2">
                <Zap className="w-5 h-5 text-amber-400" />
                Chuyến khả dụng
                <span className="px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-400 text-xs">
                  {openRides.length}
                </span>
              </h2>
              <button 
                onClick={() => refetchOpen()}
                className="text-sm text-emerald-400 hover:text-emerald-300 transition-colors"
              >
                Làm mới
              </button>
            </div>

            {loadingOpen ? (
              <div className="flex items-center justify-center h-64 rounded-2xl bg-slate-800/50 backdrop-blur-sm border border-slate-700/50">
                <Loader2 className="w-8 h-8 animate-spin text-emerald-500" />
              </div>
            ) : openRides.length === 0 ? (
              <div className="flex flex-col items-center justify-center h-64 rounded-2xl bg-slate-800/50 backdrop-blur-sm border border-slate-700/50">
                <Car className="w-12 h-12 text-slate-600 mb-3" />
                <p className="text-slate-400 text-center">Không có chuyến nào khả dụng</p>
              </div>
            ) : (
              <div className="space-y-3 max-h-[500px] overflow-y-auto pr-1">
                {openRides.map((ride) => {
                  const status = getStatusConfig(ride.status);
                  return (
                    <div 
                      key={ride.ride_id} 
                      className={`group rounded-xl bg-slate-800/50 backdrop-blur-sm border transition-all cursor-pointer hover:scale-[1.02] ${
                        selectedRide === ride.ride_id 
                          ? 'border-emerald-500/50 shadow-lg shadow-emerald-500/10' 
                          : 'border-slate-700/50 hover:border-emerald-500/30'
                      }`}
                      onClick={() => setSelectedRide(ride.ride_id)}
                    >
                      <div className="p-4">
                        <div className="flex items-start justify-between mb-3">
                          <div className="flex items-center gap-2">
                            <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${status.class}`}>
                              {status.label}
                            </span>
                            <span className="text-xs text-slate-500 font-mono">#{ride.ride_id}</span>
                          </div>
                          <p className="text-lg font-bold bg-gradient-to-r from-amber-400 to-orange-400 bg-clip-text text-transparent">
                            {formatFare(ride.fare)}
                          </p>
                        </div>
                        
                        <div className="space-y-2 mb-3">
                          <div className="flex items-start gap-2">
                            <div className="w-2 h-2 rounded-full bg-emerald-500 mt-2 flex-shrink-0"></div>
                            <p className="text-sm text-slate-300">{ride.pickup_location}</p>
                          </div>
                          <div className="flex items-start gap-2">
                            <div className="w-2 h-2 rounded-full bg-red-500 mt-2 flex-shrink-0"></div>
                            <p className="text-sm text-slate-300">{ride.dropoff_location}</p>
                          </div>
                        </div>

                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-3 text-xs text-slate-400">
                            <span className="flex items-center gap-1">
                              <Clock className="w-3 h-3" />
                              {formatDate(ride.created_at)}
                            </span>
                            <span className="flex items-center gap-1">
                              <Route className="w-3 h-3" />
                              {ride.seats_needed} ghế
                            </span>
                          </div>
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              handleAcceptRide(ride.ride_id);
                            }}
                            className="px-4 py-2 rounded-lg bg-gradient-to-r from-emerald-500 to-teal-600 text-white text-sm font-medium shadow-lg shadow-emerald-500/25 hover:shadow-emerald-500/40 transition-all hover:scale-105"
                          >
                            Nhận chuyến
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* My Active Rides */}
        {myActiveRides.length > 0 && (
          <section>
            <h2 className="text-lg font-semibold text-white mb-4 flex items-center gap-2">
              <Navigation className="w-5 h-5 text-emerald-400" />
              Chuyến của bạn
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {myActiveRides.map((ride) => {
                const status = getStatusConfig(ride.status);
                return (
                  <Link 
                    key={ride.ride_id} 
                    to={`/ride/${ride.ride_id}`} 
                    className="group rounded-xl bg-gradient-to-r from-slate-800/50 to-slate-800/30 backdrop-blur-sm border border-slate-700/50 p-5 hover:border-emerald-500/50 transition-all"
                  >
                    <div className="flex items-start justify-between mb-3">
                      <div className="flex items-center gap-2">
                        <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${status.class}`}>
                          {status.label}
                        </span>
                        <span className="text-xs text-slate-500 font-mono">#{ride.ride_id}</span>
                      </div>
                      <p className="text-lg font-bold text-emerald-400">{formatFare(ride.fare)}</p>
                    </div>
                    
                    <div className="space-y-2 mb-3">
                      <div className="flex items-start gap-2">
                        <div className="w-2 h-2 rounded-full bg-emerald-500 mt-2 flex-shrink-0"></div>
                        <p className="text-sm text-slate-300">{ride.pickup_location}</p>
                      </div>
                      <div className="flex items-start gap-2">
                        <div className="w-2 h-2 rounded-full bg-red-500 mt-2 flex-shrink-0"></div>
                        <p className="text-sm text-slate-300">{ride.dropoff_location}</p>
                      </div>
                    </div>

                    {ride.passenger_name && (
                      <p className="text-sm text-slate-400">Hành khách: {ride.passenger_name}</p>
                    )}
                  </Link>
                );
              })}
            </div>
          </section>
        )}

        {/* Recent Completed Rides */}
        {completedRides.length > 0 && (
          <section>
            <h2 className="text-lg font-semibold text-white mb-4 flex items-center gap-2">
              <Award className="w-5 h-5 text-blue-400" />
              Chuyến đã hoàn thành
            </h2>
            <div className="rounded-2xl bg-slate-800/50 backdrop-blur-sm border border-slate-700/50 overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead className="bg-slate-800/80">
                    <tr>
                      <th className="px-4 py-3 text-left text-xs font-medium text-slate-400 uppercase tracking-wider">Mã</th>
                      <th className="px-4 py-3 text-left text-xs font-medium text-slate-400 uppercase tracking-wider">Hành khách</th>
                      <th className="px-4 py-3 text-left text-xs font-medium text-slate-400 uppercase tracking-wider">Lộ trình</th>
                      <th className="px-4 py-3 text-left text-xs font-medium text-slate-400 uppercase tracking-wider">Thời gian</th>
                      <th className="px-4 py-3 text-right text-xs font-medium text-slate-400 uppercase tracking-wider">Thu nhập</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-700/50">
                    {completedRides.slice(0, 5).map((ride) => (
                      <tr key={ride.ride_id} className="hover:bg-slate-700/30 transition-colors">
                        <td className="px-4 py-4">
                          <Link to={`/ride/${ride.ride_id}`} className="text-emerald-400 hover:text-emerald-300 font-mono text-sm">
                            #{ride.ride_id}
                          </Link>
                        </td>
                        <td className="px-4 py-4 text-sm text-slate-300">
                          {ride.passenger_name || 'Unknown'}
                        </td>
                        <td className="px-4 py-4">
                          <div className="text-sm max-w-[200px]">
                            <p className="text-slate-300 truncate">{ride.pickup_location}</p>
                            <p className="text-slate-500 truncate">→ {ride.dropoff_location}</p>
                          </div>
                        </td>
                        <td className="px-4 py-4 text-sm text-slate-400">
                          {formatDate(ride.completed_at)}
                        </td>
                        <td className="px-4 py-4 text-right font-bold text-emerald-400">
                          +{formatFare(ride.fare)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
