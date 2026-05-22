import { Router, Request, Response, NextFunction } from 'express';
import { getDb } from '../services/database';
import { blockchainService } from '../services/blockchain';
import { CreateRideSchema, RaiseDisputeSchema } from '../types';
import { ZodError } from 'zod';

const router = Router();

const asyncHandler = (fn: (req: Request, res: Response, next: NextFunction) => Promise<any>) => {
  return (req: Request, res: Response, next: NextFunction) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
};

const blockchainStatusMap: Record<number, string> = {
  0: 'open',
  1: 'assigned',
  2: 'in_progress',
  3: 'completed',
  4: 'disputed',
  5: 'cancelled',
};

const normalizeAddress = (address?: string | null) => address ? address.toLowerCase() : null;
const ZERO_ADDRESS = '0x0000000000000000000000000000000000000000';

const isUsableBlockchainRide = (ride: any) => {
  const passengerAddress = normalizeAddress(ride?.passenger);
  return passengerAddress !== null && passengerAddress !== ZERO_ADDRESS;
};

const canApplyBlockchainSync = (existingRide: any, blockchainRide: any) => {
  if (!isUsableBlockchainRide(blockchainRide)) {
    return false;
  }

  if (!existingRide) {
    return true;
  }

  const existingPassenger = normalizeAddress(existingRide.passenger_address);
  const blockchainPassenger = normalizeAddress(blockchainRide.passenger);

  return !existingPassenger || existingPassenger === blockchainPassenger;
};

const syncRideStateFromBlockchain = async (db: ReturnType<typeof getDb>, rideId: number) => {
  const contract = blockchainService.getContract();
  if (!contract) {
    return;
  }

  try {
    const blockchainRide = await contract.getRide(rideId);
    const existingRide = db.prepare('SELECT ride_id, passenger_address FROM rides WHERE ride_id = ?').get(rideId) as any;

    if (!canApplyBlockchainSync(existingRide, blockchainRide)) {
      console.warn(`Skipped blockchain sync for ride ${rideId} because on-chain passenger does not match local ride.`);
      return;
    }

    const driverAddress = blockchainRide.driver === ZERO_ADDRESS
      ? null
      : normalizeAddress(blockchainRide.driver);
    const completedAt = Number(blockchainRide.completedAt) > 0
      ? new Date(Number(blockchainRide.completedAt) * 1000).toISOString()
      : null;

    db.prepare(`
      UPDATE rides
      SET passenger_address = ?,
          driver_address = ?,
          status = ?,
          passenger_confirmed = ?,
          driver_confirmed = ?,
          completed_at = ?,
          updated_at = CURRENT_TIMESTAMP
      WHERE ride_id = ?
    `).run(
      normalizeAddress(blockchainRide.passenger),
      driverAddress,
      blockchainStatusMap[Number(blockchainRide.status)] || 'open',
      blockchainRide.passengerConfirmed ? 1 : 0,
      blockchainRide.driverConfirmed ? 1 : 0,
      completedAt,
      rideId
    );
  } catch (error) {
    console.warn(`Could not sync ride ${rideId} from blockchain:`, error);
  }
};

