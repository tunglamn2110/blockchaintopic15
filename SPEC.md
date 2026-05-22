# RideChain - Hệ thống Gọi Xe Phi Tập Trung

## 1. Concept & Vision

**RideChain** là nền tảng gọi xe phi tập trung, minh bạch dựa trên blockchain Ethereum, cho phép tài xế và hành khách giao dịch trực tiếp mà không cần trung gian. Hệ thống mang đến sự minh bạch hoàn toàn trong giao dịch - mọi thông tin chuyến đi, thanh toán và đánh giá đều được ghi nhận trên blockchain, tạo niềm tin tuyệt đối giữa các bên.

**Tầm nhìn:** Tái định nghĩa ngành gọi xe bằng công nghệ phi tập trung, loại bỏ hoàn toàn các trung gian và tạo ra một hệ sinh thái giao thông minh bạch, công bằng.

## 2. Design Language

### 2.1 Aesthetic Direction
**Style:** Modern Fintech meets Web3 - Clean, professional với accent của blockchain. Thiết kế mang lại cảm giác công nghệ cao, đáng tin cậy và hiện đại.

### 2.2 Color Palette
```
Primary:        #6366F1 (Indigo - đại diện cho blockchain/công nghệ)
Secondary:      #10B981 (Emerald - thành công, xác nhận)
Accent:         #F59E0B (Amber - cảnh báo, chờ xử lý)
Background:     #0F172A (Slate 900 - nền tối)
Surface:        #1E293B (Slate 800 - card/panel)
Surface Light:  #334155 (Slate 700 - hover state)
Text Primary:   #F8FAFC (Slate 50)
Text Secondary: #94A3B8 (Slate 400)
Error:          #EF4444 (Red)
```

### 2.3 Typography
- **Headings:** Inter (700, 600) - Sans-serif hiện đại
- **Body:** Inter (400, 500) - Dễ đọc
- **Monospace:** JetBrains Mono - cho địa chỉ ví, hash transactions
- **Scale:** 12px / 14px / 16px / 18px / 24px / 32px / 48px

### 2.4 Spacing System
- Base unit: 4px
- Spacing scale: 4, 8, 12, 16, 24, 32, 48, 64, 96px
- Border radius: 8px (small), 12px (medium), 16px (large)

### 2.5 Motion Philosophy
- **Transitions:** 200ms ease-out cho hover, 300ms ease-in-out cho state changes
- **Loading states:** Pulse animation với skeleton loaders
- **Success feedback:** Scale up 1.05 + fade in icon
- **Page transitions:** Fade in 200ms

### 2.6 Visual Assets
- **Icons:** Lucide React (consistent, clean)
- **Blockchain elements:** Custom SVG graphics cho transaction flow
- **Maps:** Leaflet.js với OpenStreetMap tiles
- **Charts:** Recharts cho thống kê

## 3. Architecture Overview

```
┌─────────────────────────────────────────────────────────────────┐
│                        FRONTEND (React)                         │
│  ┌──────────┐ ┌──────────┐ ┌──────────┐ ┌──────────────────┐   │
│  │ Passenger│ │  Driver  │ │  Admin   │ │  Transparency    │   │
│  │  Portal  │ │  Portal  │ │  Portal  │ │    Explorer      │   │
│  └────┬─────┘ └────┬─────┘ └────┬─────┘ └────────┬─────────┘   │
└───────┼────────────┼────────────┼─────────────────┼─────────────┘
        │            │            │                 │
        └────────────┴────────────┴─────────────────┘
                              │
                    ┌─────────▼─────────┐
                    │   REST API Layer  │
                    │   (Express.js)     │
                    └─────────┬─────────┘
                              │
         ┌────────────────────┼────────────────────┐
         │                    │                    │
   ┌─────▼─────┐        ┌─────▼─────┐        ┌─────▼─────┐
   │  SQLite   │        │  Ethereum │        │  IPFS     │
   │ Database  │        │  Network  │        │ Storage   │
   └───────────┘        └───────────┘        └───────────┘
```

## 4. Data Models

