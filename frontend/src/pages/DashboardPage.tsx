import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { useAppStore } from '@/stores/appStore';
import { ridesApi, authApi } from '@/services/api';
import { 
  Car, MapPin, Clock, Star, Plus, ArrowRight, Loader2, 
  TrendingUp, Zap, Award, Wallet, Sparkles, ChevronRight
} from 'lucide-react';

const statusConfig: Record<number, { label: string; class: string; gradient: string }> = {
  0: { label: 'Đang tìm tài xế', class: 'bg-amber-500/20 text-amber-400', gradient: 'from-amber-500 to-orange-500' },
  1: { label: 'Đã có tài xế', class: 'bg-blue-500/20 text-blue-400', gradient: 'from-blue-500 to-cyan-500' },
  2: { label: 'Đang di chuyển', class: 'bg-emerald-500/20 text-emerald-400', gradient: 'from-emerald-500 to-teal-500' },
  3: { label: 'Hoàn thành', class: 'bg-slate-500/20 text-slate-400', gradient: 'from-slate-500 to-slate-600' },
  4: { label: 'Tranh chấp', class: 'bg-red-500/20 text-red-400', gradient: 'from-red-500 to-rose-500' },
  5: { label: 'Đã hủy', class: 'bg-red-500/20 text-red-400', gradient: 'from-red-500 to-red-600' },
};

const normalizeStatus = (status: number | string) => {
  if (typeof status === 'number') return status;

  const statusMap: Record<string, number> = {
    open: 0,
    assigned: 1,
    in_progress: 2,
    completed: 3,
    disputed: 4,
    cancelled: 5,
  };

  return statusMap[String(status).toLowerCase()] ?? 0;
};

