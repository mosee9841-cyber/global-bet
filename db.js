const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');
const file = process.env.DATABASE_FILE || './data/globalbet.sqlite';
const absolute = path.resolve(file);
fs.mkdirSync(path.dirname(absolute), { recursive: true });
const db = new Database(absolute);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');
db.exec(`
CREATE TABLE IF NOT EXISTS users (
 id INTEGER PRIMARY KEY AUTOINCREMENT, email TEXT NOT NULL UNIQUE,
 password_hash TEXT NOT NULL, country TEXT NOT NULL, role TEXT NOT NULL DEFAULT 'customer',
 kyc_status TEXT NOT NULL DEFAULT 'not_submitted', created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS sessions (
 token_hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 expires_at INTEGER NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS wallets (
 user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 asset TEXT NOT NULL, available_minor INTEGER NOT NULL DEFAULT 0,
 reserved_minor INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(user_id, asset)
);
CREATE TABLE IF NOT EXISTS ledger (
 id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL REFERENCES users(id),
 asset TEXT NOT NULL, amount_minor INTEGER NOT NULL, entry_type TEXT NOT NULL,
 reference TEXT NOT NULL UNIQUE, status TEXT NOT NULL, description TEXT NOT NULL,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS withdrawal_requests (
 id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL REFERENCES users(id),
 asset TEXT NOT NULL, amount_minor INTEGER NOT NULL, destination TEXT NOT NULL,
 status TEXT NOT NULL DEFAULT 'pending', reviewed_by INTEGER REFERENCES users(id),
 review_note TEXT, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 reviewed_at TEXT
);
CREATE TABLE IF NOT EXISTS kyc_submissions (
 id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL REFERENCES users(id),
 legal_name TEXT NOT NULL, country TEXT NOT NULL, date_of_birth TEXT NOT NULL,
 status TEXT NOT NULL DEFAULT 'pending', created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS audit_logs (
 id INTEGER PRIMARY KEY AUTOINCREMENT, actor_id INTEGER REFERENCES users(id),
 action TEXT NOT NULL, target_type TEXT NOT NULL, target_id TEXT NOT NULL,
 details TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
`);
module.exports = db;