// Create a new ride request
router.post('/', asyncHandler(async (req: Request, res: Response) => {
  try {
    const data = CreateRideSchema.parse(req.body);
    const db = getDb();

    // Get wallet address from header or body
    const walletAddress = normalizeAddress(req.headers['x-wallet-address'] as string || req.body.passengerAddress);

    if (!walletAddress) {
      return res.status(400).json({
        success: false,
        error: 'Wallet address required'
      });
    }

    // Check if user exists and has correct role
    const user = db.prepare('SELECT * FROM users WHERE LOWER(wallet_address) = LOWER(?)').get(walletAddress) as any;

    if (!user) {
      return res.status(400).json({
        success: false,
        error: 'Người dùng chưa đăng ký'
      });
    }

    if (user.role !== 'passenger') {
      return res.status(400).json({
        success: false,
        error: 'Chỉ hành khách mới có thể đặt chuyến'
      });
    }

    // Get ride_id from request (blockchain ID) or calculate next
    let newRideId = data.rideId;
    
    if (!newRideId) {
      const lastRide = db.prepare('SELECT MAX(ride_id) as max_id FROM rides').get() as any;
      newRideId = (lastRide?.max_id || 0) + 1;
    }

    // Insert or refresh ride by blockchain ride_id.
    // This prevents stale local DB rows after Hardhat localhost is reset and ride IDs restart from 1.
    const stmt = db.prepare(`
      INSERT INTO rides (
        ride_id, passenger_address, pickup_location, dropoff_location,
        pickup_lat, pickup_lng, dropoff_lat, dropoff_lng,
        scheduled_time, seats_needed, fare, status, driver_address, completed_at,
        passenger_confirmed, driver_confirmed
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL, 0, 0)
      ON CONFLICT(ride_id) DO UPDATE SET
        passenger_address = excluded.passenger_address,
        driver_address = NULL,
        pickup_location = excluded.pickup_location,
        dropoff_location = excluded.dropoff_location,
        pickup_lat = excluded.pickup_lat,
        pickup_lng = excluded.pickup_lng,
        dropoff_lat = excluded.dropoff_lat,
        dropoff_lng = excluded.dropoff_lng,
        scheduled_time = excluded.scheduled_time,
        seats_needed = excluded.seats_needed,
        fare = excluded.fare,
        status = 'open',
        passenger_confirmed = 0,
        driver_confirmed = 0,
        completed_at = NULL,
        updated_at = CURRENT_TIMESTAMP
    `);

    const scheduledTime = data.scheduledTime && data.scheduledTime > 0
      ? new Date(data.scheduledTime).toISOString()
      : new Date().toISOString();

    stmt.run(
      newRideId,
      walletAddress,
      data.pickupLocation,
      data.dropoffLocation,
      data.pickupLat,
      data.pickupLng,
      data.dropoffLat,
      data.dropoffLng,
      scheduledTime,
      data.seatsNeeded,
      data.fare,
      'open'
    );

    const ride = db.prepare('SELECT * FROM rides WHERE ride_id = ?').get(newRideId);

    res.status(201).json({
      success: true,
      data: ride,
      message: 'Tạo chuyến đi thành công'
    });
  } catch (error) {
    if (error instanceof ZodError) {
      return res.status(400).json({
        success: false,
        error: 'Validation error',
        details: error.errors
      });
    }
    throw error;
  }
}));

// Get all rides (with filters)
router.get('/', asyncHandler(async (req: Request, res: Response) => {
  const db = getDb();
  const { status, passenger, driver, page = 1, limit = 20 } = req.query;

  let query = `
    SELECT r.*, 
           p.name as passenger_name, p.rating as passenger_rating,
           d.name as driver_name, d.rating as driver_rating
    FROM rides r
    LEFT JOIN users p ON LOWER(r.passenger_address) = LOWER(p.wallet_address) AND p.role = 'passenger'
    LEFT JOIN users d ON LOWER(r.driver_address) = LOWER(d.wallet_address) AND d.role = 'driver'
    WHERE 1=1
  `;
  
  const params: any[] = [];

  if (status) {
    query += ' AND r.status = ?';
    params.push(status);
  }

  if (passenger) {
    query += ' AND LOWER(r.passenger_address) = LOWER(?)';
    params.push(passenger);
  }

  if (driver) {
    query += ' AND LOWER(r.driver_address) = LOWER(?)';
    params.push(driver);
  }

  // Get total count
  const countQuery = query.replace(/SELECT r.\*,[\s\S]*?FROM/, 'SELECT COUNT(*) as count FROM');
  const totalResult = db.prepare(countQuery).get(...params) as any;
  const total = totalResult?.count || 0;

  // Add pagination
  query += ' ORDER BY r.created_at DESC LIMIT ? OFFSET ?';
  const offset = (Number(page) - 1) * Number(limit);
  params.push(Number(limit), offset);

  const rides = db.prepare(query).all(...params);

  res.json({
    success: true,
    data: rides,
    pagination: {
      page: Number(page),
      limit: Number(limit),
      total,
      totalPages: Math.ceil(total / Number(limit))
    }
  });
}));