export default function DashboardPage() {
  const { wallet, userState } = useAppStore();
  const user = userState.user;

  const { data: ridesResponse, isLoading } = useQuery({
    queryKey: ['rides', 'user', wallet.address],
    queryFn: async () => {
      try {
        const response = await ridesApi.getUserRides(wallet.address!);
        if (response.success && response.data && response.data.length > 0) {
          return response;
        }
      } catch {}

      try {
        await fetch(`${import.meta.env.VITE_API_URL || 'http://localhost:3001'}/api/rides/sync-all`, {
          method: 'POST',
        });
        const retryResponse = await ridesApi.getUserRides(wallet.address!);
        if (retryResponse.success && retryResponse.data) {
          return retryResponse;
        }
      } catch {}

      return { success: true, data: [] };
    },
    enabled: !!wallet.address,
    refetchInterval: 3000,
  });

  const { data: statsData } = useQuery({
    queryKey: ['stats', wallet.address],
    queryFn: () => authApi.getStats(wallet.address!),
    enabled: !!wallet.address,
  });

  const rides = ridesResponse?.data || [];

  const uniqueRides = rides.reduce((acc: any[], ride) => {
    const existing = acc.find(r => r.ride_id === ride.ride_id);
    if (!existing) {
      acc.push(ride);
    }
    return acc;
  }, []);

  const activeRides = uniqueRides.filter(r => {
    const status = String(r.status).toLowerCase();
    return ['open', 'assigned', 'in_progress'].includes(status) ||
           [0, 1, 2].includes(Number(r.status));
  });

  const completedRides = uniqueRides.filter(r => {
    const status = String(r.status).toLowerCase();
    return status === 'completed' || Number(r.status) === 3;
  });
  
  const recentRides = [...uniqueRides].sort((a, b) =>
    new Date(b.created_at || '').getTime() - new Date(a.created_at || '').getTime()
  ).slice(0, 5);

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

  const formatFare = (fare: number | string) => {
    const n = Number(fare);
    return `${n > 1e12 ? (n / 1e18) : n} ETH`;
  };

  const statsCards = [
    { 
      label: 'Tổng chuyến', 
      value: uniqueRides.length, 
      icon: Car, 
      gradient: 'from-violet-500 to-purple-600',
    },
    { 
      label: 'Đánh giá', 
      value: statsData?.data?.stats?.averageRating
        ? statsData.data.stats.averageRating.toFixed(1)
        : (user?.rating ? Number(user.rating).toFixed(1) : '0.0'), 
      icon: Star, 
      gradient: 'from-amber-500 to-orange-600',
      suffix: '⭐'
    },
    { 
      label: 'Đang hoạt động', 
      value: activeRides.length, 
      icon: Zap, 
      gradient: 'from-blue-500 to-cyan-600',
    },
    { 
      label: 'Đã hoàn thành', 
      value: completedRides.length, 
      icon: Award, 
      gradient: 'from-emerald-500 to-teal-600',
    },
  ];

  const quickActions = [
    { 
      title: 'Tạo chuyến mới', 
      description: 'Đặt xe ngay', 
      icon: Plus, 
      gradient: 'from-violet-500 to-purple-600',
      href: '/create-ride',
      color: 'violet'
    },
    { 
      title: 'Tra cứu lịch sử', 
      description: 'Xem chi tiết chuyến đi', 
      icon: TrendingUp, 
      gradient: 'from-emerald-500 to-teal-600',
      href: '/explorer',
      color: 'emerald'
    },
    { 
      title: 'Xem đánh giá', 
      description: 'Xem đánh giá của bạn', 
      icon: Star, 
      gradient: 'from-amber-500 to-orange-600',
      href: '/explorer',
      color: 'amber'
    },
  ];

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-900 via-slate-800 to-slate-900">
      {/* Animated background */}
      <div className="fixed inset-0 overflow-hidden pointer-events-none">
        <div className="absolute top-0 -left-40 w-80 h-80 bg-violet-500/10 rounded-full blur-3xl animate-pulse"></div>
        <div className="absolute bottom-0 -right-40 w-96 h-96 bg-emerald-500/10 rounded-full blur-3xl animate-pulse" style={{ animationDelay: '1s' }}></div>
        <div className="absolute top-1/3 right-1/4 w-64 h-64 bg-amber-500/5 rounded-full blur-3xl animate-pulse" style={{ animationDelay: '2s' }}></div>
      </div>

      <div className="max-w-screen-xl mx-auto px-4 sm:px-6 py-6 space-y-6">
        {/* Welcome Header */}
        <div className="relative">
          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
            <div className="flex items-center gap-4">
              <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-violet-500 to-purple-600 flex items-center justify-center shadow-lg shadow-violet-500/25">
                <Sparkles className="w-7 h-7 text-white" />
              </div>
              <div>
                <h1 className="text-2xl font-bold text-white">
                  Xin chào, {user?.name}! 👋
                </h1>
                <p className="text-sm text-slate-400 mt-1">
                  Chào mừng đến với RideChain
                </p>
              </div>
            </div>
            <Link 
              to="/create-ride" 
              className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-violet-500 to-purple-600 text-white font-medium shadow-lg shadow-violet-500/25 hover:shadow-violet-500/40 transition-all hover:scale-105 self-start"
            >
              <Plus className="w-5 h-5" />
              <span>Tạo chuyến mới</span>
            </Link>
          </div>
        </div>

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
                  {stat.value}{stat.suffix || ''}
                </p>
                <p className="text-sm text-slate-400">{stat.label}</p>
              </div>
            </div>
          ))}
        </div>

        {/* Active Rides */}
        {activeRides.length > 0 && (
          <section>
            <h2 className="text-lg font-semibold text-white mb-4 flex items-center gap-2">
              <Zap className="w-5 h-5 text-amber-400" />
              Chuyến đang hoạt động
              <span className="px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-400 text-xs">
                {activeRides.length}
              </span>
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {activeRides.map((ride) => {
                const normalizedStatus = normalizeStatus(ride.status);
                const status = statusConfig[normalizedStatus];

                return (
                  <Link 
                    key={ride.ride_id} 
                    to={`/ride/${ride.ride_id}`} 
                    className="group rounded-2xl bg-gradient-to-r from-slate-800/50 to-slate-800/30 backdrop-blur-sm border border-slate-700/50 p-5 hover:border-violet-500/50 transition-all hover:shadow-lg hover:shadow-violet-500/5"
                  >
                    <div className="flex items-start justify-between mb-4">
                      <div className="flex items-center gap-2">
                        <span className={`px-2.5 py-1 rounded-full text-xs font-medium ${status?.class}`}>
                          {status?.label}
                        </span>
                        <span className="text-xs text-slate-500 font-mono">#{ride.ride_id}</span>
                      </div>
                      <p className="text-lg font-bold bg-gradient-to-r from-violet-400 to-purple-400 bg-clip-text text-transparent">
                        {formatFare(ride.fare)}
                      </p>
                    </div>
                    
                    <div className="space-y-3 mb-4">
                      <div className="flex items-start gap-3">
                        <div className="relative flex flex-col items-center">
                          <div className="w-3 h-3 rounded-full bg-emerald-500 shadow-lg shadow-emerald-500/50"></div>
                          <div className="w-0.5 h-8 bg-slate-600"></div>
                          <div className="w-3 h-3 rounded-full bg-red-500 shadow-lg shadow-red-500/50"></div>
                        </div>
                        <div className="flex-1 space-y-3">
                          <div>
                            <p className="text-xs text-slate-500 mb-1">Điểm đón</p>
                            <p className="text-sm text-slate-200">{ride.pickup_location}</p>
                          </div>
                          <div>
                            <p className="text-xs text-slate-500 mb-1">Điểm đến</p>
                            <p className="text-sm text-slate-200">{ride.dropoff_location}</p>
                          </div>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center justify-between pt-3 border-t border-slate-700/50">
                      <span className="text-xs text-slate-400 flex items-center gap-1">
                        <Clock className="w-3 h-3" />
                        {formatDate(ride.created_at)}
                      </span>
                      <span className="text-xs text-violet-400 flex items-center gap-1 group-hover:gap-2 transition-all">
                        Chi tiết
                        <ChevronRight className="w-3 h-3" />
                      </span>
                    </div>
                  </Link>
                );
              })}
            </div>
          </section>
        )}

        {/* Recent Rides */}
        <section>
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-lg font-semibold text-white flex items-center gap-2">
              <TrendingUp className="w-5 h-5 text-emerald-400" />
              Chuyến gần đây
            </h2>
            <Link 
              to="/explorer" 
              className="text-sm text-emerald-400 hover:text-emerald-300 transition-colors flex items-center gap-1"
            >
              Xem tất cả
              <ChevronRight className="w-4 h-4" />
            </Link>
          </div>
          
          {isLoading ? (
            <div className="flex items-center justify-center h-48 rounded-2xl bg-slate-800/50 backdrop-blur-sm border border-slate-700/50">
              <Loader2 className="w-8 h-8 animate-spin text-violet-500" />
            </div>
          ) : recentRides.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-64 rounded-2xl bg-slate-800/50 backdrop-blur-sm border border-slate-700/50">
              <div className="w-16 h-16 rounded-2xl bg-violet-500/20 flex items-center justify-center mb-4">
                <Car className="w-8 h-8 text-violet-400" />
              </div>
              <p className="text-slate-400 mb-4">Bạn chưa có chuyến đi nào</p>
              <Link 
                to="/create-ride" 
                className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-violet-500 to-purple-600 text-white font-medium shadow-lg shadow-violet-500/25 hover:shadow-violet-500/40 transition-all"
              >
                <Plus className="w-4 h-4" />
                Tạo chuyến đi đầu tiên
              </Link>
            </div>
          ) : (
            <div className="rounded-2xl bg-slate-800/50 backdrop-blur-sm border border-slate-700/50 overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead className="bg-slate-800/80">
                    <tr>
                      <th className="px-4 py-3 text-left text-xs font-medium text-slate-400 uppercase tracking-wider">Mã</th>
                      <th className="px-4 py-3 text-left text-xs font-medium text-slate-400 uppercase tracking-wider">Lộ trình</th>
                      <th className="px-4 py-3 text-left text-xs font-medium text-slate-400 uppercase tracking-wider">Thời gian</th>
                      <th className="px-4 py-3 text-left text-xs font-medium text-slate-400 uppercase tracking-wider">Trạng thái</th>
                      <th className="px-4 py-3 text-right text-xs font-medium text-slate-400 uppercase tracking-wider">Giá</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-700/50">
                    {recentRides.map((ride) => {
                      const normalizedStatus = normalizeStatus(ride.status);
                      const status = statusConfig[normalizedStatus];

                      return (
                        <tr key={ride.ride_id} className="hover:bg-slate-700/30 transition-colors">
                          <td className="px-4 py-4">
                            <Link 
                              to={`/ride/${ride.ride_id}`} 
                              className="text-violet-400 hover:text-violet-300 font-mono text-sm font-medium"
                            >
                              #{ride.ride_id}
                            </Link>
                          </td>
                          <td className="px-4 py-4">
                            <div className="text-sm max-w-[250px]">
                              <p className="text-slate-200 truncate">{ride.pickup_location}</p>
                              <p className="text-slate-500 truncate flex items-center gap-1">
                                <span>→</span> {ride.dropoff_location}
                              </p>
                            </div>
                          </td>
                          <td className="px-4 py-4 text-sm text-slate-400">
                            {formatDate(ride.created_at)}
                          </td>
                          <td className="px-4 py-4">
                            <span className={`px-2.5 py-1 rounded-full text-xs font-medium ${status?.class}`}>
                              {status?.label}
                            </span>
                          </td>
                          <td className="px-4 py-4 text-right">
                            <span className="font-bold bg-gradient-to-r from-violet-400 to-purple-400 bg-clip-text text-transparent">
                              {formatFare(ride.fare)}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </section>

        {/* Quick Actions */}
        <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {quickActions.map((action, index) => (
            <Link 
              key={action.title}
              to={action.href}
              className="group rounded-2xl bg-slate-800/50 backdrop-blur-sm border border-slate-700/50 p-5 hover:border-slate-600/50 transition-all hover:shadow-lg hover:shadow-violet-500/5"
              style={{ animationDelay: `${index * 100}ms` }}
            >
              <div className="flex items-center gap-4">
                <div className={`w-12 h-12 rounded-xl bg-gradient-to-br ${action.gradient} flex items-center justify-center shadow-lg group-hover:scale-110 transition-transform`}>
                  <action.icon className="w-6 h-6 text-white" />
                </div>
                <div className="flex-1">
                  <p className="font-semibold text-white group-hover:text-violet-300 transition-colors">{action.title}</p>
                  <p className="text-sm text-slate-400">{action.description}</p>
                </div>
                <ChevronRight className="w-5 h-5 text-slate-500 group-hover:text-violet-400 group-hover:translate-x-1 transition-all" />
              </div>
            </Link>
          ))}
        </section>
      </div>
    </div>
  );
}
