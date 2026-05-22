import fs from 'fs';
import path from 'path';
import Database from 'better-sqlite3';
import { hashPassword } from '../types';

const DB_PATH = process.env.DATABASE_PATH || './database/ridechain.db';

async function initDatabase() {
  console.log('Initializing database...');

  const dbDir = path.dirname(DB_PATH);
  if (!fs.existsSync(dbDir)) {
    fs.mkdirSync(dbDir, { recursive: true });
  }

  const db = new Database(DB_PATH);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');

  // Read and execute schema
  const schemaPath = path.join(__dirname, '../../database/schema.sql');
  if (fs.existsSync(schemaPath)) {
    const schema = fs.readFileSync(schemaPath, 'utf-8');
    db.exec(schema);
    console.log('Schema applied successfully');
  } else {
    console.error('Schema file not found:', schemaPath);
  }

  // Insert default admin if not exists
  const adminExists = db.prepare('SELECT * FROM users WHERE role = ?').get('admin');
  if (!adminExists) {
    console.log('Creating default admin account...');
    const hashedPassword = await hashPassword('admin123');
    db.prepare(`
      INSERT INTO users (wallet_address, email, password_hash, name, role, is_verified)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run('0x0000000000000000000000000000000000000001', 'admin@ridechain.com', hashedPassword, 'Admin', 'admin', 1);
    console.log('Default admin created (email: admin@ridechain.com, password: admin123)');
  }

  db.close();
  console.log('Database initialization complete!');
}

initDatabase().catch(console.error);
