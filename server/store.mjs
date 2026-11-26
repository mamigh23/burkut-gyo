import { mkdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { DatabaseSync } from 'node:sqlite'

const here = dirname(fileURLToPath(import.meta.url))

// DATA_DIR ortam degiskeni veri ve medya kokunu tasir. Varsayilan depo ici `data/`.
export function dataRoot() {
  return process.env.DATA_DIR ? resolve(process.env.DATA_DIR) : resolve(here, '../data')
}

export function ensureDefaultWorkspace(db) {
  db.prepare('INSERT OR IGNORE INTO workspaces (id, display_name, region) VALUES (?, ?, ?)')
    .run('istanbul', 'Bürküt GYO · İstanbul', 'İstanbul')
}

export function openDatabase() {
  const root = dataRoot()
  const dbPath = resolve(root, 'burkut-dev.sqlite')
  const mediaDirectory = resolve(root, 'media')
  mkdirSync(dirname(dbPath), { recursive: true })
  mkdirSync(mediaDirectory, { recursive: true })
  const db = new DatabaseSync(dbPath)
  db.exec(`
  PRAGMA busy_timeout = 5000;
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;
  CREATE TABLE IF NOT EXISTS workspaces (id TEXT PRIMARY KEY, display_name TEXT NOT NULL, region TEXT NOT NULL DEFAULT 'Türkiye', groups_json TEXT NOT NULL DEFAULT '[]');
  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    email TEXT NOT NULL UNIQUE,
    display_name TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE TABLE IF NOT EXISTS memberships (
    workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    role TEXT NOT NULL CHECK (role IN ('owner', 'admin', 'member')),
    PRIMARY KEY (workspace_id, user_id)
  );
  CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires_at INTEGER NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE TABLE IF NOT EXISTS invitations (
    id TEXT PRIMARY KEY,
    workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    email TEXT NOT NULL,
    role TEXT NOT NULL CHECK (role IN ('admin', 'member')),
    token_hash TEXT NOT NULL UNIQUE,
    invited_by TEXT NOT NULL REFERENCES users(id),
    expires_at INTEGER NOT NULL,
    accepted_at INTEGER,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE TABLE IF NOT EXISTS listings (
    workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    id TEXT NOT NULL,
    payload TEXT NOT NULL,
    is_custom INTEGER NOT NULL DEFAULT 1,
    status TEXT NOT NULL DEFAULT 'active',
    deleted_at INTEGER,
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    PRIMARY KEY (workspace_id, id)
  );
  CREATE TABLE IF NOT EXISTS listing_shares (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    workspace_id TEXT NOT NULL,
    listing_id TEXT NOT NULL,
    payload TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (workspace_id, listing_id) REFERENCES listings(workspace_id, id) ON DELETE CASCADE
  );
  CREATE TABLE IF NOT EXISTS listing_media (
    id TEXT PRIMARY KEY,
    workspace_id TEXT NOT NULL,
    listing_id TEXT NOT NULL,
    storage_name TEXT NOT NULL,
    original_name TEXT NOT NULL,
    mime_type TEXT NOT NULL,
    size_bytes INTEGER NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (workspace_id, listing_id) REFERENCES listings(workspace_id, id) ON DELETE CASCADE
  );
  CREATE INDEX IF NOT EXISTS listing_shares_workspace_listing_idx ON listing_shares(workspace_id, listing_id, id DESC);
  -- Kaydedilen ilanlar kullanıcıya özeldir (cihazdan bağımsız); kayıtlı aramalar
  -- ofis üyelerinin tamamına görünür (ekip görür), silme kaydı oluşturana veya
  -- yöneticiye aittir.
  CREATE TABLE IF NOT EXISTS saved_listings (
    workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    listing_id TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    PRIMARY KEY (workspace_id, user_id, listing_id)
  );
  CREATE TABLE IF NOT EXISTS saved_searches (
    id TEXT PRIMARY KEY,
    workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    criteria_json TEXT NOT NULL DEFAULT '{}',
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE TABLE IF NOT EXISTS whatsapp_bridges (
    workspace_id TEXT PRIMARY KEY REFERENCES workspaces(id) ON DELETE CASCADE,
    key_hash TEXT,
    legacy_disabled INTEGER NOT NULL DEFAULT 0,
    instance_id TEXT,
    updated_at INTEGER NOT NULL DEFAULT 0,
    snapshot TEXT NOT NULL DEFAULT '{}',
    command TEXT,
    command_id TEXT,
    stats TEXT NOT NULL DEFAULT '{}',
    revision INTEGER NOT NULL DEFAULT 0
  );
`)
  if (!db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'index' AND name = 'sessions_user_unique_idx'").get()) {
    db.exec('BEGIN IMMEDIATE')
    try {
      // Keep the newest session from databases created before this limit.
      db.exec(`
        DELETE FROM sessions WHERE rowid IN (
          SELECT session_row FROM (
            SELECT rowid AS session_row,
              row_number() OVER (PARTITION BY user_id ORDER BY expires_at DESC, rowid DESC) AS position
            FROM sessions
          ) WHERE position > 1
        );
        CREATE UNIQUE INDEX IF NOT EXISTS sessions_user_unique_idx ON sessions(user_id);
        DROP INDEX IF EXISTS sessions_user_expiry_idx;
      `)
      db.exec('COMMIT')
    } catch (error) {
      db.exec('ROLLBACK')
      throw error
    }
  }
  const workspaceColumns = db.prepare('PRAGMA table_info(workspaces)').all()
  if (!workspaceColumns.some((column) => column.name === 'region')) db.exec("ALTER TABLE workspaces ADD COLUMN region TEXT NOT NULL DEFAULT 'Türkiye'")
  if (!workspaceColumns.some((column) => column.name === 'groups_json')) db.exec("ALTER TABLE workspaces ADD COLUMN groups_json TEXT NOT NULL DEFAULT '[]'")
  if (['user_limit', 'subscription_end_date'].some((name) => !workspaceColumns.some((column) => column.name === name))) {
    db.exec('BEGIN IMMEDIATE')
    try {
      const columns = db.prepare('PRAGMA table_info(workspaces)').all()
      if (!columns.some((column) => column.name === 'user_limit')) {
        db.exec('ALTER TABLE workspaces ADD COLUMN user_limit INTEGER CHECK (user_limit >= 1)')
      }
      if (!columns.some((column) => column.name === 'subscription_end_date')) {
        db.exec('ALTER TABLE workspaces ADD COLUMN subscription_end_date TEXT')
      }
      db.exec('COMMIT')
    } catch (error) {
      db.exec('ROLLBACK')
      throw error
    }
  }
  const listingColumns = db.prepare('PRAGMA table_info(listings)').all()
  if (!listingColumns.some((column) => column.name === 'is_custom')) db.exec('ALTER TABLE listings ADD COLUMN is_custom INTEGER NOT NULL DEFAULT 1')
  // Mevcut veritabanları için sıralı, tekrar çalıştırılabilir göçler.
  if (!listingColumns.some((column) => column.name === 'status')) db.exec("ALTER TABLE listings ADD COLUMN status TEXT NOT NULL DEFAULT 'active'")
  if (!listingColumns.some((column) => column.name === 'deleted_at')) db.exec('ALTER TABLE listings ADD COLUMN deleted_at INTEGER')
  return { db, mediaDirectory }
}
