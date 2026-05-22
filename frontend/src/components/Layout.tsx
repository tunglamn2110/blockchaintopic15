import { Outlet, Link, useLocation } from 'react-router-dom';
import { useAppStore } from '@/stores/appStore';
import { web3Service } from '@/services/web3';
import { authApi } from '@/services/api';
import { 
  Home, 
  Car, 
  Search, 
  Shield, 
  User, 
  LogOut,
  Menu,
  X,
  Wallet,
  Loader2,
} from 'lucide-react';
import { useState, useEffect } from 'react';
import toast from 'react-hot-toast';

export default function Layout() {
  const location = useLocation();
  const { wallet, userState, setWallet, resetAll } = useAppStore();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [isConnecting, setIsConnecting] = useState(false);

  // Auto-connect if wallet was previously connected
  useEffect(() => {
    const connectWallet = async () => {
      const savedWallet = localStorage.getItem('ridechain-wallet');
      if (savedWallet && !web3Service.isConnected()) {
        try {
          const ethereum = (window as any).ethereum;
          if (ethereum) {
            const address = await web3Service.connect(ethereum);
            const balance = await web3Service.getBalance(address);
            const chainId = await web3Service.getChainId();
            setWallet({
              address,
              isConnected: true,
              balance,
              chainId,
            });
          }
        } catch (error) {
          console.error('Failed to reconnect:', error);
        }
      }
    };
    connectWallet();
  }, []);

  // Refresh balance periodically when connected
  useEffect(() => {
    if (!wallet.isConnected) return;

    const refreshBalance = async () => {
      try {
        const balance = await web3Service.getBalance(wallet.address!);
        setWallet({
          ...wallet,
          balance,
        });
      } catch (error) {
        console.error('Failed to refresh balance:', error);
      }
    };

    // Refresh every 5 seconds
    const interval = setInterval(refreshBalance, 5000);
    return () => clearInterval(interval);
  }, [wallet.isConnected, wallet.address]);

  const handleConnect = async () => {
    const ethereum = (window as any).ethereum;
    
    if (!ethereum) {
      toast.error('Vui lòng cài đặt MetaMask!');
      return;
    }

    setIsConnecting(true);
    try {
      const address = await web3Service.connect(ethereum);
      const balance = await web3Service.getBalance(address);
      const chainId = await web3Service.getChainId();
      
      setWallet({
        address,
        isConnected: true,
        balance,
        chainId,
      });
      localStorage.setItem('ridechain-wallet', address);

      // Auto-link wallet to user if they have an account without wallet
      if (userState.user && !userState.user.wallet_address) {
        try {
          const linkResponse = await authApi.linkWallet(
            userState.user.email,
            address
          );
          if (linkResponse.success && linkResponse.data) {
            useAppStore.getState().setUser(linkResponse.data);
            toast.success('Đã liên kết ví với tài khoản!');
          }
        } catch (linkError: any) {
          // If link fails, just continue - user might need to login again
          console.warn('Auto-link wallet failed:', linkError);
        }
      }
      
      // Listen for account changes
      ethereum.on('accountsChanged', async (newAccounts: string[]) => {
        if (newAccounts.length === 0) {
          handleDisconnect();
        } else {
          const nextAddress = await web3Service.connect(ethereum);
          const newBalance = await web3Service.getBalance(nextAddress);
          const nextChainId = await web3Service.getChainId();
          setWallet({
            address: nextAddress,
            isConnected: true,
            balance: newBalance,
            chainId: nextChainId,
          });
          localStorage.setItem('ridechain-wallet', nextAddress);
        }
      });

      // Listen for chain changes
      ethereum.on('chainChanged', () => {
        window.location.reload();
      });

      toast.success('Kết nối ví thành công!');
    } catch (error: any) {
      toast.error(error.message || 'Kết nối ví thất bại');
    } finally {
      setIsConnecting(false);
    }
  };

  const handleDisconnect = () => {
    resetAll(); // This clears all storage and resets state
    toast.success('Đã đăng xuất');
  };

  const navItems = [
    { path: '/', label: 'Trang chủ', icon: Home, roles: ['passenger', 'driver', 'admin'] },
    { path: '/create-ride', label: 'Tạo chuyến', icon: Car, roles: ['passenger'] },
    { path: '/driver/profile', label: 'Tài xế', icon: User, roles: ['driver'] },
    { path: '/admin', label: 'Quản lý', icon: Shield, roles: ['admin'] },
    { path: '/explorer', label: 'Tra cứu', icon: Search, roles: ['passenger', 'driver', 'admin'] },
  ];

  const filteredNavItems = navItems.filter(item => 
    item.roles.includes(userState.user?.role || '')
  );

  const formatAddress = (address: string) => {
    return `${address.slice(0, 6)}...${address.slice(-4)}`;
  };

  return (
    <div className="min-h-screen bg-background">
      {/* Header */}
      <header className="sticky top-0 z-50 bg-surface/80 backdrop-blur-lg border-b border-slate-700">
        <div className="max-w-7xl mx-auto px-4">
          <div className="flex items-center justify-between h-16">
            {/* Logo */}
            <Link to="/" className="flex items-center gap-2">
              <div className="w-10 h-10 bg-primary rounded-xl flex items-center justify-center">
                <Car className="w-6 h-6 text-white" />
              </div>
              <span className="text-xl font-bold text-white">RideChain</span>
            </Link>

            {/* Desktop Navigation */}
            <nav className="hidden md:flex items-center gap-1">
              {filteredNavItems.map((item) => (
                <Link
                  key={item.path}
                  to={item.path}
                  className={`flex items-center gap-2 px-4 py-2 rounded-lg transition-colors ${
                    location.pathname === item.path
                      ? 'bg-primary/20 text-primary'
                      : 'text-slate-300 hover:bg-surface-light hover:text-white'
                  }`}
                >
                  <item.icon className="w-4 h-4" />
                  <span>{item.label}</span>
                </Link>
              ))}
            </nav>

            {/* User Menu */}
            <div className="hidden md:flex items-center gap-4">
              {wallet.isConnected ? (
                <>
                  <div className="flex items-center gap-3 px-4 py-2 bg-surface-light rounded-lg">
                    <div className="text-right">
                      <p className="text-sm font-medium text-white">{userState.user?.name || 'User'}</p>
                      <p className="text-xs text-slate-400 font-mono">{formatAddress(wallet.address || '')}</p>
                    </div>
                    <div className="w-10 h-10 bg-primary rounded-full flex items-center justify-center">
                      <User className="w-5 h-5 text-white" />
                    </div>
                  </div>
                  <button
                    onClick={handleDisconnect}
                    className="flex items-center gap-2 px-4 py-2 text-slate-300 hover:text-white transition-colors"
                  >
                    <LogOut className="w-4 h-4" />
                    <span>Đăng xuất</span>
                  </button>
                </>
              ) : (
                <button
                  onClick={handleConnect}
                  disabled={isConnecting}
                  className="btn-primary flex items-center gap-2"
                >
                  {isConnecting ? (
                    <Loader2 className="w-5 h-5 animate-spin" />
                  ) : (
                    <Wallet className="w-5 h-5" />
                  )}
                  <span>Kết nối ví</span>
                </button>
              )}
            </div>

            {/* Mobile Menu Button */}
            <button
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              className="md:hidden p-2 text-slate-300 hover:text-white"
            >
              {mobileMenuOpen ? <X className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
            </button>
          </div>
        </div>

        {/* Mobile Navigation */}
        {mobileMenuOpen && (
          <div className="md:hidden bg-surface border-t border-slate-700 animate-slide-down">
            <nav className="px-4 py-4 space-y-2">
              {filteredNavItems.map((item) => (
                <Link
                  key={item.path}
                  to={item.path}
                  onClick={() => setMobileMenuOpen(false)}
                  className={`flex items-center gap-3 px-4 py-3 rounded-lg transition-colors ${
                    location.pathname === item.path
                      ? 'bg-primary/20 text-primary'
                      : 'text-slate-300 hover:bg-surface-light'
                  }`}
                >
                  <item.icon className="w-5 h-5" />
                  <span>{item.label}</span>
                </Link>
              ))}
              <div className="pt-4 border-t border-slate-700">
                {wallet.isConnected ? (
                  <>
                    <div className="px-4 py-3 bg-surface-light rounded-lg mb-3">
                      <p className="text-sm font-medium text-white">{userState.user?.name || 'User'}</p>
                      <p className="text-xs text-slate-400 font-mono">{formatAddress(wallet.address || '')}</p>
                    </div>
                    <button
                      onClick={handleDisconnect}
                      className="flex items-center gap-3 w-full px-4 py-3 text-red-400 hover:bg-red-500/10 rounded-lg transition-colors"
                    >
                      <LogOut className="w-5 h-5" />
                      <span>Đăng xuất</span>
                    </button>
                  </>
                ) : (
                  <button
                    onClick={handleConnect}
                    disabled={isConnecting}
                    className="btn-primary w-full flex items-center justify-center gap-2"
                  >
                    {isConnecting ? (
                      <Loader2 className="w-5 h-5 animate-spin" />
                    ) : (
                      <Wallet className="w-5 h-5" />
                    )}
                    <span>Kết nối ví</span>
                  </button>
                )}
              </div>
            </nav>
          </div>
        )}
      </header>

      {/* Main Content */}
      <main className="max-w-7xl mx-auto px-4 py-8">
        <Outlet />
      </main>

      {/* Footer */}
      <footer className="border-t border-slate-800 bg-surface/50 mt-auto">
        <div className="max-w-7xl mx-auto px-4 py-6">
          <div className="flex flex-col md:flex-row items-center justify-between gap-4">
            <div className="flex items-center gap-2 text-slate-400">
              <Car className="w-5 h-5" />
              <span>RideChain - Hệ thống gọi xe phi tập trung</span>
            </div>
            <p className="text-sm text-slate-500">
              Powered by Ethereum Blockchain
            </p>
          </div>
        </div>
      </footer>
    </div>
  );
}
