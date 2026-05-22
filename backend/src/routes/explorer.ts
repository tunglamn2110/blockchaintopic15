import { Router, Request, Response, NextFunction } from 'express';
import { getDb } from '../services/database';
import { blockchainService } from '../services/blockchain';

const router = Router();

const asyncHandler = (fn: (req: Request, res: Response, next: NextFunction) => Promise<any>) => {
  return (req: Request, res: Response, next: NextFunction) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
};

// Get full ride history with all events
router.get('/ride/:rideId', asyncHandler(async (req: Request, res: Response) => {
  const { rideId } = req.params;
  const db = getDb();

  const ride = db.prepare(`
    SELECT r.*, 
           p.name as passenger_name, p.wallet_address as passenger_wallet,
           d.name as driver_name, d.wallet_address as driver_wallet
    FROM rides r
    LEFT JOIN users p ON LOWER(r.passenger_address) = LOWER(p.wallet_address) AND p.role = 'passenger'
    LEFT JOIN users d ON LOWER(r.driver_address) = LOWER(d.wallet_address) AND d.role = 'driver'
    WHERE r.ride_id = ?
  `).get(rideId) as any;

  if (!ride) {
    return res.status(404).json({
      success: false,
      error: 'Ride not found'
    });
  }

  // Get all transactions for this ride
  const transactions = db.prepare(`
    SELECT * FROM transactions 
    WHERE ride_id = ?
    ORDER BY created_at ASC
  `).all(rideId);

  // Get all ratings
  const ratings = db.prepare(`
    SELECT r.*, 
           u.name as from_name, u2.name as to_name
    FROM ratings r
    INNER JOIN rides ri ON r.ride_id = ri.ride_id
    LEFT JOIN users u ON LOWER(r.from_address) = LOWER(u.wallet_address)
        AND u.role = (CASE WHEN LOWER(r.from_address) = LOWER(ri.passenger_address) THEN 'passenger' ELSE 'driver' END)
    LEFT JOIN users u2 ON LOWER(r.to_address) = LOWER(u2.wallet_address)
        AND u2.role = (CASE WHEN LOWER(r.to_address) = LOWER(ri.passenger_address) THEN 'passenger' ELSE 'driver' END)
    WHERE r.ride_id = ?
    ORDER BY r.created_at ASC
  `).all(rideId);

  // Get dispute if exists
  const disputes = db.prepare(`
    SELECT * FROM disputes WHERE ride_id = ?
  `).all(rideId);

  // Get contract events
  const events = db.prepare(`
    SELECT * FROM contract_events 
    WHERE args LIKE ?
    ORDER BY created_at ASC
  `).all(`%${rideId}%`);

  // Build timeline
  const timeline = [];

  // Add ride creation
  timeline.push({
    type: 'created',
    timestamp: ride.created_at,
    description: `Ride created by ${ride.passenger_name || ride.passenger_address}`,
    details: {
      pickup: ride.pickup_location,
      dropoff: ride.dropoff_location,
      fare: ride.fare
    }
  });

  // Add transactions
  for (const tx of transactions as any[]) {
    timeline.push({
      type: 'transaction',
      timestamp: tx.created_at,
      description: `${tx.event_type} transaction`,
      details: {
        txHash: tx.tx_hash,
        from: tx.from_address,
        to: tx.to_address,
        value: tx.value,
        status: tx.status
      }
    });
  }

  // Add status changes
  if (ride.status === 'assigned' && ride.driver_address) {
    timeline.push({
      type: 'assigned',
      timestamp: ride.updated_at,
      description: `Ride assigned to ${ride.driver_name || ride.driver_address}`
    });
  }

  if (ride.status === 'in_progress') {
    timeline.push({
      type: 'started',
      timestamp: ride.updated_at,
      description: 'Ride started'
    });
  }

  if (ride.status === 'completed' && ride.completed_at) {
    timeline.push({
      type: 'completed',
      timestamp: ride.completed_at,
      description: 'Ride completed'
    });
  }

  // Add disputes
  for (const dispute of disputes as any[]) {
    timeline.push({
      type: 'dispute',
      timestamp: dispute.created_at,
      description: `Dispute raised: ${dispute.reason}`,
      details: {
        raisedBy: dispute.raised_by,
        status: dispute.status,
        resolution: dispute.resolution
      }
    });
  }

  // Add ratings
  for (const rating of ratings as any[]) {
    timeline.push({
      type: 'rating',
      timestamp: rating.created_at,
      description: `Rating: ${rating.score}/5 stars`,
      details: {
        from: rating.from_name || rating.from_address,
        to: rating.to_name || rating.to_address,
        comment: rating.comment
      }
    });
  }

  // Sort timeline by timestamp
  timeline.sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime());

  res.json({
    success: true,
    data: {
      ride,
      timeline,
      transactions,
      ratings,
      disputes,
      events
    }
  });
}));

