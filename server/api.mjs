import { createHash, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto'
import { mkdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { DatabaseSync } from 'node:sqlite'

const here = dirname(fileURLToPath(import.meta.url))
const dbPath = resolve(here, '../data/burkut-dev.sqlite')
const mediaDirectory = resolve(here, '../data/media')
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
`)
const workspaceColumns = db.prepare('PRAGMA table_info(workspaces)').all()
if (!workspaceColumns.some((column) => column.name === 'region')) db.exec("ALTER TABLE workspaces ADD COLUMN region TEXT NOT NULL DEFAULT 'Türkiye'")
if (!workspaceColumns.some((column) => column.name === 'groups_json')) db.exec("ALTER TABLE workspaces ADD COLUMN groups_json TEXT NOT NULL DEFAULT '[]'")
const listingColumns = db.prepare('PRAGMA table_info(listings)').all()
if (!listingColumns.some((column) => column.name === 'is_custom')) db.exec('ALTER TABLE listings ADD COLUMN is_custom INTEGER NOT NULL DEFAULT 1')

const workspaces = [['istanbul', 'Bürküt GYO · İstanbul', 'İstanbul'], ['anadolu', 'Marmara Portföy', 'İstanbul Anadolu'], ['ankara', 'Ankara Merkez Emlak', 'Ankara']]
const seedWorkspace = db.prepare('INSERT OR IGNORE INTO workspaces (id, display_name, region) VALUES (?, ?, ?)')
for (const workspace of workspaces) seedWorkspace.run(...workspace)

function send(res, status, data) {
  res.statusCode = status
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.setHeader('Cache-Control', 'no-store')
  res.end(JSON.stringify(data))
}

async function readJson(req) {
  const chunks = []
  let size = 0
  for await (const chunk of req) {
    size += chunk.length
    if (size > 1024 * 1024) throw new Error('İstek boyutu 1 MB sınırını aşıyor.')
    chunks.push(chunk)
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'))
}

async function readBinary(req, maxBytes) {
  const chunks = []
  let size = 0
  for await (const chunk of req) {
    size += chunk.length
    if (size > maxBytes) throw new Error('Medya dosyası 20 MB sınırını aşıyor.')
    chunks.push(chunk)
  }
  return Buffer.concat(chunks)
}

function sendBinary(res, status, mimeType, bytes) {
  res.statusCode = status
  res.setHeader('Content-Type', mimeType)
  res.setHeader('Content-Length', bytes.length)
  res.setHeader('Cache-Control', 'private, no-store')
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.end(bytes)
}

function hasMediaSignature(mimeType, bytes) {
  if (mimeType === 'image/jpeg') return bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff
  if (mimeType === 'image/png') return bytes.length >= 8 && bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
  if (mimeType === 'image/webp') return bytes.length >= 12 && bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP'
  if (mimeType === 'video/mp4' || mimeType === 'video/quicktime') return bytes.length >= 12 && bytes.toString('ascii', 4, 8) === 'ftyp'
  if (mimeType === 'video/webm') return bytes.length >= 4 && bytes.subarray(0, 4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3]))
  return false
}

function safeListing(value) {
  return value && typeof value === 'object' && typeof value.id === 'string' && value.id.length <= 80
}

function normalizeMatch(value) {
  return String(value ?? '').toLocaleLowerCase('tr-TR').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]/gu, '')
}

function sameListingIdentity(left, right) {
  const sameFields = ['type', 'property', 'district', 'neighborhood', 'rooms']
    .every((field) => normalizeMatch(left[field]) && normalizeMatch(left[field]) === normalizeMatch(right[field]))
  const leftArea = Number(left.area)
  const rightArea = Number(right.area)
  return sameFields && Number.isFinite(leftArea) && Number.isFinite(rightArea) && leftArea > 0 && rightArea > 0 && Math.abs(leftArea - rightArea) / Math.max(leftArea, rightArea) <= 0.15
}

function mergeListing(existing, incoming) {
  return {
    ...existing,
    title: incoming.title || existing.title,
    price: incoming.price,
    floor: incoming.floor || existing.floor,
    netArea: incoming.netArea ?? existing.netArea,
    deed: incoming.deed || existing.deed,
    loan: incoming.loan || existing.loan,
    assessed: incoming.assessed || existing.assessed,
    features: Array.from(new Set([...(existing.features ?? []), ...(incoming.features ?? [])])),
    poster: incoming.poster || existing.poster,
    posterInitials: incoming.posterInitials || existing.posterInitials,
    groups: Array.from(new Set([...(existing.groups ?? []), ...(incoming.groups ?? [])])),
    description: incoming.description && incoming.description !== 'Açıklama belirtilmemiş.' ? incoming.description : existing.description,
    updated: 'Az önce',
  }
}

function snapshotListing(listing) {
  const { title, price, floor, netArea, deed, loan, assessed, features, poster, posterInitials, groups, description } = listing
  return { title, price, floor, netArea, deed, loan, assessed, features, poster, posterInitials, groups, description }
}

const findUserByEmail = db.prepare('SELECT id, email, display_name, password_hash FROM users WHERE email = ?')
const findUserById = db.prepare('SELECT id, email, display_name FROM users WHERE id = ?')
const listMemberships = db.prepare(`SELECT w.id, w.display_name, w.region, w.groups_json, m.role FROM memberships m
  JOIN workspaces w ON w.id = m.workspace_id WHERE m.user_id = ? ORDER BY w.id`)
const findMembership = db.prepare('SELECT role FROM memberships WHERE workspace_id = ? AND user_id = ?')
const findSession = db.prepare('SELECT user_id FROM sessions WHERE token_hash = ? AND expires_at > ?')
const saveSession = db.prepare('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)')
const deleteSession = db.prepare('DELETE FROM sessions WHERE token_hash = ?')
const listListings = db.prepare('SELECT payload FROM listings WHERE workspace_id = ? AND is_custom = 1 ORDER BY updated_at DESC, id DESC')
const findCustomListings = db.prepare('SELECT id, payload FROM listings WHERE workspace_id = ? AND is_custom = 1')
const listShares = db.prepare('SELECT listing_id, payload FROM listing_shares WHERE workspace_id = ? ORDER BY id DESC')
const upsertListing = db.prepare(`INSERT INTO listings (workspace_id, id, payload, is_custom, updated_at)
  VALUES (?, ?, ?, ?, datetime('now'))
  ON CONFLICT(workspace_id, id) DO UPDATE SET payload = excluded.payload,
    is_custom = max(listings.is_custom, excluded.is_custom), updated_at = datetime('now')`)
const insertShare = db.prepare('INSERT INTO listing_shares (workspace_id, listing_id, payload) VALUES (?, ?, ?)')
const listMedia = db.prepare('SELECT id, listing_id AS listingId, original_name AS name, mime_type AS mimeType FROM listing_media WHERE workspace_id = ? ORDER BY created_at, id')
const findMedia = db.prepare('SELECT storage_name AS storageName, mime_type AS mimeType FROM listing_media WHERE workspace_id = ? AND id = ?')
const getInvitation = db.prepare(`SELECT i.id, i.workspace_id, i.email, i.role, i.expires_at, i.accepted_at, w.display_name
  FROM invitations i JOIN workspaces w ON w.id = i.workspace_id WHERE i.token_hash = ?`)

function getCookie(req, name) {
  const cookie = req.headers.cookie ?? ''
  const entry = cookie.split(';').map((part) => part.trim()).find((part) => part.startsWith(`${name}=`))
  return entry ? decodeURIComponent(entry.slice(name.length + 1)) : ''
}

function tokenHash(token) {
  return createHash('sha256').update(token).digest('hex')
}

function hashPassword(password) {
  const salt = randomBytes(16).toString('base64url')
  const hash = scryptSync(password, salt, 64).toString('base64url')
  return `${salt}:${hash}`
}

function sessionFor(req) {
  const token = getCookie(req, 'burkut_session')
  if (!token) return null
  const session = findSession.get(tokenHash(token), Date.now())
  if (!session) return null
  const user = findUserById.get(session.user_id)
  if (!user) return null
  return { user, memberships: listMemberships.all(user.id) }
}

function setSessionCookie(res, token, maxAge, secure) {
  const value = token ? `burkut_session=${encodeURIComponent(token)}; HttpOnly; Path=/; SameSite=Lax; Max-Age=${maxAge}${secure ? '; Secure' : ''}` : `burkut_session=; HttpOnly; Path=/; SameSite=Lax; Max-Age=0${secure ? '; Secure' : ''}`
  res.setHeader('Set-Cookie', value)
}

function isSameOrigin(req) {
  const origin = req.headers.origin
  if (!origin) return true
  try { return new URL(origin).host === req.headers.host } catch { return false }
}

function userPayload(session) {
  if (!session) return { user: null }
  return {
    user: { id: session.user.id, email: session.user.email, name: session.user.display_name },
    workspaces: session.memberships.map(({ groups_json, ...workspace }) => ({ ...workspace, groups: JSON.parse(groups_json) })),
  }
}

const loginAttempts = new Map()
const cookieSecure = process.env.NODE_ENV === 'production'

function seedDemoAccount() {
  if (process.env.NODE_ENV === 'production') return
  const email = 'demo@burkut.test'
  let user = findUserByEmail.get(email)
  if (!user) {
    const password = process.env.BURKUT_DEMO_PASSWORD || 'BurkutDemo2026!'
    const userId = randomBytes(12).toString('hex')
    db.prepare('INSERT INTO users (id, email, display_name, password_hash) VALUES (?, ?, ?, ?)').run(userId, email, 'Demo Danışman', hashPassword(password))
    user = findUserByEmail.get(email)
  }
  const addMembership = db.prepare('INSERT OR IGNORE INTO memberships (workspace_id, user_id, role) VALUES (?, ?, ?)')
  for (const [workspaceId] of workspaces) addMembership.run(workspaceId, user.id, 'owner')
}

export function databaseApi() {
  return {
    name: 'burkut-sqlite-api',
    configureServer(server) {
      seedDemoAccount()
      server.middlewares.use('/api', async (req, res, next) => {
        try {
          const url = new URL(req.url ?? '/', 'http://localhost')
          const path = url.pathname

          if (req.method === 'GET' && path === '/session') return send(res, 200, userPayload(sessionFor(req)))

          if (req.method === 'GET' && path.startsWith('/invitations/')) {
            const token = path.slice('/invitations/'.length)
            if (!/^[A-Za-z0-9_-]{30,100}$/u.test(token)) return send(res, 404, { error: 'Davet bağlantısı geçersiz.' })
            const invitation = getInvitation.get(tokenHash(token))
            if (!invitation || invitation.accepted_at || invitation.expires_at <= Date.now()) return send(res, 404, { error: 'Davet bağlantısının süresi dolmuş veya daha önce kullanılmış.' })
            return send(res, 200, { email: invitation.email, role: invitation.role, workspace: invitation.display_name, expiresAt: invitation.expires_at })
          }

          if (req.method === 'POST' && (path === '/workspaces' || path === '/auth/accept-invitation')) {
            if (!isSameOrigin(req)) return send(res, 403, { error: 'İstek kaynağı doğrulanamadı.' })
            const body = await readJson(req)
            const session = sessionFor(req)
            if (path === '/workspaces') {
              if (!session) return send(res, 401, { error: 'Çalışma alanı oluşturmak için giriş yapın.' })
              if (!session.memberships.some((membership) => ['owner', 'admin'].includes(membership.role))) return send(res, 403, { error: 'Çalışma alanı oluşturma yetkiniz yok.' })
              const name = typeof body.name === 'string' ? body.name.trim() : ''
              const region = typeof body.region === 'string' ? body.region.trim() : ''
              const firstGroup = typeof body.firstGroup === 'string' ? body.firstGroup.trim().slice(0, 100) : ''
              if (name.length < 2 || name.length > 80 || region.length < 2 || region.length > 80) return send(res, 400, { error: 'Ofis adı ve şehir gerekli.' })
              const id = `${name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 36) || 'ofis'}-${randomBytes(4).toString('hex')}`
              db.prepare('INSERT INTO workspaces (id, display_name, region, groups_json) VALUES (?, ?, ?, ?)').run(id, name, region, JSON.stringify(firstGroup ? [firstGroup] : []))
              db.prepare('INSERT INTO memberships (workspace_id, user_id, role) VALUES (?, ?, ?)').run(id, session.user.id, 'owner')
              return send(res, 201, { ...userPayload(sessionFor(req)), createdWorkspaceId: id })
            }

            const token = typeof body.token === 'string' ? body.token : ''
            if (!/^[A-Za-z0-9_-]{30,100}$/u.test(token)) return send(res, 404, { error: 'Davet bağlantısı geçersiz.' })
            const invitation = getInvitation.get(tokenHash(token))
            if (!invitation || invitation.accepted_at || invitation.expires_at <= Date.now()) return send(res, 404, { error: 'Davet bağlantısının süresi dolmuş veya daha önce kullanılmış.' })
            let user = session?.user
            if (user) {
              if (user.email.toLowerCase() !== invitation.email.toLowerCase()) return send(res, 403, { error: `Bu davet ${invitation.email} adresine gönderildi. O hesapla giriş yapın.` })
            } else {
              const email = invitation.email.toLowerCase()
              if (findUserByEmail.get(email)) return send(res, 409, { error: 'Bu e-posta için hesap var. Önce giriş yapın, ardından davet bağlantısını yeniden açın.' })
              const name = typeof body.name === 'string' ? body.name.trim() : ''
              const password = typeof body.password === 'string' ? body.password : ''
              if (name.length < 2 || name.length > 80 || password.length < 12 || password.length > 256) return send(res, 400, { error: 'Ad 2 karakterden, parola 12 karakterden uzun olmalı.' })
              const userId = randomBytes(12).toString('hex')
              db.prepare('INSERT INTO users (id, email, display_name, password_hash) VALUES (?, ?, ?, ?)').run(userId, email, name, hashPassword(password))
              user = findUserById.get(userId)
            }
            db.exec('BEGIN IMMEDIATE')
            try {
              db.prepare('INSERT OR IGNORE INTO memberships (workspace_id, user_id, role) VALUES (?, ?, ?)').run(invitation.workspace_id, user.id, invitation.role)
              const accepted = db.prepare('UPDATE invitations SET accepted_at = ? WHERE id = ? AND accepted_at IS NULL AND expires_at > ?').run(Date.now(), invitation.id, Date.now())
              if (accepted.changes !== 1) throw new Error('Davet bağlantısı artık kullanılamıyor.')
              db.exec('COMMIT')
            } catch (error) {
              db.exec('ROLLBACK')
              throw error
            }
            if (!session) {
              const sessionToken = randomBytes(32).toString('base64url')
              saveSession.run(tokenHash(sessionToken), user.id, Date.now() + 7 * 24 * 60 * 60 * 1000)
              setSessionCookie(res, sessionToken, 7 * 24 * 60 * 60, cookieSecure)
            }
            return send(res, 200, userPayload({ user, memberships: listMemberships.all(user.id) }))
          }

          if (req.method === 'POST' && (path === '/auth/login' || path === '/auth/logout')) {
            if (!isSameOrigin(req)) return send(res, 403, { error: 'İstek kaynağı doğrulanamadı.' })
            if (path === '/auth/logout') {
              const token = getCookie(req, 'burkut_session')
              if (token) deleteSession.run(tokenHash(token))
              setSessionCookie(res, '', 0, cookieSecure)
              return send(res, 200, { user: null })
            }

            const address = req.socket.remoteAddress ?? 'unknown'
            const attempt = loginAttempts.get(address)
            if (attempt && attempt.count >= 10 && Date.now() - attempt.since < 15 * 60 * 1000) return send(res, 429, { error: 'Çok fazla giriş denemesi. Bir süre sonra yeniden deneyin.' })
            const body = await readJson(req)
            const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : ''
            const password = typeof body.password === 'string' ? body.password : ''
            const user = findUserByEmail.get(email)
            let valid = false
            if (user && password.length <= 256) {
              const [salt, expected] = user.password_hash.split(':')
              const actual = scryptSync(password, salt, 64)
              const expectedBytes = Buffer.from(expected, 'base64url')
              valid = actual.length === expectedBytes.length && timingSafeEqual(actual, expectedBytes)
            }
            if (!valid) {
              const next = attempt && Date.now() - attempt.since < 15 * 60 * 1000 ? { since: attempt.since, count: attempt.count + 1 } : { since: Date.now(), count: 1 }
              loginAttempts.set(address, next)
              return send(res, 401, { error: 'E-posta veya parola hatalı.' })
            }
            loginAttempts.delete(address)
            const token = randomBytes(32).toString('base64url')
            saveSession.run(tokenHash(token), user.id, Date.now() + 7 * 24 * 60 * 60 * 1000)
            setSessionCookie(res, token, 7 * 24 * 60 * 60, cookieSecure)
            return send(res, 200, userPayload({ user, memberships: listMemberships.all(user.id) }))
          }

          const match = path.match(/^\/workspaces\/([a-z0-9-]+)(?:\/(listings|shares|members|invitations|groups|media)(?:\/([A-Za-z0-9_-]+))?)?\/?$/u)
          if (!match) return next()
          const [, workspaceId, resource, mediaId] = match
          const session = sessionFor(req)
          if (!session) return send(res, 401, { error: 'Devam etmek için giriş yapın.' })
          const membership = findMembership.get(workspaceId, session.user.id)
          if (!membership) return send(res, 403, { error: 'Bu çalışma alanına erişim izniniz yok.' })

          if (resource === 'media' && req.method === 'GET' && mediaId) {
            const media = findMedia.get(workspaceId, mediaId)
            if (!media) return send(res, 404, { error: 'Medya bulunamadı.' })
            let bytes
            try { bytes = readFileSync(resolve(mediaDirectory, workspaceId, media.storageName)) }
            catch { return send(res, 404, { error: 'Medya dosyası bulunamadı.' }) }
            return sendBinary(res, 200, media.mimeType, bytes)
          }

          if (resource === 'media' && req.method === 'POST' && !mediaId) {
            if (!isSameOrigin(req)) return send(res, 403, { error: 'İstek kaynağı doğrulanamadı.' })
            const listingId = url.searchParams.get('listingId') ?? ''
            if (!listingId || listingId.length > 80 || !db.prepare('SELECT 1 FROM listings WHERE workspace_id = ? AND id = ?').get(workspaceId, listingId)) return send(res, 404, { error: 'Medya eklenecek ilan bulunamadı.' })
            const mediaCount = db.prepare('SELECT COUNT(*) AS count FROM listing_media WHERE workspace_id = ? AND listing_id = ?').get(workspaceId, listingId).count
            if (mediaCount >= 8) return send(res, 409, { error: 'Bir ilana en fazla 8 fotoğraf/video eklenebilir.' })
            const mimeType = String(req.headers['content-type'] ?? '').split(';')[0].trim().toLowerCase()
            const extensions = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'video/mp4': 'mp4', 'video/quicktime': 'mov', 'video/webm': 'webm' }
            if (!extensions[mimeType]) return send(res, 415, { error: 'JPG, PNG, WebP, MP4, MOV veya WebM dosyası seçin.' })
            const bytes = await readBinary(req, 20 * 1024 * 1024)
            if (!bytes.length) return send(res, 400, { error: 'Boş medya dosyası yüklenemez.' })
            if (!hasMediaSignature(mimeType, bytes)) return send(res, 415, { error: 'Dosya içeriği seçilen fotoğraf/video biçimiyle eşleşmiyor.' })
            const mediaId = randomBytes(16).toString('hex')
            const directory = resolve(mediaDirectory, workspaceId)
            mkdirSync(directory, { recursive: true })
            const storageName = `${mediaId}.${extensions[mimeType]}`
            const encodedName = String(req.headers['x-file-name'] ?? 'ilan-medya').slice(0, 360)
            let originalName = 'ilan-medya'
            try { originalName = decodeURIComponent(encodedName).replace(/[\\/\u0000-\u001f]/gu, '').slice(0, 120) || originalName } catch { /* Keep the safe fallback name. */ }
            const storagePath = resolve(directory, storageName)
            writeFileSync(storagePath, bytes, { flag: 'wx' })
            try {
              db.prepare('INSERT INTO listing_media (id, workspace_id, listing_id, storage_name, original_name, mime_type, size_bytes) VALUES (?, ?, ?, ?, ?, ?, ?)').run(mediaId, workspaceId, listingId, storageName, originalName, mimeType, bytes.length)
            } catch (error) {
              try { unlinkSync(storagePath) } catch { /* Keep the database error as the useful failure. */ }
              throw error
            }
            return send(res, 201, { media: { id: mediaId, name: originalName, mimeType, type: mimeType.startsWith('video/') ? 'video' : 'image', url: `/api/workspaces/${workspaceId}/media/${mediaId}` } })
          }

          if (resource === 'media' && req.method === 'DELETE' && mediaId) {
            if (!isSameOrigin(req)) return send(res, 403, { error: 'İstek kaynağı doğrulanamadı.' })
            const media = findMedia.get(workspaceId, mediaId)
            if (!media) return send(res, 404, { error: 'Medya bulunamadı.' })
            db.prepare('DELETE FROM listing_media WHERE workspace_id = ? AND id = ?').run(workspaceId, mediaId)
            try { unlinkSync(resolve(mediaDirectory, workspaceId, media.storageName)) } catch { /* Missing files can be cleaned up separately. */ }
            return send(res, 200, { ok: true })
          }

          if (req.method === 'GET' && !resource) {
            const listings = listListings.all(workspaceId).map((row) => JSON.parse(row.payload))
            const events = {}
            const mediaByListing = new Map()
            for (const row of listMedia.all(workspaceId)) {
              const item = { id: row.id, name: row.name, mimeType: row.mimeType, type: row.mimeType.startsWith('video/') ? 'video' : 'image', url: `/api/workspaces/${workspaceId}/media/${row.id}` }
              const rows = mediaByListing.get(row.listingId) ?? []
              rows.push(item)
              mediaByListing.set(row.listingId, rows)
            }
            for (const listing of listings) listing.media = mediaByListing.get(listing.id) ?? []
            for (const row of listShares.all(workspaceId)) {
              const key = `${workspaceId}:${row.listing_id}`
              const event = JSON.parse(row.payload)
              if (event.listingSnapshot) event.listingSnapshot.media = mediaByListing.get(row.listing_id) ?? []
              ;(events[key] ??= []).push(event)
            }
            return send(res, 200, { listings, events })
          }

          if (req.method === 'GET' && resource === 'members') {
            const members = db.prepare(`SELECT u.id, u.email, u.display_name AS name, m.role FROM memberships m
              JOIN users u ON u.id = m.user_id WHERE m.workspace_id = ? ORDER BY CASE m.role WHEN 'owner' THEN 0 WHEN 'admin' THEN 1 ELSE 2 END, u.display_name`).all(workspaceId)
            return send(res, 200, { members })
          }

          if (req.method === 'GET' && resource === 'invitations') {
            const invitations = db.prepare(`SELECT id, email, role, expires_at AS expiresAt, created_at AS createdAt
              FROM invitations WHERE workspace_id = ? AND accepted_at IS NULL AND expires_at > ? ORDER BY id DESC`).all(workspaceId, Date.now())
            return send(res, 200, { invitations })
          }

          if (req.method === 'POST' && ['listings', 'shares', 'invitations', 'groups'].includes(resource)) {
            if (!isSameOrigin(req)) return send(res, 403, { error: 'İstek kaynağı doğrulanamadı.' })
            const body = await readJson(req)
            if (resource === 'invitations') {
              if (!['owner', 'admin'].includes(membership.role)) return send(res, 403, { error: 'Ekip davet etme yetkiniz yok.' })
              const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : ''
              const role = body.role === 'admin' ? 'admin' : 'member'
              if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/u.test(email) || email.length > 254) return send(res, 400, { error: 'Geçerli bir e-posta adresi girin.' })
              if (db.prepare('SELECT 1 FROM memberships m JOIN users u ON u.id = m.user_id WHERE m.workspace_id = ? AND u.email = ?').get(workspaceId, email)) return send(res, 409, { error: 'Bu kişi zaten çalışma alanının üyesi.' })
              const token = randomBytes(32).toString('base64url')
              const id = randomBytes(12).toString('hex')
              const expiresAt = Date.now() + 7 * 24 * 60 * 60 * 1000
              db.prepare('INSERT INTO invitations (id, workspace_id, email, role, token_hash, invited_by, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?)').run(id, workspaceId, email, role, tokenHash(token), session.user.id, expiresAt)
              return send(res, 201, { invitation: { email, role, expiresAt, token } })
            }
            if (resource === 'groups') {
              if (!['owner', 'admin'].includes(membership.role)) return send(res, 403, { error: 'Kaynak grup ekleme yetkiniz yok.' })
              const name = typeof body.name === 'string' ? body.name.trim() : ''
              if (name.length < 2 || name.length > 100) return send(res, 400, { error: 'Grup adı 2–100 karakter olmalı.' })
              const row = db.prepare('SELECT groups_json FROM workspaces WHERE id = ?').get(workspaceId)
              const groups = JSON.parse(row.groups_json)
              if (groups.some((group) => group.toLocaleLowerCase('tr-TR') === name.toLocaleLowerCase('tr-TR'))) return send(res, 409, { error: 'Bu grup zaten ekli.' })
              groups.push(name)
              db.prepare('UPDATE workspaces SET groups_json = ? WHERE id = ?').run(JSON.stringify(groups), workspaceId)
              return send(res, 201, { groups })
            }
            if (!safeListing(body.listing)) return send(res, 400, { error: 'Geçerli ilan kaydı gerekli.' })
            if (resource === 'listings') {
              const incoming = body.listing
              const incomingEvent = incoming.history?.[0]
              db.exec('BEGIN IMMEDIATE')
              try {
                const possibleMatch = body.forceNew === true ? undefined : findCustomListings.all(workspaceId)
                  .map((row) => ({ id: row.id, listing: JSON.parse(row.payload) }))
                  .find((row) => sameListingIdentity(row.listing, incoming))
                if (possibleMatch) {
                  const updated = mergeListing(possibleMatch.listing, incoming)
                  const event = {
                    ...(incomingEvent && typeof incomingEvent === 'object' ? incomingEvent : {}),
                    label: Number(possibleMatch.listing.price) === Number(incoming.price) ? 'Tekrar paylaşım · mevcut ilana eşleşti' : 'Yeni fiyat · mevcut ilana eşleşti',
                    price: incoming.price,
                    listingSnapshot: snapshotListing(updated),
                  }
                  upsertListing.run(workspaceId, possibleMatch.id, JSON.stringify(updated), 1)
                  insertShare.run(workspaceId, possibleMatch.id, JSON.stringify(event))
                  db.exec('COMMIT')
                  return send(res, 200, { ok: true, outcome: 'matched', listing: updated, event })
                }
                upsertListing.run(workspaceId, incoming.id, JSON.stringify(incoming), 1)
                db.exec('COMMIT')
                return send(res, 201, { ok: true, outcome: 'created', listing: incoming })
              } catch (error) {
                db.exec('ROLLBACK')
                throw error
              }
            }
            if (!body.event || typeof body.event !== 'object') return send(res, 400, { error: 'Paylaşım kaydı gerekli.' })
            db.exec('BEGIN IMMEDIATE')
            try {
              upsertListing.run(workspaceId, body.listing.id, JSON.stringify(body.listing), 0)
              insertShare.run(workspaceId, body.listing.id, JSON.stringify(body.event))
              db.exec('COMMIT')
            } catch (error) {
              db.exec('ROLLBACK')
              throw error
            }
            return send(res, 201, { ok: true })
          }

          return send(res, 405, { error: 'Bu yöntem desteklenmiyor.' })
        } catch (error) {
          const message = error instanceof Error ? error.message : 'Beklenmeyen sunucu hatası.'
          const status = message.includes('1 MB') || message.includes('20 MB') ? 413 : message.includes('JSON') ? 400 : 500
          return send(res, status, { error: message })
        }
      })
    },
  }
}
