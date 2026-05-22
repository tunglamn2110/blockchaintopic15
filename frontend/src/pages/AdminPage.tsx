import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { authApi, disputesApi, explorerApi, vehiclesApi } from '@/services/api';
import { 
  Shield, Users, Car, AlertTriangle, CheckCircle, XCircle,
  DollarSign, Loader2, FileText, TrendingUp, Activity,
  UserPlus, Trash2, Edit2, Search, X, ChevronRight, ChevronDown,
  Wifi, WifiOff, Clock, Star, MapPin, Hash
} from 'lucide-react';
import { 
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, 
  AreaChart, Area, Legend, PieChart, Pie, Cell
} from 'recharts';
import toast from 'react-hot-toast';
import { Dispute } from '@/types';

type TabType = 'dashboard' | 'verifications' | 'vehicle-verifications' | 'disputes' | 'activity' | 'users';

const formatDisplayDate = (dateStr: string) => {
  return new Date(dateStr).toLocaleDateString('vi-VN', {
    day: '2-digit',
    month: '2-digit'
  });
};

const COLORS = {
  primary: '#8b5cf6',
  secondary: '#10b981',
  accent: '#f59e0b',
  danger: '#ef4444',
  info: '#3b82f6',
};

export default function AdminPage() {
  const queryClient = useQueryClient();
  const [activeTab, setActiveTab] = useState<TabType>('dashboard');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);

  const { data: statsResponse, isLoading: loadingStats } = useQuery({
    queryKey: ['stats'],
    queryFn: () => explorerApi.getStats(),
  });

  const { data: pendingResponse, isLoading: loadingPending } = useQuery({
    queryKey: ['pending-verifications'],
    queryFn: () => authApi.getPendingVerifications(),
  });

  const { data: vehiclesResponse, isLoading: loadingVehicles, refetch: refetchVehicles } = useQuery({
    queryKey: ['vehicles', 'pending'],
    queryFn: () => vehiclesApi.getAll({ verified: false }),
    refetchOnWindowFocus: true,
    staleTime: 0,
  });

  const vehiclesData = vehiclesResponse?.data?.data || vehiclesResponse?.data || [];
  const pendingVehiclesCount = Array.isArray(vehiclesData) ? vehiclesData.length : 0;

  const { data: disputesResponse, isLoading: loadingDisputes } = useQuery({
    queryKey: ['disputes'],
    queryFn: () => disputesApi.getAll({ status: 'pending' }),
  });

  const { data: historyResponse } = useQuery({
    queryKey: ['stats-history'],
    queryFn: () => explorerApi.getStatsHistory(7),
  });

  const { data: activityResponse, isLoading: loadingActivity } = useQuery({
    queryKey: ['activity'],
    queryFn: () => explorerApi.getActivity(10),
  });

  const [userFilter, setUserFilter] = useState<'all' | 'passenger' | 'driver'>('all');
  const [userSearch, setUserSearch] = useState('');
  const { data: usersResponse, isLoading: loadingUsers, refetch: refetchUsers } = useQuery({
    queryKey: ['users', userFilter, userSearch],
    queryFn: () => authApi.getUsers({ role: userFilter === 'all' ? undefined : userFilter, search: userSearch || undefined }),
  });

  const stats = statsResponse?.data;
  const pendingDrivers = pendingResponse?.data || [];
  const disputesData = disputesResponse?.data;
  const disputes: Dispute[] = Array.isArray(disputesData) 
    ? disputesData 
    : disputesData?.data || [];
  const historyData = historyResponse?.data || [];
  const activity = activityResponse?.data || { rides: [], transactions: [], disputes: [] };

  const verifyMutation = useMutation({
    mutationFn: ({ address, verified }: { address: string; verified: boolean }) =>
      authApi.verifyDriver(address, verified),
    onSuccess: (_, { verified }) => {
      toast.success(`Tài xế đã được ${verified ? 'xác minh' : 'từ chối'}`);
      queryClient.invalidateQueries({ queryKey: ['pending-verifications'] });
      queryClient.invalidateQueries({ queryKey: ['stats'] });
    },
    onError: (error: any) => toast.error(error.message),
  });

  const verifyVehicleMutation = useMutation({
    mutationFn: ({ id, verified }: { id: number; verified: boolean }) =>
      vehiclesApi.verify(id, verified),
    onSuccess: (_, { verified }) => {
      toast.success(`Xe đã được ${verified ? 'xác minh' : 'từ chối'}`);
      queryClient.invalidateQueries({ queryKey: ['vehicles'] });
    },
    onError: (error: any) => {
      const errorMessage = error.message || '';
      if (errorMessage.includes('Admin')) {
        toast.error('Bạn cần quyền quản trị để thực hiện thao tác này');
      } else if (errorMessage.includes('not found')) {
        toast.error('Xe không tồn tại hoặc đã được xử lý');
      } else {
        toast.error('Có lỗi xảy ra khi duyệt xe');
      }
    },
  });

  const resolveMutation = useMutation({
    mutationFn: ({ id, passengerShare, driverShare }: { id: number; passengerShare: number; driverShare: number }) =>
      disputesApi.resolve(id, passengerShare, driverShare),
    onSuccess: () => {
      toast.success('Tranh chấp đã được giải quyết');
      queryClient.invalidateQueries({ queryKey: ['disputes'] });
      queryClient.invalidateQueries({ queryKey: ['stats'] });
    },
    onError: (error: any) => toast.error(error.message),
  });

  const createUserMutation = useMutation({
    mutationFn: (data: { walletAddress: string; email: string; password: string; name: string; role: string }) =>
      authApi.createUser(data),
    onSuccess: () => {
      toast.success('Tạo người dùng thành công');
      queryClient.invalidateQueries({ queryKey: ['users'] });
    },
    onError: (error: any) => toast.error(error.message || 'Lỗi khi tạo người dùng'),
  });

  const updateUserMutation = useMutation({
    mutationFn: ({ walletAddress, data }: { walletAddress: string; data: { name?: string; email?: string; is_verified?: boolean } }) =>
      authApi.updateUser(walletAddress, data),
    onSuccess: () => {
      toast.success('Cập nhật người dùng thành công');
      queryClient.invalidateQueries({ queryKey: ['users'] });
    },
    onError: (error: any) => toast.error(error.message || 'Lỗi khi cập nhật người dùng'),
  });

  const deleteUserMutation = useMutation({
    mutationFn: (walletAddress: string) => authApi.deleteUser(walletAddress),
    onSuccess: () => {
      toast.success('Xóa người dùng thành công');
      queryClient.invalidateQueries({ queryKey: ['users'] });
    },
    onError: (error: any) => toast.error(error.message || 'Lỗi khi xóa người dùng'),
  });

  const tabs = [
    { id: 'dashboard', label: 'Tổng quan', icon: TrendingUp, color: 'from-violet-500 to-purple-500' },
    { id: 'activity', label: 'Hoạt động', icon: Activity, color: 'from-blue-500 to-cyan-500' },
    { id: 'users', label: 'Người dùng', icon: Users, color: 'from-emerald-500 to-teal-500' },
    { id: 'verifications', label: 'Xác minh TX', icon: Shield, color: 'from-amber-500 to-orange-500', badge: pendingDrivers.length },
    { id: 'vehicle-verifications', label: 'Xác minh xe', icon: Car, color: 'from-pink-500 to-rose-500', badge: pendingVehiclesCount },
    { id: 'disputes', label: 'Tranh chấp', icon: AlertTriangle, color: 'from-red-500 to-red-600', badge: disputes.length },
  ];

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-900 via-slate-800 to-slate-900">
      {/* Animated background orbs */}
      <div className="fixed inset-0 overflow-hidden pointer-events-none">
        <div className="absolute top-0 -left-40 w-80 h-80 bg-violet-500/20 rounded-full blur-3xl animate-pulse"></div>
        <div className="absolute bottom-0 -right-40 w-96 h-96 bg-emerald-500/10 rounded-full blur-3xl animate-pulse" style={{ animationDelay: '1s' }}></div>
        <div className="absolute top-1/2 left-1/2 w-64 h-64 bg-blue-500/10 rounded-full blur-3xl animate-pulse" style={{ animationDelay: '2s' }}></div>
      </div>

      {/* Header */}
      <header className="sticky top-0 z-50 backdrop-blur-xl bg-slate-900/80 border-b border-slate-700/50">
        <div className="max-w-screen-2xl mx-auto px-4 sm:px-6 py-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-4">
              <button 
                onClick={() => setSidebarCollapsed(!sidebarCollapsed)}
                className="lg:hidden p-2 rounded-lg hover:bg-slate-700/50 transition-colors"
              >
                <ChevronRight className={`w-5 h-5 text-slate-400 transition-transform ${sidebarCollapsed ? '' : 'rotate-180'}`} />
              </button>
              <div className="relative">
                <div className="w-12 h-12 bg-gradient-to-br from-violet-500 to-purple-600 rounded-2xl flex items-center justify-center shadow-lg shadow-violet-500/25">
                  <Shield className="w-6 h-6 text-white" />
                </div>
                <div className="absolute -bottom-1 -right-1 w-4 h-4 bg-emerald-500 rounded-full border-2 border-slate-900"></div>
              </div>
              <div>
                <h1 className="text-xl font-bold bg-gradient-to-r from-white to-slate-300 bg-clip-text text-transparent">
                  RideChain Admin
                </h1>
                <div className="flex items-center gap-2 text-sm text-slate-400">
                  <span className="flex items-center gap-1">
                    <Wifi className="w-3 h-3 text-emerald-500" />
                    Online
                  </span>
                  <span className="text-slate-600">•</span>
                  <span>Chain ID: {stats?.blockchain?.chainId || 'N/A'}</span>
                </div>
              </div>
            </div>

            {/* Quick Stats */}
            <div className="hidden md:flex items-center gap-3">
              <QuickStat icon={Users} value={stats?.users?.total_users || 0} label="Users" color="violet" />
              <QuickStat icon={Car} value={stats?.users?.total_drivers || 0} label="Drivers" color="emerald" />
              <QuickStat icon={AlertTriangle} value={stats?.disputes?.pending_disputes || 0} label="Disputes" color="amber" />
            </div>
          </div>
        </div>
      </header>

      <div className="max-w-screen-2xl mx-auto px-4 sm:px-6 py-6">
        {/* Navigation Tabs */}
        <nav className="flex gap-2 overflow-x-auto pb-4 mb-6 scrollbar-hide">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id as TabType)}
              className={`relative flex items-center gap-2 px-4 py-3 rounded-xl font-medium transition-all whitespace-nowrap ${
                activeTab === tab.id
                  ? 'bg-gradient-to-r ' + tab.color + ' text-white shadow-lg'
                  : 'bg-slate-800/50 text-slate-400 hover:text-white hover:bg-slate-700/50 border border-slate-700/50'
              }`}
            >
              <tab.icon className="w-5 h-5" />
              <span className="hidden sm:inline">{tab.label}</span>
              {tab.badge && tab.badge > 0 && (
                <span className={`absolute -top-1 -right-1 w-5 h-5 rounded-full text-xs flex items-center justify-center font-bold ${
                  activeTab === tab.id 
                    ? 'bg-white text-slate-900' 
                    : 'bg-red-500 text-white animate-pulse'
                }`}>
                  {tab.badge}
                </span>
              )}
            </button>
          ))}
        </nav>

        {/* Dashboard Tab */}
        {activeTab === 'dashboard' && (
          <DashboardContent 
            stats={stats} 
            historyData={historyData} 
            loadingStats={loadingStats}
          />
        )}

        {/* Activity Tab */}
        {activeTab === 'activity' && (
          <ActivityContent activity={activity} loadingActivity={loadingActivity} />
        )}

        {/* Verifications Tab */}
        {activeTab === 'verifications' && (
          <VerificationsContent 
            pendingDrivers={pendingDrivers}
            loadingPending={loadingPending}
            verifyMutation={verifyMutation}
          />
        )}

        {/* Vehicle Verifications Tab */}
        {activeTab === 'vehicle-verifications' && (
          <VehicleVerificationsContent 
            vehiclesData={vehiclesData}
            loadingVehicles={loadingVehicles}
            verifyVehicleMutation={verifyVehicleMutation}
            refetchVehicles={refetchVehicles}
          />
        )}

        {/* Disputes Tab */}
        {activeTab === 'disputes' && (
          <DisputesContent 
            disputes={disputes}
            loadingDisputes={loadingDisputes}
            resolveMutation={resolveMutation}
          />
        )}

        {/* Users Management Tab */}
        {activeTab === 'users' && (
          <UsersManagementTab
            users={usersResponse?.data || []}
            isLoading={loadingUsers}
            onRefresh={() => refetchUsers()}
            onSearch={setUserSearch}
            searchValue={userSearch}
            filter={userFilter}
            onFilterChange={setUserFilter}
            onCreateUser={(data) => createUserMutation.mutate(data)}
            onUpdateUser={({ walletAddress, data }) => updateUserMutation.mutate({ walletAddress, data })}
            onDeleteUser={(walletAddress) => {
              if (confirm('Bạn có chắc muốn xóa người dùng này?')) {
                deleteUserMutation.mutate(walletAddress);
              }
            }}
            isCreating={createUserMutation.isPending}
            isUpdating={updateUserMutation.isPending}
            isDeleting={deleteUserMutation.isPending}
          />
        )}
      </div>
    </div>
  );
}

