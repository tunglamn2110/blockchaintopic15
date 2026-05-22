# RideChain - Hệ thống gọi xe phi tập trung trên Blockchain

![RideChain](https://img.shields.io/badge/Blockchain-Ethereum-627EEA?style=for-the-badge&logo=ethereum)
![Solidity](https://img.shields.io/badge/Solidity-0.8.20-363636?style=for-the-badge&logo=solidity)
![React](https://img.shields.io/badge/React-18-61DAFB?style=for-the-badge&logo=react)
![TypeScript](https://img.shields.io/badge/TypeScript-5.3-3178C6?style=for-the-badge&logo=typescript)

**RideChain** là nền tảng gọi xe phi tập trung, minh bạch dựa trên blockchain Ethereum. Hệ thống cho phép tài xế và hành khách giao dịch trực tiếp mà không cần trung gian.

## Tính năng

- **🔒 Phi tập trung**: Không có trung gian, giao dịch P2P hoàn toàn
- **⛓️ Minh bạch**: Mọi giao dịch được ghi nhận trên blockchain
- **💰 Thanh toán thông minh**: Smart contract tự động xử lý thanh toán
- **⭐ Hệ thống đánh giá**: Trustless rating trên blockchain
- **⚖️ Giải quyết tranh chấp**: Admin xử lý khi cần
- **🔐 Xác minh tài xế**: Quy trình KYC cho tài xế

## Kiến trúc

```
┌─────────────────────────────────────────────────────────────────┐
│                        FRONTEND (React)                         │
│  React + TypeScript + Tailwind CSS + React Leaflet            │
└─────────────────────────────┬───────────────────────────────────┘
                              │
┌─────────────────────────────▼───────────────────────────────────┐
│                        BACKEND (Node.js)                        │
│  Express + SQLite + Ethers.js                                  │
└─────────────────────────────┬───────────────────────────────────┘
                              │
         ┌────────────────────┼────────────────────┐
         │                    │                    │
   ┌─────▼─────┐        ┌─────▼─────┐        ┌─────▼─────┐
   │  SQLite   │        │  Ethereum │        │   IPFS    │
   │ Database  │        │  Network  │        │ Storage   │
   └───────────┘        └───────────┘        └───────────┘
```

## Yêu cầu hệ thống

- **Node.js**: v18+
- **npm** hoặc **yarn**
- **MetaMask** extension (Chrome/Firefox)
- **Git**

## Cài đặt

### 1. Clone repository

```bash
git clone <repo-url>
cd blockchain
```

### 2. Cài đặt dependencies

```bash
# Cài đặt smart contract dependencies
cd contracts
npm install

# Cài đặt backend dependencies
cd ../backend
npm install

# Cài đặt frontend dependencies
cd ../frontend
npm install
```

### 3. Cấu hình môi trường

```bash
# Backend
cd backend
cp .env.example .env
# Chỉnh sửa .env với thông tin của bạn

# Frontend
cd ../frontend
cp .env.example .env
```

### 4. Khởi tạo Database

```bash
cd backend
npm run db:init
```

### 5. Compile Smart Contract

```bash
cd contracts
npm run compile
```

## Chạy ứng dụng

### 1. Khởi động Hardhat Node (local development)

```bash
cd contracts
npm run node
```

### 2. Deploy Smart Contract (trong terminal khác)

```bash
cd contracts
npm run deploy:localhost
```

### 3. Khởi động Backend

```bash
cd backend
npm run dev
```

### 4. Khởi động Frontend

```bash
cd frontend
npm run dev
```

Ứng dụng sẽ chạy tại:
- Frontend: http://localhost:5173
- Backend API: http://localhost:3001

## Deploy lên Testnet (Sepolia)

### 1. Cấu hình .env

```env
SEPOLIA_RPC_URL=https://sepolia.infura.io/v3/YOUR_PROJECT_ID
PRIVATE_KEY=YOUR_PRIVATE_KEY
ETHERSCAN_API_KEY=YOUR_ETHERSCAN_KEY
```

### 2. Deploy

```bash
cd contracts
npm run deploy:sepolia
```

### 3. Cập nhật Frontend .env

```env
VITE_CONTRACT_ADDRESS=DEPLOYED_CONTRACT_ADDRESS
VITE_NETWORK_ID=11155111
```

## Cấu trúc project

```
blockchain/
├── contracts/                 # Smart Contracts (Solidity)
│   ├── contracts/
│   │   └── RideChain.sol     # Main contract
│   ├── scripts/
│   │   └── deploy.ts         # Deployment script
│   ├── test/
│   │   └── RideChain.test.ts # Contract tests
│   └── hardhat.config.ts     # Hardhat configuration
│
├── backend/                   # Backend API
│   ├── src/
│   │   ├── routes/           # API endpoints
│   │   ├── services/         # Business logic
│   │   └── index.ts          # Express app
│   └── database/
│       └── schema.sql        # SQLite schema
│
├── frontend/                  # React Frontend
│   ├── src/
│   │   ├── pages/            # Page components
│   │   ├── components/       # Reusable components
│   │   ├── services/         # API & Web3 services
│   │   └── stores/           # Zustand stores
│   └── ...
│
├── SPEC.md                   # Technical specification
└── README.md                # This file
```

## API Endpoints

### Authentication
- `POST /api/auth/register` - Đăng ký user mới
- `GET /api/auth/profile/:address` - Lấy thông tin user
- `POST /api/auth/verify-driver` - Xác minh tài xế (admin)

### Rides
- `POST /api/rides` - Tạo yêu cầu chuyến đi
- `GET /api/rides` - Danh sách chuyến đi
- `GET /api/rides/:rideId` - Chi tiết chuyến đi
- `POST /api/rides/:rideId/accept` - Nhận chuyến
- `POST /api/rides/:rideId/start` - Bắt đầu chuyến
- `POST /api/rides/:rideId/complete` - Hoàn thành chuyến
- `POST /api/rides/:rideId/dispute` - Khiếu nại

### Ratings
- `POST /api/ratings` - Gửi đánh giá
- `GET /api/ratings/user/:address` - Đánh giá của user

### Explorer
- `GET /api/explorer/ride/:rideId` - Lịch sử chuyến đi
- `GET /api/explorer/address/:address` - Lịch sử address
- `GET /api/explorer/stats` - Thống kê platform

## Quy trình người dùng

### Hành khách
1. Kết nối MetaMask
2. Đăng ký với vai trò "Hành khách"
3. Tạo yêu cầu chuyến đi
4. Đặt cọc tiền vào smart contract
5. Chờ tài xế nhận chuyến
6. Xác nhận hoàn thành sau khi đến nơi
7. Đánh giá tài xế

### Tài xế
1. Kết nối MetaMask
2. Đăng ký với vai trò "Tài xế"
3. Đợi admin xác minh
4. Nhận chuyến đi phù hợp
5. Bắt đầu và hoàn thành chuyến
6. Nhận thanh toán tự động
7. Đánh giá hành khách

### Admin
1. Xác minh tài xế mới
2. Giải quyết tranh chấp
3. Xem thống kê platform

## Smart Contract

### RideChain.sol Functions

**User Management:**
- `registerUser(name, role)` - Đăng ký user
- `registerVehicle(plateNumber, vehicleType, licenseImageHash)` - Đăng ký xe
- `verifyDriver(driver, verified)` - Xác minh tài xế

**Ride Operations:**
- `createRide(...)` - Tạo yêu cầu chuyến đi (payable)
- `acceptRide(rideId)` - Nhận chuyến
- `startRide(rideId)` - Bắt đầu chuyến
- `confirmCompletion(rideId)` - Xác nhận hoàn thành
- `cancelRide(rideId)` - Hủy chuyến
- `raiseDispute(rideId, reason)` - Khiếu nại

**Payment:**
- `resolveDispute(rideId, passengerShare, driverShare)` - Giải quyết tranh chấp

**Ratings:**
- `submitRating(rideId, score, comment)` - Gửi đánh giá

## Bảo mật

- Reentrancy guards trên các payment functions
- Access control modifiers cho admin functions
- Input validation trên tất cả functions
- Rate limiting trên API endpoints
- Wallet connection validation trên frontend

## Testing

```bash
cd contracts
npm run test
```

## Contributing

1. Fork repository
2. Tạo feature branch (`git checkout -b feature/amazing-feature`)
3. Commit changes (`git commit -m 'Add amazing feature'`)
4. Push to branch (`git push origin feature/amazing-feature`)
5. Tạo Pull Request

## License

MIT License - xem [LICENSE](LICENSE) file để biết thêm chi tiết.

## Liên hệ

- Website: https://ridechain.io
- Email: contact@ridechain.io

---

Built with ❤️ on Ethereum