// Get open rides (available for drivers)
router.get('/open', asyncHandler(async (req: Request, res: Response) => {
  const db = getDb();
  const { limit = 50 } = req.query;

  const rides = db.prepare(`
    SELECT r.*, 
           p.name as passenger_name, p.rating as passenger_rating
    FROM rides r
    LEFT JOIN users p ON LOWER(r.passenger_address) = LOWER(p.wallet_address) AND p.role = 'passenger'
    WHERE r.status = 'open'
    ORDER BY r.created_at DESC
    LIMIT ?
  `).all(Number(limit));

  res.json({
    success: true,
    data: rides
  });
}));

// Get ride by ID
router.get('/:rideId', asyncHandler(async (req: Request, res: Response) => {
  const { rideId } = req.params;
  const db = getDb();

  const ride = db.prepare(`
    SELECT r.*, 
           p.name as passenger_name, p.rating as passenger_rating, p.total_ratings as passenger_total_ratings,
           d.name as driver_name, d.rating as driver_rating, d.total_ratings as driver_total_ratings
    FROM rides r
    LEFT JOIN users p ON LOWER(r.passenger_address) = LOWER(p.wallet_address) AND p.role = 'passenger'
    LEFT JOIN users d ON LOWER(r.driver_address) = LOWER(d.wallet_address) AND d.role = 'driver'
    WHERE r.ride_id = ?
  `).get(rideId);

  if (!ride) {
    return res.status(404).json({
      success: false,
      error: 'Ride not found'
    });
  }

  // Get ratings for this ride
  const ratings = db.prepare('SELECT * FROM ratings WHERE ride_id = ?').all(rideId);

  res.json({
    success: true,
    data: {
      ...ride,
      ratings
    }
  });
}));

// Accept ride (driver)
router.post('/:rideId/accept', asyncHandler(async (req: Request, res: Response) => {
  const { rideId } = req.params;
  const driverAddress = normalizeAddress(req.headers['x-wallet-address'] as string);
  const db = getDb();

  if (!driverAddress) {
    return res.status(400).json({
      success: false,
      error: 'Driver wallet address required'
    });
  }

  // Check if driver exists and has driver role
  const driver = db.prepare('SELECT * FROM users WHERE LOWER(wallet_address) = LOWER(?) AND role = ?').get(driverAddress, 'driver') as any;
  
  if (!driver) {
    return res.status(403).json({
      success: false,
      error: 'Bạn không có quyền nhận chuyến'
    });
  }

  // Check if driver is verified
  if (driver.is_verified !== 1) {
    return res.status(403).json({
      success: false,
      error: 'Tài xế chưa được xác minh. Vui lòng chờ quản trị xác minh tài khoản của bạn.'
    });
  }

  // Check if ride exists and is open
  const ride = db.prepare('SELECT * FROM rides WHERE ride_id = ?').get(rideId) as any;
  
  if (!ride) {
    return res.status(404).json({
      success: false,
      error: 'Ride not found'
    });
  }

  if (ride.status !== 'open') {
    return res.status(400).json({
      success: false,
      error: 'Ride is not available'
    });
  }

  // Check if driver is also the passenger
  if (normalizeAddress(ride.passenger_address) === driverAddress) {
    return res.status(400).json({
      success: false,
      error: 'Bạn không thể nhận chuyến của chính mình'
    });
  }

  // Update ride
  db.prepare(`
    UPDATE rides 
    SET driver_address = ?,
        status = 'assigned',
        passenger_confirmed = 0,
        driver_confirmed = 0,
        completed_at = NULL,
        updated_at = CURRENT_TIMESTAMP
    WHERE ride_id = ?
  `).run(driverAddress, rideId);

  await syncRideStateFromBlockchain(db, Number(rideId));
  const updatedRide = db.prepare('SELECT * FROM rides WHERE ride_id = ?').get(rideId);

  res.json({
    success: true,
    data: updatedRide,
    message: 'Ride accepted successfully'
  });
}));