### 4.1 Blockchain (Smart Contract)

```solidity
// Core Entities
struct User {
    address walletAddress;
    string name;
    Role role; // passenger, driver, admin
    bool isVerified;
    uint256 rating;
    uint256 totalRatings;
}

struct Vehicle {
    string plateNumber;
    string vehicleType; // car, motorcycle, van
    string licenseImageHash;
    bool isVerified;
}

struct RideRequest {
    uint256 rideId;
    address passenger;
    address driver;
    string pickupLocation;
    string dropoffLocation;
    uint256 pickupLat;
    uint256 pickupLng;
    uint256 dropoffLat;
    uint256 dropoffLng;
    uint256 scheduledTime;
    uint8 seatsNeeded;
    uint256 fare;
    RideStatus status; // open, assigned, in_progress, completed, disputed, cancelled
    uint256 createdAt;
    uint256 completedAt;
}

struct Rating {
    uint256 rideId;
    address from;
    address to;
    uint8 score; // 1-5
    string comment;
    uint256 timestamp;
}

enum RideStatus {
    Open,
    Assigned,
    InProgress,
    Completed,
    Disputed,
    Cancelled
}

enum Role {
    None,
    Passenger,
    Driver,
    Admin
}
```

### 4.2 SQLite Database Schema

```sql
-- Users table (mirrors blockchain for faster queries)
CREATE TABLE users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    wallet_address TEXT UNIQUE NOT NULL,
    name TEXT NOT NULL,
    role TEXT CHECK(role IN ('passenger', 'driver', 'admin')) NOT NULL,
    is_verified INTEGER DEFAULT 0,
    rating REAL DEFAULT 0,
    total_ratings INTEGER DEFAULT 0,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- Vehicles table
CREATE TABLE vehicles (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    driver_address TEXT NOT NULL,
    plate_number TEXT NOT NULL,
    vehicle_type TEXT NOT NULL,
    license_image_hash TEXT,
    is_verified INTEGER DEFAULT 0,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (driver_address) REFERENCES users(wallet_address)
);

-- Ride requests (mirrors blockchain events)
CREATE TABLE rides (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    ride_id INTEGER UNIQUE NOT NULL,
    passenger_address TEXT NOT NULL,
    driver_address TEXT,
    pickup_location TEXT NOT NULL,
    dropoff_location TEXT NOT NULL,
    pickup_lat REAL NOT NULL,
    pickup_lng REAL NOT NULL,
    dropoff_lat REAL NOT NULL,
    dropoff_lng REAL NOT NULL,
    scheduled_time DATETIME,
    seats_needed INTEGER DEFAULT 1,
    fare INTEGER NOT NULL,
    status TEXT NOT NULL,
    tx_hash TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    completed_at DATETIME,
    FOREIGN KEY (passenger_address) REFERENCES users(wallet_address),
    FOREIGN KEY (driver_address) REFERENCES users(wallet_address)
);

-- Ratings
CREATE TABLE ratings (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    ride_id INTEGER NOT NULL,
    from_address TEXT NOT NULL,
    to_address TEXT NOT NULL,
    score INTEGER CHECK(score >= 1 AND score <= 5),
    comment TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (ride_id) REFERENCES rides(ride_id)
);

-- Disputes
CREATE TABLE disputes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    ride_id INTEGER NOT NULL,
    raised_by TEXT NOT NULL,
    reason TEXT NOT NULL,
    evidence TEXT,
    status TEXT DEFAULT 'pending',
    resolution TEXT,
    resolved_by TEXT,
    resolved_at DATETIME,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (ride_id) REFERENCES rides(ride_id)
);

-- Transaction logs (for transparency explorer)
CREATE TABLE transactions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    tx_hash TEXT UNIQUE NOT NULL,
    block_number INTEGER,
    from_address TEXT NOT NULL,
    to_address TEXT,
    value INTEGER NOT NULL,
    gas_used INTEGER,
    status TEXT,
    event_type TEXT,
    ride_id INTEGER,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- Indexes
CREATE INDEX idx_users_wallet ON users(wallet_address);
CREATE INDEX idx_rides_passenger ON rides(passenger_address);
CREATE INDEX idx_rides_driver ON rides(driver_address);
CREATE INDEX idx_rides_status ON rides(status);
CREATE INDEX idx_rides_ride_id ON rides(ride_id);
CREATE INDEX idx_transactions_hash ON transactions(tx_hash);
CREATE INDEX idx_transactions_ride ON transactions(ride_id);
```

