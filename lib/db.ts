import Database from 'better-sqlite3';
import path from 'path';
import fs from 'fs';

const DATA_DIR = path.join(process.cwd(), 'data');
const UPLOADS_DIR = process.env.UPLOADS_DIR || path.join(process.cwd(), 'uploads');
const SIGNED_DIR  = process.env.SIGNED_DIR  || path.join(process.cwd(), 'signed');
const DB_PATH     = process.env.DB_PATH     || path.join(DATA_DIR, 'leases.db');

// Ensure required directories exist
fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
fs.mkdirSync(UPLOADS_DIR, { recursive: true });
fs.mkdirSync(SIGNED_DIR,  { recursive: true });

let db: Database.Database | null = null;

export function getDb(): Database.Database {
  if (db) return db;

  db = new Database(DB_PATH);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');

  db.exec(`
    CREATE TABLE IF NOT EXISTS leases (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      original_filename TEXT NOT NULL,
      pdf_path TEXT NOT NULL,
      signed_pdf_path TEXT,
      status TEXT NOT NULL DEFAULT 'draft',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      completed_at TEXT
    );

    CREATE TABLE IF NOT EXISTS signers (
      id TEXT PRIMARY KEY,
      lease_id TEXT NOT NULL REFERENCES leases(id),
      name TEXT NOT NULL,
      email TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'Tenant',
      signing_group TEXT NOT NULL DEFAULT 'primary',
      token TEXT NOT NULL UNIQUE,
      signed_at TEXT,
      ip_address TEXT,
      user_agent TEXT
    );

    CREATE TABLE IF NOT EXISTS signature_fields (
      id TEXT PRIMARY KEY,
      lease_id TEXT NOT NULL REFERENCES leases(id),
      signer_id TEXT REFERENCES signers(id),
      type TEXT NOT NULL,
      page INTEGER NOT NULL,
      x REAL NOT NULL,
      y REAL NOT NULL,
      width REAL NOT NULL,
      height REAL NOT NULL,
      value TEXT
    );

    CREATE TABLE IF NOT EXISTS audit_events (
      id TEXT PRIMARY KEY,
      lease_id TEXT NOT NULL REFERENCES leases(id),
      signer_id TEXT REFERENCES signers(id),
      event TEXT NOT NULL,
      ip_address TEXT,
      user_agent TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);

  // Migrations — add columns that didn't exist in earlier schema versions
  const signerCols = (db.pragma('table_info(signers)') as any[]).map((c) => c.name);
  if (!signerCols.includes('signing_group')) {
    db.exec("ALTER TABLE signers ADD COLUMN signing_group TEXT NOT NULL DEFAULT 'primary'");
  }

  return db;
}

export { UPLOADS_DIR, SIGNED_DIR };
