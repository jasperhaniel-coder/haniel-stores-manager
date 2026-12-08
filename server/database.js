import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

const databasePath = resolve(process.env.DB_PATH || 'data/haniel-stores.sqlite');
mkdirSync(dirname(databasePath), { recursive: true });

export const db = new DatabaseSync(databasePath);
db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE COLLATE NOCASE,
    password_hash TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
  CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires_at TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
  CREATE TABLE IF NOT EXISTS products (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    sku TEXT NOT NULL UNIQUE COLLATE NOCASE,
    category TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    price INTEGER NOT NULL CHECK (price >= 0),
    stock INTEGER NOT NULL CHECK (stock >= 0),
    reorder_level INTEGER NOT NULL DEFAULT 5 CHECK (reorder_level >= 0),
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
  CREATE INDEX IF NOT EXISTS products_name_idx ON products(name COLLATE NOCASE);
  CREATE INDEX IF NOT EXISTS sessions_expiry_idx ON sessions(expires_at);
`);

const sampleProducts = [
  ['Classic Crew Tee', 'APP-TEE-001', 'Apparel', 'Everyday cotton crew neck.', 14500, 24, 6],
  ['Canvas Weekend Tote', 'ACC-TOT-014', 'Accessories', 'Durable canvas tote with inside pocket.', 9800, 8, 5],
  ['Minimal Desk Lamp', 'HOM-LMP-008', 'Home', 'Compact warm-light desk lamp.', 28500, 4, 5],
  ['Ceramic Travel Mug', 'HOM-MUG-003', 'Home', 'Reusable double-wall mug.', 12500, 17, 5],
  ['Everyday Notebook', 'STA-NBK-021', 'Stationery', 'Lined recycled-paper notebook.', 4200, 3, 8],
  ['Leather Card Holder', 'ACC-CRD-009', 'Accessories', 'Slim card holder in soft-grain leather.', 18000, 12, 4],
  ['Relaxed Linen Shirt', 'APP-SHT-006', 'Apparel', 'Breathable relaxed-fit linen blend.', 32000, 6, 5],
  ['Cable Organiser Set', 'HOM-CBL-011', 'Home', 'Reusable silicone cable clips, set of six.', 6500, 0, 7],
];

if (db.prepare('SELECT COUNT(*) AS count FROM products').get().count === 0) {
  const insert = db.prepare(`
    INSERT INTO products (name, sku, category, description, price, stock, reorder_level)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);
  db.exec('BEGIN IMMEDIATE');
  try {
    sampleProducts.forEach((row) => insert.run(...row));
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

export const userCount = () => db.prepare('SELECT COUNT(*) AS count FROM users').get().count;
