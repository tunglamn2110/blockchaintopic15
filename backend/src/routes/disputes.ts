import { Router, Request, Response, NextFunction } from 'express';
import { getDb } from '../services/database';
import { blockchainService } from '../services/blockchain';
import { ResolveDisputeSchema } from '../types';
import { ZodError } from 'zod';

const router = Router();

const asyncHandler = (fn: (req: Request, res: Response, next: NextFunction) => Promise<any>) => {
  return (req: Request, res: Response, next: NextFunction) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
};

// Get all disputes
router.get('/', asyncHandler(async (req: Request, res: Response) => {
  const db = getDb();
  const { status, page = 1, limit = 20 } = req.query;

  let query = `
    SELECT d.*, 
           r.pickup_location, r.dropoff_location, r.fare,
           p.name as passenger_name,
           dr.name as driver_name
    FROM disputes d
    JOIN rides r ON d.ride_id = r.ride_id
    LEFT JOIN users p ON LOWER(r.passenger_address) = LOWER(p.wallet_address) AND p.role = 'passenger'
    LEFT JOIN users dr ON LOWER(r.driver_address) = LOWER(dr.wallet_address) AND dr.role = 'driver'
    WHERE 1=1
  `;
  
  const params: any[] = [];

  if (status) {
    query += ' AND d.status = ?';
    params.push(status);
  }

  // Get total count
  const countQuery = query.replace(/SELECT d.\*,[\s\S]*?FROM/, 'SELECT COUNT(*) as count FROM');
  const totalResult = db.prepare(countQuery).get(...params) as any;
  const total = totalResult?.count || 0;

  // Add pagination
  query += ' ORDER BY d.created_at DESC LIMIT ? OFFSET ?';
  const offset = (Number(page) - 1) * Number(limit);
  params.push(Number(limit), offset);

  const disputes = db.prepare(query).all(...params);

  res.json({
    success: true,
    data: disputes,
    pagination: {
      page: Number(page),
      limit: Number(limit),
      total,
      totalPages: Math.ceil(total / Number(limit))
    }
  });
}));

// Get dispute by ID
router.get('/:id', asyncHandler(async (req: Request, res: Response) => {
  const { id } = req.params;
  const db = getDb();

  const dispute = db.prepare(`
    SELECT d.*, 
           r.pickup_location, r.dropoff_location, r.fare, r.pickup_lat, r.pickup_lng, r.dropoff_lat, r.dropoff_lng,
           p.name as passenger_name, p.wallet_address as passenger_address,
           dr.name as driver_name, dr.wallet_address as driver_address
    FROM disputes d
    JOIN rides r ON d.ride_id = r.ride_id
    LEFT JOIN users p ON LOWER(r.passenger_address) = LOWER(p.wallet_address) AND p.role = 'passenger'
    LEFT JOIN users dr ON LOWER(r.driver_address) = LOWER(dr.wallet_address) AND dr.role = 'driver'
    WHERE d.id = ?
  `).get(id);

  if (!dispute) {
    return res.status(404).json({
      success: false,
      error: 'Dispute not found'
    });
  }

  res.json({
    success: true,
    data: dispute
  });
}));

// Get disputes by ride ID
router.get('/ride/:rideId', asyncHandler(async (req: Request, res: Response) => {
  const { rideId } = req.params;
  const db = getDb();

  const disputes = db.prepare(`
    SELECT d.*, 
           r.pickup_location, r.dropoff_location, r.fare
    FROM disputes d
    JOIN rides r ON d.ride_id = r.ride_id
    WHERE d.ride_id = ?
    ORDER BY d.created_at DESC
  `).all(rideId);

  res.json({
    success: true,
    data: disputes
  });
}));

