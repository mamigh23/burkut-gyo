import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'
import { withWriteLock } from './platform.mjs'

const staleAfter = 90_000
const qrLifetime = 65_000
const legacyInstance = 'legacy'
const matchInstance = /^[a-zA-Z0-9_-]{16,80}$/u
const statNames = ['created', 'matched', 'skipped', 'duplicates', 'attached']
const statuses = ['qr', 'authenticated', 'ready', 'disconnected', 'starting', 'disconnecting', 'offline']
const scanStatuses = ['running', 'complete', 'failed', 'disabled']
const hash = (value) => createHash('sha256').update(value).digest()
const isFresh = (record, now) => Boolean(record?.updated_at && now - record.updated_at <= staleAfter)
const simple = (status, data) => ({ status, data })
const error = (status, message, code) => simple(status, { error: message, code })
const blankStats = () => ({ totals: Object.fromEntries(statNames.map((name) => [name, 0])), skipReasons: {}, lastReceivedAt: 0, lastSkippedReason: null })

function makeSnapshot(body, previous, now) {
  const status = statuses.includes(body?.status) ? body.status : 'starting'
  let qr = status === 'qr' && typeof body.qr === 'string' && body.qr.length < 100_000 && /^data:image\/png;base64,[A-Za-z0-9+/]+=*$/u.test(body.qr) ? body.qr : null
  const qrHash = qr ? hash(qr).toString('hex') : null
  const qrExpiresAt = qrHash ? (previous.qrHash === qrHash ? previous.qrExpiresAt : now + qrLifetime) : 0
  if (qrExpiresAt <= now) qr = null
  const account = ['ready', 'authenticated'].includes(status) && body.account && typeof body.account === 'object'
    ? { name: String(body.account.name ?? '').slice(0, 60), tail: String(body.account.tail ?? '').replace(/\D/gu, '').slice(-4) }
    : null
  const scan = status === 'ready' && scanStatuses.includes(body.scan?.status)
    ? { status: body.scan.status, ...Object.fromEntries(['groups', 'scanned', 'failed', 'limited', 'messages'].map((key) => [key, Math.max(0, Math.min(1_000_000, Math.trunc(Number(body.scan[key]) || 0)))])) }
    : null
  // The fingerprint prevents heartbeats from extending the lifetime of the same QR.
  return { status, qr, qrExpiresAt, qrHash, account, scan }
}

