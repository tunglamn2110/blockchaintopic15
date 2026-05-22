import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { useAppStore } from '@/stores/appStore';
import { authApi, ridesApi, ratingsApi, vehiclesApi } from '@/services/api';
import { web3Service } from '@/services/web3';
import toast from 'react-hot-toast';
import {
  User,
  Car,
  Star,
  MapPin,
  Calendar,
  Shield,
  Mail,
  Award,
  TrendingUp,
  CheckCircle,
  Clock,
  AlertTriangle,
  Wallet,
} from 'lucide-react';

export default function DriverProfilePage() {
  const { wallet, userState } = useAppStore();
  const user = userState.user;

  // Fetch driver stats
  const { data: statsData } = useQuery({
    queryKey: ['stats', wallet.address],
    queryFn: () => authApi.getStats(wallet.address!),
    enabled: !!wallet.address,
  });

  // Fetch driver ratings
  const { data: ratingsData } = useQuery({
    queryKey: ['ratings', wallet.address],
    queryFn: () => ratingsApi.getUserRatings(wallet.address!),
    enabled: !!wallet.address,
  });

  // Fetch driver vehicle
  const { data: vehicleData } = useQuery({
    queryKey: ['vehicle', wallet.address],
    queryFn: () => vehiclesApi.getByDriver(wallet.address!),
    enabled: !!wallet.address,
  });

  // Fetch driver rides
  const { data: ridesData } = useQuery({
    queryKey: ['rides', wallet.address],
    queryFn: () => ridesApi.getUserRides(wallet.address!),
    enabled: !!wallet.address,
  });

  const stats = statsData?.data?.stats;
  const ratings = ratingsData?.data?.ratings || [];
  const vehicle = vehicleData?.data;
  const rides = ridesData?.data || [];

  // Calculate stats from rides data
  const completedRides = rides.filter((r: any) =>
    String(r.status).toLowerCase() === 'completed' || r.status === 3
  );
  const totalEarnings = completedRides.reduce((sum: number, r: any) => {
    const fare = Number(r.fare);
    return sum + (fare > 1e12 ? fare * 0.98 / 1e18 : fare * 0.98);
  }, 0);

  // Get rating from stats or user
  const averageRating = stats?.averageRating || user?.rating || 0;
  const totalRatings = stats?.totalRatings || user?.total_ratings || 0;

  const formatDate = (dateStr?: string) => {
    if (!dateStr) return '-';
    const date = new Date(dateStr);
    return date.toLocaleDateString('vi-VN', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    });
  };

  const formatAddress = (address?: string | null) => {
    if (!address) return '-';
    return `${address.slice(0, 6)}...${address.slice(-4)}`;
  };

  return (
    <div className="space-y-6">
      {/* Alert: Link wallet if not connected */}
      {!wallet.address && user && (
        <div className="bg-accent/10 border border-accent/30 rounded-xl p-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <AlertTriangle className="w-6 h-6 text-accent" />
            <div>
              <p className="text-white font-medium">Ví chưa được kết nối</p>
              <p className="text-sm text-slate-400">Kết nối ví để sử dụng đầy đủ tính năng (đánh giá, thanh toán blockchain)</p>
            </div>
          </div>
          <button
            onClick={async () => {
              try {
                const address = await web3Service.connect();
                if (address) {
                  const balance = await web3Service.getBalance(address);
                  const chainId = await web3Service.getChainId();
                  useAppStore.getState().setWallet({ address, isConnected: true, balance, chainId });
                  localStorage.setItem('ridechain-wallet', address);
                  toast.success('Đã kết nối ví!');
                }
              } catch (e: any) {
                toast.error(e.message || 'Kết nối ví thất bại');
              }
            }}
            className="btn-primary"
          >
            Kết nối ví
          </button>
        </div>
      )}

      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center gap-6">
        <div className="w-24 h-24 bg-gradient-to-br from-primary to-secondary rounded-full flex items-center justify-center text-3xl font-bold text-white">
          {user?.name?.charAt(0).toUpperCase() || 'D'}
        </div>
        <div className="flex-1">
          <div className="flex items-center gap-3 mb-2">
            <h1 className="text-3xl font-bold text-white">{user?.name || 'Tài xế'}</h1>
            {user?.is_verified === 1 && (
              <span className="badge badge-success flex items-center gap-1">
                <CheckCircle className="w-3 h-3" />
                Đã xác minh
              </span>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-4 text-slate-400">
            <span className="flex items-center gap-2">
              <Wallet className="w-4 h-4" />
              {formatAddress(wallet.address)}
            </span>
            <span className="flex items-center gap-2">
              <Mail className="w-4 h-4" />
              {user?.email || '-'}
            </span>
            <span className="flex items-center gap-2">
              <Calendar className="w-4 h-4" />
              Tham gia: {formatDate(user?.created_at)}
            </span>
          </div>
        </div>
        <Link to="/driver" className="btn-primary self-start">
          Dashboard Tài xế
        </Link>
      </div>

      {/* Stats Cards */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <div className="card p-6">
          <div className="flex items-center gap-4">
            <div className="w-12 h-12 bg-primary/20 rounded-xl flex items-center justify-center">
              <Car className="w-6 h-6 text-primary" />
            </div>
            <div>
              <p className="text-2xl font-bold text-white">{completedRides.length}</p>
              <p className="text-sm text-slate-400">Chuyến hoàn thành</p>
            </div>
          </div>
        </div>

        <div className="card p-6">
          <div className="flex items-center gap-4">
            <div className="w-12 h-12 bg-accent/20 rounded-xl flex items-center justify-center">
              <Star className="w-6 h-6 text-accent" />
            </div>
            <div>
              <p className="text-2xl font-bold text-white">
                {averageRating > 0 ? averageRating.toFixed(1) : '0.0'}
              </p>
              <p className="text-sm text-slate-400">
                ({totalRatings} đánh giá)
              </p>
            </div>
          </div>
        </div>

        <div className="card p-6">
          <div className="flex items-center gap-4">
            <div className="w-12 h-12 bg-secondary/20 rounded-xl flex items-center justify-center">
              <TrendingUp className="w-6 h-6 text-secondary" />
            </div>
            <div>
              <p className="text-2xl font-bold text-white">{totalEarnings.toFixed(4)} ETH</p>
              <p className="text-sm text-slate-400">Tổng thu nhập</p>
            </div>
          </div>
        </div>

        <div className="card p-6">
          <div className="flex items-center gap-4">
            <div className="w-12 h-12 bg-green-500/20 rounded-xl flex items-center justify-center">
              <Award className="w-6 h-6 text-green-500" />
            </div>
            <div>
              <p className="text-2xl font-bold text-white">
                {user?.is_verified === 1 ? 'Đạt' : 'Chưa'}
              </p>
              <p className="text-sm text-slate-400">Xác minh</p>
            </div>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Vehicle Info */}
        <div className="card p-6">
          <div className="flex items-center gap-3 mb-4">
            <Car className="w-6 h-6 text-primary" />
            <h2 className="text-xl font-semibold text-white">Thông tin phương tiện</h2>
          </div>

          {vehicle ? (
            <div className="space-y-4">
              <div className="flex items-center justify-between p-3 bg-surface-light rounded-lg">
                <div>
                  <p className="text-sm text-slate-400">Biển số</p>
                  <p className="text-lg font-semibold text-white">{vehicle.plate_number}</p>
                </div>
                <span className={`badge ${vehicle.is_verified === 1 ? 'badge-success' : 'badge-warning'}`}>
                  {vehicle.is_verified === 1 ? 'Đã duyệt' : 'Chờ duyệt'}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div className="p-3 bg-surface-light rounded-lg">
                  <p className="text-sm text-slate-400">Loại xe</p>
                  <p className="text-white font-medium">{vehicle.vehicle_type}</p>
                </div>
                <div className="p-3 bg-surface-light rounded-lg">
                  <p className="text-sm text-slate-400">Ngày đăng ký</p>
                  <p className="text-white font-medium">{formatDate(vehicle.created_at)}</p>
                </div>
              </div>

              {vehicle.license_image_hash && (
                <div className="p-3 bg-surface-light rounded-lg">
                  <p className="text-sm text-slate-400 mb-1">Giấy phép</p>
                  <p className="text-xs text-slate-500 font-mono break-all">
                    {vehicle.license_image_hash}
                  </p>
                </div>
              )}
            </div>
          ) : (
            <div className="text-center py-8">
              <AlertTriangle className="w-12 h-12 mx-auto mb-3 text-accent" />
              <p className="text-slate-400 mb-4">Bạn chưa đăng ký phương tiện</p>
              <Link to="/register-vehicle" className="btn-primary">
                Đăng ký xe ngay
              </Link>
            </div>
          )}
        </div>

        {/* Recent Ratings */}
        <div className="card p-6">
          <div className="flex items-center gap-3 mb-4">
            <Star className="w-6 h-6 text-accent" />
            <h2 className="text-xl font-semibold text-white">Đánh giá gần đây</h2>
          </div>

          {ratings.length > 0 ? (
            <div className="space-y-3 max-h-[300px] overflow-y-auto">
              {ratings.slice(0, 5).map((rating: any, index: number) => (
                <div key={index} className="p-3 bg-surface-light rounded-lg">
                  <div className="flex items-center justify-between mb-2">
                    <div className="flex items-center gap-2">
                      <User className="w-4 h-4 text-slate-400" />
                      <span className="text-sm text-slate-300">
                        {rating.from_name || formatAddress(rating.from_address)}
                      </span>
                    </div>
                    <div className="flex items-center gap-1">
                      {[...Array(5)].map((_, i) => (
                        <Star
                          key={i}
                          className={`w-4 h-4 ${i < rating.score ? 'text-yellow-500 fill-yellow-500' : 'text-slate-600'}`}
                        />
                      ))}
                    </div>
                  </div>
                  {rating.comment && (
                    <p className="text-sm text-slate-400">{rating.comment}</p>
                  )}
                  <p className="text-xs text-slate-500 mt-1">
                    {formatDate(rating.created_at)}
                  </p>
                </div>
              ))}
            </div>
          ) : (
            <div className="text-center py-8">
              <Star className="w-12 h-12 mx-auto mb-3 text-slate-600" />
              <p className="text-slate-400">Chưa có đánh giá nào</p>
            </div>
          )}
        </div>
      </div>

      {/* Recent Rides */}
      <div className="card p-6">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-3">
            <MapPin className="w-6 h-6 text-primary" />
            <h2 className="text-xl font-semibold text-white">Chuyến đi gần đây</h2>
          </div>
          <Link to="/driver" className="text-sm text-primary hover:text-primary-400">
            Xem tất cả →
          </Link>
        </div>

        {completedRides.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead className="bg-surface-light/50">
                <tr>
                  <th className="px-4 py-3 text-left text-sm font-medium text-slate-300">Mã chuyến</th>
                  <th className="px-4 py-3 text-left text-sm font-medium text-slate-300">Hành khách</th>
                  <th className="px-4 py-3 text-left text-sm font-medium text-slate-300">Điểm đi - Điểm đến</th>
                  <th className="px-4 py-3 text-left text-sm font-medium text-slate-300">Ngày</th>
                  <th className="px-4 py-3 text-right text-sm font-medium text-slate-300">Thu nhập</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-700">
                {completedRides.slice(0, 5).map((ride: any) => {
                  const fare = Number(ride.fare);
                  const earnings = fare > 1e12 ? fare * 0.98 / 1e18 : fare * 0.98;
                  return (
                    <tr key={ride.ride_id} className="hover:bg-surface-light/30 transition-colors">
                      <td className="px-4 py-4">
                        <Link to={`/ride/${ride.ride_id}`} className="text-primary hover:text-primary-400 font-mono text-sm">
                          #{ride.ride_id}
                        </Link>
                      </td>
                      <td className="px-4 py-4 text-sm text-slate-300">
                        {ride.passenger_name || formatAddress(ride.passenger_address)}
                      </td>
                      <td className="px-4 py-4">
                        <div className="text-sm">
                          <p className="text-slate-300 truncate max-w-[200px]">{ride.pickup_location}</p>
                          <p className="text-slate-500 truncate max-w-[200px]">→ {ride.dropoff_location}</p>
                        </div>
                      </td>
                      <td className="px-4 py-4 text-sm text-slate-400">
                        {formatDate(ride.completed_at)}
                      </td>
                      <td className="px-4 py-4 text-right font-medium text-secondary">
                        +{earnings.toFixed(6)} ETH
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="text-center py-8">
            <Car className="w-12 h-12 mx-auto mb-3 text-slate-600" />
            <p className="text-slate-400">Chưa có chuyến đi nào</p>
          </div>
        )}
      </div>

      {/* Verification Status */}
      {user?.is_verified !== 1 && (
        <div className="card p-6 bg-accent/5 border border-accent/20">
          <div className="flex items-start gap-4">
            <div className="w-12 h-12 bg-accent/20 rounded-xl flex items-center justify-center flex-shrink-0">
              <Shield className="w-6 h-6 text-accent" />
            </div>
            <div className="flex-1">
              <h3 className="text-lg font-semibold text-white mb-1">Tài khoản chưa được xác minh</h3>
              <p className="text-slate-400 text-sm mb-3">
                Để có thể nhận chuyến và tăng độ tin cậy với khách hàng, bạn cần được xác minh tài khoản.
              </p>
              <div className="flex items-center gap-2 text-sm text-slate-400">
                <Clock className="w-4 h-4" />
                <span>Đang chờ quản trị viên xác minh</span>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