// Start ride (driver)
router.post('/:rideId/start', asyncHandler(async (req: Request, res: Response) => {
  const { rideId } = req.params;
  const driverAddress = normalizeAddress(req.headers['x-wallet-address'] as string);
  const db = getDb();

  if (!driverAddress) {
    return res.status(400).json({
      success: false,
      error: 'Driver wallet address required'
    });
  }

  const ride = db.prepare('SELECT * FROM rides WHERE ride_id = ?').get(rideId) as any;
  
  if (!ride) {
    return res.status(404).json({
      success: false,
      error: 'Ride not found'
    });
  }

  if (ride.status !== 'assigned') {
    return res.status(400).json({
      success: false,
      error: 'Ride must be assigned before starting'
    });
  }

  if (normalizeAddress(ride.driver_address) !== driverAddress) {
    return res.status(403).json({
      success: false,
      error: 'Only the assigned driver can start this ride'
    });
  }

  db.prepare(`
    UPDATE rides 
    SET status = 'in_progress',
        passenger_confirmed = 0,
        driver_confirmed = 0,
        updated_at = CURRENT_TIMESTAMP
    WHERE ride_id = ?
  `).run(rideId);

  await syncRideStateFromBlockchain(db, Number(rideId));
  const updatedRide = db.prepare('SELECT * FROM rides WHERE ride_id = ?').get(rideId);

  res.json({
    success: true,
    data: updatedRide,
    message: 'Ride started'
  });
}));

// Complete ride (either party)
router.post('/:rideId/complete', asyncHandler(async (req: Request, res: Response) => {
  const { rideId } = req.params;
  const walletAddress = normalizeAddress(req.headers['x-wallet-address'] as string);
  const db = getDb();

  if (!walletAddress) {
    return res.status(400).json({
      success: false,
      error: 'Wallet address required'
    });
  }

  // First, sync ride state from blockchain to ensure we have the latest data
  await syncRideStateFromBlockchain(db, Number(rideId));
  
  const ride = db.prepare('SELECT * FROM rides WHERE ride_id = ?').get(rideId) as any;
  
  if (!ride) {
    return res.status(404).json({
      success: false,
      error: 'Ride not found'
    });
  }

  if (ride.status !== 'in_progress') {
    return res.status(400).json({
      success: false,
      error: 'Ride must be in progress'
    });
  }

  // Check if user is participant
  if (normalizeAddress(ride.passenger_address) !== walletAddress && normalizeAddress(ride.driver_address) !== walletAddress) {
    return res.status(403).json({
      success: false,
      error: 'Only ride participants can confirm completion'
    });
  }

  // Check if driver address exists in database (critical for payment)
  if (!ride.driver_address) {
    return res.status(400).json({
      success: false,
      error: 'Driver address not found. Cannot complete ride without assigned driver.'
    });
  }

  const passengerConfirmed = ride.passenger_confirmed === 1 || normalizeAddress(ride.passenger_address) === walletAddress;
  const driverConfirmed = ride.driver_confirmed === 1 || normalizeAddress(ride.driver_address) === walletAddress;

  db.prepare(`
    UPDATE rides
    SET passenger_confirmed = ?,
        driver_confirmed = ?,
        status = CASE
          WHEN ? = 1 AND ? = 1 THEN 'completed'
          ELSE 'in_progress'
        END,
        completed_at = CASE
          WHEN ? = 1 AND ? = 1 THEN CURRENT_TIMESTAMP
          ELSE completed_at
        END,
        updated_at = CURRENT_TIMESTAMP
    WHERE ride_id = ?
  `).run(
    passengerConfirmed ? 1 : 0,
    driverConfirmed ? 1 : 0,
    passengerConfirmed ? 1 : 0,
    driverConfirmed ? 1 : 0,
    passengerConfirmed ? 1 : 0,
    driverConfirmed ? 1 : 0,
    rideId
  );

  await syncRideStateFromBlockchain(db, Number(rideId));
  const updatedRide = db.prepare('SELECT * FROM rides WHERE ride_id = ?').get(rideId);

  res.json({
    success: true,
    data: updatedRide,
    message: passengerConfirmed && driverConfirmed
      ? 'Cả hai bên đã xác nhận, tiền đã được giải phóng cho tài xế'
      : 'Đã ghi nhận xác nhận của bạn, đang chờ bên còn lại xác nhận'
  });
}));

