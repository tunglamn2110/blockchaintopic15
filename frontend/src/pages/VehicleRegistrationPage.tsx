import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAppStore } from '@/stores/appStore';
import { vehiclesApi } from '@/services/api';
import { Car, CreditCard, FileText, CheckCircle, Loader2, ArrowLeft } from 'lucide-react';
import toast from 'react-hot-toast';

const vehicleTypes = [
  { id: 'sedan', label: 'Sedan', description: '4 chỗ' },
  { id: 'suv', label: 'SUV', description: '5-7 chỗ' },
  { id: 'van', label: 'Van', description: '7-12 chỗ' },
  { id: 'motorcycle', label: 'Xe máy', description: '2 chỗ' },
];

export default function VehicleRegistrationPage() {
  const navigate = useNavigate();
  const { wallet } = useAppStore();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [step, setStep] = useState<'type' | 'info'>('type');
  const [selectedType, setSelectedType] = useState<string>('');
  const [plateNumber, setPlateNumber] = useState('');
  const [licenseHash, setLicenseHash] = useState('');

  const handleSelectType = (typeId: string) => {
    setSelectedType(typeId);
    setStep('info');
  };

  const handleSubmit = async () => {
    if (!plateNumber.trim()) {
      toast.error('Vui lòng nhập biển số xe');
      return;
    }

    if (!wallet.address) {
      toast.error('Vui lòng kết nối ví');
      return;
    }

    setIsSubmitting(true);
    
    try {
      const response = await vehiclesApi.register({
        driverAddress: wallet.address,
        plateNumber: plateNumber.trim().toUpperCase(),
        vehicleType: selectedType,
        licenseImageHash: licenseHash.trim() || undefined,
      });

      if (response.success) {
        toast.success('Đăng ký xe thành công! Vui lòng chờ admin xác minh.');
        navigate('/');
      } else {
        toast.error(response.error || 'Đăng ký xe thất bại');
      }
    } catch (error: any) {
      toast.error(error.message || 'Đăng ký xe thất bại');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleBack = () => {
    if (step === 'info') {
      setStep('type');
    } else {
      navigate('/');
    }
  };

  return (
    <div className="p-6 max-w-2xl mx-auto">
      {/* Header */}
      <div className="flex items-center gap-4 mb-8">
        <button
          onClick={handleBack}
          className="p-2 hover:bg-surface-light rounded-lg transition-colors"
        >
          <ArrowLeft className="w-5 h-5 text-slate-400" />
        </button>
        <div>
          <h1 className="text-2xl font-bold text-white">Đăng ký xe</h1>
          <p className="text-sm text-slate-400">Đăng ký phương tiện để bắt đầu nhận chuyến</p>
        </div>
      </div>

      {/* Step Indicator */}
      <div className="flex items-center gap-2 mb-8">
        <div className={`flex items-center gap-2 px-3 py-1.5 rounded-full text-sm ${
          step === 'type' ? 'bg-primary text-white' : 'bg-green-500/20 text-green-400'
        }`}>
          {step === 'info' ? (
            <CheckCircle className="w-4 h-4" />
          ) : (
            <span>1</span>
          )}
          <span>Chọn loại xe</span>
        </div>
        <div className="flex-1 h-0.5 bg-slate-700" />
        <div className={`flex items-center gap-2 px-3 py-1.5 rounded-full text-sm ${
          step === 'info' ? 'bg-primary text-white' : 'bg-slate-700 text-slate-400'
        }`}>
          <span>2</span>
          <span>Thông tin xe</span>
        </div>
      </div>

      {/* Step 1: Select Vehicle Type */}
      {step === 'type' && (
        <div className="space-y-4">
          <h2 className="text-lg font-semibold text-white mb-4">Chọn loại phương tiện</h2>
          
          {vehicleTypes.map((type) => (
            <button
              key={type.id}
              onClick={() => handleSelectType(type.id)}
              className="w-full p-4 bg-surface-light/50 rounded-xl border-2 border-slate-600 hover:border-primary transition-all text-left group"
            >
              <div className="flex items-center gap-4">
                <div className="w-14 h-14 bg-primary/20 rounded-xl flex items-center justify-center group-hover:bg-primary/30 transition-colors">
                  <Car className="w-7 h-7 text-primary" />
                </div>
                <div className="flex-1">
                  <p className="font-semibold text-white">{type.label}</p>
                  <p className="text-sm text-slate-400">{type.description}</p>
                </div>
                <div className="w-6 h-6 rounded-full border-2 border-slate-500 group-hover:border-primary transition-colors" />
              </div>
            </button>
          ))}

          <div className="mt-6 p-4 bg-accent/10 border border-accent/20 rounded-xl">
            <div className="flex items-start gap-3">
              <FileText className="w-5 h-5 text-accent flex-shrink-0 mt-0.5" />
              <div className="text-sm">
                <p className="text-accent font-medium">Lưu ý:</p>
                <p className="text-accent/80 mt-1">
                  Sau khi đăng ký, tài xế sẽ cần được admin xác minh trước khi có thể nhận chuyến.
                </p>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Step 2: Vehicle Info */}
      {step === 'info' && (
        <div className="space-y-6">
          {/* Selected Type */}
          <div className="p-4 bg-surface-light/50 rounded-xl border border-slate-600">
            <div className="flex items-center gap-4">
              <div className="w-12 h-12 bg-primary/20 rounded-xl flex items-center justify-center">
                <Car className="w-6 h-6 text-primary" />
              </div>
              <div>
                <p className="text-sm text-slate-400">Loại xe đã chọn</p>
                <p className="font-semibold text-white">
                  {vehicleTypes.find(t => t.id === selectedType)?.label}
                </p>
              </div>
              <button
                onClick={() => setStep('type')}
                className="ml-auto text-sm text-primary hover:underline"
              >
                Thay đổi
              </button>
            </div>
          </div>

          {/* Plate Number */}
          <div>
            <label className="block text-sm font-medium text-slate-300 mb-2">
              Biển số xe <span className="text-red-400">*</span>
            </label>
            <div className="relative">
              <CreditCard className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-400" />
              <input
                type="text"
                value={plateNumber}
                onChange={(e) => setPlateNumber(e.target.value.toUpperCase())}
                placeholder="VD: 51A-12345"
                className="input-field pl-11 uppercase"
                maxLength={15}
              />
            </div>
            <p className="text-xs text-slate-500 mt-1">
              Nhập đúng định dạng biển số xe (VD: 51A-12345)
            </p>
          </div>

          {/* License Image Hash (Optional) */}
          <div>
            <label className="block text-sm font-medium text-slate-300 mb-2">
              Mã giấy phép lái xe <span className="text-slate-500">(Tùy chọn)</span>
            </label>
            <div className="relative">
              <FileText className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-400" />
              <input
                type="text"
                value={licenseHash}
                onChange={(e) => setLicenseHash(e.target.value)}
                placeholder="Nhập mã GPLX hoặc để trống"
                className="input-field pl-11"
              />
            </div>
            <p className="text-xs text-slate-500 mt-1">
              Bạn có thể cập nhật sau trong hồ sơ
            </p>
          </div>

          {/* Info Box */}
          <div className="p-4 bg-surface-light/50 rounded-xl">
            <div className="flex items-start gap-3">
              <CheckCircle className="w-5 h-5 text-green-400 flex-shrink-0 mt-0.5" />
              <div className="text-sm">
                <p className="text-slate-300">
                  Xe của bạn sẽ được gửi để admin xác minh. Sau khi được duyệt, bạn có thể bắt đầu nhận chuyến đi.
                </p>
              </div>
            </div>
          </div>

          {/* Submit Button */}
          <button
            onClick={handleSubmit}
            disabled={isSubmitting || !plateNumber.trim()}
            className="btn-primary w-full py-4 text-base disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {isSubmitting ? (
              <span className="flex items-center gap-2">
                <Loader2 className="w-5 h-5 animate-spin" />
                Đang đăng ký...
              </span>
            ) : (
              <span>Đăng ký xe</span>
            )}
          </button>
        </div>
      )}
    </div>
  );
}
