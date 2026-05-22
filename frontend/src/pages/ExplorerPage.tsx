import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { explorerApi } from '@/services/api';
import { Search, FileText, Hash, Clock, DollarSign, User, CheckCircle, Loader2 } from 'lucide-react';
import toast from 'react-hot-toast';
import { RideHistory } from '@/types';

type SearchType = 'ride' | 'address' | 'tx';

export default function ExplorerPage() {
  const [searchType, setSearchType] = useState<SearchType>('ride');
  const [searchQuery, setSearchQuery] = useState('');

  const { data: activityResponse, isLoading: loadingActivity } = useQuery({
    queryKey: ['activity'],
    queryFn: () => explorerApi.getActivity(20),
  });

  const { data: statsResponse } = useQuery({
    queryKey: ['stats'],
    queryFn: () => explorerApi.getStats(),
  });

  const { data: historyResponse, isLoading: loadingHistory, refetch } = useQuery({
    queryKey: ['history', searchType, searchQuery],
    queryFn: () => {
      if (searchType === 'ride') {
        return explorerApi.getRideHistory(Number(searchQuery));
      } else {
        return explorerApi.getAddressHistory(searchQuery);
      }
    },
    enabled: !!searchQuery && (searchType === 'ride' || searchType === 'address'),
  });

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    if (!searchQuery.trim()) {
      toast.error('Vui lòng nhập từ khóa tìm kiếm');
      return;
    }
    refetch();
  };

  const activity = activityResponse?.data;
  const stats = statsResponse?.data;

  const formatDate = (dateStr?: string) => {
    if (!dateStr) return '-';
    return new Date(dateStr).toLocaleString('vi-VN');
  };

  const formatAddress = (address: string) => {
    if (!address) return '-';
    return `${address.slice(0, 6)}...${address.slice(-4)}`;
  };

  const formatFare = (fare: number | string) => {
    const n = Number(fare);
    return `${n > 1e12 ? (n / 1e18) : n} ETH`;
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold text-white mb-2">Tra cứu minh bạch</h1>
          <p className="text-slate-400">
            Xem lịch sử giao dịch và thông tin chuyến đi trên blockchain
          </p>
        </div>
      </div>

      {/* Search */}
      <div className="card p-6">
        <form onSubmit={handleSearch} className="flex flex-col md:flex-row gap-4">
          {/* Search Type Tabs */}
          <div className="flex rounded-lg bg-surface-light overflow-hidden">
            {[
              { id: 'ride', label: 'Mã chuyến', icon: Hash },
              { id: 'address', label: 'Địa chỉ', icon: User },
            ].map((type) => (
              <button
                key={type.id}
                type="button"
                onClick={() => setSearchType(type.id as SearchType)}
                className={`flex items-center gap-2 px-4 py-2 text-sm transition-colors ${
                  searchType === type.id
                    ? 'bg-primary text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <type.icon className="w-4 h-4" />
                <span>{type.label}</span>
              </button>
            ))}
          </div>

          {/* Search Input */}
          <div className="flex-1 flex gap-2">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-400" />
              <input
                type={searchType === 'ride' ? 'number' : 'text'}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={
                  searchType === 'ride'
                    ? 'Nhập mã chuyến (VD: 1)'
                    : 'Nhập địa chỉ ví (0x...)'
                }
                className="input-field pl-10"
              />
            </div>
            <button type="submit" className="btn-primary px-6">
              Tìm kiếm
            </button>
          </div>
        </form>
      </div>

      {/* Search Results */}
      {searchQuery && (
        <div>
          {loadingHistory ? (
            <div className="card p-8 flex items-center justify-center">
              <Loader2 className="w-8 h-8 animate-spin text-primary" />
            </div>
          ) : historyResponse?.success && historyResponse.data ? (
            searchType === 'ride' ? (
              <RideHistoryView 
                history={historyResponse.data as RideHistory} 
                formatDate={formatDate} 
                formatAddress={formatAddress} 
                formatFare={formatFare} 
              />
            ) : (
              <AddressHistoryView 
                data={historyResponse.data} 
                formatDate={formatDate} 
                formatAddress={formatAddress} 
                formatFare={formatFare} 
              />
            )
          ) : (
            <div className="card p-8 text-center">
              <FileText className="w-12 h-12 mx-auto mb-4 text-slate-600" />
              <p className="text-slate-400">Không tìm thấy kết quả</p>
            </div>
          )}
        </div>
      )}

      {/* Platform Stats */}
      {stats && (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <div className="card p-4 text-center">
            <DollarSign className="w-6 h-6 mx-auto mb-2 text-accent" />
            <p className="text-2xl font-bold text-white">
              {((stats.rides?.total_volume || 0) / 1e18).toFixed(2)}
            </p>
            <p className="text-sm text-slate-400">ETH Volume</p>
          </div>
          <div className="card p-4 text-center">
            <User className="w-6 h-6 mx-auto mb-2 text-primary" />
            <p className="text-2xl font-bold text-white">{stats.users?.total_users || 0}</p>
            <p className="text-sm text-slate-400">Người dùng</p>
          </div>
          <div className="card p-4 text-center">
            <Hash className="w-6 h-6 mx-auto mb-2 text-secondary" />
            <p className="text-2xl font-bold text-white">{stats.rides?.total_rides || 0}</p>
            <p className="text-sm text-slate-400">Tổng chuyến</p>
          </div>
          <div className="card p-4 text-center">
            <CheckCircle className="w-6 h-6 mx-auto mb-2 text-green-500" />
            <p className="text-2xl font-bold text-white">{stats.rides?.completed_rides || 0}</p>
            <p className="text-sm text-slate-400">Hoàn thành</p>
          </div>
        </div>
      )}

      {/* Recent Activity */}
      <div>
        <h2 className="text-xl font-semibold text-white mb-4">Hoạt động gần đây</h2>
        
        {loadingActivity ? (
          <div className="card p-8 flex items-center justify-center">
            <Loader2 className="w-8 h-8 animate-spin text-primary" />
          </div>
        ) : activity?.rides?.length > 0 ? (
          <div className="card overflow-hidden">
            <table className="w-full">
              <thead className="bg-surface-light/50">
                <tr>
                  <th className="px-4 py-3 text-left text-sm font-medium text-slate-300">Mã chuyến</th>
                  <th className="px-4 py-3 text-left text-sm font-medium text-slate-300">Tuyến đường</th>
                  <th className="px-4 py-3 text-left text-sm font-medium text-slate-300">Thời gian</th>
                  <th className="px-4 py-3 text-left text-sm font-medium text-slate-300">Trạng thái</th>
                  <th className="px-4 py-3 text-right text-sm font-medium text-slate-300">Giá</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-700">
                {activity.rides.slice(0, 10).map((ride: any) => (
                  <tr key={ride.ride_id} className="hover:bg-surface-light/30 transition-colors">
                    <td className="px-4 py-4">
                      <span className="font-mono text-primary">#{ride.ride_id}</span>
                    </td>
                    <td className="px-4 py-4">
                      <div className="text-sm">
                        <p className="text-slate-300 truncate max-w-[200px]">{ride.pickup_location}</p>
                        <p className="text-slate-500 truncate max-w-[200px]">→ {ride.dropoff_location}</p>
                      </div>
                    </td>
                    <td className="px-4 py-4 text-sm text-slate-400">
                      {formatDate(ride.created_at)}
                    </td>
                    <td className="px-4 py-4">
                      <span className={`badge ${
                        ride.status === 'completed' ? 'badge-success' :
                        ride.status === 'disputed' ? 'badge-error' :
                        ride.status === 'cancelled' ? 'badge-error' :
                        ride.status === 'in_progress' ? 'badge-info' :
                        'badge-warning'
                      }`}>
                        {ride.status}
                      </span>
                    </td>
                    <td className="px-4 py-4 text-right font-medium text-white">
                      {formatFare(ride.fare)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="card p-8 text-center">
            <Clock className="w-12 h-12 mx-auto mb-4 text-slate-600" />
            <p className="text-slate-400">Chưa có hoạt động nào</p>
          </div>
        )}
      </div>

      {/* How It Works */}
      <div className="card p-6">
        <h2 className="text-xl font-semibold text-white mb-4">Cách hoạt động</h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <div className="flex gap-4">
            <div className="w-10 h-10 bg-primary/20 rounded-full flex items-center justify-center flex-shrink-0">
              <span className="text-primary font-bold">1</span>
            </div>
            <div>
              <h3 className="font-semibold text-white mb-1">Tra cứu</h3>
              <p className="text-sm text-slate-400">
                Nhập mã chuyến hoặc địa chỉ ví để xem lịch sử giao dịch
              </p>
            </div>
          </div>
          <div className="flex gap-4">
            <div className="w-10 h-10 bg-secondary/20 rounded-full flex items-center justify-center flex-shrink-0">
              <span className="text-secondary font-bold">2</span>
            </div>
            <div>
              <h3 className="font-semibold text-white mb-1">Xác minh</h3>
              <p className="text-sm text-slate-400">
                Kiểm tra tính minh bạch của mỗi giao dịch trên blockchain
              </p>
            </div>
          </div>
          <div className="flex gap-4">
            <div className="w-10 h-10 bg-accent/20 rounded-full flex items-center justify-center flex-shrink-0">
              <span className="text-accent font-bold">3</span>
            </div>
            <div>
              <h3 className="font-semibold text-white mb-1">Tin cậy</h3>
              <p className="text-sm text-slate-400">
                Mọi thông tin được ghi nhận vĩnh viễn, không thể thay đổi
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function RideHistoryView({ 
  history, 
  formatDate, 
  formatAddress, 
  formatFare 
}: { 
  history: RideHistory; 
  formatDate: (date?: string) => string; 
  formatAddress: (address: string) => string;
  formatFare: (fare: number | string) => string;
}) {
  const { ride, timeline, transactions, ratings } = history;

  return (
    <div className="space-y-6">
      {/* Ride Info */}
      <div className="card p-6">
        <h2 className="text-lg font-semibold text-white mb-4 flex items-center gap-2">
          <Hash className="w-5 h-5 text-primary" />
          Thông tin chuyến #{ride.ride_id}
        </h2>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <div>
            <p className="text-xs text-slate-400 uppercase mb-1">Hành khách</p>
            <p className="text-white">{ride.passenger_name || formatAddress(ride.passenger_address)}</p>
          </div>
          <div>
            <p className="text-xs text-slate-400 uppercase mb-1">Tài xế</p>
            <p className="text-white">{ride.driver_name || formatAddress(ride.driver_address || '')}</p>
          </div>
          <div>
            <p className="text-xs text-slate-400 uppercase mb-1">Trạng thái</p>
            <span className={`badge ${
              ride.status === 3 ? 'badge-success' :
              ride.status === 4 ? 'badge-error' :
              'badge-warning'
            }`}>
              {ride.status}
            </span>
          </div>
          <div>
            <p className="text-xs text-slate-400 uppercase mb-1">Giá</p>
            <p className="text-xl font-bold text-accent">{formatFare(ride.fare)}</p>
          </div>
        </div>
        <div className="mt-4 pt-4 border-t border-slate-700">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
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

      {/* Timeline */}
      {timeline.length > 0 && (
        <div className="card p-6">
          <h3 className="text-lg font-semibold text-white mb-4 flex items-center gap-2">
            <Clock className="w-5 h-5 text-secondary" />
            Timeline
          </h3>
          <div className="space-y-4">
            {timeline.map((event, index) => (
              <div key={index} className="flex gap-4">
                <div className="flex flex-col items-center">
                  <div className={`w-3 h-3 rounded-full ${
                    event.type === 'completed' ? 'bg-secondary' :
                    event.type === 'dispute' ? 'bg-red-500' :
                    event.type === 'rating' ? 'bg-yellow-500' :
                    'bg-slate-600'
                  }`}></div>
                  {index < timeline.length - 1 && <div className="w-0.5 h-full bg-slate-700 mt-1"></div>}
                </div>
                <div className="pb-4">
                  <p className="font-medium text-white">{event.description}</p>
                  <p className="text-xs text-slate-500">{formatDate(event.timestamp)}</p>
                  {event.details && (
                    <div className="mt-2 p-2 bg-surface-light rounded text-xs">
                      {Object.entries(event.details).map(([key, value]) => (
                        <div key={key} className="flex gap-2">
                          <span className="text-slate-400">{key}:</span>
                          <span className="text-slate-300">
                            {typeof value === 'object' ? JSON.stringify(value) : String(value)}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Transactions */}
      {transactions.length > 0 && (
        <div className="card overflow-hidden">
          <div className="p-4 border-b border-slate-700">
            <h3 className="text-lg font-semibold text-white flex items-center gap-2">
              <DollarSign className="w-5 h-5 text-accent" />
              Giao dịch Blockchain
            </h3>
          </div>
          <table className="w-full">
            <thead className="bg-surface-light/50">
              <tr>
                <th className="px-4 py-3 text-left text-sm font-medium text-slate-300">Hash</th>
                <th className="px-4 py-3 text-left text-sm font-medium text-slate-300">Từ</th>
                <th className="px-4 py-3 text-left text-sm font-medium text-slate-300">Đến</th>
                <th className="px-4 py-3 text-right text-sm font-medium text-slate-300">Giá trị</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-700">
              {transactions.map((tx, index) => (
                <tr key={index} className="hover:bg-surface-light/30 transition-colors">
                  <td className="px-4 py-4">
                    <span className="font-mono text-xs text-primary">
                      {tx.tx_hash.slice(0, 10)}...{tx.tx_hash.slice(-6)}
                    </span>
                  </td>
                  <td className="px-4 py-4 font-mono text-xs text-slate-300">
                    {formatAddress(tx.from_address)}
                  </td>
                  <td className="px-4 py-4 font-mono text-xs text-slate-300">
                    {tx.to_address ? formatAddress(tx.to_address) : 'Contract'}
                  </td>
                  <td className="px-4 py-4 text-right font-medium text-accent">
                    {formatFare(tx.value)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Ratings */}
      {ratings.length > 0 && (
        <div className="card p-6">
          <h3 className="text-lg font-semibold text-white mb-4 flex items-center gap-2">
            <span className="text-xl">⭐</span>
            Đánh giá
          </h3>
          <div className="space-y-4">
            {ratings.map((rating, index) => (
              <div key={index} className="p-4 bg-surface-light rounded-lg">
                <div className="flex items-center justify-between mb-2">
                  <div className="flex items-center gap-2">
                    <span className="text-sm text-slate-400">{rating.from_name || formatAddress(rating.from_address)}</span>
                    <span className="text-slate-500">→</span>
                    <span className="text-sm text-white">{rating.to_name || formatAddress(rating.to_address)}</span>
                  </div>
                  <div className="flex items-center gap-0.5">
                    {[...Array(5)].map((_, i) => (
                      <span key={i} className={`text-lg ${i < rating.score ? 'text-yellow-500' : 'text-slate-600'}`}>★</span>
                    ))}
                  </div>
                </div>
                {rating.comment && (
                  <p className="text-sm text-slate-400 mt-2">"{rating.comment}"</p>
                )}
                <p className="text-xs text-slate-500 mt-2">{formatDate(rating.created_at)}</p>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function AddressHistoryView({
  data,
  formatDate,
  formatAddress,
  formatFare
}: {
  data: any;
  formatDate: (date?: string) => string;
  formatAddress: (address: string) => string;
  formatFare: (fare: number | string) => string;
}) {
  const { user, transactions = [], rides = [], ratingsGiven = [], ratingsReceived = [], stats } = data;
  const [activeSubTab, setActiveSubTab] = useState<'rides' | 'transactions' | 'ratings-received' | 'ratings-given'>('rides');

  const formatRole = (role?: string) => {
    if (!role) return 'N/A';
    if (role.toLowerCase() === 'driver') return 'Tài xế 🚗';
    if (role.toLowerCase() === 'passenger') return 'Hành khách 👤';
    if (role.toLowerCase() === 'admin') return 'Quản trị viên 🛡️';
    return role;
  };

  return (
    <div className="space-y-6">
      {/* Profile Overview */}
      <div className="card p-6">
        <h2 className="text-lg font-semibold text-white mb-4 flex items-center gap-2">
          <User className="w-5 h-5 text-primary" />
          Hồ sơ địa chỉ ví
        </h2>
        <div className="flex flex-col md:flex-row gap-6 md:items-center justify-between">
          <div className="space-y-2">
            <p className="text-2xl font-bold text-white">{user?.name || 'Tài khoản chưa đăng ký hệ thống'}</p>
            <p className="font-mono text-sm text-slate-400 select-all">{user?.wallet_address || 'Địa chỉ chưa đăng ký'}</p>
            {user?.email && <p className="text-sm text-slate-300">Email: {user.email}</p>}
            <div className="flex flex-wrap items-center gap-3 mt-2">
              <span className="badge badge-info">{formatRole(user?.role)}</span>
              {user?.is_verified === 1 && (
                <span className="badge badge-success flex items-center gap-1">
                  <CheckCircle className="w-3.5 h-3.5" />
                  Đã xác minh
                </span>
              )}
            </div>
          </div>
          
          <div className="grid grid-cols-3 gap-6 bg-surface-light/40 p-4 rounded-xl">
            <div className="text-center px-2">
              <p className="text-xs text-slate-400 uppercase">Tổng số chuyến</p>
              <p className="text-xl font-bold text-white mt-1">{stats?.totalRides || rides.length || 0}</p>
            </div>
            <div className="text-center px-2 border-l border-slate-700">
              <p className="text-xs text-slate-400 uppercase">Tổng giao dịch</p>
              <p className="text-xl font-bold text-white mt-1">{stats?.totalTransactions || transactions.length || 0}</p>
            </div>
            <div className="text-center px-2 border-l border-slate-700">
              <p className="text-xs text-slate-400 uppercase">Đánh giá TB</p>
              <p className="text-xl font-bold text-yellow-500 mt-1">
                {stats?.averageRating ? stats.averageRating.toFixed(1) : (user?.rating ? user.rating.toFixed(1) : '0.0')} ⭐
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex border-b border-slate-700 bg-surface/30 p-1 rounded-lg">
        {[
          { id: 'rides', label: `Chuyến đi (${rides.length})` },
          { id: 'transactions', label: `Giao dịch (${transactions.length})` },
          { id: 'ratings-received', label: `Đánh giá nhận được (${ratingsReceived.length})` },
          { id: 'ratings-given', label: `Đánh giá đã gửi (${ratingsGiven.length})` },
        ].map((tab) => (
          <button
            key={tab.id}
            onClick={() => setActiveSubTab(tab.id as any)}
            className={`flex-1 py-2 text-sm font-medium rounded-md transition-colors ${
              activeSubTab === tab.id
                ? 'bg-primary text-white shadow-sm'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Tab Content */}
      <div className="space-y-4">
        {activeSubTab === 'rides' && (
          <div className="card overflow-hidden">
            {rides.length === 0 ? (
              <p className="text-slate-400 text-center p-8">Chưa tham gia chuyến đi nào</p>
            ) : (
              <table className="w-full">
                <thead className="bg-surface-light/50">
                  <tr>
                    <th className="px-4 py-3 text-left text-sm font-medium text-slate-300">Mã chuyến</th>
                    <th className="px-4 py-3 text-left text-sm font-medium text-slate-300">Tuyến đường</th>
                    <th className="px-4 py-3 text-left text-sm font-medium text-slate-300">Thời gian</th>
                    <th className="px-4 py-3 text-left text-sm font-medium text-slate-300">Vai trò</th>
                    <th className="px-4 py-3 text-left text-sm font-medium text-slate-300">Trạng thái</th>
                    <th className="px-4 py-3 text-right text-sm font-medium text-slate-300">Giá</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-700">
                  {rides.map((ride: any) => {
                    const isPassenger = ride.passenger_address?.toLowerCase() === user?.wallet_address?.toLowerCase();
                    return (
                      <tr key={ride.ride_id} className="hover:bg-surface-light/30 transition-colors">
                        <td className="px-4 py-4">
                          <Link to={`/ride/${ride.ride_id}`} className="text-primary hover:text-primary-400 font-mono text-sm">
                            #{ride.ride_id}
                          </Link>
                        </td>
                        <td className="px-4 py-4">
                          <div className="text-sm">
                            <p className="text-slate-300 truncate max-w-[200px]">{ride.pickup_location}</p>
                            <p className="text-slate-500 truncate max-w-[200px]">→ {ride.dropoff_location}</p>
                          </div>
                        </td>
                        <td className="px-4 py-4 text-sm text-slate-400">
                          {formatDate(ride.created_at)}
                        </td>
                        <td className="px-4 py-4 text-sm">
                          <span className={`px-2 py-0.5 rounded text-xs ${
                            isPassenger ? 'bg-blue-500/10 text-blue-400' : 'bg-emerald-500/10 text-emerald-400'
                          }`}>
                            {isPassenger ? 'Khách' : 'Tài xế'}
                          </span>
                        </td>
                        <td className="px-4 py-4">
                          <span className={`badge ${
                            ride.status === 'completed' || ride.status === 3 ? 'badge-success' :
                            ride.status === 'disputed' || ride.status === 4 ? 'badge-error' :
                            ride.status === 'cancelled' || ride.status === 5 ? 'badge-error' :
                            'badge-warning'
                          }`}>
                            {ride.status}
                          </span>
                        </td>
                        <td className="px-4 py-4 text-right font-medium text-white">
                          {formatFare(ride.fare)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        )}

        {activeSubTab === 'transactions' && (
          <div className="card overflow-hidden">
            {transactions.length === 0 ? (
              <p className="text-slate-400 text-center p-8">Chưa thực hiện giao dịch nào</p>
            ) : (
              <table className="w-full">
                <thead className="bg-surface-light/50">
                  <tr>
                    <th className="px-4 py-3 text-left text-sm font-medium text-slate-300">Mã giao dịch (Hash)</th>
                    <th className="px-4 py-3 text-left text-sm font-medium text-slate-300">Loại</th>
                    <th className="px-4 py-3 text-left text-sm font-medium text-slate-300">Đối tác</th>
                    <th className="px-4 py-3 text-left text-sm font-medium text-slate-300">Thời gian</th>
                    <th className="px-4 py-3 text-right text-sm font-medium text-slate-300">Giá trị</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-700">
                  {transactions.map((tx: any, idx: number) => {
                    const isFrom = tx.from_address?.toLowerCase() === user?.wallet_address?.toLowerCase();
                    const counterParty = isFrom ? tx.to_address : tx.from_address;
                    return (
                      <tr key={idx} className="hover:bg-surface-light/30 transition-colors">
                        <td className="px-4 py-4 font-mono text-xs text-primary truncate max-w-[150px]">
                          {tx.tx_hash}
                        </td>
                        <td className="px-4 py-4 text-sm text-slate-300 uppercase">
                          {tx.event_type}
                        </td>
                        <td className="px-4 py-4 font-mono text-xs text-slate-400">
                          {counterParty ? formatAddress(counterParty) : 'Contract'}
                        </td>
                        <td className="px-4 py-4 text-sm text-slate-400">
                          {formatDate(tx.created_at)}
                        </td>
                        <td className={`px-4 py-4 text-right font-medium ${isFrom ? 'text-red-400' : 'text-green-400'}`}>
                          {isFrom ? '-' : '+'}{formatFare(tx.value)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        )}

        {activeSubTab === 'ratings-received' && (
          <div className="space-y-4">
            {ratingsReceived.length === 0 ? (
              <p className="text-slate-400 text-center p-8 bg-surface/20 rounded-xl">Chưa nhận được đánh giá nào</p>
            ) : (
              ratingsReceived.map((rating: any, idx: number) => (
                <div key={idx} className="p-4 bg-surface-light rounded-lg">
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-sm text-slate-400">Từ: {rating.from_name || formatAddress(rating.from_address)}</span>
                    <div className="flex items-center gap-0.5">
                      {[...Array(5)].map((_, i) => (
                        <span key={i} className={`text-lg ${i < rating.score ? 'text-yellow-500' : 'text-slate-600'}`}>★</span>
                      ))}
                    </div>
                  </div>
                  {rating.comment && <p className="text-sm text-slate-300 mt-2">"{rating.comment}"</p>}
                  <p className="text-xs text-slate-500 mt-2">{formatDate(rating.created_at)}</p>
                </div>
              ))
            )}
          </div>
        )}

        {activeSubTab === 'ratings-given' && (
          <div className="space-y-4">
            {ratingsGiven.length === 0 ? (
              <p className="text-slate-400 text-center p-8 bg-surface/20 rounded-xl">Chưa gửi đánh giá nào</p>
            ) : (
              ratingsGiven.map((rating: any, idx: number) => (
                <div key={idx} className="p-4 bg-surface-light rounded-lg">
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-sm text-slate-400">Đến: {rating.to_name || formatAddress(rating.to_address)}</span>
                    <div className="flex items-center gap-0.5">
                      {[...Array(5)].map((_, i) => (
                        <span key={i} className={`text-lg ${i < rating.score ? 'text-yellow-500' : 'text-slate-600'}`}>★</span>
                      ))}
                    </div>
                  </div>
                  {rating.comment && <p className="text-sm text-slate-300 mt-2">"{rating.comment}"</p>}
                  <p className="text-xs text-slate-500 mt-2">{formatDate(rating.created_at)}</p>
                </div>
              ))
            )}
          </div>
        )}
      </div>
    </div>
  );
}