// Cancel ride
router.post('/:rideId/cancel', asyncHandler(async (req: Request, res: Response) => {
  const { rideId } = req.params;
  const walletAddress = normalizeAddress(req.headers['x-wallet-address'] as string);
  const db = getDb();

  if (!walletAddress) {
    return res.status(400).json({
      success: false,
      error: 'Wallet address required'
    });
  }

  const ride = db.prepare('SELECT * FROM rides WHERE ride_id = ?').get(rideId) as any;
  
  if (!ride) {
    return res.status(404).json({
      success: false,
      error: 'Ride not found'
    });
  }

  if (ride.status !== 'open' && ride.status !== 'assigned') {
    return res.status(400).json({
      success: false,
      error: 'Cannot cancel ride in current state'
    });
  }

  if (normalizeAddress(ride.passenger_address) !== walletAddress && normalizeAddress(ride.driver_address) !== walletAddress) {
    return res.status(403).json({
      success: false,
      error: 'Not authorized'
    });
  }

  db.prepare(`
    UPDATE rides 
    SET status = 'cancelled', updated_at = CURRENT_TIMESTAMP
    WHERE ride_id = ?
  `).run(rideId);

  await syncRideStateFromBlockchain(db, Number(rideId));
  const updatedRide = db.prepare('SELECT * FROM rides WHERE ride_id = ?').get(rideId);

  res.json({
    success: true,
    data: updatedRide,
    message: 'Ride cancelled'
  });
}));

// Raise dispute
router.post('/:rideId/dispute', asyncHandler(async (req: Request, res: Response) => {
  try {
    const { rideId } = req.params;
    const data = RaiseDisputeSchema.parse(req.body);
    const walletAddress = req.headers['x-wallet-address'] as string;
    const db = getDb();

    if (!walletAddress) {
      return res.status(400).json({
        success: false,
        error: 'Wallet address required'
      });
    }

    const ride = db.prepare('SELECT * FROM rides WHERE ride_id = ?').get(rideId) as any;
    
    if (!ride) {
      return res.status(404).json({
        success: false,
        error: 'Ride not found'
      });
    }

    // Check if user is participant
    if (normalizeAddress(ride.passenger_address) !== walletAddress && normalizeAddress(ride.driver_address) !== walletAddress) {
      return res.status(403).json({
        success: false,
        error: 'Not authorized'
      });
    }

    // Update ride status
    db.prepare(`
      UPDATE rides 
      SET status = 'disputed', updated_at = CURRENT_TIMESTAMP
      WHERE ride_id = ?
    `).run(rideId);

    // Create dispute record
    const stmt = db.prepare(`
      INSERT INTO disputes (ride_id, raised_by, reason)
      VALUES (?, ?, ?)
    `);
    stmt.run(rideId, walletAddress, data.reason);

    await syncRideStateFromBlockchain(db, Number(rideId));
    const updatedRide = db.prepare('SELECT * FROM rides WHERE ride_id = ?').get(rideId);
    const dispute = db.prepare('SELECT * FROM disputes WHERE ride_id = ? ORDER BY id DESC LIMIT 1').get(rideId);

    res.json({
      success: true,
      data: { ride: updatedRide, dispute },
      message: 'Dispute raised'
    });
  } catch (error) {
    if (error instanceof ZodError) {
      return res.status(400).json({
        success: false,
        error: 'Validation error',
        details: error.errors
      });
    }
    throw error;
  }
}));

// Get user's rides
router.get('/user/:walletAddress', asyncHandler(async (req: Request, res: Response) => {
  const { walletAddress } = req.params;
  const db = getDb();

  const rides = db.prepare(`
    SELECT r.*, 
           p.name as passenger_name,
           d.name as driver_name
    FROM rides r
    LEFT JOIN users p ON LOWER(r.passenger_address) = LOWER(p.wallet_address) AND p.role = 'passenger'
    LEFT JOIN users d ON LOWER(r.driver_address) = LOWER(d.wallet_address) AND d.role = 'driver'
    WHERE LOWER(r.passenger_address) = LOWER(?) OR LOWER(r.driver_address) = LOWER(?)
    ORDER BY r.created_at DESC
  `).all(walletAddress, walletAddress);

  res.json({
    success: true,
    data: rides
  });
}));

