import { mkdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { DatabaseSync } from 'node:sqlite'

const here = dirname(fileURLToPath(import.meta.url))

// DATA_DIR ortam degiskeni veri ve medya kokunu tasir. Varsayilan depo ici `data/`.
export function dataRoot() {
  return process.env.DATA_DIR ? resolve(process.env.DATA_DIR) : resolve(here, '../data')
}

export function openDatabase() {
  const root = dataRoot()
  const dbPath = resolve(root, 'burkut-dev.sqlite')
  const mediaDirectory = resolve(root, 'media')
  mkdirSync(dirname(dbPath), { recursive: true })
  mkdirSync(mediaDirectory, { recursive: true })
  const db = new DatabaseSync(dbPath)
  db.exec(`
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
  CREATE INDEX IF NOT EXISTS sessions_user_expiry_idx ON sessions(user_id, expires_at);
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
`)
  const workspaceColumns = db.prepare('PRAGMA table_info(workspaces)').all()
  if (!workspaceColumns.some((column) => column.name === 'region')) db.exec("ALTER TABLE workspaces ADD COLUMN region TEXT NOT NULL DEFAULT 'Türkiye'")
  if (!workspaceColumns.some((column) => column.name === 'groups_json')) db.exec("ALTER TABLE workspaces ADD COLUMN groups_json TEXT NOT NULL DEFAULT '[]'")
  const listingColumns = db.prepare('PRAGMA table_info(listings)').all()
  if (!listingColumns.some((column) => column.name === 'is_custom')) db.exec('ALTER TABLE listings ADD COLUMN is_custom INTEGER NOT NULL DEFAULT 1')
  // Mevcut veritabanları için sıralı, tekrar çalıştırılabilir göçler.
  if (!listingColumns.some((column) => column.name === 'status')) db.exec("ALTER TABLE listings ADD COLUMN status TEXT NOT NULL DEFAULT 'active'")
  if (!listingColumns.some((column) => column.name === 'deleted_at')) db.exec('ALTER TABLE listings ADD COLUMN deleted_at INTEGER')
  return { db, mediaDirectory }
}
