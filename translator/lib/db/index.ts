import Database from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import * as schema from './schema';
import path from 'path';
import fs from 'fs';

// Pastikan direktori data ada
const dataDir = path.join(__dirname, '../../data');
if (!fs.existsSync(dataDir)) {
    fs.mkdirSync(dataDir, { recursive: true });
}

// Path ke file database
const dbPath = path.join(dataDir, 'witcher3.db');

// Buat koneksi SQLite
const sqlite = new Database(dbPath);

// Buat instance Drizzle
export const db = drizzle(sqlite, { schema });

// Export untuk akses langsung jika diperlukan
export { sqlite };
export * from './schema';