## 5. Functional Requirements

### 5.1 Authentication & Registration

**User Registration Flow:**
1. User connects MetaMask wallet
2. DApp reads wallet address automatically
3. User selects role (passenger/driver)
4. If driver: enters vehicle info + uploads license image
5. Submit registration → stored in blockchain + SQLite
6. If driver: status = "pending_verification"

**Admin Verification Flow:**
1. Admin views pending driver list
2. Reviews license image + documents
3. Approves/Rejects → blockchain updated
4. Driver receives notification

### 5.2 Ride Request Creation (Passenger)

**Input Fields:**
- Pickup location (text or map pin)
- Dropoff location (text or map pin)
- Scheduled time (optional, default: now)
- Number of seats needed (1-8)
- Estimated fare displayed (calculated from distance)

**Process:**
1. Passenger fills form
2. System calculates estimated fare based on distance
3. Passenger confirms → creates RideRequest on blockchain
4. Status: `Open`
5. Fare amount is locked in smart contract

### 5.3 Ride Acceptance (Driver)

**Driver Views:**
- List of open rides sorted by: proximity, scheduled time, fare amount
- Filter by: distance radius, time window, fare range

**Acceptance Process:**
1. Driver selects ride from list
2. Confirms acceptance → smart contract updates:
   - `driver` = sender address
   - `status` = `Assigned`
3. Both parties notified

### 5.4 Ride Execution

**Start Ride:**
1. Driver arrives at pickup location
2. Driver clicks "Start Ride"
3. Status: `InProgress`
4. Timer starts (optional: for time-based billing)

**Complete Ride:**
1. Driver arrives at dropoff location
2. Either party can initiate completion
3. If both confirm → `Completed`
4. If dispute raised → `Disputed`

### 5.5 Payment Flow

```
[Passenger] ──deposit──> [Smart Contract] ──release──> [Driver]
     │                          │                           │
  Pay fare upfront          Hold funds              Receive payment
  (ETH or ERC20)           during ride             on completion
```

**Payment States:**
1. **Deposit:** Passenger pays fare → held in contract
2. **Release:** Completion confirmed → automatic transfer to driver
3. **Refund:** Admin dispute resolution → partial/full refund to passenger
4. **Penalty:** Fraud detected → penalty to offending party

### 5.6 Rating System

**After Completion:**
1. Both parties can rate (1-5 stars)
2. Optional comment
3. Ratings stored on blockchain
4. Running average calculated

**Impact:**
- High rating = more ride offers, higher trust score
- Low rating = may be suspended by admin
- Rating history visible to all users

### 5.7 Dispute Resolution (Admin)

**Dispute Triggers:**
- Passenger claims driver didn't complete trip
- Driver claims passenger refused to pay
- Either party reports harassment/safety issue

**Resolution Options:**
1. **Full refund to passenger:** No payment to driver
2. **Full payment to driver:** Passenger fare released
3. **Split:** 50/50 or custom percentage
4. **Additional evidence required:** Timeline extended

**Documentation:**
- All dispute data stored permanently
- Admin decision recorded with rationale
- Both parties notified of outcome

## 6. API Endpoints

### 6.1 Authentication
```
POST   /api/auth/register     - Register new user
GET    /api/auth/profile      - Get current user profile
POST   /api/auth/verify-driver - Admin verifies driver
```

### 6.2 Rides
```
POST   /api/rides                    - Create new ride request
GET    /api/rides                     - List rides (filtered by role/status)
GET    /api/rides/:rideId             - Get ride details
POST   /api/rides/:rideId/accept      - Driver accepts ride
POST   /api/rides/:rideId/start       - Start ride
POST   /api/rides/:rideId/complete    - Complete ride
POST   /api/rides/:rideId/cancel      - Cancel ride
POST   /api/rides/:rideId/dispute     - Raise dispute
```

