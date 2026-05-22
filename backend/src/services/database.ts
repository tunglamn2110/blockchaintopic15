import Database from 'better-sqlite3';
import path from 'path';
import fs from 'fs';

const DB_PATH = process.env.DATABASE_PATH || './database/ridechain.db';

class DatabaseService {
  private db: Database.Database | null = null;

  getDb(): Database.Database {
    if (!this.db) {
      this.initialize();
    }
    return this.db!;
  }

  initialize(): void {
    const dbDir = path.dirname(DB_PATH);
    
    if (!fs.existsSync(dbDir)) {
      fs.mkdirSync(dbDir, { recursive: true });
    }

    this.db = new Database(DB_PATH);
    this.db.pragma('journal_mode = WAL');
    this.db.pragma('foreign_keys = ON');
    
    this.runMigrations();
    console.log('Database initialized at:', DB_PATH);
  }

  private runMigrations(): void {
    const schemaPath = path.join(__dirname, '../../database/schema.sql');
    
    if (fs.existsSync(schemaPath)) {
      const schema = fs.readFileSync(schemaPath, 'utf-8');
      this.db!.exec(schema);
      this.ensureRideConfirmationColumns();
      console.log('Database schema applied');
    }
  }

  private ensureRideConfirmationColumns(): void {
    const columns = this.db!.prepare(`PRAGMA table_info(rides)`).all() as Array<{ name: string }>;
    const columnNames = new Set(columns.map((column) => column.name));

    if (!columnNames.has('passenger_confirmed')) {
      this.db!.exec(`ALTER TABLE rides ADD COLUMN passenger_confirmed INTEGER DEFAULT 0`);
    }

    if (!columnNames.has('driver_confirmed')) {
      this.db!.exec(`ALTER TABLE rides ADD COLUMN driver_confirmed INTEGER DEFAULT 0`);
    }

    this.db!.exec(`
      UPDATE rides
      SET passenger_confirmed = COALESCE(passenger_confirmed, 0),
          driver_confirmed = COALESCE(driver_confirmed, 0)
    `);
  }

  close(): void {
    if (this.db) {
      this.db.close();
      this.db = null;
    }
  }
}

export const dbService = new DatabaseService();

export function getDb(): any {
  return dbService.getDb();
}