// Get payment status for a ride
router.get('/:rideId/payment-status', asyncHandler(async (req: Request, res: Response) => {
  const { rideId } = req.params;
  
  const paymentStatus = await blockchainService.getPaymentStatus(Number(rideId));
  const fees = await blockchainService.getFees();

  if (!paymentStatus) {
    return res.status(500).json({
      success: false,
      error: 'Failed to get payment status from blockchain'
    });
  }

  res.json({
    success: true,
    data: {
      ...paymentStatus,
      fees
    }
  });
}));

// Get payment calculation for a fare amount
router.get('/calculate-payment', asyncHandler(async (req: Request, res: Response) => {
  const { amount } = req.query;
  
  if (!amount || isNaN(Number(amount))) {
    return res.status(400).json({
      success: false,
      error: 'Valid amount required'
    });
  }

  const calculation = await blockchainService.calculatePayment(amount as string);
  const fees = await blockchainService.getFees();

  res.json({
    success: true,
    data: {
      ...calculation,
      fees
    }
  });
}));

// Get platform fees info
router.get('/fees', asyncHandler(async (req: Request, res: Response) => {
  const fees = await blockchainService.getFees();

  res.json({
    success: true,
    data: {
      platformFeePercent: fees.platformFeePercent,
      cancellationFeePercent: fees.cancellationFeePercent,
      description: {
        platformFeePercent: 'Phí nền tảng (trừ vào tiền của tài xế khi hoàn thành chuyến)',
        cancellationFeePercent: 'Phí hủy chuyến (% tiền bị giữ lại khi khách hủy sau khi tài xế nhận chuyến)'
      }
    }
  });
}));

