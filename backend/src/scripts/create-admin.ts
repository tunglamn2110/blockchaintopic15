import { getDb } from '../services/database';
import { hashPassword } from '../types';
import * as dotenv from 'dotenv';
import path from 'path';

dotenv.config({ path: path.join(__dirname, '../../.env') });

async function main() {
  const db = getDb();
  const email = 'admin@ridechain.com';
  const password = 'adminPassword123!';
  const walletAddress = '0x0000000000000000000000000000000000000001';
  const name = 'System Admin';
  const role = 'admin';

  try {
    const hashedPassword = await hashPassword(password);
    const existingAdmin = db.prepare('SELECT * FROM users WHERE role = ?').get('admin');
    if (existingAdmin) {
      db.prepare('UPDATE users SET password_hash = ?, email = ?, name = ? WHERE role = ?').run(hashedPassword, email, name, 'admin');
      console.log('Admin account updated successfully!');
      console.log('Email:', email);
      console.log('Password:', password);
      return;
    }
    const stmt = db.prepare(`
      INSERT INTO users (wallet_address, email, password_hash, name, role, is_verified)
      VALUES (?, ?, ?, ?, ?, ?)
    `);

    stmt.run(walletAddress, email, hashedPassword, name, role, 1);
    console.log('Admin account created successfully!');
    console.log('Email:', email);
    console.log('Password:', password);
  } catch (error) {
    console.error('Error creating admin account:', error);
  }
}

main();