### 6.3 Ratings
```
POST   /api/ratings                   - Submit rating
GET    /api/ratings/user/:address     - Get user ratings
GET    /api/ratings/ride/:rideId       - Get ride ratings
```

### 6.4 Disputes (Admin)
```
GET    /api/disputes                  - List all disputes
GET    /api/disputes/:id              - Get dispute details
POST   /api/disputes/:id/resolve      - Resolve dispute
```

### 6.5 Transparency Explorer
```
GET    /api/explorer/ride/:rideId     - Get full ride history
GET    /api/explorer/address/:address - Get address transaction history
GET    /api/explorer/tx/:hash         - Get transaction details
GET    /api/stats                     - Platform statistics
```

### 6.6 Vehicles
```
POST   /api/vehicles                  - Register vehicle
GET    /api/vehicles/driver/:address  - Get driver vehicles
PUT    /api/vehicles/:id              - Update vehicle
```

## 7. Frontend Pages

### 7.1 Login/Role Selection Page
- MetaMask connect button
- Role selection cards (Passenger / Driver / Admin)
- Account info display after connection

### 7.2 Passenger Dashboard
- Active rides (in-progress)
- Ride history
- "Create New Ride" button
- Current balance / wallet info
- Rating summary

### 7.3 Driver Dashboard
- Available rides (open requests)
- My active ride
- My scheduled rides
- Earnings summary (today, week, month)
- Rating summary
- Vehicle info

### 7.4 Admin Dashboard
- Pending driver verifications
- Active disputes
- Platform statistics:
  - Total rides
  - Total volume (ETH)
  - Active users
  - Dispute rate
- User management

### 7.5 Create Ride Page
- Map with pickup/dropoff markers
- Location search (Autocomplete)
- Route preview with distance
- Fare estimation
- Time selector (optional)
- Seat count selector
- Confirm button with MetaMask transaction

### 7.6 Ride Detail Page
- Map with real-time tracking (optional)
- Ride info card:
  - Passenger/Driver info
  - Pickup/Dropoff addresses
  - Scheduled time
  - Fare amount
- Status timeline
- Action buttons (based on status):
  - Passenger: Cancel, Confirm Complete, Raise Dispute
  - Driver: Start, Complete, Cancel
- Chat placeholder (optional)

### 7.7 Rating Page
- Display after ride completion
- Star rating input
- Comment textarea
- Submit button

### 7.8 Transparency Explorer Page
- Search bar (ride ID / address / tx hash)
- Results display:
  - Ride timeline with all state changes
  - All blockchain transactions
  - Payment flows
  - Rating history
- Export to PDF (optional)

## 8. Technical Stack

### 8.1 Blockchain Layer
- **Network:** Ethereum (Mainnet / Testnets: Sepolia, Goerli)
- **Smart Contract:** Solidity 0.8.x
- **Contract Framework:** Hardhat
- **Web3 Library:** ethers.js v6

### 8.2 Backend
- **Runtime:** Node.js 18+
- **Framework:** Express.js
- **Database:** SQLite3
- **ORM:** better-sqlite3
- **Validation:** Zod
- **API Documentation:** Swagger/OpenAPI

### 8.3 Frontend
- **Framework:** React 18 + TypeScript
- **Build Tool:** Vite
- **State Management:** Zustand
- **Routing:** React Router v6
- **Styling:** Tailwind CSS
- **Maps:** React Leaflet + OpenStreetMap
- **Icons:** Lucide React
- **Charts:** Recharts

### 8.4 Development Tools
- **Package Manager:** npm / yarn
- **Linting:** ESLint
- **Formatting:** Prettier
- **Git Hooks:** Husky

## 9. Security Considerations

### 9.1 Smart Contract Security
- Reentrancy guards on payment functions
- Input validation on all public functions
- Access control modifiers for admin functions
- Circuit breakers for emergency situations
- Rate limiting on critical operations

