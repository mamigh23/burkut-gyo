import { createHash, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto'
import { mkdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs'
import { isIP } from 'node:net'
import { resolve } from 'node:path'
import { ensureDefaultWorkspace, openDatabase } from './store.mjs'
import { hashPassword } from './password.mjs'
import { configurePlatformAdmin, createPlatform, fullWorkspaceMessage, seatsFull, withWriteLock, workspaceMembers, workspaceSeatUsage } from './platform.mjs'
import { subscriptionEnded, subscriptionExpired } from './subscription.mjs'
import { createIngest } from './ingest.mjs'
import { createWhatsAppBridges } from './whatsapp.mjs'
import { filterListings, paginate, validateSavedSearchCriteria } from '../shared/search.mjs'

const { db, mediaDirectory } = openDatabase()
let platformAdminEmail = null
const managePlatform = createPlatform(db, () => platformAdminEmail)

export function closeDatabase() {
  try { db.close() } catch { /* Closing twice is harmless. */ }
}

const legacyWorkspaceId = process.env.WORKSPACE_ID || 'istanbul'
ensureDefaultWorkspace(db)
const ingest = createIngest(db, mediaDirectory)
const bridges = createWhatsAppBridges(db, { legacyWorkspaceId, legacyToken: () => process.env.INGEST_TOKEN })

function send(res, status, data) {
  res.statusCode = status
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.setHeader('Cache-Control', 'no-store')
  res.end(JSON.stringify(data))
}

async function readJson(req, limit = 1024 * 1024) {
  const chunks = []
  let size = 0
  for await (const chunk of req) {
    size += chunk.length
    if (size > limit) throw new Error(`İstek boyutu ${Math.round(limit / 1024 / 1024)} MB sınırını aşıyor.`)
    chunks.push(chunk)
  }
  if (!chunks.length) throw new Error('İstek gövdesi gerekli.')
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

function sendBinary(res, mimeType, bytes, range) {
  res.statusCode = 200
  res.setHeader('Content-Type', mimeType)
  res.setHeader('Cache-Control', 'private, no-store')
  res.setHeader('X-Content-Type-Options', 'nosniff')
  if (mimeType.startsWith('video/')) {
    res.setHeader('Accept-Ranges', 'bytes')
    if (range) {
      const match = /^bytes=(\d*)-(\d*)$/u.exec(range)
      const start = match?.[1] ? Number(match[1]) : Math.max(0, bytes.length - Number(match?.[2]))
      const end = match?.[1] && match[2] ? Math.min(bytes.length - 1, Number(match[2])) : bytes.length - 1
      if (!match || !Number.isSafeInteger(start) || start > end) {
        res.statusCode = 416
        res.setHeader('Content-Range', `bytes */${bytes.length}`)
        return res.end()
      }
      res.statusCode = 206
      res.setHeader('Content-Range', `bytes ${start}-${end}/${bytes.length}`)
      bytes = bytes.subarray(start, end + 1)
    }
  }
  res.setHeader('Content-Length', bytes.length)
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

const LISTING_STATUSES = ['active', 'reserved', 'sold', 'rented', 'withdrawn', 'archived']

const STATUS_LABELS = { active: 'Aktif', reserved: 'Rezerve', sold: 'Satıldı', rented: 'Kiralandı', withdrawn: 'Çekildi', archived: 'Arşivde' }

function nowLabel() {
  return new Date().toLocaleString('tr-TR', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })
}

// Durum ve fiyat değişiklikleri paylaşım geçmişine aynı olay biçimiyle düşer;
// böylece ilanın zaman çizelgesi tek yerden okunur.
function statusEvent(listing, status) {
  return {
    date: nowLabel(),
    label: `Durum değişti · ${STATUS_LABELS[status]}`,
    value: STATUS_LABELS[status],
    group: listing.groups?.[0] ?? 'Portföy',
    person: listing.poster ?? 'Danışman',
    kind: 'status',
    status,
  }
}

function priceEvent(session, listing, previousPrice) {
  return {
    date: nowLabel(),
    label: 'Fiyat güncellendi',
    value: new Intl.NumberFormat('tr-TR', { style: 'currency', currency: 'TRY', maximumFractionDigits: 0 }).format(Number(listing.price)),
    group: listing.groups?.[0] ?? 'Portföy',
    person: session?.user?.display_name ?? 'Danışman',
    price: Number(listing.price),
    previousPrice: Number(previousPrice),
    kind: 'price',
    listingSnapshot: snapshotListing(listing),
  }
}

// Düzenlemede izin verilen alanlar; kimlik ve geçmiş sunucuda korunur.
const EDITABLE_LISTING_FIELDS = ['title', 'description', 'price', 'rooms', 'area', 'netArea', 'floor', 'features', 'deed', 'loan', 'assessed', 'property', 'poster']

function applyListingEdit(existing, patch) {
  const next = { ...existing }
  for (const field of EDITABLE_LISTING_FIELDS) {
    if (!(field in patch)) continue
    if (field === 'price' || field === 'area' || field === 'netArea') {
      const value = Number(patch[field])
      if (!Number.isFinite(value) || value <= 0) throw new Error(`${field} geçerli bir sayı olmalı.`)
      next[field] = value
      if (field === 'price' && value !== existing.price) next.priceSourceTime = Math.floor(Date.now() / 1000)
    } else if (field === 'features') {
      if (!Array.isArray(patch.features)) throw new Error('Özellikler liste olmalı.')
      next.features = patch.features.filter((item) => typeof item === 'string' && item.trim()).map((item) => item.trim()).slice(0, 30)
    } else if (field === 'property') {
      // Emlak türü ilan kimliğinin parçası; değişirse kayıt başka bir ilan olur.
      throw new Error('Emlak türü değiştirilemez; yeni ilan olarak ekleyin.')
    } else {
      const value = typeof patch[field] === 'string' ? patch[field].trim() : ''
      if (field === 'title' && !value) throw new Error('İlan başlığı boş olamaz.')
      next[field] = value.slice(0, field === 'description' ? 4000 : 400) || undefined
    }
  }
  return next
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
const listMemberships = db.prepare(`SELECT w.id, w.display_name, w.region, w.groups_json, w.subscription_end_date AS subscriptionEndDate, m.role FROM memberships m
  JOIN workspaces w ON w.id = m.workspace_id WHERE m.user_id = ? ORDER BY w.id`)
const findMembership = db.prepare(`SELECT m.role, w.subscription_end_date AS subscriptionEndDate FROM memberships m
  JOIN workspaces w ON w.id = m.workspace_id WHERE m.workspace_id = ? AND m.user_id = ?`)
const findWorkspaceSubscription = db.prepare('SELECT subscription_end_date AS subscriptionEndDate FROM workspaces WHERE id = ?')
const findSession = db.prepare('SELECT user_id FROM sessions WHERE token_hash = ? AND expires_at > ?')
const replaceSession = db.prepare(`
  INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)
  ON CONFLICT(user_id) DO UPDATE SET
    token_hash = excluded.token_hash,
    expires_at = excluded.expires_at,
    created_at = excluded.created_at
`)
const deleteSession = db.prepare('DELETE FROM sessions WHERE token_hash = ?')
const listListings = db.prepare("SELECT payload, status FROM listings WHERE workspace_id = ? AND deleted_at IS NULL ORDER BY updated_at DESC, id DESC")
// Eşleştirme ofisteki tüm canlı ilanlara bakar; demo tohumu ile kullanıcı
// kaydı arasında ayrım yapmaz.
const findCustomListings = db.prepare('SELECT id, payload FROM listings WHERE workspace_id = ? AND deleted_at IS NULL')
const findListing = db.prepare('SELECT payload, status FROM listings WHERE workspace_id = ? AND id = ? AND deleted_at IS NULL')
const listShares = db.prepare('SELECT listing_id, payload FROM listing_shares WHERE workspace_id = ? ORDER BY id DESC')
const upsertListing = db.prepare(`INSERT INTO listings (workspace_id, id, payload, is_custom, updated_at)
  VALUES (?, ?, ?, ?, datetime('now'))
  ON CONFLICT(workspace_id, id) DO UPDATE SET payload = excluded.payload,
    is_custom = max(listings.is_custom, excluded.is_custom), updated_at = datetime('now')`)
const setListingStatus = db.prepare('UPDATE listings SET status = ?, updated_at = datetime(\'now\') WHERE workspace_id = ? AND id = ? AND deleted_at IS NULL')
const softDeleteListing = db.prepare('UPDATE listings SET deleted_at = ? WHERE workspace_id = ? AND id = ? AND deleted_at IS NULL')
const moveListingMedia = db.prepare('UPDATE listing_media SET listing_id = ? WHERE workspace_id = ? AND listing_id = ?')
const insertShare = db.prepare('INSERT INTO listing_shares (workspace_id, listing_id, payload) VALUES (?, ?, ?)')
const listMedia = db.prepare('SELECT id, listing_id AS listingId, original_name AS name, mime_type AS mimeType FROM listing_media WHERE workspace_id = ? ORDER BY created_at, id')
const listSavedListingIds = db.prepare('SELECT listing_id AS listingId FROM saved_listings WHERE workspace_id = ? AND user_id = ? ORDER BY created_at, listing_id')
const upsertSavedListing = db.prepare('INSERT OR IGNORE INTO saved_listings (workspace_id, user_id, listing_id) VALUES (?, ?, ?)')
const deleteSavedListing = db.prepare('DELETE FROM saved_listings WHERE workspace_id = ? AND user_id = ? AND listing_id = ?')
const listSavedSearches = db.prepare(`SELECT s.id, s.name, s.criteria_json AS criteriaJson, s.created_at AS createdAt, u.display_name AS authorName
  FROM saved_searches s JOIN users u ON u.id = s.user_id WHERE s.workspace_id = ? ORDER BY s.created_at, s.id`)
const findSavedSearch = db.prepare('SELECT id, user_id AS userId FROM saved_searches WHERE workspace_id = ? AND id = ?')
const insertSavedSearch = db.prepare('INSERT INTO saved_searches (id, workspace_id, user_id, name, criteria_json) VALUES (?, ?, ?, ?, ?)')
const deleteSavedSearch = db.prepare('DELETE FROM saved_searches WHERE workspace_id = ? AND id = ?')
const findMedia = db.prepare('SELECT storage_name AS storageName, mime_type AS mimeType FROM listing_media WHERE workspace_id = ? AND id = ?')
const getInvitation = db.prepare(`SELECT i.id, i.workspace_id, i.email, i.role, i.expires_at, i.accepted_at, w.display_name, w.subscription_end_date AS subscriptionEndDate
  FROM invitations i JOIN workspaces w ON w.id = i.workspace_id WHERE i.token_hash = ?`)

function getCookie(req, name) {
  const cookie = req.headers.cookie ?? ''
  const entry = cookie.split(';').map((part) => part.trim()).find((part) => part.startsWith(`${name}=`))
  return entry ? decodeURIComponent(entry.slice(name.length + 1)) : ''
}

function tokenHash(token) {
  return createHash('sha256').update(token).digest('hex')
}

function sessionFor(req) {
  const token = getCookie(req, 'burkut_session')
  if (!token) return null
  const session = findSession.get(tokenHash(token), Date.now())
  if (!session) return null
  const user = findUserById.get(session.user_id)
  if (!user || (cookieSecure && user.email === 'demo@burkut.test')) return null
  return { user, memberships: listMemberships.all(user.id) }
}

function setSessionCookie(res, token, maxAge, secure) {
  const value = token ? `burkut_session=${encodeURIComponent(token)}; HttpOnly; Path=/; SameSite=Lax; Max-Age=${maxAge}${secure ? '; Secure' : ''}` : `burkut_session=; HttpOnly; Path=/; SameSite=Lax; Max-Age=0${secure ? '; Secure' : ''}`
  res.setHeader('Set-Cookie', value)
}

function issueSession(res, userId) {
  const token = randomBytes(32).toString('base64url')
  const maxAge = 7 * 24 * 60 * 60
  replaceSession.run(tokenHash(token), userId, Date.now() + maxAge * 1000)
  setSessionCookie(res, token, maxAge, cookieSecure)
}

function isSameOrigin(req) {
  const origin = req.headers.origin
  if (!origin) return true
  try { return new URL(origin).host === req.headers.host } catch { return false }
}

function userPayload(session) {
  if (!session) return { user: null }
  return {
    user: { id: session.user.id, email: session.user.email, name: session.user.display_name, platformAdmin: session.user.email === platformAdminEmail },
    workspaces: session.memberships.map(({ groups_json, ...workspace }) => {
      const expired = subscriptionExpired(workspace.subscriptionEndDate)
      return { ...workspace, subscriptionExpired: expired, groups: expired ? [] : JSON.parse(groups_json) }
    }),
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
  addMembership.run('istanbul', user.id, 'owner')
}

export function createApiHandler() {
  seedDemoAccount()
  platformAdminEmail = configurePlatformAdmin(db)
  return async function handleApi(req, res, next) {
        try {
          const url = new URL(req.url ?? '/', 'http://localhost')
          const path = url.pathname

          if (req.method === 'GET' && path === '/session') return send(res, 200, userPayload(sessionFor(req)))

          if (path.startsWith('/platform/') || (path === '/workspaces' && req.method === 'POST')) {
            const session = sessionFor(req)
            if (!session) return send(res, 401, { error: 'Önce giriş yapın.' })
            if (session.user.email !== platformAdminEmail) return send(res, 403, { error: 'Platform yönetimine erişim yetkiniz yok.' })
            if (req.method !== 'GET' && !isSameOrigin(req)) return send(res, 403, { error: 'İstek kaynağı doğrulanamadı.' })
            const body = ['POST', 'PATCH'].includes(req.method) ? await readJson(req) : undefined
            const result = managePlatform(req.method, path === '/workspaces' ? '/platform/companies' : path, body)
            return send(res, result.status, result.data)
          }

          if (req.method === 'GET' && path.startsWith('/invitations/')) {
            const token = path.slice('/invitations/'.length)
            if (!/^[A-Za-z0-9_-]{30,100}$/u.test(token)) return send(res, 404, { error: 'Davet bağlantısı geçersiz.' })
            const invitation = getInvitation.get(tokenHash(token))
            if (!invitation || invitation.accepted_at || invitation.expires_at <= Date.now()) return send(res, 404, { error: 'Davet bağlantısının süresi dolmuş veya daha önce kullanılmış.' })
            if (subscriptionExpired(invitation.subscriptionEndDate)) return send(res, 403, subscriptionEnded)
            return send(res, 200, { email: invitation.email, role: invitation.role, workspace: invitation.display_name, expiresAt: invitation.expires_at })
          }

          if (req.method === 'POST' && path === '/auth/accept-invitation') {
            if (!isSameOrigin(req)) return send(res, 403, { error: 'İstek kaynağı doğrulanamadı.' })
            const body = await readJson(req)
            const session = sessionFor(req)
            const token = typeof body?.token === 'string' ? body.token : ''
            if (!/^[A-Za-z0-9_-]{30,100}$/u.test(token)) return send(res, 404, { error: 'Davet bağlantısı geçersiz.' })
            const result = withWriteLock(db, () => {
              const invitation = getInvitation.get(tokenHash(token))
              const now = Date.now()
              if (!invitation || invitation.accepted_at || invitation.expires_at <= now) return { status: 404, error: 'Davet bağlantısının süresi dolmuş veya daha önce kullanılmış.' }
              if (subscriptionExpired(invitation.subscriptionEndDate)) return { status: 403, ...subscriptionEnded }
              const email = invitation.email.toLowerCase()
              let user = session?.user
              if (user && user.email !== email) return { status: 403, error: `Bu davet ${invitation.email} adresine gönderildi. O hesapla giriş yapın.` }
              if (!user && (email === platformAdminEmail || email === 'demo@burkut.test' || findUserByEmail.get(email))) {
                return { status: 409, error: 'Bu e-posta ile yeni hesap oluşturulamaz. Bir hesabınız varsa giriş yapıp daveti yeniden açın.' }
              }
              const alreadyMember = user && findMembership.get(invitation.workspace_id, user.id)
              if (!alreadyMember && seatsFull(workspaceSeatUsage(db, invitation.workspace_id))) return { status: 409, error: fullWorkspaceMessage }
              if (!user) {
                const name = typeof body.name === 'string' ? body.name.trim() : ''
                const password = typeof body.password === 'string' ? body.password : ''
                if (name.length < 2 || name.length > 80 || password.length < 12 || password.length > 256) return { status: 400, error: 'Geçerli bir ad ve en az 12 karakterli parola girin.' }
                const userId = randomBytes(12).toString('hex')
                db.prepare('INSERT INTO users (id, email, display_name, password_hash) VALUES (?, ?, ?, ?)').run(userId, email, name, hashPassword(password))
                user = findUserById.get(userId)
              }
              db.prepare('INSERT OR IGNORE INTO memberships (workspace_id, user_id, role) VALUES (?, ?, ?)').run(invitation.workspace_id, user.id, invitation.role)
              db.prepare('UPDATE invitations SET accepted_at = ? WHERE id = ?').run(now, invitation.id)
              return { user }
            })
            if (result.error) return send(res, result.status, { error: result.error, code: result.code })
            if (!session) issueSession(res, result.user.id)
            return send(res, 200, userPayload({ user: result.user, memberships: listMemberships.all(result.user.id) }))
          }

          if (req.method === 'POST' && (path === '/auth/login' || path === '/auth/logout')) {
            if (!isSameOrigin(req)) return send(res, 403, { error: 'İstek kaynağı doğrulanamadı.' })
            if (path === '/auth/logout') {
              const token = getCookie(req, 'burkut_session')
              if (token) deleteSession.run(tokenHash(token))
              setSessionCookie(res, '', 0, cookieSecure)
              return send(res, 200, { user: null })
            }

            const peer = req.socket.remoteAddress ?? 'unknown'
            const forwarded = req.headers['x-burkut-client-ip']
            const isLocalProxy = process.env.TRUST_LOCAL_PROXY === '1' && ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(peer)
            const address = isLocalProxy && typeof forwarded === 'string' && isIP(forwarded) ? forwarded : peer
            const attempt = loginAttempts.get(address)
            if (attempt && attempt.count >= 10 && Date.now() - attempt.since < 15 * 60 * 1000) return send(res, 429, { error: 'Çok fazla giriş denemesi. Bir süre sonra yeniden deneyin.' })
            const body = await readJson(req)
            const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : ''
            const password = typeof body.password === 'string' ? body.password : ''
            const user = findUserByEmail.get(email)
            let valid = false
            if (user && !(cookieSecure && email === 'demo@burkut.test') && password.length <= 256) {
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
            issueSession(res, user.id)
            return send(res, 200, userPayload({ user, memberships: listMemberships.all(user.id) }))
          }

          const authorization = req.headers.authorization
          const instance = req.headers['x-burkut-bridge-id']
          if (req.method === 'POST' && (path === '/whatsapp/status' || path === '/whatsapp/check')) {
            const workspaceId = url.searchParams.get('workspaceId') ?? legacyWorkspaceId
            const auth = bridges.authenticate(workspaceId, authorization)
            if (!auth) return send(res, 401, { error: 'Firma bağlantı anahtarı geçersiz.' })
            const workspace = findWorkspaceSubscription.get(workspaceId)
            if (!workspace) return send(res, 404, { error: 'Çalışma alanı bulunamadı.' })
            if (subscriptionExpired(workspace.subscriptionEndDate)) return send(res, 403, subscriptionEnded)
            if (path === '/whatsapp/check') return send(res, 200, { ok: true })
            const result = bridges.report(workspaceId, authorization, instance, await readJson(req, 256 * 1024))
            return send(res, result.status, result.data)
          }

          const bridgeAction = /^\/whatsapp\/(status|rescan|disconnect|key)$/u.exec(path)?.[1]
          if (bridgeAction) {
            const current = sessionFor(req)
            if (!current) return send(res, 401, { error: 'Devam etmek için giriş yapın.' })
            const workspaceId = url.searchParams.get('workspaceId')
            const membership = workspaceId && findMembership.get(workspaceId, current.user.id)
            if (!membership) return send(res, 403, { error: 'Bu çalışma alanına erişim izniniz yok.' })
            if (subscriptionExpired(membership.subscriptionEndDate)) return send(res, 403, subscriptionEnded)
            const canManage = ['owner', 'admin'].includes(membership.role)
            if (bridgeAction === 'status' && req.method === 'GET') return send(res, 200, bridges.view(workspaceId, canManage))
            if (!canManage || !isSameOrigin(req)) return send(res, 403, { error: 'WhatsApp bağlantısını firma yöneticisi yönetebilir.' })
            if (bridgeAction === 'key' && ['POST', 'DELETE'].includes(req.method)) {
              const result = bridges.changeKey(workspaceId, req.method === 'POST')
              return send(res, result.token ? 201 : 200, result)
            }
            if (req.method === 'POST' && ['rescan', 'disconnect'].includes(bridgeAction)) {
              const result = bridges.command(workspaceId, bridgeAction === 'disconnect' ? 'logout' : 'rescan')
              return send(res, result.status, result.data)
            }
            return send(res, 405, { error: 'Bu yöntem desteklenmiyor.' })
          }

          const ingestPath = path.match(/^\/ingest\/([a-z0-9-]+)\/?$/u)
          if (ingestPath && req.method === 'POST') {
            const [, workspaceId] = ingestPath
            let auth = bridges.authenticate(workspaceId, authorization)
            if (!auth) return send(res, 401, { error: 'Firma bağlantı anahtarı geçersiz.' })
            const workspace = findWorkspaceSubscription.get(workspaceId)
            if (!workspace) return send(res, 404, { error: 'Çalışma alanı bulunamadı.' })
            if (subscriptionExpired(workspace.subscriptionEndDate)) return send(res, 403, subscriptionEnded)
            if (!bridges.canIngest(auth, instance)) return send(res, 403, { error: 'Bu köprü firmanın aktif bağlantısı değil.' })
            const body = await readJson(req, 60 * 1024 * 1024)
            auth = bridges.authenticate(workspaceId, authorization)
            if (!auth) return send(res, 401, { error: 'Firma bağlantı anahtarı geçersiz.' })
            if (!bridges.canIngest(auth, instance)) return send(res, 403, { error: 'Bu köprü firmanın aktif bağlantısı değil.' })
            const currentWorkspace = findWorkspaceSubscription.get(workspaceId)
            if (!currentWorkspace || subscriptionExpired(currentWorkspace.subscriptionEndDate)) return send(res, 403, subscriptionEnded)
            const result = ingest(workspaceId, body)
            bridges.recordIngest(workspaceId, result)
            return send(res, 200, result)
          }

          const match = path.match(/^\/workspaces\/([a-z0-9-]+)(?:\/(listings|shares|members|invitations|groups|media|saved|searches)(?:\/([A-Za-z0-9_-]+))?)?\/?$/u)
          if (!match) return next()
          const [, workspaceId, resource, mediaId] = match
          const session = sessionFor(req)
          if (!session) return send(res, 401, { error: 'Devam etmek için giriş yapın.' })
          const membership = findMembership.get(workspaceId, session.user.id)
          if (!membership) return send(res, 403, { error: 'Bu çalışma alanına erişim izniniz yok.' })
          if (subscriptionExpired(membership.subscriptionEndDate)) return send(res, 403, subscriptionEnded)
          const canEdit = ['owner', 'admin', 'member'].includes(membership.role)

          // Tek ilan: GET / PUT (alan düzenleme) / PATCH (durum) / DELETE (arşivle)
          const listingPath = path.match(/^\/workspaces\/([a-z0-9-]+)\/listings\/([A-Za-z0-9_-]{1,80})\/?$/u)
          if (listingPath && listingPath[1] === workspaceId) {
            const listingId = listingPath[2]
            const row = findListing.get(workspaceId, listingId)
            if (!row) return send(res, 404, { error: 'İlan bulunamadı.' })
            if (req.method === 'GET') {
              const listing = JSON.parse(row.payload)
              listing.status = row.status
              return send(res, 200, { listing })
            }
            if (!isSameOrigin(req)) return send(res, 403, { error: 'İstek kaynağı doğrulanamadı.' })
            if (!canEdit) return send(res, 403, { error: 'Bu işlem için yetkiniz yok.' })
            const current = JSON.parse(row.payload)
            if (req.method === 'PUT') {
              const body = await readJson(req)
              let updated
              try { updated = applyListingEdit(current, body.patch ?? {}) }
              catch (error) { return send(res, 400, { error: error instanceof Error ? error.message : 'Geçersiz ilan alanı.' }) }
              const newStatus = body.status ?? row.status
              if (!LISTING_STATUSES.includes(newStatus)) return send(res, 400, { error: 'Geçersiz ilan durumu.' })
              db.exec('BEGIN IMMEDIATE')
              try {
                upsertListing.run(workspaceId, listingId, JSON.stringify(updated), 1)
                if (newStatus !== row.status) {
                  setListingStatus.run(newStatus, workspaceId, listingId)
                  insertShare.run(workspaceId, listingId, JSON.stringify(statusEvent(current, newStatus)))
                }
                if (Number(current.price) !== Number(updated.price)) {
                  insertShare.run(workspaceId, listingId, JSON.stringify(priceEvent(session, updated, current.price)))
                }
                db.exec('COMMIT')
              } catch (error) { db.exec('ROLLBACK'); throw error }
              return send(res, 200, { listing: { ...updated, status: newStatus } })
            }
            if (req.method === 'PATCH') {
              const body = await readJson(req)
              const status = body.status
              if (!LISTING_STATUSES.includes(status)) return send(res, 400, { error: 'Geçersiz ilan durumu.' })
              db.exec('BEGIN IMMEDIATE')
              try {
                setListingStatus.run(status, workspaceId, listingId)
                if (status !== row.status) insertShare.run(workspaceId, listingId, JSON.stringify(statusEvent(current, status)))
                db.exec('COMMIT')
              } catch (error) { db.exec('ROLLBACK'); throw error }
              return send(res, 200, { listing: { ...current, status } })
            }
            if (req.method === 'DELETE') {
              softDeleteListing.run(Date.now(), workspaceId, listingId)
              return send(res, 200, { ok: true })
            }
            return send(res, 405, { error: 'Bu yöntem desteklenmiyor.' })
          }

          // Medyayı başka bir ilana taşıma: POST /media/:id/move
          const mediaMovePath = path.match(/^\/workspaces\/([a-z0-9-]+)\/media\/([A-Za-z0-9_-]{1,80})\/move\/?$/u)
          if (mediaMovePath && mediaMovePath[1] === workspaceId && req.method === 'POST') {
            if (!isSameOrigin(req)) return send(res, 403, { error: 'İstek kaynağı doğrulanamadı.' })
            if (!canEdit) return send(res, 403, { error: 'Bu işlem için yetkiniz yok.' })
            const body = await readJson(req)
            const targetId = typeof body.listingId === 'string' ? body.listingId : ''
            if (!findMedia.get(workspaceId, mediaMovePath[2])) return send(res, 404, { error: 'Medya bulunamadı.' })
            if (!targetId || !findListing.get(workspaceId, targetId)) return send(res, 404, { error: 'Hedef ilan bulunamadı.' })
            moveListingMedia.run(targetId, workspaceId, mediaMovePath[2])
            return send(res, 200, { ok: true })
          }

          if (resource === 'media' && req.method === 'GET' && mediaId) {
            const media = findMedia.get(workspaceId, mediaId)
            if (!media) return send(res, 404, { error: 'Medya bulunamadı.' })
            let bytes
            try { bytes = readFileSync(resolve(mediaDirectory, workspaceId, media.storageName)) }
            catch { return send(res, 404, { error: 'Medya dosyası bulunamadı.' }) }
            return sendBinary(res, media.mimeType, bytes, req.headers.range)
          }

          if (resource === 'media' && req.method === 'POST' && !mediaId) {
            if (!isSameOrigin(req)) return send(res, 403, { error: 'İstek kaynağı doğrulanamadı.' })
            const listingId = url.searchParams.get('listingId') ?? ''
            if (!listingId || listingId.length > 80 || !findListing.get(workspaceId, listingId)) return send(res, 404, { error: 'Medya eklenecek ilan bulunamadı.' })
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
            // Arama, filtre ve sayfalama sunucuda yapılır; istemci yalnızca
            // ihtiyaç duyduğu sayfayı alır.
            const rows = listListings.all(workspaceId)
            const parsed = rows.map((row) => ({ ...JSON.parse(row.payload), status: row.status }))
            const statusParam = url.searchParams.get('status')
            const statuses = statusParam ? statusParam.split(',').filter((value) => LISTING_STATUSES.includes(value)) : undefined
            const numberParam = (name) => {
              const value = url.searchParams.get(name)
              if (!value) return null
              const parsed = Number(value)
              return Number.isFinite(parsed) ? parsed : null
            }
            const sortParam = url.searchParams.get('sort')
            const filtered = filterListings(parsed, {
              q: url.searchParams.get('q') ?? '',
              type: url.searchParams.get('type') ?? undefined,
              property: url.searchParams.get('property') ?? undefined,
              district: url.searchParams.get('district') ?? undefined,
              neighborhood: url.searchParams.get('neighborhood') ?? undefined,
              rooms: url.searchParams.get('rooms') ?? undefined,
              floor: url.searchParams.get('floor') ?? undefined,
              deed: url.searchParams.get('deed') ?? undefined,
              minPrice: numberParam('minPrice'),
              maxPrice: numberParam('maxPrice'),
              minArea: numberParam('minArea'),
              maxArea: numberParam('maxArea'),
              loanOnly: url.searchParams.get('loanOnly') === '1',
              group: url.searchParams.get('group') ?? undefined,
              statuses,
              sort: sortParam === 'price-asc' || sortParam === 'price-desc' ? sortParam : 'newest',
            })
            const cursorParam = Number(url.searchParams.get('cursor') ?? '0')
            const limitParam = Number(url.searchParams.get('limit') ?? '0')
            const paged = limitParam > 0
              ? paginate(filtered, Number.isFinite(cursorParam) ? cursorParam : 0, Math.min(limitParam, 200))
              : { items: filtered, total: filtered.length, nextCursor: null }
            const listings = paged.items
            const listingIds = new Set(listings.map((item) => item.id))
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
              if (!listingIds.has(row.listing_id)) continue
              const key = `${workspaceId}:${row.listing_id}`
              const event = JSON.parse(row.payload)
              if (event.listingSnapshot) event.listingSnapshot.media = mediaByListing.get(row.listing_id) ?? []
              ;(events[key] ??= []).push(event)
            }
            // Sınırsız istek (filtresiz) tüm portföyü verir; ekranlar arası
            // paylaşılan yardımcı veriler (grup sayıları, eşleştirme) için de kullanılır.
            return send(res, 200, { listings, events, groups: JSON.parse(db.prepare('SELECT groups_json FROM workspaces WHERE id = ?').get(workspaceId).groups_json), total: paged.total, nextCursor: paged.nextCursor })
          }

          if (req.method === 'GET' && resource === 'members') {
            return send(res, 200, { members: workspaceMembers(db, workspaceId), ...workspaceSeatUsage(db, workspaceId) })
          }

          // Kaydedilen ilanlar: her kullanıcının kendi seçimi (cihazdan bağımsız).
          if (resource === 'saved') {
            if (req.method === 'GET') {
              const ids = listSavedListingIds.all(workspaceId, session.user.id).map((row) => row.listingId)
              return send(res, 200, { savedIds: ids })
            }
            if (!isSameOrigin(req)) return send(res, 403, { error: 'İstek kaynağı doğrulanamadı.' })
            if (!canEdit) return send(res, 403, { error: 'Bu işlem için yetkiniz yok.' })
            if (req.method === 'POST') {
              const body = await readJson(req)
              const listingId = typeof body.listingId === 'string' ? body.listingId : ''
              if (!listingId || listingId.length > 80 || !findListing.get(workspaceId, listingId)) return send(res, 404, { error: 'İlan bulunamadı.' })
              upsertSavedListing.run(workspaceId, session.user.id, listingId)
              return send(res, 201, { ok: true })
            }
            if (req.method === 'DELETE') {
              const listingId = url.searchParams.get('listingId') ?? ''
              if (!listingId) return send(res, 400, { error: 'İlan kimliği gerekli.' })
              deleteSavedListing.run(workspaceId, session.user.id, listingId)
              return send(res, 200, { ok: true })
            }
            return send(res, 405, { error: 'Bu yöntem desteklenmiyor.' })
          }

          // Kayıtlı aramalar: ofisteki herkes okur; yazan siler,
          // sahip/yönetici başkasınınkini de silebilir.
          if (resource === 'searches') {
            if (req.method === 'GET') {
              const rows = listSavedSearches.all(workspaceId)
              const searches = rows.map((row) => ({ id: row.id, name: row.name, authorName: row.authorName, createdAt: row.createdAt, ...JSON.parse(row.criteriaJson) }))
              return send(res, 200, { searches })
            }
            if (!isSameOrigin(req)) return send(res, 403, { error: 'İstek kaynağı doğrulanamadı.' })
            if (!canEdit) return send(res, 403, { error: 'Bu işlem için yetkiniz yok.' })
            if (req.method === 'POST') {
              const body = await readJson(req)
              const validated = validateSavedSearchCriteria(body.search ?? body)
              if (!validated.ok) return send(res, 400, { error: validated.error })
              const existing = db.prepare('SELECT COUNT(*) AS count FROM saved_searches WHERE workspace_id = ?').get(workspaceId).count
              if (existing >= 50) return send(res, 409, { error: 'Bu çalışma alanında en fazla 50 arama kaydedilebilir.' })
              const id = `search-${randomBytes(9).toString('hex')}`
              const { name, ...criteria } = validated.value
              insertSavedSearch.run(id, workspaceId, session.user.id, name, JSON.stringify(criteria))
              return send(res, 201, { search: { id, name, ...criteria } })
            }
            if (req.method === 'DELETE') {
              const searchId = (typeof mediaId === 'string' ? mediaId : '') || url.searchParams.get('id') || ''
              if (!searchId || searchId.length > 80) return send(res, 400, { error: 'Arama kimliği gerekli.' })
              const row = findSavedSearch.get(workspaceId, searchId)
              if (!row) return send(res, 404, { error: 'Kayıtlı arama bulunamadı.' })
              if (row.userId !== session.user.id && !['owner', 'admin'].includes(membership.role)) return send(res, 403, { error: 'Yalnızca yazan ya da yönetici silebilir.' })
              deleteSavedSearch.run(workspaceId, searchId)
              return send(res, 200, { ok: true })
            }
            return send(res, 405, { error: 'Bu yöntem desteklenmiyor.' })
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
              if (seatsFull(workspaceSeatUsage(db, workspaceId))) return send(res, 409, { error: fullWorkspaceMessage })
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
          const status = /\d+ MB/u.test(message) ? 413 : message.includes('JSON') ? 400 : 500
          if (status === 500) console.error('[api]', error)
          return send(res, status, { error: status === 500 ? 'İşlem tamamlanamadı. Lütfen yeniden deneyin.' : message })
        }
  }
}

// Vite gelistirme sunucusuna `/api` orta katmani olarak baglanir.
export function databaseApi() {
  const handleApi = createApiHandler()
  return {
    name: 'burkut-sqlite-api',
    configureServer(server) {
      server.middlewares.use('/api', handleApi)
    },
  }
}
