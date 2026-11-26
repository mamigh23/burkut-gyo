import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

// All local and remote destinations are derived from one validated company key.
export function readBridgeConfig(env = process.env) {
  const token = String(env.INGEST_TOKEN ?? '').trim()
  const firm = /^bgyo1\.([a-z0-9-]{1,100})\.[A-Za-z0-9_-]{43}$/u.exec(token)
  const workspaceId = env.WORKSPACE_ID ?? firm?.[1] ?? 'istanbul'
  const sessionId = env.SESSION_ID ?? 'group-monitor-session'
  if (!token || !/^[a-z0-9-]{1,100}$/u.test(workspaceId) || !/^[a-zA-Z0-9_-]{1,100}$/u.test(sessionId)
    || (token.startsWith('bgyo1.') && (!firm || firm[1] !== workspaceId))) {
    throw new Error('Firma bağlantı anahtarı veya firma/oturum kimliği geçersiz.')
  }
  const site = new URL(env.INGEST_URL ?? 'http://127.0.0.1:4173')
  if (site.username || site.password || site.search || site.hash) throw new Error('Uygulama adresinde parola, sorgu veya sayfa eki bulunamaz.')
  if (site.protocol !== 'https:' && !(site.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(site.hostname))) {
    throw new Error('Bağlantı adresi HTTPS olmalı.')
  }
  const url = site.href.replace(/\/+$/u, '')
  const root = resolve(env.BRIDGE_DATA_DIR ?? fileURLToPath(new URL('../../data/whatsapp-live-bridge', import.meta.url)))
  const directory = workspaceId === 'istanbul' ? root : resolve(root, 'firms', workspaceId)
  const ingestEndpoint = `${url}/api/ingest/${encodeURIComponent(workspaceId)}`
  const scope = createHash('sha256').update(`${ingestEndpoint}\0${sessionId}`).digest('hex')
  return Object.freeze({ token, workspaceId, sessionId, url, root, directory, ingestEndpoint,
    authDirectory: resolve(directory, '.socket_auth', sessionId),
    historyFile: resolve(directory, `group-history-${sessionId}.sqlite`),
    outboxDirectory: resolve(directory, '.ingest-outbox', scope), qrPage: resolve(directory, 'qr.html'),
  })
}

// A copied directory or a different deployment must never silently reuse another
// company's auth/history. This binding contains no connection key or phone data.
export function bindBridgeDirectory(config) {
  mkdirSync(config.directory, { recursive: true, mode: 0o700 })
  const path = resolve(config.directory, '.connection-scope.json')
  const expected = { workspaceId: config.workspaceId, application: config.url }
  try { writeFileSync(path, JSON.stringify(expected), { flag: 'wx', mode: 0o600, flush: true }) }
  catch (error) {
    if (error.code !== 'EEXIST') throw error
    const saved = JSON.parse(readFileSync(path, 'utf8'))
    if (saved.workspaceId !== expected.workspaceId || saved.application !== expected.application) {
      throw new Error('Bu veri klasörü başka bir firma veya uygulamaya ait. Ayrı bir BRIDGE_DATA_DIR kullanın.')
    }
  }
}
