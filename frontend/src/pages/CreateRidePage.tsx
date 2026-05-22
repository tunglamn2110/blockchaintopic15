import { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { MapContainer, TileLayer, Marker, Popup, useMap, useMapEvents } from 'react-leaflet';
import { useAppStore } from '@/stores/appStore';
import { web3Service } from '@/services/web3';
import { authApi, ridesApi } from '@/services/api';
import { MapPin, Navigation, Clock, DollarSign, Loader2, Info, Crosshair, Search, X, Wallet, AlertCircle } from 'lucide-react';
import toast from 'react-hot-toast';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

// Fix Leaflet z-index issue with modals
const styleSheet = document.createElement('style');
styleSheet.textContent = `
  .leaflet-container {
    z-index: 1 !important;
  }
  .leaflet-pane {
    z-index: 2 !important;
  }
`;
document.head.appendChild(styleSheet);

// Fix for default marker icons
delete (L.Icon.Default.prototype as any)._getIconUrl;
L.Icon.Default.mergeOptions({
  iconRetinaUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/images/marker-icon-2x.png',
  iconUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/images/marker-icon.png',
  shadowUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/images/marker-shadow.png',
});

const createCustomIcon = (color: string) => {
  return L.divIcon({
    className: 'custom-marker',
    html: `<div style="background-color: ${color}; width: 32px; height: 32px; border-radius: 50%; border: 3px solid white; display: flex; align-items: center; justify-content: center; box-shadow: 0 2px 10px rgba(0,0,0,0.3);">
      <div style="width: 8px; height: 8px; background: white; border-radius: 50%;"></div>
    </div>`,
    iconSize: [32, 32],
    iconAnchor: [16, 32],
    popupAnchor: [0, -32],
  });
};

interface LocationMarkerProps {
  position: { lat: number; lng: number } | null;
  color: string;
  label: string;
}

function LocationMarker({ position, color, label }: LocationMarkerProps) {
  return position ? (
    <Marker position={position} icon={createCustomIcon(color)}>
      <Popup>{label}</Popup>
    </Marker>
  ) : null;
}

function MapClickHandler({ onLocationSelect }: { onLocationSelect: (pos: { lat: number; lng: number }) => void }) {
  useMapEvents({
    click(e) {
      onLocationSelect(e.latlng);
    },
  });
  return null;
}

function MapController({ center }: { center: [number, number] }) {
  const map = useMap();
  useEffect(() => {
    map.setView(center, 13);
  }, [center, map]);
  return null;
}

interface SearchResult {
  display_name: string;
  lat: string;
  lon: string;
}

function useGeocoding() {
  const [results, setResults] = useState<SearchResult[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const searchTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  const search = (query: string) => {
    if (searchTimeoutRef.current) {
      clearTimeout(searchTimeoutRef.current);
    }

    if (!query || query.length < 3) {
      setResults([]);
      return;
    }

    searchTimeoutRef.current = setTimeout(async () => {
      setIsSearching(true);
      try {
        const response = await fetch(
          `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(query)}&limit=5&countrycodes=vn`
        );
        const data = await response.json();
        setResults(data);
      } catch {
        setResults([]);
      } finally {
        setIsSearching(false);
      }
    }, 300);
  };

  const clearResults = () => setResults([]);

  return { results, isSearching, search, clearResults };
}

export default function CreateRidePage() {
  const navigate = useNavigate();
  const { wallet, setWallet, userState, setUser } = useAppStore();
  
  const [pickup, setPickup] = useState<{ lat: number; lng: number } | null>(null);
  const [dropoff, setDropoff] = useState<{ lat: number; lng: number } | null>(null);
  const [pickupAddress, setPickupAddress] = useState('');
  const [dropoffAddress, setDropoffAddress] = useState('');
  const [seatsNeeded, setSeatsNeeded] = useState(1);
  const [scheduledTime, setScheduledTime] = useState('');
  const [estimatedFare, setEstimatedFare] = useState(0.0001);
  const [mapCenter, setMapCenter] = useState<[number, number]>([10.762622, 106.660172]);
  const [clickMode, setClickMode] = useState<'pickup' | 'dropoff'>('pickup');
  const [isGettingLocation, setIsGettingLocation] = useState(false);
  const [showPaymentModal, setShowPaymentModal] = useState(false);
  const [isPaying, setIsPaying] = useState(false);

  const pickupSearch = useGeocoding();
  const dropoffSearch = useGeocoding();

  const refreshWalletBalance = async (): Promise<number> => {
    if (!wallet.isConnected || !web3Service.isConnected()) {
      return parseFloat(wallet.balance || '0');
    }

    try {
      const provider = web3Service.getProvider();
      const activeAddress = provider
        ? await (await provider.getSigner()).getAddress()
        : wallet.address;

      if (!activeAddress) {
        return parseFloat(wallet.balance || '0');
      }

      const latestBalance = await web3Service.getBalance(activeAddress);
      setWallet({ address: activeAddress, balance: latestBalance });
      localStorage.setItem('ridechain-wallet', activeAddress);
      return parseFloat(latestBalance);
    } catch {
      return parseFloat(wallet.balance || '0');
    }
  };

  const formatCoordsAsAddress = (lat: number, lng: number) =>
    `${lat.toFixed(6)}, ${lng.toFixed(6)}`;

  const reverseGeocode = async (lat: number, lng: number): Promise<string> => {
    try {
      const response = await fetch(
        `https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lng}`
      );
      const data = await response.json();
      return data.display_name || formatCoordsAsAddress(lat, lng);
    } catch {
      return formatCoordsAsAddress(lat, lng);
    }
  };

  const getCurrentLocation = () => {
    if (!navigator.geolocation) {
      toast.error('Trình duyệt không hỗ trợ định vị');
      return;
    }

    setIsGettingLocation(true);
    navigator.geolocation.getCurrentPosition(
      async (position) => {
        const { latitude, longitude } = position.coords;
        const pos = { lat: latitude, lng: longitude };
        
        setPickup(pos);
        const address = await reverseGeocode(latitude, longitude);
        setPickupAddress(address);
        setMapCenter([latitude, longitude]);
        setClickMode('dropoff');
        setIsGettingLocation(false);
        toast.success('Đã lấy vị trí hiện tại');
      },
      (error) => {
        setIsGettingLocation(false);
        toast.error('Không thể lấy vị trí: ' + error.message);
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const handleSelectPickup = async (result: SearchResult) => {
    const lat = parseFloat(result.lat);
    const lng = parseFloat(result.lon);
    setPickup({ lat, lng });
    setPickupAddress(result.display_name);
    setMapCenter([lat, lng]);
    setClickMode('dropoff');
    pickupSearch.clearResults();
  };

  const handleSelectDropoff = async (result: SearchResult) => {
    const lat = parseFloat(result.lat);
    const lng = parseFloat(result.lon);
    setDropoff({ lat, lng });
    setDropoffAddress(result.display_name);
    setMapCenter([lat, lng]);
    dropoffSearch.clearResults();
  };

  const handleMapClick = async (pos: { lat: number; lng: number }) => {
    if (!pickup) {
      setPickup(pos);
      const address = await reverseGeocode(pos.lat, pos.lng);
      setPickupAddress(address);
      setClickMode('dropoff');
    } else if (!dropoff) {
      setDropoff(pos);
      const address = await reverseGeocode(pos.lat, pos.lng);
      setDropoffAddress(address);
    } else {
      setPickup(pos);
      const address = await reverseGeocode(pos.lat, pos.lng);
      setPickupAddress(address);
      setDropoff(null);
      setDropoffAddress('');
      setClickMode('dropoff');
    }
  };

  useEffect(() => {
    if (!pickup) {
      setClickMode('pickup');
    } else if (!dropoff) {
      setClickMode('dropoff');
    }
  }, [pickup, dropoff]);

  useEffect(() => {
    if (pickup && dropoff) {
      const R = 6371;
      const dLat = (dropoff.lat - pickup.lat) * Math.PI / 180;
      const dLng = (dropoff.lng - pickup.lng) * Math.PI / 180;
      const a = Math.sin(dLat/2) * Math.sin(dLat/2) +
                Math.cos(pickup.lat * Math.PI / 180) * Math.cos(dropoff.lat * Math.PI / 180) *
                Math.sin(dLng/2) * Math.sin(dLng/2);
      const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
      const distance = R * c;

      const fare = Math.max(0.0001, 0.0001 + distance * 0.00005);
      setEstimatedFare(Math.round(fare * 100000) / 100000);
      
      setMapCenter([
        (pickup.lat + dropoff.lat) / 2,
        (pickup.lng + dropoff.lng) / 2
      ]);
    }
  }, [pickup, dropoff]);

  useEffect(() => {
    if (wallet.isConnected && wallet.address) {
      void refreshWalletBalance();
    }
  }, [wallet.isConnected, wallet.address]);

  const handleSubmit = async () => {
    if (userState.user?.role !== 'passenger') {
      toast.error('Chỉ tài khoản hành khách mới có thể thanh toán và tạo chuyến');
      return;
    }

    if (!wallet.isConnected || !wallet.address) {
      toast.error('Vui lòng kết nối ví trước');
      return;
    }

    if (!pickup || !dropoff) {
      toast.error('Vui lòng chọn điểm đón và điểm đến');
      return;
    }

    const latestBalance = await refreshWalletBalance();
    if (latestBalance < estimatedFare) {
      toast.error(
        `Số dư ví không đủ. Hiện có ${latestBalance.toFixed(5)} ETH, cần ${estimatedFare.toFixed(5)} ETH`
      );
      return;
    }

    setShowPaymentModal(true);
  };

  const ensurePassengerPaymentReady = async () => {
    const currentUser = userState.user;
    if (!currentUser) {
      throw new Error('Vui lòng đăng nhập lại trước khi thanh toán');
    }

    if (currentUser.role !== 'passenger') {
      throw new Error('Tài khoản hiện tại không phải hành khách');
    }

    if (!web3Service.isConnected()) {
      throw new Error('Vui lòng kết nối MetaMask trước khi thanh toán');
    }

    const provider = web3Service.getProvider();
    const activeAddress = provider
      ? await (await provider.getSigner()).getAddress()
      : wallet.address;

    if (!activeAddress) {
      throw new Error('Không lấy được địa chỉ ví MetaMask hiện tại');
    }

    setWallet({ address: activeAddress, isConnected: true });
    localStorage.setItem('ridechain-wallet', activeAddress);

    const linkedWallet = currentUser.wallet_address?.toLowerCase() || null;
    const normalizedActiveAddress = activeAddress.toLowerCase();

    if (linkedWallet && linkedWallet !== normalizedActiveAddress) {
      throw new Error('Ví MetaMask hiện tại không khớp với ví đã liên kết của tài khoản hành khách. Vui lòng đổi đúng ví hoặc đăng nhập tài khoản tương ứng.');
    }

    if (!linkedWallet) {
      const linkResponse = await authApi.linkWallet(currentUser.email, activeAddress);
      if (!linkResponse.success || !linkResponse.data) {
        throw new Error(linkResponse.error || 'Không thể liên kết ví với tài khoản hiện tại');
      }
      setUser(linkResponse.data);
    }

    const blockchainUserExists = await web3Service.checkUserExists();
    if (!blockchainUserExists) {
      toast.loading('Đang đăng ký ví hành khách trên blockchain...', { id: 'passenger-register' });
      await web3Service.registerUser(currentUser.name, 'passenger');
      toast.success('Đã đồng bộ vai trò hành khách trên blockchain', { id: 'passenger-register' });
      return;
    }

    const blockchainRole = await web3Service.getUserRole();
    if (blockchainRole !== 'Passenger') {
      throw new Error('Ví MetaMask hiện tại không được đăng ký với vai trò hành khách trên blockchain.');
    }
  };

  const handleConfirmPayment = async () => {
    if (!pickup || !dropoff) return;

    setIsPaying(true);
    try {
      const finalPickupAddress = pickupAddress.trim() || formatCoordsAsAddress(pickup.lat, pickup.lng);
      const finalDropoffAddress = dropoffAddress.trim() || formatCoordsAsAddress(dropoff.lat, dropoff.lng);

      let rideId: number | null = null;
      
      // STEP 1: Blockchain payment is MANDATORY
      if (!web3Service.isConnected()) {
        toast.error('Vui lòng kết nối MetaMask trước khi thanh toán');
        setIsPaying(false);
        return;
      }

      await ensurePassengerPaymentReady();

      // STEP 2: Create ride on blockchain WITH payment
      try {
        rideId = await web3Service.createRide({
          pickupLocation: finalPickupAddress,
          dropoffLocation: finalDropoffAddress,
          pickupLat: pickup.lat,
          pickupLng: pickup.lng,
          dropoffLat: dropoff.lat,
          dropoffLng: dropoff.lng,
          scheduledTime: scheduledTime ? new Date(scheduledTime).getTime() / 1000 : 0,
          seatsNeeded,
          fare: estimatedFare.toString(),
        });
        toast.success('Tạo chuyến và thanh toán thành công!');
      } catch (blockchainError: any) {
        // Blockchain payment FAILED - show error, do NOT fallback silently
        const errorMsg = blockchainError.message || '';
        
        if (errorMsg.includes('user rejected') || errorMsg.includes('User denied')) {
          toast.error('Bạn đã hủy giao dịch MetaMask. Vui lòng xác nhận thanh toán để tạo chuyến.');
        } else if (errorMsg.includes('insufficient funds')) {
          toast.error('Số dư ví không đủ. Vui lòng nạp thêm ETH vào ví.');
        } else if (errorMsg.includes('execution reverted')) {
          toast.error('Giao dịch bị từ chối. Kiểm tra smart contract.');
        } else {
          toast.error('Thanh toán MetaMask thất bại: ' + errorMsg);
        }
        setIsPaying(false);
        return;
      }

      // STEP 3: Sync to API (after blockchain success)
      if (rideId !== null) {
        try {
          await ridesApi.create({
            rideId,
            pickupLocation: finalPickupAddress,
            dropoffLocation: finalDropoffAddress,
            pickupLat: pickup.lat,
            pickupLng: pickup.lng,
            dropoffLat: dropoff.lat,
            dropoffLng: dropoff.lng,
            scheduledTime: scheduledTime ? new Date(scheduledTime).getTime() : 0,
            seatsNeeded,
            fare: estimatedFare,
          });
        } catch {
          // Ignore sync error
        }
      }

      // STEP 4: Refresh wallet balance after payment
      try {
        const newBalance = await web3Service.getBalance(wallet.address!);
        setWallet({ balance: newBalance });
      } catch {
        // Ignore balance refresh error
      }

      setShowPaymentModal(false);
      navigate(`/ride/${rideId}`);
    } catch (error: any) {
      toast.error(error.message || 'Không thể tạo chuyến');
    } finally {
      toast.dismiss('passenger-register');
      setIsPaying(false);
    }
  };

  return (
    <div className="max-w-6xl mx-auto">
      <div className="mb-6">
        <h1 className="text-3xl font-bold text-white mb-2">Tạo chuyến đi mới</h1>
        <p className="text-slate-400">Tìm kiếm địa chỉ hoặc chọn trên bản đồ</p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Form */}
        <div className="space-y-6">
          <div className="card p-6 space-y-4">
            <h2 className="text-lg font-semibold text-white flex items-center gap-2">
              <MapPin className="w-5 h-5 text-secondary" />
              Thông tin chuyến đi
            </h2>

            {/* Pickup with Search */}
            <div className="relative">
              <label className="block text-sm font-medium text-slate-300 mb-2">
                Điểm đón *
              </label>
              <div className="flex gap-2">
                <div className="relative flex-1">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                  <input
                    type="text"
                    value={pickupAddress}
                    onChange={(e) => {
                      setPickupAddress(e.target.value);
                      pickupSearch.search(e.target.value);
                    }}
                    onFocus={() => pickupAddress && pickupSearch.search(pickupAddress)}
                    placeholder="Nhập địa chỉ hoặc tìm kiếm..."
                    className="input-field pl-9 pr-2"
                  />
                  {pickupAddress && (
                    <button
                      onClick={() => {
                        setPickupAddress('');
                        setPickup(null);
                        pickupSearch.clearResults();
                      }}
                      className="absolute right-2 top-1/2 -translate-y-1/2 p-1 hover:bg-slate-700 rounded"
                    >
                      <X className="w-4 h-4 text-slate-400" />
                    </button>
                  )}
                  {pickupSearch.results.length > 0 && (
                    <div className="absolute z-50 top-full left-0 right-0 mt-1 bg-surface-light border border-slate-700 rounded-lg shadow-xl max-h-60 overflow-y-auto">
                      {pickupSearch.results.map((result, index) => (
                        <button
                          key={index}
                          onClick={() => handleSelectPickup(result)}
                          className="w-full text-left px-3 py-2 hover:bg-surface-lighter text-sm text-slate-300 border-b border-slate-700 last:border-b-0"
                        >
                          {result.display_name}
                        </button>
                      ))}
                    </div>
                  )}
                  {pickupSearch.isSearching && (
                    <div className="absolute z-50 top-full left-0 right-0 mt-1 bg-surface-light border border-slate-700 rounded-lg shadow-xl p-3">
                      <span className="text-sm text-slate-400 flex items-center gap-2">
                        <Loader2 className="w-4 h-4 animate-spin" />
                        Đang tìm kiếm...
                      </span>
                    </div>
                  )}
                </div>
                <button
                  onClick={getCurrentLocation}
                  disabled={isGettingLocation}
                  className="px-3 py-2 bg-secondary/20 hover:bg-secondary/30 text-secondary rounded-lg transition-colors"
                  title="Lấy vị trí hiện tại"
                >
                  {isGettingLocation ? (
                    <Loader2 className="w-5 h-5 animate-spin" />
                  ) : (
                    <Crosshair className="w-5 h-5" />
                  )}
                </button>
              </div>
              <p className="text-xs text-slate-500 mt-1">
                {pickup ? `Tọa độ: ${pickup.lat.toFixed(6)}, ${pickup.lng.toFixed(6)}` : 'Tìm kiếm hoặc click bản đồ'}
              </p>
            </div>

            {/* Dropoff with Search */}
            <div className="relative">
              <label className="block text-sm font-medium text-slate-300 mb-2">
                Điểm đến *
              </label>
              <div className="relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                <input
                  type="text"
                  value={dropoffAddress}
                  onChange={(e) => {
                    setDropoffAddress(e.target.value);
                    dropoffSearch.search(e.target.value);
                  }}
                  onFocus={() => dropoffAddress && dropoffSearch.search(dropoffAddress)}
                  placeholder="Nhập địa chỉ hoặc tìm kiếm..."
                  className="input-field pl-9 pr-2"
                />
                {dropoffAddress && (
                  <button
                    onClick={() => {
                      setDropoffAddress('');
                      setDropoff(null);
                      dropoffSearch.clearResults();
                    }}
                    className="absolute right-2 top-1/2 -translate-y-1/2 p-1 hover:bg-slate-700 rounded"
                  >
                    <X className="w-4 h-4 text-slate-400" />
                  </button>
                )}
                {dropoffSearch.results.length > 0 && (
                  <div className="absolute z-50 top-full left-0 right-0 mt-1 bg-surface-light border border-slate-700 rounded-lg shadow-xl max-h-60 overflow-y-auto">
                    {dropoffSearch.results.map((result, index) => (
                      <button
                        key={index}
                        onClick={() => handleSelectDropoff(result)}
                        className="w-full text-left px-3 py-2 hover:bg-surface-lighter text-sm text-slate-300 border-b border-slate-700 last:border-b-0"
                      >
                        {result.display_name}
                      </button>
                    ))}
                  </div>
                )}
                {dropoffSearch.isSearching && (
                  <div className="absolute z-50 top-full left-0 right-0 mt-1 bg-surface-light border border-slate-700 rounded-lg shadow-xl p-3">
                    <span className="text-sm text-slate-400 flex items-center gap-2">
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Đang tìm kiếm...
                    </span>
                  </div>
                )}
              </div>
              <p className="text-xs text-slate-500 mt-1">
                {dropoff ? `Tọa độ: ${dropoff.lat.toFixed(6)}, ${dropoff.lng.toFixed(6)}` : 'Tìm kiếm hoặc click bản đồ'}
              </p>
            </div>

            {/* Seats */}
            <div>
              <label className="block text-sm font-medium text-slate-300 mb-2">
                Số ghế cần
              </label>
              <div className="flex items-center gap-4">
                <button
                  onClick={() => setSeatsNeeded(Math.max(1, seatsNeeded - 1))}
                  className="w-10 h-10 bg-surface-light rounded-lg text-white hover:bg-surface-lighter transition-colors"
                >
                  -
                </button>
                <span className="text-xl font-bold text-white w-8 text-center">{seatsNeeded}</span>
                <button
                  onClick={() => setSeatsNeeded(Math.min(8, seatsNeeded + 1))}
                  className="w-10 h-10 bg-surface-light rounded-lg text-white hover:bg-surface-lighter transition-colors"
                >
                  +
                </button>
              </div>
            </div>

            {/* Scheduled Time */}
            <div>
              <label className="block text-sm font-medium text-slate-300 mb-2">
                Thời gian đặt (tùy chọn)
              </label>
              <div className="relative">
                <Clock className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-400" />
                <input
                  type="datetime-local"
                  value={scheduledTime}
                  onChange={(e) => setScheduledTime(e.target.value)}
                  className="input-field pl-10"
                />
              </div>
              <p className="text-xs text-slate-500 mt-1">Để trống nếu muốn đặt ngay</p>
            </div>
          </div>

          {/* Fare Summary */}
          <div className="card p-6">
            <h2 className="text-lg font-semibold text-white mb-4 flex items-center gap-2">
              <DollarSign className="w-5 h-5 text-accent" />
              Chi phí ước tính
            </h2>
            <div className="space-y-3">
              <div className="flex justify-between text-slate-300">
                <span>Giá cơ bản</span>
                <span>0.0001 ETH</span>
              </div>
              <div className="flex justify-between text-slate-300">
                <span>Cộng (theo km)</span>
                <span>{pickup && dropoff ? 'Đã tính' : 'Chọn địa điểm'}</span>
              </div>
              <div className="border-t border-slate-700 pt-3 flex justify-between">
                <span className="font-semibold text-white">Tổng cộng</span>
                <span className="text-xl font-bold text-accent">{estimatedFare.toFixed(5)} ETH</span>
              </div>
              {wallet.isConnected && (
                <div className="text-xs text-slate-400 mt-2">
                  Số dư ví: {parseFloat(wallet.balance).toFixed(5)} ETH
                </div>
              )}
            </div>
          </div>

          {/* Submit Button */}
          <button
            onClick={handleSubmit}
            disabled={!wallet.isConnected || !pickup || !dropoff}
            className="btn-primary w-full py-4 text-lg flex items-center justify-center gap-2"
          >
            {!wallet.isConnected ? (
              <>
                <Wallet className="w-5 h-5" />
                <span>Kết nối MetaMask để thanh toán</span>
              </>
            ) : !pickup || !dropoff ? (
              <>
                <MapPin className="w-5 h-5" />
                <span>Chọn điểm đón và điểm đến</span>
              </>
            ) : (
              <>
                <Navigation className="w-5 h-5" />
                <span>Thanh toán qua MetaMask</span>
              </>
            )}
          </button>

          <div className="flex items-start gap-2 p-4 bg-surface-light/50 rounded-lg">
            <Info className="w-5 h-5 text-primary flex-shrink-0 mt-0.5" />
            <p className="text-sm text-slate-400">
              Khi tạo chuyến đi, số tiền <strong className="text-white">{estimatedFare.toFixed(5)} ETH</strong> sẽ được
              chuyển vào smart contract. Tiền sẽ được bảo vệ cho đến khi cả hai bên xác nhận hoàn thành.
            </p>
          </div>
        </div>

        {/* Map */}
        <div className="card overflow-hidden h-[600px]">
          <div className="p-4 border-b border-slate-700 bg-surface-light/50">
            <div className="flex items-center gap-4">
              <div className="flex items-center gap-2">
                <div className="w-4 h-4 rounded-full bg-secondary"></div>
                <span className="text-sm text-slate-300">Điểm đón</span>
              </div>
              <div className="flex items-center gap-2">
                <div className="w-4 h-4 rounded-full bg-red-500"></div>
                <span className="text-sm text-slate-300">Điểm đến</span>
              </div>
            </div>
            <p className="text-xs text-slate-500 mt-2">
              {clickMode === 'pickup' ? '👉 Click để chọn điểm đón' : '👉 Click để chọn điểm đến'}
              {pickup && dropoff && ' (Click lại để chọn lại)'}
            </p>
          </div>
          <div className="h-[calc(100%-80px)]">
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
              <MapController center={mapCenter} />
              <MapClickHandler onLocationSelect={handleMapClick} />
              <LocationMarker
                position={pickup}
                color="#10B981"
                label="Điểm đón"
              />
              <LocationMarker
                position={dropoff}
                color="#EF4444"
                label="Điểm đến"
              />
            </MapContainer>
          </div>
        </div>
      </div>

      {/* Payment Confirmation Modal */}
      {showPaymentModal && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4">
          <div className="card max-w-md w-full p-6">
            <div className="text-center mb-6">
              <div className="w-16 h-16 bg-accent/20 rounded-full flex items-center justify-center mx-auto mb-4">
                <Wallet className="w-8 h-8 text-accent" />
              </div>
              <h2 className="text-xl font-bold text-white mb-2">Thanh toán qua MetaMask</h2>
              <p className="text-slate-400">Xác nhận thanh toán {estimatedFare.toFixed(5)} ETH để tạo chuyến đi</p>
            </div>

            <div className="bg-surface-light rounded-lg p-4 mb-4">
              <div className="flex justify-between items-center mb-3">
                <span className="text-slate-400">Số tiền thanh toán</span>
                <span className="text-2xl font-bold text-accent">{estimatedFare.toFixed(5)} ETH</span>
              </div>
              <div className="flex justify-between items-center text-sm">
                <span className="text-slate-400">Số dư ví</span>
                <span className="text-slate-300">{parseFloat(wallet.balance).toFixed(5)} ETH</span>
              </div>
              <div className="flex justify-between items-center text-sm mt-1">
                <span className="text-slate-400">Sau khi thanh toán</span>
                <span className="text-secondary">{(parseFloat(wallet.balance) - estimatedFare).toFixed(5)} ETH</span>
              </div>
            </div>

            <div className="bg-accent/10 border border-accent/30 rounded-lg p-3 mb-6">
              <div className="flex items-start gap-2 text-sm">
                <AlertCircle className="w-5 h-5 text-accent flex-shrink-0 mt-0.5" />
                <div className="text-slate-300">
                  <p className="font-medium text-accent">Bắt buộc thanh toán qua MetaMask</p>
                  <p className="text-xs text-slate-400 mt-1">
                    MetaMask sẽ hiển thị tổng bị trừ gồm tiền chuyến đi và phí gas mạng. Ứng dụng chỉ hiển thị tiền chuyến đi được giữ trong smart contract.
                  </p>
                </div>
              </div>
            </div>

            <div className="flex gap-3">
              <button
                onClick={() => setShowPaymentModal(false)}
                disabled={isPaying}
                className="flex-1 py-3 bg-surface-light hover:bg-surface-lighter text-white rounded-lg transition-colors"
              >
                Hủy
              </button>
              <button
                onClick={handleConfirmPayment}
                disabled={isPaying}
                className="flex-1 btn-primary py-3 flex items-center justify-center gap-2"
              >
                {isPaying ? (
                  <>
                    <Loader2 className="w-5 h-5 animate-spin" />
                    <span>Đang xử lý...</span>
                  </>
                ) : (
                  <>
                    <Wallet className="w-5 h-5" />
                    <span>Thanh toán {estimatedFare.toFixed(5)} ETH</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