// Get address transaction history
router.get('/address/:address', asyncHandler(async (req: Request, res: Response) => {
  const { address } = req.params;
  const db = getDb();

  // Get user info
  const user = db.prepare('SELECT * FROM users WHERE wallet_address = ?').get(address);

  // Get all transactions involving this address
  const transactions = db.prepare(`
    SELECT * FROM transactions 
    WHERE from_address = ? OR to_address = ?
    ORDER BY created_at DESC
    LIMIT 100
  `).all(address, address);

  // Get all rides for this address
  const rides = db.prepare(`
    SELECT r.*, 
           p.name as passenger_name,
           d.name as driver_name
    FROM rides r
    LEFT JOIN users p ON LOWER(r.passenger_address) = LOWER(p.wallet_address) AND p.role = 'passenger'
    LEFT JOIN users d ON LOWER(r.driver_address) = LOWER(d.wallet_address) AND d.role = 'driver'
    WHERE r.passenger_address = ? OR r.driver_address = ?
    ORDER BY r.created_at DESC
  `).all(address, address);

  // Get ratings given and received
  const ratingsGiven = db.prepare(`
    SELECT r.*, 
           u.name as to_name
    FROM ratings r
    INNER JOIN rides ri ON r.ride_id = ri.ride_id
    LEFT JOIN users u ON LOWER(r.to_address) = LOWER(u.wallet_address)
        AND u.role = (CASE WHEN LOWER(r.to_address) = LOWER(ri.passenger_address) THEN 'passenger' ELSE 'driver' END)
    WHERE r.from_address = ?
    ORDER BY r.created_at DESC
  `).all(address);

  const ratingsReceived = db.prepare(`
    SELECT r.*, 
           u.name as from_name
    FROM ratings r
    INNER JOIN rides ri ON r.ride_id = ri.ride_id
    LEFT JOIN users u ON LOWER(r.from_address) = LOWER(u.wallet_address)
        AND u.role = (CASE WHEN LOWER(r.from_address) = LOWER(ri.passenger_address) THEN 'passenger' ELSE 'driver' END)
    WHERE r.to_address = ?
    ORDER BY r.created_at DESC
  `).all(address);

  res.json({
    success: true,
    data: {
      user,
      transactions,
      rides,
      ratingsGiven,
      ratingsReceived,
      stats: {
        totalTransactions: transactions.length,
        totalRides: rides.length,
        averageRating: user ? (user as any).rating : 0
      }
    }
  });
}));

// Get transaction details
router.get('/tx/:hash', asyncHandler(async (req: Request, res: Response) => {
  const { hash } = req.params;
  const db = getDb();

  const transaction = db.prepare('SELECT * FROM transactions WHERE tx_hash = ?').get(hash);

  if (!transaction) {
    return res.status(404).json({
      success: false,
      error: 'Transaction not found'
    });
  }

  res.json({
    success: true,
    data: transaction
  });
}));

// Get platform statistics
router.get('/stats', asyncHandler(async (req: Request, res: Response) => {
  const db = getDb();

  const userStats = db.prepare(`
    SELECT 
      COUNT(*) as total_users,
      SUM(CASE WHEN role = 'driver' THEN 1 ELSE 0 END) as total_drivers,
      SUM(CASE WHEN role = 'passenger' THEN 1 ELSE 0 END) as total_passengers,
      SUM(CASE WHEN is_verified = 1 THEN 1 ELSE 0 END) as verified_users
    FROM users
  `).get() as any;

  const rideStats = db.prepare(`
    SELECT 
      COUNT(*) as total_rides,
      SUM(CASE WHEN status = 'completed' THEN 1 ELSE 0 END) as completed_rides,
      SUM(CASE WHEN status = 'disputed' THEN 1 ELSE 0 END) as disputed_rides,
      SUM(CASE WHEN status = 'open' THEN 1 ELSE 0 END) as open_rides,
      AVG(fare) as average_fare,
      SUM(fare) as total_volume
    FROM rides
  `).get() as any;

  const disputeStats = db.prepare(`
    SELECT 
      COUNT(*) as total_disputes,
      SUM(CASE WHEN status = 'pending' THEN 1 ELSE 0 END) as pending_disputes,
      SUM(CASE WHEN status = 'resolved' THEN 1 ELSE 0 END) as resolved_disputes
    FROM disputes
  `).get() as any;

  // Get blockchain info
  let blockchainInfo = null;
  try {
    blockchainInfo = await blockchainService.getNetworkInfo();
    const contractBalance = await blockchainService.getContractBalance();
    blockchainInfo = {
      ...blockchainInfo,
      contractBalance
    };
  } catch {
    blockchainInfo = { error: 'Not connected to blockchain' };
  }

  res.json({
    success: true,
    data: {
      users: userStats,
      rides: rideStats,
      disputes: disputeStats,
      blockchain: blockchainInfo
    }
  });
}));

