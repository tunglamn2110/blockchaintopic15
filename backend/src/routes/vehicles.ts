import { Router, Request, Response, NextFunction } from 'express';
import { getDb } from '../services/database';
import { RegisterVehicleSchema } from '../types';
import { ZodError } from 'zod';

const router = Router();

const asyncHandler = (fn: (req: Request, res: Response, next: NextFunction) => Promise<any>) => {
  return (req: Request, res: Response, next: NextFunction) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
};

// Register a vehicle
router.post('/', asyncHandler(async (req: Request, res: Response) => {
  try {
    const data = RegisterVehicleSchema.parse(req.body);
    const db = getDb();

    // Check if driver exists
    const driver = db.prepare('SELECT * FROM users WHERE wallet_address = ? AND role = ?')
      .get(data.driverAddress, 'driver');
    
    if (!driver) {
      return res.status(404).json({
        success: false,
        error: 'Driver not found'
      });
    }

    // Check if vehicle already exists
    const existing = db.prepare('SELECT * FROM vehicles WHERE driver_address = ?')
      .get(data.driverAddress);
    
    if (existing) {
      return res.status(400).json({
        success: false,
        error: 'Vehicle already registered for this driver'
      });
    }

    // Insert vehicle
    const stmt = db.prepare(`
      INSERT INTO vehicles (driver_address, plate_number, vehicle_type, license_image_hash)
      VALUES (?, ?, ?, ?)
    `);
    const result = stmt.run(
      data.driverAddress,
      data.plateNumber,
      data.vehicleType,
      data.licenseImageHash || null
    );

    const vehicle = db.prepare('SELECT * FROM vehicles WHERE id = ?').get(result.lastInsertRowid);

    res.status(201).json({
      success: true,
      data: vehicle,
      message: 'Vehicle registered successfully'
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

// Get vehicle by driver address
router.get('/driver/:driverAddress', asyncHandler(async (req: Request, res: Response) => {
  const { driverAddress } = req.params;
  const db = getDb();

  const vehicle = db.prepare('SELECT * FROM vehicles WHERE driver_address = ?').get(driverAddress);

  if (!vehicle) {
    return res.status(404).json({
      success: false,
      error: 'Vehicle not found'
    });
  }

  // Get driver info
  const driver = db.prepare('SELECT * FROM users WHERE wallet_address = ?').get(driverAddress);

  res.json({
    success: true,
    data: {
      ...vehicle,
      driver
    }
  });
}));

// Update vehicle
router.put('/:id', asyncHandler(async (req: Request, res: Response) => {
  const { id } = req.params;
  const { plateNumber, vehicleType, licenseImageHash } = req.body;
  const walletAddress = req.headers['x-wallet-address'] as string;
  const db = getDb();

  if (!walletAddress) {
    return res.status(400).json({
      success: false,
      error: 'Wallet address required'
    });
  }

  const vehicle = db.prepare('SELECT * FROM vehicles WHERE id = ?').get(id) as any;
  
  if (!vehicle) {
    return res.status(404).json({
      success: false,
      error: 'Vehicle not found'
    });
  }

  if (vehicle.driver_address !== walletAddress) {
    return res.status(403).json({
      success: false,
      error: 'Not authorized'
    });
  }

  const updates: string[] = [];
  const params: any[] = [];

  if (plateNumber) {
    updates.push('plate_number = ?');
    params.push(plateNumber);
  }
  if (vehicleType) {
    updates.push('vehicle_type = ?');
    params.push(vehicleType);
  }
  if (licenseImageHash !== undefined) {
    updates.push('license_image_hash = ?');
    params.push(licenseImageHash);
  }

  if (updates.length === 0) {
    return res.status(400).json({
      success: false,
      error: 'No fields to update'
    });
  }

  params.push(id);
  db.prepare(`UPDATE vehicles SET ${updates.join(', ')} WHERE id = ?`).run(...params);

  const updatedVehicle = db.prepare('SELECT * FROM vehicles WHERE id = ?').get(id);

  res.json({
    success: true,
    data: updatedVehicle,
    message: 'Vehicle updated successfully'
  });
}));

// Verify vehicle (admin only)
router.post('/:id/verify', asyncHandler(async (req: Request, res: Response) => {
  const { id } = req.params;
  const { isVerified } = req.body;
  const adminAddress = (req.headers['x-wallet-address'] as string)?.toLowerCase();
  const db = getDb();

  if (!adminAddress) {
    return res.status(400).json({
      success: false,
      error: 'Admin wallet address required'
    });
  }

  // Check if admin (case insensitive)
  const admin = db.prepare('SELECT * FROM users WHERE LOWER(wallet_address) = ? AND role = ?').get(adminAddress, 'admin');
  if (!admin) {
    return res.status(403).json({
      success: false,
      error: 'Admin access required'
    });
  }

  const vehicle = db.prepare('SELECT * FROM vehicles WHERE id = ?').get(id) as any;
  
  if (!vehicle) {
    return res.status(404).json({
      success: false,
      error: 'Vehicle not found'
    });
  }

  // Update vehicle verification
  db.prepare('UPDATE vehicles SET is_verified = ? WHERE id = ?').run(isVerified ? 1 : 0, id);

  // Also update driver verification (case insensitive)
  db.prepare('UPDATE users SET is_verified = ? WHERE LOWER(wallet_address) = ?')
    .run(isVerified ? 1 : 0, vehicle.driver_address?.toLowerCase());

  // Note: Blockchain verification is skipped because backend wallet may not be admin on contract
  // The database update is the source of truth for the web app
  // Blockchain sync will happen through event listener

  const updatedVehicle = db.prepare('SELECT * FROM vehicles WHERE id = ?').get(id);

  res.json({
    success: true,
    data: updatedVehicle,
    message: `Xe đã được ${isVerified ? 'xác minh' : 'từ chối'} thành công`
  });
}));

// Get all vehicles
router.get('/', asyncHandler(async (req: Request, res: Response) => {
  const db = getDb();
  const { verified, page = 1, limit = 20 } = req.query;

  let query = `
    SELECT v.*, u.name as driver_name, u.rating as driver_rating
    FROM vehicles v
    JOIN users u ON LOWER(v.driver_address) = LOWER(u.wallet_address) AND u.role = 'driver'
    WHERE 1=1
  `;
  
  const params: any[] = [];

  if (verified !== undefined) {
    query += ' AND v.is_verified = ?';
    params.push(verified === 'true' ? 1 : 0);
  }

  // Get total count
  const countQuery = query.replace(/SELECT v.\*,[\s\S]*?FROM/, 'SELECT COUNT(*) as count FROM');
  const totalResult = db.prepare(countQuery).get(...params) as any;
  const total = totalResult?.count || 0;

  // Add pagination
  query += ' ORDER BY v.created_at DESC LIMIT ? OFFSET ?';
  const offset = (Number(page) - 1) * Number(limit);
  params.push(Number(limit), offset);

  const vehicles = db.prepare(query).all(...params);

  res.json({
    success: true,
    data: vehicles,
    pagination: {
      page: Number(page),
      limit: Number(limit),
      total,
      totalPages: Math.ceil(total / Number(limit))
    }
  });
}));

export default router;
