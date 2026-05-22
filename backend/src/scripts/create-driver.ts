import { getDb } from '../services/database';
import { hashPassword } from '../types';
import * as dotenv from 'dotenv';
import path from 'path';

dotenv.config({ path: path.join(__dirname, '../../.env') });

interface UserInput {
  walletAddress: string;
  email: string;
  password: string;
  name: string;
  role: 'passenger' | 'driver';
}

async function createUser(input: UserInput) {
  const db = getDb();
  const { walletAddress, email, password, name, role } = input;

  try {
    const hashedPassword = await hashPassword(password);

    // Check if wallet already exists
    const existingWallet = db.prepare('SELECT * FROM users WHERE LOWER(wallet_address) = LOWER(?)').get(walletAddress);
    if (existingWallet) {
      console.log('Error: Wallet address already registered');
      return;
    }

    // Check if email already exists
    const existingEmail = db.prepare('SELECT * FROM users WHERE LOWER(email) = LOWER(?)').get(email);
    if (existingEmail) {
      console.log('Error: Email already registered');
      return;
    }

    const isVerified = role === 'passenger' ? 1 : 0;

    const stmt = db.prepare(`
      INSERT INTO users (wallet_address, email, password_hash, name, role, is_verified)
      VALUES (?, ?, ?, ?, ?, ?)
    `);

    stmt.run(walletAddress, email, hashedPassword, name, role, isVerified);

    console.log('User created successfully!');
    console.log('---');
    console.log('Wallet:', walletAddress);
    console.log('Email:', email);
    console.log('Password:', password);
    console.log('Name:', name);
    console.log('Role:', role);
    console.log('Verified:', isVerified === 1 ? 'Yes' : 'No (needs admin approval)');
    console.log('---');
  } catch (error) {
    console.error('Error creating user:', error);
  }
}

// Example: Create a driver
const driverWallet = process.argv[2] || '0xdD2FD4581271e230360230F9337D5c0430Bf44C0';
const driverEmail = process.argv[3] || 'driver@test.com';
const driverPassword = process.argv[4] || 'driver123';
const driverName = process.argv[5] || 'Test Driver';

createUser({
  walletAddress: driverWallet,
  email: driverEmail,
  password: driverPassword,
  name: driverName,
  role: 'driver',
});