// Resolve dispute (admin only)
router.post('/:id/resolve', asyncHandler(async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const data = ResolveDisputeSchema.parse(req.body);
    const adminAddress = req.headers['x-wallet-address'] as string;
    const db = getDb();

    if (!adminAddress) {
      return res.status(400).json({
        success: false,
        error: 'Admin wallet address required'
      });
    }

    // Check if admin (case insensitive)
    const admin = db.prepare('SELECT * FROM users WHERE LOWER(wallet_address) = LOWER(?) AND role = ?').get(adminAddress, 'admin');
    if (!admin) {
      return res.status(403).json({
        success: false,
        error: 'Admin access required'
      });
    }

    const dispute = db.prepare('SELECT * FROM disputes WHERE id = ?').get(id) as any;
    
    if (!dispute) {
      return res.status(404).json({
        success: false,
        error: 'Dispute not found'
      });
    }

    if (dispute.status !== 'pending') {
      return res.status(400).json({
        success: false,
        error: 'Dispute already resolved'
      });
    }

    // Validate shares
    if (data.passengerShare + data.driverShare !== 100) {
      return res.status(400).json({
        success: false,
        error: 'Passenger and driver shares must sum to 100'
      });
    }

    // Resolve on blockchain
    const contract = blockchainService.getContract();
    if (contract) {
      try {
        const tx = await contract.resolveDispute(dispute.ride_id, data.passengerShare, data.driverShare);
        await tx.wait();
      } catch (blockchainError: any) {
        console.error('Blockchain dispute resolution failed:', blockchainError);
        return res.status(500).json({
          success: false,
          error: `Blockchain error: ${blockchainError.message || blockchainError}`
        });
      }
    }

    // Update dispute
    const resolution = data.resolution || `Resolved: ${data.passengerShare}% to passenger, ${data.driverShare}% to driver`;
    db.prepare(`
      UPDATE disputes 
      SET status = 'resolved', 
          resolution = ?,
          resolved_by = ?,
          resolved_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `).run(resolution, adminAddress, id);

    // Update ride status
    db.prepare(`
      UPDATE rides 
      SET status = 'completed', updated_at = CURRENT_TIMESTAMP
      WHERE ride_id = ?
    `).run(dispute.ride_id);

    // Update user ratings if needed
    // (In production, you might want to apply penalties here)

    const updatedDispute = db.prepare('SELECT * FROM disputes WHERE id = ?').get(id);
    const updatedRide = db.prepare('SELECT * FROM rides WHERE ride_id = ?').get(dispute.ride_id);

    res.json({
      success: true,
      data: { dispute: updatedDispute, ride: updatedRide },
      message: 'Dispute resolved'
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

// Update dispute evidence
router.put('/:id/evidence', asyncHandler(async (req: Request, res: Response) => {
  const { id } = req.params;
  const { evidence } = req.body;
  const walletAddress = req.headers['x-wallet-address'] as string;
  const db = getDb();

  if (!walletAddress) {
    return res.status(400).json({
      success: false,
      error: 'Wallet address required'
    });
  }

  const dispute = db.prepare('SELECT * FROM disputes WHERE id = ?').get(id) as any;
  
  if (!dispute) {
    return res.status(404).json({
      success: false,
      error: 'Dispute not found'
    });
  }

  // Check if user is participant
  if (dispute.raised_by !== walletAddress) {
    return res.status(403).json({
      success: false,
      error: 'Not authorized'
    });
  }

  db.prepare('UPDATE disputes SET evidence = ? WHERE id = ?').run(evidence, id);

  const updatedDispute = db.prepare('SELECT * FROM disputes WHERE id = ?').get(id);

  res.json({
    success: true,
    data: updatedDispute,
    message: 'Evidence updated'
  });
}));

// Get pending disputes count
router.get('/stats/pending', asyncHandler(async (req: Request, res: Response) => {
  const db = getDb();

  const result = db.prepare(`
    SELECT COUNT(*) as count 
    FROM disputes 
    WHERE status = 'pending'
  `).get() as any;

  res.json({
    success: true,
    data: { pendingCount: result.count }
  });
}));

export default router;
