import { Router, Request, Response, NextFunction } from 'express';
import { getDb } from '../services/database';
import { RegisterUserSchema, LoginSchema, hashPassword, verifyPassword } from '../types';
import { blockchainService } from '../services/blockchain';
import { ZodError } from 'zod';

const router = Router();

// Error handler middleware
const asyncHandler = (fn: (req: Request, res: Response, next: NextFunction) => Promise<any>) => {
  return (req: Request, res: Response, next: NextFunction) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
};

// Login user
router.post('/login', asyncHandler(async (req: Request, res: Response) => {
  try {
    const data = LoginSchema.parse(req.body);
    const db = getDb();

    // Find user by email
    const user = db.prepare('SELECT * FROM users WHERE email = ?').get(data.email) as any;
    
    if (!user) {
      return res.status(401).json({
        success: false,
        error: 'Email hoặc mật khẩu không đúng'
      });
    }

    // Verify password
    const isValidPassword = await verifyPassword(data.password, user.password_hash);
    if (!isValidPassword) {
      return res.status(401).json({
        success: false,
        error: 'Email hoặc mật khẩu không đúng'
      });
    }

    // Get vehicle info if driver
    let vehicle = null;
    if (user.role === 'driver') {
      vehicle = db.prepare('SELECT * FROM vehicles WHERE driver_address = ?').get(user.wallet_address);
    }

    res.json({
      success: true,
      data: {
        ...user,
        vehicle
      },
      message: 'Đăng nhập thành công'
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

// Register a new user
router.post('/register', asyncHandler(async (req: Request, res: Response) => {
  try {
    const data = RegisterUserSchema.parse(req.body);
    const db = getDb();

    // Check if email exists
    const existingByEmail = db.prepare('SELECT * FROM users WHERE LOWER(email) = LOWER(?)').get(data.email);
    if (existingByEmail) {
      return res.status(400).json({
        success: false,
        error: 'Email đã được sử dụng'
      });
    }

    // Check if wallet address exists AND user wants to link it to a new account
    if (data.walletAddress) {
      const existingByWallet = db.prepare('SELECT * FROM users WHERE LOWER(wallet_address) = LOWER(?) AND LOWER(email) != LOWER(?)').get(data.walletAddress, data.email);
      if (existingByWallet) {
        // Allow same wallet, just different email
        // This allows multiple accounts per wallet
      }
    }

    // Hash password
    const passwordHash = await hashPassword(data.password);

    // Insert new user
    const stmt = db.prepare(`
      INSERT INTO users (wallet_address, email, password_hash, name, role, is_verified)
      VALUES (?, ?, ?, ?, ?, ?)
    `);

    const isVerified = data.role === 'passenger' ? 1 : 0;
    const result = stmt.run(data.walletAddress || null, data.email, passwordHash, data.name, data.role, isVerified);

    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(result.lastInsertRowid);

    res.status(201).json({
      success: true,
      data: user,
      message: 'Đăng ký thành công'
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

// Get user profile
router.get('/profile/:walletAddress', asyncHandler(async (req: Request, res: Response) => {
  const { walletAddress } = req.params;
  const db = getDb();

  // Case-insensitive wallet address lookup
  const user = db.prepare('SELECT * FROM users WHERE LOWER(wallet_address) = LOWER(?)').get(walletAddress) as any;

  if (!user) {
    return res.status(404).json({
      success: false,
      error: 'User not found'
    });
  }

  // Get vehicle info if driver (case-insensitive)
  let vehicle = null;
  if (user.role === 'driver') {
    vehicle = db.prepare('SELECT * FROM vehicles WHERE LOWER(driver_address) = LOWER(?)').get(walletAddress);
  }

  // Get rating stats from ratings table
  const ratingStats = db.prepare(`
    SELECT AVG(score) as avg_rating, COUNT(*) as total_ratings
    FROM ratings
    WHERE LOWER(to_address) = LOWER(?)
  `).get(walletAddress) as any;

  res.json({
    success: true,
    data: {
      ...user,
      rating: ratingStats?.avg_rating || user.rating || 0,
      total_ratings: ratingStats?.total_ratings || user.total_ratings || 0,
      vehicle
    }
  });
}));

// Update user profile
router.put('/profile/:walletAddress', asyncHandler(async (req: Request, res: Response) => {
  const { walletAddress } = req.params;
  const { name } = req.body;
  const db = getDb();

  const user = db.prepare('SELECT * FROM users WHERE wallet_address = ?').get(walletAddress);
  if (!user) {
    return res.status(404).json({
      success: false,
      error: 'User not found'
    });
  }

  if (name) {
    db.prepare('UPDATE users SET name = ? WHERE wallet_address = ?').run(name, walletAddress);
  }

  const updatedUser = db.prepare('SELECT * FROM users WHERE wallet_address = ?').get(walletAddress);

  res.json({
    success: true,
    data: updatedUser,
    message: 'Profile updated successfully'
  });
}));

// Helper to check if the caller is an admin
const checkAdmin = (req: Request, res: Response) => {
  const adminAddress = req.headers['x-wallet-address'] as string;
  if (!adminAddress) {
    res.status(400).json({
      success: false,
      error: 'Yêu cầu địa chỉ ví Admin'
    });
    return null;
  }
  const db = getDb();
  const admin = db.prepare('SELECT * FROM users WHERE LOWER(wallet_address) = LOWER(?) AND role = ?').get(adminAddress, 'admin');
  if (!admin) {
    res.status(403).json({
      success: false,
      error: 'Quyền quản trị viên là bắt buộc'
    });
    return null;
  }
  return admin;
};

// Verify driver (admin only)
router.post('/verify-driver', asyncHandler(async (req: Request, res: Response) => {
  if (!checkAdmin(req, res)) return;

  const { driverAddress, isVerified } = req.body;
  const db = getDb();

  // Check if driver exists (case-insensitive)
  const driver = db.prepare('SELECT * FROM users WHERE LOWER(wallet_address) = LOWER(?) AND role = ?').get(driverAddress, 'driver');
  if (!driver) {
    return res.status(404).json({
      success: false,
      error: 'Driver not found'
    });
  }

  // Update user verification status in database (case-insensitive, driver only)
  db.prepare('UPDATE users SET is_verified = ? WHERE LOWER(wallet_address) = LOWER(?) AND role = ?').run(isVerified ? 1 : 0, driverAddress, 'driver');

  // Update vehicle verification status in database (case-insensitive)
  db.prepare('UPDATE vehicles SET is_verified = ? WHERE LOWER(driver_address) = LOWER(?)').run(isVerified ? 1 : 0, driverAddress);

  // Also verify on blockchain
  try {
    const contract = blockchainService.getContract();
    if (contract) {
      const tx = await contract.verifyDriver(driverAddress, isVerified);
      await tx.wait();
    }
  } catch (blockchainError) {
    // Continue even if blockchain verification fails
  }

  res.json({
    success: true,
    message: `Driver ${isVerified ? 'verified' : 'unverified'} successfully`
  });
}));

// Get pending driver verifications
router.get('/pending-verifications', asyncHandler(async (req: Request, res: Response) => {
  if (!checkAdmin(req, res)) return;

  const db = getDb();

  const pendingDrivers = db.prepare(`
    SELECT u.*, v.plate_number, v.vehicle_type, v.license_image_hash
    FROM users u
    LEFT JOIN vehicles v ON LOWER(u.wallet_address) = LOWER(v.driver_address)
    WHERE u.role = 'driver' AND u.is_verified = 0
  `).all();

  res.json({
    success: true,
    data: pendingDrivers
  });
}));

// Get user statistics
router.get('/stats/:walletAddress', asyncHandler(async (req: Request, res: Response) => {
  const { walletAddress } = req.params;
  const db = getDb();

  // Case-insensitive lookup
  const user = db.prepare('SELECT * FROM users WHERE LOWER(wallet_address) = LOWER(?)').get(walletAddress) as any;
  if (!user) {
    return res.status(404).json({
      success: false,
      error: 'User not found'
    });
  }

  // Get ride stats (case-insensitive)
  const rideStats = db.prepare(`
    SELECT
      COUNT(*) as total_rides,
      SUM(CASE WHEN LOWER(status) = 'completed' THEN 1 ELSE 0 END) as completed_rides,
      SUM(CASE WHEN LOWER(status) = 'completed' THEN fare ELSE 0 END) as total_spent
    FROM rides
    WHERE LOWER(passenger_address) = LOWER(?) OR LOWER(driver_address) = LOWER(?)
  `).get(walletAddress, walletAddress) as any;

  // Get rating stats from ratings table
  const ratingStats = db.prepare(`
    SELECT AVG(score) as avg_rating, COUNT(*) as total_ratings
    FROM ratings
    WHERE LOWER(to_address) = LOWER(?)
  `).get(walletAddress) as any;

  res.json({
    success: true,
    data: {
      user,
      stats: {
        totalRides: rideStats?.total_rides || 0,
        completedRides: rideStats?.completed_rides || 0,
        averageRating: ratingStats?.avg_rating || user.rating || 0,
        totalRatings: ratingStats?.total_ratings || user.total_ratings || 0,
        totalSpent: rideStats?.total_spent || 0
      }
    }
  });
}));

// Get all users (admin only)
router.get('/users', asyncHandler(async (req: Request, res: Response) => {
  if (!checkAdmin(req, res)) return;

  const db = getDb();
  const { role, search } = req.query;

  let query = 'SELECT id, wallet_address, email, name, role, is_verified, rating, total_ratings, created_at FROM users WHERE role != ?';
  const params: any[] = ['admin'];

  if (role && role !== 'all') {
    query += ' AND role = ?';
    params.push(role);
  }

  if (search) {
    query += ' AND (LOWER(name) LIKE LOWER(?) OR LOWER(email) LIKE LOWER(?) OR LOWER(wallet_address) LIKE LOWER(?))';
    const searchTerm = `%${search}%`;
    params.push(searchTerm, searchTerm, searchTerm);
  }

  query += ' ORDER BY created_at DESC';

  const users = db.prepare(query).all(...params);

  res.json({
    success: true,
    data: users
  });
}));

// Delete user (admin only)
router.delete('/users/:walletAddress', asyncHandler(async (req: Request, res: Response) => {
  if (!checkAdmin(req, res)) return;

  const { walletAddress } = req.params;
  const db = getDb();

  const user = db.prepare('SELECT * FROM users WHERE LOWER(wallet_address) = LOWER(?)').get(walletAddress);
  if (!user) {
    return res.status(404).json({
      success: false,
      error: 'Người dùng không tồn tại'
    });
  }

  const userData = user as any;
  if (userData.role === 'admin') {
    return res.status(403).json({
      success: false,
      error: 'Không thể xóa tài khoản admin'
    });
  }

  // Delete related records first
  db.prepare('DELETE FROM ratings WHERE LOWER(from_address) = LOWER(?) OR LOWER(to_address) = LOWER(?)').run(walletAddress, walletAddress);
  db.prepare('DELETE FROM vehicles WHERE LOWER(driver_address) = LOWER(?)').run(walletAddress);
  db.prepare('DELETE FROM users WHERE LOWER(wallet_address) = LOWER(?)').run(walletAddress);

  res.json({
    success: true,
    message: 'Người dùng đã được xóa'
  });
}));

// Update user (admin only)
router.put('/users/:walletAddress', asyncHandler(async (req: Request, res: Response) => {
  if (!checkAdmin(req, res)) return;

  const { walletAddress } = req.params;
  const { name, email, is_verified } = req.body;
  const db = getDb();

  const user = db.prepare('SELECT * FROM users WHERE LOWER(wallet_address) = LOWER(?)').get(walletAddress);
  if (!user) {
    return res.status(404).json({
      success: false,
      error: 'Người dùng không tồn tại'
    });
  }

  const userData = user as any;
  if (userData.role === 'admin' && (name || email)) {
    return res.status(403).json({
      success: false,
      error: 'Không thể chỉnh sửa tài khoản admin'
    });
  }

  const updates: string[] = [];
  const params: any[] = [];

  if (name !== undefined) {
    updates.push('name = ?');
    params.push(name);
  }

  if (email !== undefined) {
    // Check if email already exists
    const existing = db.prepare('SELECT * FROM users WHERE LOWER(email) = LOWER(?) AND LOWER(wallet_address) != LOWER(?)').get(email, walletAddress);
    if (existing) {
      return res.status(400).json({
        success: false,
        error: 'Email đã được sử dụng bởi người khác'
      });
    }
    updates.push('email = ?');
    params.push(email);
  }

  if (is_verified !== undefined) {
    updates.push('is_verified = ?');
    params.push(is_verified ? 1 : 0);
  }

  if (updates.length > 0) {
    params.push(walletAddress);
    db.prepare(`UPDATE users SET ${updates.join(', ')} WHERE LOWER(wallet_address) = LOWER(?)`).run(...params);
  }

  const updatedUser = db.prepare('SELECT id, wallet_address, email, name, role, is_verified, rating, total_ratings, created_at FROM users WHERE LOWER(wallet_address) = LOWER(?)').get(walletAddress);

  res.json({
    success: true,
    data: updatedUser,
    message: 'Cập nhật thành công'
  });
}));

// Create user (admin only)
router.post('/users', asyncHandler(async (req: Request, res: Response) => {
  if (!checkAdmin(req, res)) return;

  const { walletAddress, email, password, name, role } = req.body;
  const db = getDb();

  // Validate required fields
  if (!email || !password || !name || !role) {
    return res.status(400).json({
      success: false,
      error: 'Thiếu thông tin bắt buộc'
    });
  }

  // Validate role
  if (!['passenger', 'driver'].includes(role)) {
    return res.status(400).json({
      success: false,
      error: 'Role không hợp lệ'
    });
  }

  // Check if email exists
  const existingByEmail = db.prepare('SELECT * FROM users WHERE LOWER(email) = LOWER(?)').get(email);
  if (existingByEmail) {
    return res.status(400).json({
      success: false,
      error: 'Email đã được sử dụng'
    });
  }

  const passwordHash = await hashPassword(password);
  const isVerified = role === 'passenger' ? 1 : 0;

  const result = db.prepare(`
    INSERT INTO users (wallet_address, email, password_hash, name, role, is_verified)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(walletAddress || null, email, passwordHash, name, role, isVerified);

  const user = db.prepare('SELECT id, wallet_address, email, name, role, is_verified, rating, total_ratings, created_at FROM users WHERE id = ?').get(result.lastInsertRowid);

  res.status(201).json({
    success: true,
    data: user,
    message: 'Tạo người dùng thành công'
  });
}));

// Link wallet to existing account (for users who registered without wallet)
router.post('/link-wallet', asyncHandler(async (req: Request, res: Response) => {
  const { email, password, walletAddress } = req.body;
  const db = getDb();

  if (!email || !walletAddress) {
    return res.status(400).json({
      success: false,
      error: 'Thiếu thông tin bắt buộc'
    });
  }

  // Verify wallet format
  if (!/^0x[a-fA-F0-9]{40}$/.test(walletAddress)) {
    return res.status(400).json({
      success: false,
      error: 'Địa chỉ ví không hợp lệ'
    });
  }

  // Find user by email
  const user = db.prepare('SELECT * FROM users WHERE LOWER(email) = LOWER(?)').get(email) as any;

  if (!user) {
    return res.status(404).json({
      success: false,
      error: 'Tài khoản không tồn tại'
    });
  }

  // If password is provided, verify it
  if (password) {
    const isValidPassword = await verifyPassword(password, user.password_hash);
    if (!isValidPassword) {
      return res.status(401).json({
        success: false,
        error: 'Mật khẩu không đúng'
      });
    }
  }

  // Check if wallet is already linked to another account
  const existingByWallet = db.prepare('SELECT * FROM users WHERE LOWER(wallet_address) = LOWER(?) AND LOWER(email) != LOWER(?)').get(walletAddress, email);
  if (existingByWallet) {
    return res.status(400).json({
      success: false,
      error: 'Ví này đã được liên kết với tài khoản khác'
    });
  }

  // Link wallet to user
  db.prepare('UPDATE users SET wallet_address = ? WHERE id = ?').run(walletAddress, user.id);

  // Get updated user
  const updatedUser = db.prepare('SELECT * FROM users WHERE id = ?').get(user.id);

  res.json({
    success: true,
    data: updatedUser,
    message: 'Đã liên kết ví thành công'
  });
}));

export default router;
