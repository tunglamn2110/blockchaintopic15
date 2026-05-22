import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAppStore } from '@/stores/appStore';
import { web3Service } from '@/services/web3';
import { authApi } from '@/services/api';
import { Car, User, Shield, Loader2, AlertCircle, Lock, UserCircle, Eye, EyeOff, Mail } from 'lucide-react';
import toast from 'react-hot-toast';
import { Role } from '@/types';

type AuthStep = 'role' | 'auth';
type AuthMode = 'login' | 'register';

export default function LoginPage() {
  const navigate = useNavigate();
  const { wallet, setWallet, setUser, setCurrentRole } = useAppStore();
  const [isConnecting, setIsConnecting] = useState(false);
  const [step, setStep] = useState<AuthStep>('role');
  const [selectedRole, setSelectedRole] = useState<Role | null>(null);
  const [authMode, setAuthMode] = useState<AuthMode>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const roles = [
    {
      id: Role.Passenger,
      label: 'Hành khách',
      description: 'Đặt xe và di chuyển',
      icon: User,
      gradient: 'from-blue-500 to-blue-600',
      bgHover: 'hover:from-blue-500/20 hover:to-blue-600/20',
    },
    {
      id: Role.Driver,
      label: 'Tài xế',
      description: 'Nhận chuyến và kiếm thu nhập',
      icon: Car,
      gradient: 'from-emerald-500 to-emerald-600',
      bgHover: 'hover:from-emerald-500/20 hover:to-emerald-600/20',
    },
    {
      id: Role.Admin,
      label: 'Quản trị',
      description: 'Quản lý hệ thống',
      icon: Shield,
      gradient: 'from-purple-500 to-purple-600',
      bgHover: 'hover:from-purple-500/20 hover:to-purple-600/20',
    },
  ];

  const handleSelectRole = async (role: Role) => {
    setSelectedRole(role);
    setStep('auth');
    setAuthMode('login');
    // Wallet connection is now optional - user can connect later if needed
  };

  const handleConnectWallet = async () => {
    setIsConnecting(true);
    try {
      const address = await web3Service.connect();
      if (!address) throw new Error('Không thể lấy địa chỉ ví');
      const balance = await web3Service.getBalance(address);
      const chainId = await web3Service.getChainId();

      setWallet({
        address,
        isConnected: true,
        balance,
        chainId,
      });

      // Don't auto-login - let user enter credentials
      setAuthMode('login');
    } catch (error: any) {
      toast.error(error.message || 'Kết nối ví thất bại');
      setStep('role');
    } finally {
      setIsConnecting(false);
    }
  };

  const handleLogin = async () => {
    if (!email.trim() || !password.trim()) {
      toast.error('Vui lòng điền đầy đủ thông tin');
      return;
    }

    setIsSubmitting(true);

    try {
      // Login by email/password only (wallet is optional)
      const response = await authApi.login(email.trim(), password);

      if (response.success && response.data) {
        // Check if role matches selection
        if (selectedRole === Role.Admin && response.data.role !== 'admin') {
          toast.error('Email này không phải tài khoản admin');
          setIsSubmitting(false);
          return;
        }

        if (selectedRole === Role.Passenger && response.data.role !== 'passenger') {
          toast.error('Email này không phải tài khoản hành khách. Bạn đã đăng ký với vai trò ' + response.data.role);
          setIsSubmitting(false);
          return;
        }

        if (selectedRole === Role.Driver && response.data.role !== 'driver') {
          toast.error('Email này không phải tài khoản tài xế. Bạn đã đăng ký với vai trò ' + response.data.role);
          setIsSubmitting(false);
          return;
        }

        // Set user and navigate
        setUser(response.data);
        setCurrentRole(selectedRole as Role);
        toast.success('Đăng nhập thành công!');
        navigate('/');
      } else if (response.error) {
        toast.error(response.error);
      }
    } catch (error: any) {
      console.error('Login error:', error);
      toast.error(error.message || 'Đăng nhập thất bại');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleRegister = async () => {
    if (!name.trim() || !email.trim() || !password.trim() || !confirmPassword.trim()) {
      toast.error('Vui lòng điền đầy đủ thông tin');
      return;
    }

    if (selectedRole === Role.Admin) {
      toast.error('Tài khoản quản trị không thể tự đăng ký. Vui lòng dùng tài khoản admin có sẵn để đăng nhập.');
      return;
    }

    // Validate email format
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email)) {
      toast.error('Email không hợp lệ');
      return;
    }

    if (password !== confirmPassword) {
      toast.error('Mật khẩu xác nhận không khớp');
      return;
    }

    if (password.length < 6) {
      toast.error('Mật khẩu phải có ít nhất 6 ký tự');
      return;
    }

    setIsSubmitting(true);
    toast.loading('Đang đăng ký tài khoản...', { id: 'api-register' });

    try {
      // If wallet is connected, pass wallet address; otherwise register without wallet
      const walletAddress = wallet.isConnected ? wallet.address || undefined : undefined;

      // Register user on API (wallet is optional now)
      const response = await authApi.register(
        walletAddress,
        email.trim(),
        password,
        name.trim(),
        selectedRole!
      );

      toast.dismiss('api-register');

      if (response.success && response.data) {
        // If wallet is connected, also register on blockchain
        if (wallet.isConnected && wallet.address) {
          toast.loading('Đang kết nối blockchain...', { id: 'bc-register' });
          try {
            await web3Service.registerUser(name.trim(), selectedRole as 'passenger' | 'driver');
            toast.success('Đã kết nối ví với blockchain!', { id: 'bc-register' });
          } catch (bcError: any) {
            console.warn('Blockchain registration failed:', bcError.message);
            toast.dismiss('bc-register');
          }
        }

        setUser(response.data);
        setCurrentRole(selectedRole as Role);
        toast.success('Đăng ký thành công!');
        navigate('/');
      } else if (response.error) {
        toast.error(response.error);
      }
    } catch (error: any) {
      console.error('Registration error:', error);
      toast.error(error.message || 'Đăng ký thất bại');
    } finally {
      toast.dismiss('bc-register');
      toast.dismiss('api-register');
      setIsSubmitting(false);
    }
  };

  const handleBack = () => {
    setStep('role');
    setName('');
    setEmail('');
    setPassword('');
    setConfirmPassword('');
  };

  const resetForm = () => {
    setName('');
    setEmail('');
    setPassword('');
    setConfirmPassword('');
  };

  return (
    <div className="min-h-screen bg-background flex flex-col items-center justify-center p-4">
      {/* Background Elements */}
      <div className="absolute inset-0 overflow-hidden pointer-events-none">
        <div className="absolute top-1/4 -left-1/4 w-96 h-96 bg-primary/10 rounded-full blur-3xl" />
        <div className="absolute bottom-1/4 -right-1/4 w-96 h-96 bg-secondary/10 rounded-full blur-3xl" />
      </div>

      <div className="relative w-full max-w-md">
        {/* Logo */}
        <div className="text-center mb-8 animate-in">
          <div className="inline-flex items-center justify-center w-20 h-20 bg-primary rounded-2xl mb-4 shadow-lg shadow-primary/25">
            <Car className="w-10 h-10 text-white" />
          </div>
          <h1 className="text-4xl font-bold text-white mb-2">RideChain</h1>
          <p className="text-slate-400">Hệ thống gọi xe phi tập trung trên Blockchain</p>
        </div>

        {/* Main Card */}
        <div className="card p-6 animate-in" style={{ animationDelay: '100ms' }}>
          {/* Step 1: Role Selection */}
          {step === 'role' && (
            <div>
              <div className="text-center mb-6">
                <h2 className="text-2xl font-semibold text-white mb-2">Chọn vai trò của bạn</h2>
                <p className="text-slate-400 text-sm">Bạn muốn tham gia với vai trò nào?</p>
              </div>

              <div className="space-y-3">
                {roles.map((role) => (
                  <button
                    key={role.id}
                    onClick={() => handleSelectRole(role.id)}
                    className={`w-full flex items-center gap-4 p-4 rounded-xl border-2 border-slate-600 
                      bg-surface-light/50 ${role.bgHover} hover:border-primary transition-all duration-200
                      group`}
                  >
                    <div className={`w-14 h-14 rounded-xl bg-gradient-to-br ${role.gradient} 
                      flex items-center justify-center shadow-lg group-hover:scale-105 transition-transform`}>
                      <role.icon className="w-7 h-7 text-white" />
                    </div>
                    <div className="text-left flex-1">
                      <p className="font-semibold text-white text-lg">{role.label}</p>
                      <p className="text-sm text-slate-400">{role.description}</p>
                    </div>
                    <div className="w-6 h-6 rounded-full border-2 border-slate-500 group-hover:border-primary transition-colors">
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Step 2: Auth Forms */}
          {step === 'auth' && (
            <div>
              {/* Role Header */}
              <div className="flex items-center gap-3 mb-6 pb-4 border-b border-slate-700">
                {selectedRole && (
                  <>
                    <div className={`w-12 h-12 rounded-xl bg-gradient-to-br ${
                      roles.find(r => r.id === selectedRole)?.gradient
                    } flex items-center justify-center`}>
                      {(() => {
                        const role = roles.find(r => r.id === selectedRole);
                        const Icon = role?.icon;
                        return Icon ? <Icon className="w-6 h-6 text-white" /> : null;
                      })()}
                    </div>
                    <div>
                      <p className="text-sm text-slate-400">Đăng nhập với vai trò</p>
                      <p className="font-semibold text-white">{roles.find(r => r.id === selectedRole)?.label}</p>
                    </div>
                  </>
                )}
                <button
                  onClick={handleBack}
                  className="ml-auto text-sm text-slate-400 hover:text-white transition-colors"
                >
                  ← Thay đổi
                </button>
              </div>

              {/* Wallet Status - Optional */}
              {wallet.isConnected ? (
                <div className="mb-4 p-3 bg-surface-light/50 rounded-lg flex items-center gap-2">
                  <div className="w-2 h-2 rounded-full bg-green-500 animate-pulse" />
                  <span className="text-sm text-slate-300">
                    Ví: <span className="font-mono text-slate-400">{wallet.address?.slice(0, 8)}...{wallet.address?.slice(-6)}</span>
                  </span>
                  <span className="ml-auto text-xs text-green-400">Đã kết nối</span>
                </div>
              ) : (
                <div className="mb-4 p-3 bg-surface-light/50 rounded-lg flex items-center gap-2">
                  <div className="w-2 h-2 rounded-full bg-slate-500" />
                  <span className="text-sm text-slate-400">
                    Ví: Chưa kết nối
                  </span>
                  <button
                    onClick={handleConnectWallet}
                    disabled={isConnecting}
                    className="ml-auto text-xs text-primary hover:text-primary/80 font-medium"
                  >
                    {isConnecting ? 'Đang kết nối...' : 'Kết nối ví'}
                  </button>
                </div>
              )}

              {/* Tab Switcher */}
              <div className="flex bg-surface-light rounded-xl p-1 mb-6">
                <button
                  onClick={() => { setAuthMode('login'); resetForm(); }}
                  className={`flex-1 py-2.5 px-4 rounded-lg font-medium transition-all ${
                    authMode === 'login'
                      ? 'bg-primary text-white shadow-lg'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Đăng nhập
                </button>
                <button
                  onClick={() => { setAuthMode('register'); resetForm(); }}
                  className={`flex-1 py-2.5 px-4 rounded-lg font-medium transition-all ${
                    authMode === 'register'
                      ? 'bg-primary text-white shadow-lg'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Đăng ký
                </button>
              </div>

              {/* Login Form */}
              {authMode === 'login' && (
                <div className="space-y-4">
                  <div>
                    <label className="block text-sm font-medium text-slate-300 mb-2">
                      Email
                    </label>
                    <div className="relative">
                      <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-400" />
                      <input
                        type="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="email@example.com"
                        className="input-field pl-11"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-slate-300 mb-2">
                      Mật khẩu
                    </label>
                    <div className="relative">
                      <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-400" />
                      <input
                        type={showPassword ? 'text' : 'password'}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Nhập mật khẩu"
                        className="input-field pl-11 pr-11"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword(!showPassword)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
                      >
                        {showPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                      </button>
                    </div>
                  </div>

                  <button
                    onClick={handleLogin}
                    disabled={isSubmitting}
                    className="btn-primary w-full flex items-center justify-center gap-2 py-3.5 text-base mt-2"
                  >
                    {isSubmitting ? (
                      <Loader2 className="w-5 h-5 animate-spin" />
                    ) : (
                      <span>Đăng nhập</span>
                    )}
                  </button>

                  <p className="text-center text-sm text-slate-400 mt-4">
                    Chưa có tài khoản?{' '}
                    <button
                      onClick={() => { setAuthMode('register'); resetForm(); }}
                      className="text-primary hover:underline font-medium"
                    >
                      Đăng ký ngay
                    </button>
                  </p>
                </div>
              )}

              {/* Register Form */}
              {authMode === 'register' && (
                <div className="space-y-4">
                  <div>
                    <label className="block text-sm font-medium text-slate-300 mb-2">
                      Tên hiển thị
                    </label>
                    <div className="relative">
                      <UserCircle className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-400" />
                      <input
                        type="text"
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        placeholder="Nhập tên của bạn"
                        className="input-field pl-11"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-slate-300 mb-2">
                      Email
                    </label>
                    <div className="relative">
                      <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-400" />
                      <input
                        type="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="email@example.com"
                        className="input-field pl-11"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-slate-300 mb-2">
                      Mật khẩu
                    </label>
                    <div className="relative">
                      <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-400" />
                      <input
                        type={showPassword ? 'text' : 'password'}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Ít nhất 6 ký tự"
                        className="input-field pl-11 pr-11"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword(!showPassword)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
                      >
                        {showPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                      </button>
                    </div>
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-slate-300 mb-2">
                      Xác nhận mật khẩu
                    </label>
                    <div className="relative">
                      <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-400" />
                      <input
                        type={showPassword ? 'text' : 'password'}
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        placeholder="Nhập lại mật khẩu"
                        className="input-field pl-11"
                      />
                    </div>
                  </div>

                  <button
                    onClick={handleRegister}
                    disabled={isSubmitting}
                    className="btn-primary w-full flex items-center justify-center gap-2 py-3.5 text-base mt-2"
                  >
                    {isSubmitting ? (
                      <Loader2 className="w-5 h-5 animate-spin" />
                    ) : (
                      <span>Tạo tài khoản</span>
                    )}
                  </button>

                  <p className="text-center text-sm text-slate-400 mt-4">
                    Đã có tài khoản?{' '}
                    <button
                      onClick={() => { setAuthMode('login'); resetForm(); }}
                      className="text-primary hover:underline font-medium"
                    >
                      Đăng nhập
                    </button>
                  </p>
                </div>
              )}

              {/* Optional: Connect wallet button in register form */}
              {!wallet.isConnected && authMode === 'register' && (
                <div className="p-3 bg-surface-light/50 rounded-lg flex items-center gap-3">
                  <AlertCircle className="w-4 h-4 text-slate-400 flex-shrink-0" />
                  <p className="text-xs text-slate-400 flex-1">
                    Kết nối ví MetaMask để sử dụng thanh toán blockchain. Bạn có thể bỏ qua bước này.
                  </p>
                  <button
                    onClick={handleConnectWallet}
                    disabled={isConnecting}
                    className="text-xs text-primary hover:text-primary/80 font-medium whitespace-nowrap"
                  >
                    {isConnecting ? 'Đang kết nối...' : 'Kết nối ví'}
                  </button>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Features */}
        {step === 'role' && (
          <div className="mt-8 grid grid-cols-3 gap-4 animate-in" style={{ animationDelay: '200ms' }}>
            {[
              { icon: '🔒', title: 'Bảo mật', desc: 'Blockchain' },
              { icon: '💰', title: 'Tiết kiệm', desc: 'Không trung gian' },
              { icon: '⭐', title: 'Minh bạch', desc: '100%' },
            ].map((feature, index) => (
              <div key={index} className="text-center p-4 bg-surface/50 rounded-xl">
                <div className="text-2xl mb-2">{feature.icon}</div>
                <p className="text-sm font-medium text-white">{feature.title}</p>
                <p className="text-xs text-slate-400">{feature.desc}</p>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
