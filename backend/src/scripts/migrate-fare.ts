import Database from 'better-sqlite3';
import path from 'path';
import fs from 'fs';

const DB_PATH = process.env.DATABASE_PATH || './database/ridechain.db';

function migrate() {
  if (!fs.existsSync(DB_PATH)) {
    console.log('Database not found, skipping migration');
    return;
  }

  const db = new Database(DB_PATH);
  db.pragma('journal_mode = WAL');

  try {
    // Check if rides.fare is INTEGER and convert to REAL
    const tableInfo = db.prepare('PRAGMA table_info(rides)').all() as any[];
    const fareColumn = tableInfo.find(col => col.name === 'fare');

    if (fareColumn && fareColumn.type === 'INTEGER') {
      console.log('Migrating rides.fare from INTEGER to REAL...');

      // Create temporary table with correct schema
      db.exec(`
        CREATE TABLE rides_new (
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
          fare REAL NOT NULL,
          status TEXT NOT NULL DEFAULT 'open',
          tx_hash TEXT,
          block_number INTEGER,
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
          completed_at DATETIME,
          updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
        );
      `);

      // Copy data (fare values remain compatible since they're numeric)
      db.exec(`
        INSERT INTO rides_new SELECT * FROM rides;
        DROP TABLE rides;
        ALTER TABLE rides_new RENAME TO rides;
      `);

      // Recreate indexes
      db.exec(`
        CREATE INDEX IF NOT EXISTS idx_rides_passenger ON rides(passenger_address);
        CREATE INDEX IF NOT EXISTS idx_rides_driver ON rides(driver_address);
        CREATE INDEX IF NOT EXISTS idx_rides_status ON rides(status);
        CREATE INDEX IF NOT EXISTS idx_rides_ride_id ON rides(ride_id);
        CREATE INDEX IF NOT EXISTS idx_rides_created ON rides(created_at);
      `);

      console.log('Migration complete: rides.fare is now REAL');
    } else {
      console.log('rides.fare is already correct type');
    }
  } catch (error) {
    console.error('Migration error:', error);
  } finally {
    db.close();
  }
}

migrate();
