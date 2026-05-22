import { Router, Request, Response, NextFunction } from 'express';
import { getDb } from '../services/database';
import { blockchainService } from '../services/blockchain';
import { SubmitRatingSchema } from '../types';
import { ZodError } from 'zod';

const router = Router();

const asyncHandler = (fn: (req: Request, res: Response, next: NextFunction) => Promise<any>) => {
  return (req: Request, res: Response, next: NextFunction) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
};

// Normalize address to lowercase
const normalizeAddress = (address?: string | null) => address ? address.toLowerCase() : null;

// Submit a rating
router.post('/', asyncHandler(async (req: Request, res: Response) => {
  try {
    const data = SubmitRatingSchema.parse(req.body);
    const walletAddress = normalizeAddress(req.headers['x-wallet-address'] as string);
    const db = getDb();

    if (!walletAddress) {
      return res.status(400).json({
        success: false,
        error: 'Wallet address required'
      });
    }

    // Check if ride exists in database
    let ride = db.prepare('SELECT * FROM rides WHERE ride_id = ?').get(data.rideId) as any;

    if (!ride) {
      // Try to fetch and insert from blockchain directly
      const contract = blockchainService.getContract();
      if (contract) {
        try {
          const blockchainRide = await contract.getRide(data.rideId) as any;
          if (blockchainRide && blockchainRide.passenger !== '0x0000000000000000000000000000000000000000') {
            // Insert basic info from blockchain
            db.prepare(`
              INSERT INTO rides (
                ride_id, passenger_address, driver_address, pickup_location, dropoff_location,
                pickup_lat, pickup_lng, dropoff_lat, dropoff_lng, fare, status,
                passenger_confirmed, driver_confirmed, completed_at
              ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            `).run(
              data.rideId,
              normalizeAddress(blockchainRide.passenger),
              blockchainRide.driver === '0x0000000000000000000000000000000000000000' ? null : normalizeAddress(blockchainRide.driver),
              blockchainRide.pickupLocation || 'Bản đồ',
              blockchainRide.dropoffLocation || 'Bản đồ',
              Number(blockchainRide.pickupLat) || 0,
              Number(blockchainRide.pickupLng) || 0,
              Number(blockchainRide.dropoffLat) || 0,
              Number(blockchainRide.dropoffLng) || 0,
              blockchainRide.fare.toString(),
              Number(blockchainRide.status) === 3 ? 'completed' : 'in_progress',
              blockchainRide.passengerConfirmed ? 1 : 0,
              blockchainRide.driverConfirmed ? 1 : 0,
              Number(blockchainRide.completedAt) > 0 ? new Date(Number(blockchainRide.completedAt) * 1000).toISOString() : null
            );
            
            // Re-fetch ride
            ride = db.prepare('SELECT * FROM rides WHERE ride_id = ?').get(data.rideId) as any;
          }
        } catch (error) {
          console.warn('Could not sync ride from blockchain during rating submission:', error);
        }
      }
    }

    if (!ride) {
      return res.status(404).json({
        success: false,
        error: 'Ride not found'
      });
    }

    // Normalize ride addresses for comparison
    const ridePassenger = normalizeAddress(ride.passenger_address);
    const rideDriver = normalizeAddress(ride.driver_address);

    // Check if user is participant (case-insensitive)
    if (ridePassenger !== walletAddress && rideDriver !== walletAddress) {
      return res.status(403).json({
        success: false,
        error: 'Not authorized'
      });
    }

    // Check ride status - must be completed
    // Check database first, then fallback to blockchain
    let isCompleted = ride.status === 'completed';
    
    if (!isCompleted) {
      // Try to check blockchain status
      const contract = blockchainService.getContract();
      if (contract) {
        try {
          const blockchainRide = await contract.getRide(data.rideId) as any;
          // Status 3 = Completed in blockchain enum
          isCompleted = Number(blockchainRide.status) === 3;
        } catch (error) {
          console.warn('Could not check blockchain status for rating:', error);
        }
      }
    }

    if (!isCompleted) {
      return res.status(400).json({
        success: false,
        error: 'Chuyến đi chưa hoàn thành. Chỉ có thể đánh giá sau khi cả hai bên xác nhận hoàn thành.'
      });
    }

    // Determine who is being rated (use original addresses)
    const toAddress = ridePassenger === walletAddress
      ? ride.driver_address
      : ride.passenger_address;

    // Check if already rated (case-insensitive)
    const existingRating = db.prepare(`
      SELECT * FROM ratings
      WHERE ride_id = ? AND LOWER(from_address) = LOWER(?)
    `).get(data.rideId, walletAddress);

    if (existingRating) {
      return res.status(400).json({
        success: false,
        error: 'Already rated this ride'
      });
    }

    // Insert rating
    const stmt = db.prepare(`
      INSERT INTO ratings (ride_id, from_address, to_address, score, comment)
      VALUES (?, ?, ?, ?, ?)
    `);
    stmt.run(data.rideId, walletAddress, toAddress, data.score, data.comment || '');

    // Update user's average rating (case-insensitive)
    const ratingStats = db.prepare(`
      SELECT AVG(score) as avg, COUNT(*) as count
      FROM ratings
      WHERE LOWER(to_address) = LOWER(?)
    `).get(toAddress) as any;

    db.prepare(`
      UPDATE users
      SET rating = ?, total_ratings = ?
      WHERE LOWER(wallet_address) = LOWER(?)
    `).run(ratingStats.avg, ratingStats.count, toAddress);

    const rating = db.prepare('SELECT * FROM ratings WHERE ride_id = ? AND LOWER(from_address) = LOWER(?)')
      .get(data.rideId, walletAddress);

    res.status(201).json({
      success: true,
      data: rating,
      message: 'Rating submitted successfully'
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

// Get ratings for a user
router.get('/user/:walletAddress', asyncHandler(async (req: Request, res: Response) => {
  const { walletAddress } = req.params;
  const db = getDb();

  const ratings = db.prepare(`
    SELECT r.*, 
           u.name as from_name,
           u.role as from_role
    FROM ratings r
    INNER JOIN rides ri ON r.ride_id = ri.ride_id
    LEFT JOIN users u ON LOWER(r.from_address) = LOWER(u.wallet_address)
        AND u.role = (CASE WHEN LOWER(r.from_address) = LOWER(ri.passenger_address) THEN 'passenger' ELSE 'driver' END)
    WHERE LOWER(r.to_address) = LOWER(?)
    ORDER BY r.created_at DESC
  `).all(walletAddress);

  // Get user info
  const user = db.prepare('SELECT * FROM users WHERE wallet_address = ?').get(walletAddress);

  res.json({
    success: true,
    data: {
      ratings,
      user
    }
  });
}));

// Get ratings for a specific ride
router.get('/ride/:rideId', asyncHandler(async (req: Request, res: Response) => {
  const { rideId } = req.params;
  const db = getDb();

  const ratings = db.prepare(`
    SELECT r.*,
           u.name as from_name,
           u2.name as to_name
    FROM ratings r
    INNER JOIN rides ri ON r.ride_id = ri.ride_id
    LEFT JOIN users u ON LOWER(r.from_address) = LOWER(u.wallet_address)
        AND u.role = (CASE WHEN LOWER(r.from_address) = LOWER(ri.passenger_address) THEN 'passenger' ELSE 'driver' END)
    LEFT JOIN users u2 ON LOWER(r.to_address) = LOWER(u2.wallet_address)
        AND u2.role = (CASE WHEN LOWER(r.to_address) = LOWER(ri.passenger_address) THEN 'passenger' ELSE 'driver' END)
    WHERE r.ride_id = ?
  `).all(rideId);

  res.json({
    success: true,
    data: ratings
  });
}));

// Get user's average rating
router.get('/average/:walletAddress', asyncHandler(async (req: Request, res: Response) => {
  const { walletAddress } = req.params;
  const db = getDb();

  const user = db.prepare('SELECT rating, total_ratings FROM users WHERE wallet_address = ?').get(walletAddress);

  if (!user) {
    return res.status(404).json({
      success: false,
      error: 'User not found'
    });
  }

  res.json({
    success: true,
    data: user
  });
}));

export default router;