// Quick Stat Component
function QuickStat({ icon: Icon, value, label, color }: { icon: any; value: number; label: string; color: string }) {
  const colorMap: Record<string, string> = {
    violet: 'from-violet-500/20 to-purple-500/20 text-violet-400',
    emerald: 'from-emerald-500/20 to-teal-500/20 text-emerald-400',
    amber: 'from-amber-500/20 to-orange-500/20 text-amber-400',
  };
  
  return (
    <div className={`flex items-center gap-2 px-3 py-2 rounded-lg bg-gradient-to-r ${colorMap[color]} backdrop-blur-sm`}>
      <Icon className="w-4 h-4" />
      <span className="font-bold">{value}</span>
      <span className="text-xs opacity-75">{label}</span>
    </div>
  );
}

// Dashboard Content
function DashboardContent({ stats, historyData, loadingStats }: { 
  stats: any; 
  historyData: any[]; 
  loadingStats: boolean;
}) {
  const statsCards = [
    { 
      title: 'Tổng người dùng', 
      value: stats?.users?.total_users || 0, 
      icon: Users, 
      gradient: 'from-violet-500 to-purple-600',
      change: '+12%',
      changeType: 'up'
    },
    { 
      title: 'Tài xế hoạt động', 
      value: stats?.users?.total_drivers || 0, 
      icon: Car, 
      gradient: 'from-emerald-500 to-teal-600',
      change: '+8%',
      changeType: 'up'
    },
    { 
      title: 'Tổng chuyến đi', 
      value: stats?.rides?.total_rides || 0, 
      icon: MapPin, 
      gradient: 'from-blue-500 to-cyan-600',
      change: '+23%',
      changeType: 'up'
    },
    { 
      title: 'Tranh chấp chờ', 
      value: stats?.disputes?.pending_disputes || 0, 
      icon: AlertTriangle, 
      gradient: 'from-amber-500 to-orange-600',
      change: '-5%',
      changeType: 'down'
    },
  ];

  if (loadingStats) {
    return (
      <div className="flex items-center justify-center h-96">
        <div className="relative">
          <Loader2 className="w-12 h-12 animate-spin text-violet-500" />
          <div className="absolute inset-0 w-12 h-12 bg-violet-500/20 rounded-full animate-ping"></div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6 animate-fadeIn">
      {/* Stats Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {statsCards.map((stat, index) => (
          <div 
            key={stat.title}
            className="group relative overflow-hidden rounded-2xl bg-slate-800/50 backdrop-blur-sm border border-slate-700/50 p-5 hover:border-slate-600/50 transition-all hover:shadow-xl hover:shadow-violet-500/5"
            style={{ animationDelay: `${index * 100}ms` }}
          >
            <div className={`absolute inset-0 bg-gradient-to-br ${stat.gradient} opacity-5 group-hover:opacity-10 transition-opacity`}></div>
            <div className="relative">
              <div className="flex items-start justify-between mb-3">
                <div className={`w-10 h-10 rounded-xl bg-gradient-to-br ${stat.gradient} flex items-center justify-center shadow-lg`}>
                  <stat.icon className="w-5 h-5 text-white" />
                </div>
                <span className={`text-xs font-medium px-2 py-1 rounded-full ${
                  stat.changeType === 'up' 
                    ? 'bg-emerald-500/20 text-emerald-400' 
                    : 'bg-red-500/20 text-red-400'
                }`}>
                  {stat.change}
                </span>
              </div>
              <p className="text-3xl font-bold bg-gradient-to-r from-white to-slate-300 bg-clip-text text-transparent mb-1">
                {stat.value.toLocaleString()}
              </p>
              <p className="text-sm text-slate-400">{stat.title}</p>
            </div>
          </div>
        ))}
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="rounded-2xl bg-slate-800/50 backdrop-blur-sm border border-slate-700/50 p-6 hover:border-slate-600/50 transition-all">
          <div className="flex items-center justify-between mb-6">
            <h3 className="text-lg font-semibold text-white flex items-center gap-2">
              <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-violet-500 to-purple-600 flex items-center justify-center">
                <TrendingUp className="w-4 h-4 text-white" />
              </div>
              Chuyến đi 7 ngày
            </h3>
          </div>
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={historyData}>
                <defs>
                  <linearGradient id="colorRides" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#8b5cf6" stopOpacity={0.4}/>
                    <stop offset="95%" stopColor="#8b5cf6" stopOpacity={0}/>
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#334155" vertical={false} />
                <XAxis dataKey="date" stroke="#94a3b8" tickFormatter={formatDisplayDate} tick={{ fontSize: 11 }} />
                <YAxis stroke="#94a3b8" tick={{ fontSize: 11 }} />
                <Tooltip 
                  contentStyle={{ backgroundColor: '#1e293b', border: '1px solid #334155', borderRadius: '12px', color: '#fff' }}
                  labelFormatter={(label) => `Ngày: ${new Date(label).toLocaleDateString('vi-VN')}`}
                />
                <Area type="monotone" dataKey="ride_count" name="Số chuyến" stroke="#8b5cf6" strokeWidth={3} fill="url(#colorRides)" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-2xl bg-slate-800/50 backdrop-blur-sm border border-slate-700/50 p-6 hover:border-slate-600/50 transition-all">
          <div className="flex items-center justify-between mb-6">
            <h3 className="text-lg font-semibold text-white flex items-center gap-2">
              <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-emerald-500 to-teal-600 flex items-center justify-center">
                <DollarSign className="w-4 h-4 text-white" />
              </div>
              Giao dịch & Doanh thu
            </h3>
          </div>
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={historyData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#334155" vertical={false} />
                <XAxis dataKey="date" stroke="#94a3b8" tickFormatter={formatDisplayDate} tick={{ fontSize: 11 }} />
                <YAxis stroke="#94a3b8" tick={{ fontSize: 11 }} />
                <Tooltip 
                  contentStyle={{ backgroundColor: '#1e293b', border: '1px solid #334155', borderRadius: '12px', color: '#fff' }}
                  labelFormatter={(label) => `Ngày: ${new Date(label).toLocaleDateString('vi-VN')}`}
                />
                <Bar dataKey="tx_count" name="Giao dịch" fill="#10b981" radius={[6, 6, 0, 0]} />
                <Bar dataKey="total_fare" name="Doanh thu" fill="#f59e0b" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Blockchain Info */}
      <div className="rounded-2xl bg-slate-800/50 backdrop-blur-sm border border-slate-700/50 p-6">
        <h3 className="text-lg font-semibold text-white mb-4 flex items-center gap-2">
          <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-blue-500 to-cyan-600 flex items-center justify-center">
            <Activity className="w-4 h-4 text-white" />
          </div>
          Blockchain Status
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="flex items-center gap-3 p-4 rounded-xl bg-slate-900/50 border border-slate-700/50">
            <div className="w-10 h-10 rounded-lg bg-blue-500/20 flex items-center justify-center">
              <Hash className="w-5 h-5 text-blue-400" />
            </div>
            <div>
              <p className="text-xs text-slate-400">Block</p>
              <p className="font-mono font-bold text-white">#{stats?.blockchain?.blockNumber || 'N/A'}</p>
            </div>
          </div>
          <div className="flex items-center gap-3 p-4 rounded-xl bg-slate-900/50 border border-slate-700/50">
            <div className="w-10 h-10 rounded-lg bg-emerald-500/20 flex items-center justify-center">
              <DollarSign className="w-5 h-5 text-emerald-400" />
            </div>
            <div>
              <p className="text-xs text-slate-400">Contract Balance</p>
              <p className="font-bold text-emerald-400">{stats?.blockchain?.contractBalance || '0'} ETH</p>
            </div>
          </div>
          <div className="flex items-center gap-3 p-4 rounded-xl bg-slate-900/50 border border-slate-700/50">
            <div className="w-10 h-10 rounded-lg bg-amber-500/20 flex items-center justify-center">
              <Star className="w-5 h-5 text-amber-400" />
            </div>
            <div>
              <p className="text-xs text-slate-400">Giá trung bình</p>
              <p className="font-bold text-white">
                {((stats?.rides?.average_fare || 0) > 1e12 ? ((stats?.rides?.average_fare || 0) / 1e18) : (stats?.rides?.average_fare || 0)).toFixed(4)} ETH
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

// Activity Content
function ActivityContent({ activity, loadingActivity }: { activity: any; loadingActivity: boolean }) {
  const [statusFilter, setStatusFilter] = useState<'all' | 'open' | 'in_progress' | 'completed' | 'disputed'>('all');
  
  const statusFilters = [
    { id: 'all', label: 'Tất cả' },
    { id: 'open', label: 'Đang mở' },
    { id: 'in_progress', label: 'Đang di chuyển' },
    { id: 'completed', label: 'Hoàn thành' },
    { id: 'disputed', label: 'Tranh chấp' },
  ];

  const filteredRides = statusFilter === 'all' 
    ? activity.rides 
    : activity.rides.filter((ride: any) => {
        const status = String(ride.status).toLowerCase();
        if (statusFilter === 'open') return status === 'open' || status === 'assigned';
        if (statusFilter === 'in_progress') return status === 'in_progress';
        if (statusFilter === 'completed') return status === 'completed';
        if (statusFilter === 'disputed') return status === 'disputed';
        return true;
      });

  if (loadingActivity) {
    return (
      <div className="flex items-center justify-center h-96">
        <Loader2 className="w-12 h-12 animate-spin text-blue-500" />
      </div>
    );
  }

  return (
    <div className="space-y-6 animate-fadeIn">
      {/* Status Filter Tabs */}
      <div className="flex flex-wrap gap-2">
        {statusFilters.map((filter) => (
          <button
            key={filter.id}
            onClick={() => setStatusFilter(filter.id as any)}
            className={`px-4 py-2 rounded-xl text-sm font-medium transition-all ${
              statusFilter === filter.id
                ? 'bg-gradient-to-r from-blue-500 to-cyan-600 text-white shadow-lg'
                : 'bg-slate-800/50 text-slate-400 hover:text-white border border-slate-700/50'
            }`}
          >
            {filter.label}
            {filter.id !== 'all' && (
              <span className="ml-2 px-2 py-0.5 rounded-full text-xs bg-slate-700/50">
                {activity.rides.filter((r: any) => {
                  const s = String(r.status).toLowerCase();
                  if (filter.id === 'open') return s === 'open' || s === 'assigned';
                  return s === filter.id;
                }).length}
              </span>
            )}
          </button>
        ))}
      </div>

      <div className="rounded-2xl bg-slate-800/50 backdrop-blur-sm border border-slate-700/50 overflow-hidden">
        <div className="p-4 border-b border-slate-700/50 bg-gradient-to-r from-blue-500/10 to-cyan-500/10">
          <h3 className="font-semibold text-white flex items-center gap-2">
            <Car className="w-5 h-5 text-blue-400" />
            Chuyến đi
            <span className="px-2 py-0.5 rounded-full bg-blue-500/20 text-blue-400 text-xs">
              {filteredRides.length}
            </span>
          </h3>
        </div>
        <div className="divide-y divide-slate-700/50">
          {filteredRides.length === 0 ? (
            <div className="p-8 text-center text-slate-400">
              <Car className="w-12 h-12 mx-auto mb-3 opacity-50" />
              <p>Không có chuyến đi nào</p>
            </div>
          ) : (
            filteredRides.map((ride: any, index: number) => {
              const statusClass = ride.status === 'completed' ? 'bg-emerald-500/20 text-emerald-400' :
                ride.status === 'open' || ride.status === 'assigned' ? 'bg-blue-500/20 text-blue-400' :
                ride.status === 'in_progress' ? 'bg-amber-500/20 text-amber-400' :
                ride.status === 'disputed' ? 'bg-red-500/20 text-red-400' : 'bg-slate-700/50 text-slate-400';
              
              const statusLabel = ride.status === 'completed' ? 'Hoàn thành' :
                ride.status === 'open' ? 'Đang mở' :
                ride.status === 'assigned' ? 'Đã nhận' :
                ride.status === 'in_progress' ? 'Đang di chuyển' :
                ride.status === 'disputed' ? 'Tranh chấp' : ride.status;

              return (
                <div key={ride.id || index} className="p-4 hover:bg-slate-700/30 transition-colors">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-4">
                      <div className={`w-10 h-10 rounded-xl flex items-center justify-center ${
                        ride.status === 'completed' ? 'bg-emerald-500/20' :
                        ride.status === 'open' || ride.status === 'assigned' ? 'bg-blue-500/20' :
                        ride.status === 'in_progress' ? 'bg-amber-500/20' :
                        ride.status === 'disputed' ? 'bg-red-500/20' : 'bg-slate-700/50'
                      }`}>
                        <Car className={`w-5 h-5 ${
                          ride.status === 'completed' ? 'text-emerald-400' :
                          ride.status === 'open' || ride.status === 'assigned' ? 'text-blue-400' :
                          ride.status === 'in_progress' ? 'text-amber-400' :
                          ride.status === 'disputed' ? 'text-red-400' : 'text-slate-400'
                        }`} />
                      </div>
                      <div>
                        <p className="font-medium text-white">{ride.passenger_name || 'Khách hàng'}</p>
                        <p className="text-sm text-slate-400 flex items-center gap-1">
                          <MapPin className="w-3 h-3" />
                          {ride.pickup_location} → {ride.dropoff_location}
                        </p>
                      </div>
                    </div>
                    <div className="text-right">
                      <p className="font-bold text-emerald-400">{ride.fare} ETH</p>
                      <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${statusClass}`}>
                        {statusLabel}
                      </span>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      <div className="rounded-2xl bg-slate-800/50 backdrop-blur-sm border border-slate-700/50 overflow-hidden">
        <div className="p-4 border-b border-slate-700/50 bg-gradient-to-r from-emerald-500/10 to-teal-500/10">
          <h3 className="font-semibold text-white flex items-center gap-2">
            <DollarSign className="w-5 h-5 text-emerald-400" />
            Giao dịch gần đây
            <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-400 text-xs">
              {activity.transactions.length}
            </span>
          </h3>
        </div>
        <div className="divide-y divide-slate-700/50">
          {activity.transactions.length === 0 ? (
            <div className="p-8 text-center text-slate-400">
              <DollarSign className="w-12 h-12 mx-auto mb-3 opacity-50" />
              <p>Chưa có giao dịch nào</p>
            </div>
          ) : (
            activity.transactions.map((tx: any, index: number) => (
              <div key={tx.id || index} className="p-4 hover:bg-slate-700/30 transition-colors">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-4">
                    <div className="w-10 h-10 rounded-xl bg-amber-500/20 flex items-center justify-center">
                      <Hash className="w-5 h-5 text-amber-400" />
                    </div>
                    <div>
                      <p className="font-mono text-sm text-slate-300">{tx.tx_hash?.slice(0, 16)}...</p>
                      <p className="text-xs text-slate-500 uppercase">{tx.event_type || 'TX'}</p>
                    </div>
                  </div>
                  <div className="text-right">
                    <p className="font-bold text-white">{(tx.value / 1e18).toFixed(6)} ETH</p>
                    <span className={`text-xs px-2 py-0.5 rounded-full ${
                      tx.status === 'success' ? 'bg-emerald-500/20 text-emerald-400' : 'bg-red-500/20 text-red-400'
                    }`}>
                      {tx.status === 'success' ? 'Thành công' : 'Thất bại'}
                    </span>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}

// Verifications Content
function VerificationsContent({ 
  pendingDrivers, 
  loadingPending, 
  verifyMutation 
}: { 
  pendingDrivers: any[]; 
  loadingPending: boolean;
  verifyMutation: any;
}) {
  if (loadingPending) {
    return (
      <div className="flex items-center justify-center h-96">
        <Loader2 className="w-12 h-12 animate-spin text-amber-500" />
      </div>
    );
  }

  if (pendingDrivers.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center h-96 rounded-2xl bg-slate-800/50 backdrop-blur-sm border border-slate-700/50">
        <div className="w-20 h-20 rounded-full bg-emerald-500/20 flex items-center justify-center mb-4">
          <CheckCircle className="w-10 h-10 text-emerald-400" />
        </div>
        <h3 className="text-xl font-semibold text-white mb-2">Tất cả đã được xác minh!</h3>
        <p className="text-slate-400">Không có tài xế nào chờ xác minh</p>
      </div>
    );
  }

  return (
    <div className="space-y-4 animate-fadeIn">
      <div className="flex items-center justify-between mb-4">
        <p className="text-slate-400">
          Có <span className="text-white font-bold">{pendingDrivers.length}</span> tài xế chờ xác minh
        </p>
      </div>

      {pendingDrivers.map((driver: any, index: number) => (
        <div 
          key={driver.wallet_address}
          className="group rounded-2xl bg-slate-800/50 backdrop-blur-sm border border-slate-700/50 p-5 hover:border-amber-500/50 transition-all"
          style={{ animationDelay: `${index * 50}ms` }}
        >
          <div className="flex flex-col md:flex-row md:items-center gap-4">
            <div className="flex items-center gap-4 flex-1">
              <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-amber-500 to-orange-600 flex items-center justify-center shadow-lg shadow-amber-500/25">
                <Car className="w-7 h-7 text-white" />
              </div>
              <div className="flex-1">
                <div className="flex items-center gap-2 mb-1">
                  <h4 className="font-semibold text-white text-lg">{driver.name}</h4>
                  <span className="px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-400 text-xs font-medium">
                    Chờ xác minh
                  </span>
                </div>
                <p className="text-sm text-slate-400 font-mono">
                  {driver.wallet_address ? `${driver.wallet_address.slice(0, 10)}...${driver.wallet_address.slice(-6)}` : 'N/A'}
                </p>
                <div className="flex items-center gap-4 mt-2 text-sm">
                  <span className="flex items-center gap-1 text-slate-400">
                    <MapPin className="w-4 h-4" />
                    {driver.plate_number || 'Chưa có biển số'}
                  </span>
                  <span className="flex items-center gap-1 text-slate-400">
                    <Car className="w-4 h-4" />
                    {driver.vehicle_type || 'N/A'}
                  </span>
                </div>
              </div>
            </div>
            <div className="flex gap-2">
              <button
                onClick={() => verifyMutation.mutate({ address: driver.wallet_address, verified: true })}
                disabled={verifyMutation.isPending}
                className="group/btn flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-600 text-white font-medium shadow-lg shadow-emerald-500/25 hover:shadow-emerald-500/40 transition-all hover:scale-105 disabled:opacity-50 disabled:hover:scale-100"
              >
                {verifyMutation.isPending ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <CheckCircle className="w-4 h-4" />
                )}
                <span>Xác minh</span>
              </button>
              <button
                onClick={() => verifyMutation.mutate({ address: driver.wallet_address, verified: false })}
                disabled={verifyMutation.isPending}
                className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-slate-700/50 text-slate-300 font-medium border border-slate-600/50 hover:bg-red-500/20 hover:text-red-400 hover:border-red-500/50 transition-all"
              >
                <XCircle className="w-4 h-4" />
                <span>Từ chối</span>
              </button>
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

// Vehicle Verifications Content
function VehicleVerificationsContent({ 
  vehiclesData, 
  loadingVehicles, 
  verifyVehicleMutation,
  refetchVehicles
}: { 
  vehiclesData: any[]; 
  loadingVehicles: boolean;
  verifyVehicleMutation: any;
  refetchVehicles: any;
}) {
  if (loadingVehicles) {
    return (
      <div className="flex items-center justify-center h-96">
        <Loader2 className="w-12 h-12 animate-spin text-pink-500" />
      </div>
    );
  }

  if (vehiclesData.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center h-96 rounded-2xl bg-slate-800/50 backdrop-blur-sm border border-slate-700/50">
        <div className="w-20 h-20 rounded-full bg-emerald-500/20 flex items-center justify-center mb-4">
          <CheckCircle className="w-10 h-10 text-emerald-400" />
        </div>
        <h3 className="text-xl font-semibold text-white mb-2">Tất cả xe đã được xác minh!</h3>
        <p className="text-slate-400">Không có xe nào chờ xác minh</p>
      </div>
    );
  }

  return (
    <div className="space-y-4 animate-fadeIn">
      <div className="flex items-center justify-between">
        <p className="text-slate-400">
          Có <span className="text-white font-bold">{vehiclesData.length}</span> xe chờ xác minh
        </p>
        <button
          onClick={refetchVehicles}
          className="flex items-center gap-2 px-4 py-2 rounded-lg bg-slate-700/50 text-slate-300 hover:bg-slate-600/50 transition-colors"
        >
          <Loader2 className={`w-4 h-4 ${loadingVehicles ? 'animate-spin' : ''}`} />
          <span>Làm mới</span>
        </button>
      </div>

      {vehiclesData.map((vehicle: any, index: number) => (
        <div 
          key={vehicle.id}
          className="rounded-2xl bg-slate-800/50 backdrop-blur-sm border border-slate-700/50 p-5 hover:border-pink-500/50 transition-all"
          style={{ animationDelay: `${index * 50}ms` }}
        >
          <div className="flex flex-col md:flex-row md:items-center gap-4">
            <div className="flex items-center gap-4 flex-1">
              <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-pink-500 to-rose-600 flex items-center justify-center shadow-lg shadow-pink-500/25">
                <Car className="w-7 h-7 text-white" />
              </div>
              <div className="flex-1">
                <div className="flex items-center gap-2 mb-1">
                  <h4 className="font-semibold text-white text-lg">{vehicle.driver_name || 'Tài xế'}</h4>
                  <span className="px-2 py-0.5 rounded-full bg-pink-500/20 text-pink-400 text-xs font-medium">
                    Chờ xác minh
                  </span>
                </div>
                <p className="text-sm text-slate-400 font-mono">
                  {vehicle.driver_address ? `${vehicle.driver_address.slice(0, 10)}...${vehicle.driver_address.slice(-6)}` : 'N/A'}
                </p>
                <div className="flex items-center gap-4 mt-2 text-sm">
                  <span className="flex items-center gap-1 text-slate-400">
                    <Hash className="w-4 h-4" />
                    {vehicle.plate_number || 'N/A'}
                  </span>
                  <span className="flex items-center gap-1 text-slate-400">
                    <Car className="w-4 h-4" />
                    {vehicle.vehicle_type || 'N/A'}
                  </span>
                  <span className="flex items-center gap-1 text-amber-400">
                    <Star className="w-4 h-4" />
                    {vehicle.driver_rating?.toFixed(1) || 'Mới'}
                  </span>
                </div>
                {vehicle.license_image_hash && (
                  <p className="text-xs text-slate-500 mt-1 font-mono">GPLX: {vehicle.license_image_hash.slice(0, 20)}...</p>
                )}
              </div>
            </div>
            <div className="flex gap-2">
              <button
                onClick={() => verifyVehicleMutation.mutate({ id: vehicle.id, verified: true })}
                disabled={verifyVehicleMutation.isPending}
                className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-600 text-white font-medium shadow-lg shadow-emerald-500/25 hover:shadow-emerald-500/40 transition-all hover:scale-105 disabled:opacity-50"
              >
                {verifyVehicleMutation.isPending ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <CheckCircle className="w-4 h-4" />
                )}
                <span>Duyệt xe</span>
              </button>
              <button
                onClick={() => verifyVehicleMutation.mutate({ id: vehicle.id, verified: false })}
                disabled={verifyVehicleMutation.isPending}
                className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-slate-700/50 text-slate-300 border border-slate-600/50 hover:bg-red-500/20 hover:text-red-400 transition-all"
              >
                <XCircle className="w-4 h-4" />
                <span>Từ chối</span>
              </button>
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

// Disputes Content
function DisputesContent({ disputes, loadingDisputes, resolveMutation }: { 
  disputes: any[]; 
  loadingDisputes: boolean;
  resolveMutation: any;
}) {
  const [expandedId, setExpandedId] = useState<number | null>(null);
  const [shares, setShares] = useState<Record<number, { passenger: number; driver: number }>>({});

  if (loadingDisputes) {
    return (
      <div className="flex items-center justify-center h-96">
        <Loader2 className="w-12 h-12 animate-spin text-red-500" />
      </div>
    );
  }

  if (disputes.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center h-96 rounded-2xl bg-slate-800/50 backdrop-blur-sm border border-slate-700/50">
        <div className="w-20 h-20 rounded-full bg-emerald-500/20 flex items-center justify-center mb-4">
          <CheckCircle className="w-10 h-10 text-emerald-400" />
        </div>
        <h3 className="text-xl font-semibold text-white mb-2">Không có tranh chấp!</h3>
        <p className="text-slate-400">Hệ thống đang hoạt động tốt</p>
      </div>
    );
  }

  return (
    <div className="space-y-4 animate-fadeIn">
      {disputes.map((dispute: any, index: number) => (
        <div 
          key={dispute.id}
          className={`rounded-2xl bg-slate-800/50 backdrop-blur-sm border transition-all overflow-hidden ${
            expandedId === dispute.id ? 'border-red-500/50' : 'border-slate-700/50'
          }`}
          style={{ animationDelay: `${index * 50}ms` }}
        >
          <button
            onClick={() => setExpandedId(expandedId === dispute.id ? null : dispute.id)}
            className="w-full p-5 flex items-center justify-between hover:bg-slate-700/30 transition-colors"
          >
            <div className="flex items-center gap-4">
              <div className="w-12 h-12 rounded-xl bg-red-500/20 flex items-center justify-center">
                <AlertTriangle className="w-6 h-6 text-red-400" />
              </div>
              <div className="text-left">
                <div className="flex items-center gap-2 mb-1">
                  <span className="font-semibold text-white">#{dispute.ride_id}</span>
                  <span className="px-2 py-0.5 rounded-full bg-red-500/20 text-red-400 text-xs">
                    Tranh chấp
                  </span>
                </div>
                <p className="text-sm text-slate-400 flex items-center gap-1">
                  <MapPin className="w-3 h-3" />
                  {dispute.pickup_location} → {dispute.dropoff_location}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-4">
              <div className="text-right">
                <p className="font-bold text-amber-400">
                  {(Number(dispute.fare) > 1e12 ? (Number(dispute.fare) / 1e18) : Number(dispute.fare)).toFixed(4)} ETH
                </p>
                <p className="text-xs text-slate-500">{dispute.reason}</p>
              </div>
              <ChevronRight className={`w-5 h-5 text-slate-400 transition-transform ${expandedId === dispute.id ? 'rotate-90' : ''}`} />
            </div>
          </button>

          {expandedId === dispute.id && (
            <div className="px-5 pb-5 border-t border-slate-700/50 pt-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-4">
                <div className="p-4 rounded-xl bg-slate-900/50 border border-slate-700/50">
                  <p className="text-xs text-slate-400 mb-1">Người khiếu nại</p>
                  <p className="font-mono text-sm text-white">
                    {dispute.raised_by ? `${dispute.raised_by.slice(0, 10)}...${dispute.raised_by.slice(-6)}` : 'N/A'}
                  </p>
                </div>
                <div className="p-4 rounded-xl bg-slate-900/50 border border-slate-700/50">
                  <p className="text-xs text-slate-400 mb-1">Lý do</p>
                  <p className="text-sm text-white">{dispute.reason}</p>
                </div>
              </div>

              <div className="p-4 rounded-xl bg-gradient-to-r from-red-500/10 to-orange-500/10 border border-red-500/20">
                <p className="text-sm text-slate-300 mb-3">Phân chia hoàn tiền:</p>
                <div className="grid grid-cols-2 gap-4 mb-4">
                  <div>
                    <label className="text-xs text-slate-400 block mb-1">Khách hàng (%)</label>
                    <input
                      type="number"
                      value={shares[dispute.id]?.passenger ?? 50}
                      onChange={(e) => {
                        const val = Math.max(0, Math.min(100, Number(e.target.value)));
                        setShares({ ...shares, [dispute.id]: { passenger: val, driver: 100 - val } });
                      }}
                      className="w-full px-3 py-2 rounded-lg bg-slate-800 border border-slate-600 text-white focus:border-red-500 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="text-xs text-slate-400 block mb-1">Tài xế (%)</label>
                    <input
                      type="number"
                      value={shares[dispute.id]?.driver ?? 50}
                      onChange={(e) => {
                        const val = Math.max(0, Math.min(100, Number(e.target.value)));
                        setShares({ ...shares, [dispute.id]: { passenger: 100 - val, driver: val } });
                      }}
                      className="w-full px-3 py-2 rounded-lg bg-slate-800 border border-slate-600 text-white focus:border-red-500 focus:outline-none"
                    />
                  </div>
                </div>
                <button
                  onClick={() => {
                    const share = shares[dispute.id] || { passenger: 50, driver: 50 };
                    resolveMutation.mutate({ id: dispute.id, passengerShare: share.passenger, driverShare: share.driver });
                  }}
                  disabled={resolveMutation.isPending}
                  className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-red-500 to-orange-600 text-white font-medium hover:shadow-lg hover:shadow-red-500/25 transition-all disabled:opacity-50"
                >
                  {resolveMutation.isPending ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <FileText className="w-4 h-4" />
                  )}
                  <span>Xác nhận giải quyết</span>
                </button>
              </div>
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

// Users Management Tab (Keeping this component mostly the same but with enhanced styling)
function UsersManagementTab({
  users,
  isLoading,
  onRefresh,
  onSearch,
  searchValue,
  filter,
  onFilterChange,
  onCreateUser,
  onUpdateUser,
  onDeleteUser,
  isCreating,
  isUpdating,
  isDeleting,
}: {
  users: any[];
  isLoading: boolean;
  onRefresh: () => void;
  onSearch: (value: string) => void;
  searchValue: string;
  filter: 'all' | 'passenger' | 'driver';
  onFilterChange: (filter: 'all' | 'passenger' | 'driver') => void;
  onCreateUser: (data: { walletAddress: string; email: string; password: string; name: string; role: string }) => void;
  onUpdateUser: ({ walletAddress, data }: { walletAddress: string; data: { name?: string; email?: string; is_verified?: boolean } }) => void;
  onDeleteUser: (walletAddress: string) => void;
  isCreating: boolean;
  isUpdating: boolean;
  isDeleting: boolean;
}) {
  const [showAddModal, setShowAddModal] = useState(false);
  const [editingUser, setEditingUser] = useState<any>(null);
  const [newUser, setNewUser] = useState({
    walletAddress: '',
    email: '',
    password: '',
    name: '',
    role: 'passenger',
  });

  const handleCreateUser = () => {
    onCreateUser(newUser);
    setNewUser({ walletAddress: '', email: '', password: '', name: '', role: 'passenger' });
    setShowAddModal(false);
  };

  const handleUpdateUser = () => {
    if (editingUser) {
      onUpdateUser({
        walletAddress: editingUser.wallet_address,
        data: {
          name: editingUser.name,
          email: editingUser.email,
          is_verified: editingUser.is_verified === 1,
        },
      });
      setEditingUser(null);
    }
  };

  return (
    <div className="space-y-6 animate-fadeIn">
      {/* Header */}
      <div className="flex flex-col sm:flex-row gap-4 items-start sm:items-center justify-between">
        <div>
          <h2 className="text-xl font-semibold text-white">Quản lý người dùng</h2>
          <p className="text-sm text-slate-400">{users.length} người dùng</p>
        </div>
        <div className="flex gap-2">
          <button onClick={onRefresh} className="flex items-center gap-2 px-4 py-2 rounded-xl bg-slate-700/50 text-slate-300 hover:bg-slate-600/50 transition-colors border border-slate-600/50">
            <Loader2 className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
            <span>Làm mới</span>
          </button>
          <button onClick={() => setShowAddModal(true)} className="flex items-center gap-2 px-5 py-2 rounded-xl bg-gradient-to-r from-violet-500 to-purple-600 text-white font-medium shadow-lg shadow-violet-500/25 hover:shadow-violet-500/40 transition-all">
            <UserPlus className="w-4 h-4" />
            <span>Thêm mới</span>
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-col sm:flex-row gap-4 items-start sm:items-center justify-between">
        <div className="relative flex-1 max-w-md">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
          <input
            type="text"
            placeholder="Tìm kiếm..."
            value={searchValue}
            onChange={(e) => onSearch(e.target.value)}
            className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-slate-800/50 border border-slate-700/50 text-white placeholder-slate-400 focus:border-violet-500 focus:outline-none transition-colors"
          />
        </div>
        <div className="flex gap-2">
          {(['all', 'passenger', 'driver'] as const).map((f) => (
            <button
              key={f}
              onClick={() => onFilterChange(f)}
              className={`px-4 py-2 rounded-xl text-sm font-medium transition-all ${
                filter === f
                  ? 'bg-gradient-to-r from-violet-500 to-purple-600 text-white shadow-lg'
                  : 'bg-slate-800/50 text-slate-400 hover:text-white border border-slate-700/50'
              }`}
            >
              {f === 'all' ? 'Tất cả' : f === 'passenger' ? 'Khách hàng' : 'Tài xế'}
            </button>
          ))}
        </div>
      </div>

      {/* Users Grid */}
      {isLoading ? (
        <div className="flex items-center justify-center h-64">
          <Loader2 className="w-12 h-12 animate-spin text-violet-500" />
        </div>
      ) : users.length === 0 ? (
        <div className="flex flex-col items-center justify-center h-64 rounded-2xl bg-slate-800/50 backdrop-blur-sm border border-slate-700/50">
          <Users className="w-12 h-12 text-slate-500 mb-3" />
          <p className="text-slate-400">Không tìm thấy người dùng</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {users.map((user, index) => (
            <div 
              key={user.id}
              className="rounded-2xl bg-slate-800/50 backdrop-blur-sm border border-slate-700/50 p-5 hover:border-slate-600/50 transition-all group"
              style={{ animationDelay: `${index * 30}ms` }}
            >
              <div className="flex items-start justify-between mb-4">
                <div className="flex items-center gap-3">
                  <div className={`w-12 h-12 rounded-xl flex items-center justify-center ${
                    user.role === 'driver' 
                      ? 'bg-gradient-to-br from-emerald-500 to-teal-600' 
                      : 'bg-gradient-to-br from-violet-500 to-purple-600'
                  }`}>
                    {user.role === 'driver' ? (
                      <Car className="w-6 h-6 text-white" />
                    ) : (
                      <Users className="w-6 h-6 text-white" />
                    )}
                  </div>
                  <div>
                    <h4 className="font-semibold text-white">{user.name}</h4>
                    <p className="text-xs text-slate-400">{user.email}</p>
                  </div>
                </div>
                <span className={`px-2 py-1 rounded-full text-xs font-medium ${
                  user.role === 'driver' ? 'bg-emerald-500/20 text-emerald-400' : 'bg-violet-500/20 text-violet-400'
                }`}>
                  {user.role === 'driver' ? 'Tài xế' : 'Khách'}
                </span>
              </div>

              <div className="space-y-2 mb-4">
                <div className="flex items-center justify-between text-sm">
                  <span className="text-slate-400">Trạng thái</span>
                  {user.role === 'driver' ? (
                    <button
                      onClick={() => onUpdateUser({
                        walletAddress: user.wallet_address,
                        data: { is_verified: user.is_verified !== 1 },
                      })}
                      className={`px-2 py-1 rounded-full text-xs font-medium transition-colors ${
                        user.is_verified === 1
                          ? 'bg-emerald-500/20 text-emerald-400 hover:bg-emerald-500/30'
                          : 'bg-amber-500/20 text-amber-400 hover:bg-amber-500/30'
                      }`}
                    >
                      {user.is_verified === 1 ? 'Đã xác minh' : 'Chưa xác minh'}
                    </button>
                  ) : (
                    <span className="text-violet-400">Khách hàng</span>
                  )}
                </div>
                <div className="flex items-center justify-between text-sm">
                  <span className="text-slate-400">Đánh giá</span>
                  <span className="text-amber-400">
                    {user.rating ? `${Number(user.rating).toFixed(1)} ⭐` : 'Chưa có'}
                  </span>
                </div>
                <div className="flex items-center justify-between text-sm">
                  <span className="text-slate-400">Ngày tạo</span>
                  <span className="text-slate-300">{new Date(user.created_at).toLocaleDateString('vi-VN')}</span>
                </div>
              </div>

              <div className="flex gap-2 pt-3 border-t border-slate-700/50">
                <button
                  onClick={() => setEditingUser({ ...user })}
                  className="flex-1 flex items-center justify-center gap-1 px-3 py-2 rounded-lg bg-slate-700/50 text-slate-300 hover:bg-slate-600/50 transition-colors text-sm"
                >
                  <Edit2 className="w-3 h-3" />
                  <span>Sửa</span>
                </button>
                <button
                  onClick={() => onDeleteUser(user.wallet_address)}
                  className="flex items-center justify-center gap-1 px-3 py-2 rounded-lg bg-red-500/10 text-red-400 hover:bg-red-500/20 transition-colors text-sm"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Add User Modal */}
      {showAddModal && (
        <div className="fixed inset-0 bg-black/70 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-slate-800/95 backdrop-blur-xl border border-slate-700/50 p-6 space-y-4 animate-fadeIn">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-semibold text-white">Thêm người dùng mới</h3>
              <button onClick={() => setShowAddModal(false)} className="p-1 rounded-lg hover:bg-slate-700/50 transition-colors">
                <X className="w-5 h-5 text-slate-400" />
              </button>
            </div>
            <div className="space-y-4">
              <div>
                <label className="text-sm text-slate-400 block mb-1">Địa chỉ ví</label>
                <input
                  type="text"
                  value={newUser.walletAddress}
                  onChange={(e) => setNewUser({ ...newUser, walletAddress: e.target.value })}
                  placeholder="0x..."
                  className="w-full px-4 py-2.5 rounded-xl bg-slate-900/50 border border-slate-700/50 text-white placeholder-slate-400 focus:border-violet-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="text-sm text-slate-400 block mb-1">Email</label>
                <input
                  type="email"
                  value={newUser.email}
                  onChange={(e) => setNewUser({ ...newUser, email: e.target.value })}
                  placeholder="email@example.com"
                  className="w-full px-4 py-2.5 rounded-xl bg-slate-900/50 border border-slate-700/50 text-white placeholder-slate-400 focus:border-violet-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="text-sm text-slate-400 block mb-1">Mật khẩu</label>
                <input
                  type="password"
                  value={newUser.password}
                  onChange={(e) => setNewUser({ ...newUser, password: e.target.value })}
                  placeholder="••••••••"
                  className="w-full px-4 py-2.5 rounded-xl bg-slate-900/50 border border-slate-700/50 text-white placeholder-slate-400 focus:border-violet-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="text-sm text-slate-400 block mb-1">Tên</label>
                <input
                  type="text"
                  value={newUser.name}
                  onChange={(e) => setNewUser({ ...newUser, name: e.target.value })}
                  placeholder="Nguyễn Văn A"
                  className="w-full px-4 py-2.5 rounded-xl bg-slate-900/50 border border-slate-700/50 text-white placeholder-slate-400 focus:border-violet-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="text-sm text-slate-400 block mb-1">Vai trò</label>
                <select
                  value={newUser.role}
                  onChange={(e) => setNewUser({ ...newUser, role: e.target.value })}
                  className="w-full px-4 py-2.5 rounded-xl bg-slate-900/50 border border-slate-700/50 text-white focus:border-violet-500 focus:outline-none"
                >
                  <option value="passenger">Khách hàng</option>
                  <option value="driver">Tài xế</option>
                </select>
              </div>
            </div>
            <div className="flex gap-2 pt-2">
              <button onClick={() => setShowAddModal(false)} className="flex-1 px-4 py-2.5 rounded-xl bg-slate-700/50 text-slate-300 hover:bg-slate-600/50 transition-colors">
                Hủy
              </button>
              <button
                onClick={handleCreateUser}
                disabled={isCreating || !newUser.email || !newUser.password || !newUser.name}
                className="flex-1 flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-violet-500 to-purple-600 text-white font-medium disabled:opacity-50"
              >
                {isCreating ? <Loader2 className="w-4 h-4 animate-spin" /> : <UserPlus className="w-4 h-4" />}
                <span>Tạo</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Edit User Modal */}
      {editingUser && (
        <div className="fixed inset-0 bg-black/70 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-slate-800/95 backdrop-blur-xl border border-slate-700/50 p-6 space-y-4 animate-fadeIn">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-semibold text-white">Chỉnh sửa người dùng</h3>
              <button onClick={() => setEditingUser(null)} className="p-1 rounded-lg hover:bg-slate-700/50 transition-colors">
                <X className="w-5 h-5 text-slate-400" />
              </button>
            </div>
            <div className="space-y-4">
              <div>
                <label className="text-sm text-slate-400 block mb-1">Địa chỉ ví</label>
                <input
                  type="text"
                  value={editingUser.wallet_address}
                  disabled
                  className="w-full px-4 py-2.5 rounded-xl bg-slate-900/50 border border-slate-700/50 text-slate-400 cursor-not-allowed"
                />
              </div>
              <div>
                <label className="text-sm text-slate-400 block mb-1">Email</label>
                <input
                  type="email"
                  value={editingUser.email}
                  onChange={(e) => setEditingUser({ ...editingUser, email: e.target.value })}
                  className="w-full px-4 py-2.5 rounded-xl bg-slate-900/50 border border-slate-700/50 text-white focus:border-violet-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="text-sm text-slate-400 block mb-1">Tên</label>
                <input
                  type="text"
                  value={editingUser.name}
                  onChange={(e) => setEditingUser({ ...editingUser, name: e.target.value })}
                  className="w-full px-4 py-2.5 rounded-xl bg-slate-900/50 border border-slate-700/50 text-white focus:border-violet-500 focus:outline-none"
                />
              </div>
              {editingUser.role === 'driver' && (
                <div>
                  <label className="text-sm text-slate-400 block mb-1">Trạng thái xác minh</label>
                  <select
                    value={editingUser.is_verified}
                    onChange={(e) => setEditingUser({ ...editingUser, is_verified: Number(e.target.value) })}
                    className="w-full px-4 py-2.5 rounded-xl bg-slate-900/50 border border-slate-700/50 text-white focus:border-violet-500 focus:outline-none"
                  >
                    <option value={1}>Đã xác minh</option>
                    <option value={0}>Chưa xác minh</option>
                  </select>
                </div>
              )}
            </div>
            <div className="flex gap-2 pt-2">
              <button onClick={() => setEditingUser(null)} className="flex-1 px-4 py-2.5 rounded-xl bg-slate-700/50 text-slate-300 hover:bg-slate-600/50 transition-colors">
                Hủy
              </button>
              <button
                onClick={handleUpdateUser}
                disabled={isUpdating}
                className="flex-1 flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-violet-500 to-purple-600 text-white font-medium disabled:opacity-50"
              >
                {isUpdating ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle className="w-4 h-4" />}
                <span>Lưu</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