// Sync ride from blockchain (fallback when event listener fails)
router.post('/:rideId/sync', asyncHandler(async (req: Request, res: Response) => {
  const { rideId } = req.params;
  const db = getDb();
  const contract = blockchainService.getContract();

  if (!contract) {
    return res.status(500).json({
      success: false,
      error: 'Blockchain service not available'
    });
  }

  try {
    const ride = await contract.getRide(Number(rideId)) as any;
    
    const passengerAddress = normalizeAddress(ride.passenger);
    const existing = db.prepare('SELECT id, passenger_address FROM rides WHERE ride_id = ?').get(rideId) as any;

    if (!canApplyBlockchainSync(existing, ride)) {
      return res.status(409).json({
        success: false,
        error: 'Ride on blockchain does not match local booking'
      });
    }

    const driverAddress = ride.driver === ZERO_ADDRESS
      ? null
      : normalizeAddress(ride.driver);
    const completedAt = Number(ride.completedAt) > 0
      ? new Date(Number(ride.completedAt) * 1000).toISOString()
      : null;
    const status = blockchainStatusMap[Number(ride.status)] || 'open';

    // Ensure passenger user exists in DB (create placeholder if needed)
    const existingPassenger = db.prepare('SELECT id FROM users WHERE wallet_address = ?').get(passengerAddress);
    if (!existingPassenger) {
      db.prepare(`
        INSERT OR IGNORE INTO users (wallet_address, email, password_hash, name, role, is_verified)
        VALUES (?, ?, 'placeholder', 'Passenger', 'passenger', 1)
      `).run(passengerAddress, `passenger_${passengerAddress}@placeholder.local`);
    }

    // Ensure driver user exists if assigned
    if (driverAddress) {
      const existingDriver = db.prepare('SELECT id FROM users WHERE wallet_address = ?').get(driverAddress);
      if (!existingDriver) {
        db.prepare(`
          INSERT OR IGNORE INTO users (wallet_address, email, password_hash, name, role, is_verified)
          VALUES (?, ?, 'placeholder', 'Driver', 'driver', 1)
        `).run(driverAddress, `driver_${driverAddress}@placeholder.local`);
      }
    }

    if (existing) {
      // Update existing
      db.prepare(`
        UPDATE rides SET
          passenger_address = ?,
          driver_address = ?,
          status = ?,
          passenger_confirmed = ?,
          driver_confirmed = ?,
          completed_at = ?,
          updated_at = CURRENT_TIMESTAMP
        WHERE ride_id = ?
      `).run(
        passengerAddress,
        driverAddress,
        status,
        ride.passengerConfirmed ? 1 : 0,
        ride.driverConfirmed ? 1 : 0,
        completedAt,
        rideId
      );
    } else {
      // Insert new ride with basic info from blockchain
      db.prepare(`
        INSERT INTO rides (
          ride_id, passenger_address, pickup_location, dropoff_location,
          pickup_lat, pickup_lng, dropoff_lat, dropoff_lng,
          fare, status, driver_address, completed_at,
          passenger_confirmed, driver_confirmed
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        rideId,
        passengerAddress,
        ride.pickupLocation,
        ride.dropoffLocation,
        Number(ride.pickupLat) / 1e6,
        Number(ride.pickupLng) / 1e6,
        Number(ride.dropoffLat) / 1e6,
        Number(ride.dropoffLng) / 1e6,
        Number(ride.fare) / 1e18,
        status,
        driverAddress,
        completedAt,
        ride.passengerConfirmed ? 1 : 0,
        ride.driverConfirmed ? 1 : 0
      );
    }

    const syncedRide = db.prepare('SELECT * FROM rides WHERE ride_id = ?').get(rideId);

    res.json({
      success: true,
      data: syncedRide,
      message: 'Ride synced from blockchain'
    });
  } catch (error: any) {
    console.error('Sync error:', error);
    res.status(500).json({
      success: false,
      error: error.message || 'Failed to sync ride'
    });
  }
}));

// Sync all open rides from blockchain to database
router.post('/sync-all', asyncHandler(async (req: Request, res: Response) => {
  const db = getDb();
  const contract = blockchainService.getContract();

  if (!contract) {
    return res.status(500).json({
      success: false,
      error: 'Blockchain service not available'
    });
  }

  try {
    const rideCounter = await contract.rideCounter();
    let synced = 0;
    let failed = 0;

    // Sync last 100 rides
    const startId = Math.max(1, Number(rideCounter) - 99);

    for (let i = startId; i <= Number(rideCounter); i++) {
      try {
        const ride = await contract.getRide(i) as any;
        
        const existing = db.prepare('SELECT id, passenger_address FROM rides WHERE ride_id = ?').get(i) as any;

        if (!canApplyBlockchainSync(existing, ride)) {
          continue;
        }

        const driverAddress = ride.driver === ZERO_ADDRESS
          ? null
          : normalizeAddress(ride.driver);
        const completedAt = Number(ride.completedAt) > 0
          ? new Date(Number(ride.completedAt) * 1000).toISOString()
          : null;
        const status = blockchainStatusMap[Number(ride.status)] || 'open';

        if (existing) {
          db.prepare(`
            UPDATE rides SET
              passenger_address = ?,
              driver_address = ?,
              status = ?,
              passenger_confirmed = ?,
              driver_confirmed = ?,
              completed_at = ?,
              updated_at = CURRENT_TIMESTAMP
            WHERE ride_id = ?
          `).run(
            normalizeAddress(ride.passenger),
            driverAddress,
            status,
            ride.passengerConfirmed ? 1 : 0,
            ride.driverConfirmed ? 1 : 0,
            completedAt,
            i
          );
        } else {
          db.prepare(`
            INSERT INTO rides (
              ride_id, passenger_address, pickup_location, dropoff_location,
              pickup_lat, pickup_lng, dropoff_lat, dropoff_lng,
              fare, status, driver_address, completed_at,
              passenger_confirmed, driver_confirmed
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          `).run(
            i,
            normalizeAddress(ride.passenger),
            ride.pickupLocation,
            ride.dropoffLocation,
            Number(ride.pickupLat) / 1e6,
            Number(ride.pickupLng) / 1e6,
            Number(ride.dropoffLat) / 1e6,
            Number(ride.dropoffLng) / 1e6,
            Number(ride.fare) / 1e18,
            status,
            driverAddress,
            completedAt,
            ride.passengerConfirmed ? 1 : 0,
            ride.driverConfirmed ? 1 : 0
          );
        }
        synced++;
      } catch (e) {
        console.warn(`Failed to sync ride ${i}:`, e);
        failed++;
      }
    }

    res.json({
      success: true,
      data: { synced, failed, total: Number(rideCounter) },
      message: `Synced ${synced} rides from blockchain`
    });
  } catch (error: any) {
    console.error('Sync all error:', error);
    res.status(500).json({
      success: false,
      error: error.message || 'Failed to sync rides'
    });
  }
}));

export default router;