// Get recent activity
router.get('/activity', asyncHandler(async (req: Request, res: Response) => {
  const db = getDb();
  const { limit = 20 } = req.query;

  // Get recent rides
  const recentRides = db.prepare(`
    SELECT r.*, 
           p.name as passenger_name,
           d.name as driver_name
    FROM rides r
    LEFT JOIN users p ON LOWER(r.passenger_address) = LOWER(p.wallet_address) AND p.role = 'passenger'
    LEFT JOIN users d ON LOWER(r.driver_address) = LOWER(d.wallet_address) AND d.role = 'driver'
    ORDER BY r.created_at DESC
    LIMIT ?
  `).all(Number(limit));

  // Get recent transactions
  const recentTransactions = db.prepare(`
    SELECT * FROM transactions
    ORDER BY created_at DESC
    LIMIT ?
  `).all(Number(limit));

  // Get recent disputes
  const recentDisputes = db.prepare(`
    SELECT d.*, 
           r.pickup_location, r.dropoff_location
    FROM disputes d
    JOIN rides r ON d.ride_id = r.ride_id
    ORDER BY d.created_at DESC
    LIMIT ?
  `).all(Number(limit));

  res.json({
    success: true,
    data: {
      rides: recentRides,
      transactions: recentTransactions,
      disputes: recentDisputes
    }
  });
}));

// Verify transaction on blockchain
router.get('/verify/:txHash', asyncHandler(async (req: Request, res: Response) => {
  const { txHash } = req.params;
  const db = getDb();
  const provider = blockchainService.getProvider();

  if (!provider) {
    return res.status(503).json({
      success: false,
      error: 'Blockchain not connected'
    });
  }

  try {
    const tx = await provider.getTransaction(txHash);
    
    if (!tx) {
      return res.status(404).json({
        success: false,
        error: 'Transaction not found on blockchain'
      });
    }

    const receipt = await provider.getTransactionReceipt(txHash);
    const block = tx.blockNumber ? await provider.getBlock(tx.blockNumber) : null;

    // Get our local record
    const localTx = db.prepare('SELECT * FROM transactions WHERE tx_hash = ?').get(txHash);

    res.json({
      success: true,
      data: {
        blockchain: {
          hash: tx.hash,
          from: tx.from,
          to: tx.to,
          value: tx.value.toString(),
          gasPrice: tx.gasPrice?.toString(),
          gasLimit: tx.gasLimit?.toString(),
          nonce: tx.nonce,
          blockNumber: tx.blockNumber,
          blockHash: tx.blockHash,
          timestamp: block?.timestamp,
          status: receipt?.status,
          gasUsed: receipt?.gasUsed?.toString()
        },
        local: localTx,
        verified: !!localTx
      }
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      error: 'Failed to verify transaction'
    });
  }
}));

// Get historical statistics for charts
router.get('/stats/history', asyncHandler(async (req: Request, res: Response) => {
  const db = getDb();
  const { days = 7 } = req.query;

  const history = db.prepare(`
    WITH RECURSIVE dates(date) AS (
      SELECT date('now', ?)
      UNION ALL
      SELECT date(date, '+1 day')
      FROM dates
      WHERE date < date('now')
    )
    SELECT 
      d.date,
      COALESCE(r.ride_count, 0) as ride_count,
      COALESCE(r.completed_count, 0) as completed_count,
      COALESCE(r.total_fare, 0) as total_fare,
      COALESCE(t.tx_count, 0) as tx_count
    FROM dates d
    LEFT JOIN (
      SELECT 
        date(created_at) as ride_date,
        COUNT(*) as ride_count,
        SUM(CASE WHEN status = 'completed' THEN 1 ELSE 0 END) as completed_count,
        SUM(fare) as total_fare
      FROM rides
      WHERE created_at >= date('now', ?)
      GROUP BY ride_date
    ) r ON d.date = r.ride_date
    LEFT JOIN (
      SELECT 
        date(created_at) as tx_date,
        COUNT(*) as tx_count
      FROM transactions
      WHERE created_at >= date('now', ?)
      GROUP BY tx_date
    ) t ON d.date = t.tx_date
    ORDER BY d.date ASC
  `).all(`-${Number(days) - 1} days`, `-${Number(days) - 1} days`, `-${Number(days) - 1} days`);

  res.json({
    success: true,
    data: history
  });
}));

export default router;