### 9.2 Frontend Security
- Wallet connection validation
- Input sanitization
- XSS prevention
- CSRF tokens for API requests

### 9.3 Data Integrity
- Blockchain as source of truth
- SQLite mirrors blockchain events
- Transaction verification on every read

## 10. User Flows

### 10.1 Complete Ride Flow
```
[Passenger]                    [Smart Contract]                [Driver]
     │                              │                              │
     │──Create Ride Request───────>│                              │
     │                              │                              │
     │<──Ride Created──────────────│                              │
     │                              │                              │
     │                              │<──Accept Ride───────────────│
     │                              │                              │
     │<──Ride Assigned─────────────│                              │
     │                              │                              │
     │                              │<──Start Ride───────────────│
     │<──Ride In Progress──────────│                              │
     │                              │                              │
     │                              │<──Complete Ride────────────│
     │<──Complete Confirmation─────>│                              │
     │                              │                              │
     │──Submit Rating──────────────>│                              │
     │                              │<──Submit Rating─────────────│
     │                              │                              │
     │<──Funds Released────────────│                              │
     │                              │                              │
```

### 10.2 Dispute Flow
```
[Either Party]                 [Admin]                    [Smart Contract]
     │                            │                              │
     │──Raise Dispute────────────>│                              │
     │                            │                              │
     │<──Dispute Created──────────│                              │
     │                            │                              │
     │                            │──Review Evidence────────────>│
     │                            │                              │
     │<──Additional Info Request──│                              │
     │                            │                              │
     │──Submit Evidence──────────>│                              │
     │                            │                              │
     │                            │──Resolve Dispute────────────>│
     │<──Resolution Notified──────│                              │
     │                            │                              │
     │<──Funds Adjusted───────────│                              │
```

## 11. Project Structure

```
/Users/ngna/Documents/blockchain/
├── SPEC.md
├── README.md
├── contracts/                    # Smart contracts
│   ├── contracts/
│   │   └── RideChain.sol
│   ├── scripts/
│   │   └── deploy.ts
│   ├── test/
│   │   └── RideChain.test.ts
│   ├── hardhat.config.ts
│   └── package.json
├── backend/                      # Node.js backend
│   ├── src/
│   │   ├── index.ts
│   │   ├── routes/
│   │   ├── services/
│   │   ├── models/
│   │   ├── middleware/
│   │   └── utils/
│   ├── database/
│   │   └── schema.sql
│   ├── package.json
│   └── tsconfig.json
├── frontend/                     # React frontend
│   ├── src/
│   │   ├── components/
│   │   ├── pages/
│   │   ├── hooks/
│   │   ├── stores/
│   │   ├── services/
│   │   ├── types/
│   │   └── utils/
│   ├── public/
│   ├── package.json
│   └── vite.config.ts
└── docker-compose.yml            # Optional: for local dev
```

## 12. Environment Variables

### Backend (.env)
```
PORT=3001
DATABASE_PATH=./database/ridechain.db
BLOCKCHAIN_NETWORK=sepolia
CONTRACT_ADDRESS=<deployed_address>
PRIVATE_KEY=<admin_wallet_key>
INFURA_API_KEY=<infura_key>
```

### Frontend (.env)
```
VITE_API_URL=http://localhost:3001
VITE_CONTRACT_ADDRESS=<deployed_address>
VITE_NETWORK_ID=11155111
```

## 13. Deployment

### Smart Contract
1. Compile: `npx hardhat compile`
2. Test: `npx hardhat test`
3. Deploy: `npx hardhat run scripts/deploy.ts --network sepolia`

### Backend
```bash
cd backend
npm install
npm run db:init
npm run dev
```

### Frontend
```bash
cd frontend
npm install
npm run dev
```

## 14. Success Metrics

- All ride transactions recorded on blockchain
- Payment flow works without intermediary
- 100% transparency in transaction history
- Dispute resolution tracked and recorded
- Rating system encourages good behavior
- Driver verification ensures safety