export function createWhatsAppBridges(db, { legacyWorkspaceId, legacyToken }) {
  const find = db.prepare('SELECT * FROM whatsapp_bridges WHERE workspace_id = ?')
  const ensure = db.prepare('INSERT OR IGNORE INTO whatsapp_bridges (workspace_id) VALUES (?)')
  const keyUpdate = db.prepare(`UPDATE whatsapp_bridges SET key_hash = ?, legacy_disabled = 1,
    instance_id = NULL, updated_at = 0, snapshot = '{}', command = NULL, command_id = NULL WHERE workspace_id = ?`)
  const updateStatus = db.prepare('UPDATE whatsapp_bridges SET snapshot = ?, instance_id = ?, updated_at = ?, command = ?, command_id = ? WHERE workspace_id = ?')
  const updateCommand = db.prepare('UPDATE whatsapp_bridges SET command = ?, command_id = ? WHERE workspace_id = ?')
  const updateStats = db.prepare('UPDATE whatsapp_bridges SET stats = ?, revision = revision + ? WHERE workspace_id = ?')
  const expiredQr = db.prepare("UPDATE whatsapp_bridges SET snapshot = json_set(snapshot, '$.qr', NULL, '$.account', NULL) WHERE workspace_id = ? AND updated_at = ?")

  const canUseLegacy = (workspaceId, row) => workspaceId === legacyWorkspaceId && !row?.legacy_disabled && Boolean(legacyToken())
  const access = (workspaceId, row) => row?.key_hash ? 'key' : canUseLegacy(workspaceId, row) ? 'legacy' : 'none'

  function authenticate(workspaceId, authorization) {
    if (typeof authorization !== 'string' || authorization.length > 300 || !/^Bearer \S+$/iu.test(authorization)) return null
    const row = find.get(workspaceId)
    const source = access(workspaceId, row)
    const expected = source === 'key' ? Buffer.from(row.key_hash, 'hex') : source === 'legacy' ? hash(legacyToken()) : null
    return expected && timingSafeEqual(hash(authorization.slice(7)), expected) ? { row, source } : null
  }

  function instanceFor(auth, instance) {
    if (typeof instance === 'string' && matchInstance.test(instance)) return instance
    return instance === undefined && auth.source === 'legacy' ? legacyInstance : null
  }

  return {
    authenticate,
    changeKey(workspaceId, enable) {
      return withWriteLock(db, () => {
        const token = enable ? `bgyo1.${workspaceId}.${randomBytes(32).toString('base64url')}` : null
        ensure.run(workspaceId)
        keyUpdate.run(token ? hash(token).toString('hex') : null, workspaceId)
        return { token, bridgeAccess: token ? 'key' : 'none' }
      })
    },
    view(workspaceId, canManage, now = Date.now()) {
      const row = find.get(workspaceId)
      const live = isFresh(row, now)
      const snapshot = row ? JSON.parse(row.snapshot) : {}
      if (row && !live && (snapshot.qr || snapshot.account)) expiredQr.run(workspaceId, row.updated_at)
      const stats = row ? JSON.parse(row.stats) : {}
      return {
        status: live ? (row.command === 'logout' ? 'disconnecting' : snapshot.status ?? 'offline') : 'offline',
        qr: live && canManage && snapshot.qrExpiresAt > now && row.command !== 'logout' ? snapshot.qr ?? null : null,
        account: live && canManage && row.command !== 'logout' ? snapshot.account ?? null : null,
        scan: live ? snapshot.scan ?? null : null,
        updatedAt: row?.updated_at ?? 0,
        revision: row?.revision ?? 0,
        ...blankStats(), ...stats, canManage,
        bridgeAccess: access(workspaceId, row),
      }
    },
    report(workspaceId, authorization, instanceHeader, body, now = Date.now()) {
      return withWriteLock(db, () => {
        const auth = authenticate(workspaceId, authorization)
        if (!auth) return error(401, 'Firma bağlantı anahtarı geçersiz.')
        const instance = instanceFor(auth, instanceHeader)
        if (!instance) return error(400, 'Köprü sürümünü güncelleyin.')
        const { row } = auth
        const fresh = isFresh(row, now)
        // Allow a modern process to take over an unidentifiable legacy instance.
        if (fresh && row.instance_id !== instance && row.instance_id !== legacyInstance) {
          return error(409, 'Bu firma için başka bir köprü çalışıyor.', 'BRIDGE_IN_USE')
        }
        if (!row && body?.status === 'offline') return simple(200, { ok: true })
        ensure.run(workspaceId)
        const previous = row && row.instance_id === instance ? JSON.parse(row.snapshot) : {}
        const snapshot = makeSnapshot(body, previous, now)
        const release = snapshot.status === 'offline'
        const pending = fresh && row?.instance_id === instance && row.command_id !== body?.ackCommandId && !release ? row.command : null
        const commandId = pending ? row.command_id : null
        // The old bridge only understands a one-shot command string.
        const keep = instance !== legacyInstance
        updateStatus.run(JSON.stringify(snapshot), release ? null : instance, release ? 0 : now, keep ? pending : null, keep ? commandId : null, workspaceId)
        return simple(200, { ok: true, command: pending, commandId })
      })
    },
    canIngest(auth, instanceHeader, now = Date.now()) {
      const instance = instanceFor(auth, instanceHeader)
      if (instance === legacyInstance && (!auth.row?.instance_id || auth.row.instance_id === legacyInstance)) return auth.row?.command !== 'logout'
      return Boolean(instance && auth.row?.instance_id === instance && auth.row.command !== 'logout' && isFresh(auth.row, now))
    },
    command(workspaceId, command, now = Date.now()) {
      return withWriteLock(db, () => {
        const row = find.get(workspaceId)
        if (!isFresh(row, now)) return error(409, 'Köprü servisi çalışmıyor.')
        const snapshot = JSON.parse(row.snapshot)
        if (command === 'rescan' && (snapshot.status !== 'ready' || row.command === 'logout')) return error(409, 'WhatsApp bağlantısı henüz hazır değil.')
        if (row.command === command || (command === 'rescan' && snapshot.scan?.status === 'running')) return simple(202, { ok: true })
        if (command === 'logout' && !['ready', 'authenticated'].includes(snapshot.status)) return error(409, 'WhatsApp bağlantısı henüz hazır değil.')
        updateCommand.run(command, randomBytes(12).toString('hex'), workspaceId)
        return simple(202, { ok: true })
      })
    },
    recordIngest(workspaceId, result) {
      return withWriteLock(db, () => {
        ensure.run(workspaceId)
        const row = find.get(workspaceId)
        const stats = { ...blankStats(), ...JSON.parse(row.stats) }
        stats.lastReceivedAt = Date.now()
        stats.lastSkippedReason = result.results.findLast((item) => item.outcome === 'skipped')?.reason ?? stats.lastSkippedReason
        for (const item of result.results) {
          if (item.outcome !== 'skipped' || !item.reason) continue
          const reason = item.reason.startsWith('Emlak türü kapsam dışı:') ? 'Emlak türü kapsam dışı.' : item.reason
          stats.skipReasons[reason] = (stats.skipReasons[reason] ?? 0) + 1
        }
        for (const name of statNames) stats.totals[name] += result.summary[name]
        const changed = result.summary.created || result.summary.matched || result.summary.attached
        updateStats.run(JSON.stringify(stats), changed ? 1 : 0, workspaceId)
      })
    },
  }
}
