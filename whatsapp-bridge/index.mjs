import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import makeWASocket, { BufferJSON, Browsers, downloadMediaMessage, extractMessageContent, fetchLatestWaWebVersion, makeCacheableSignalKeyStore, useMultiFileAuthState } from 'baileys'
import pino from 'pino'
import QRCode from 'qrcode'
import { IngestClient, WhatsAppGroupBridge } from './src/bridge.mjs'
import { IngestOutbox } from './src/outbox.mjs'
import { GroupHistory } from './src/history.mjs'
import { parseAllowlist } from './src/mapper.mjs'
import { archiveAuth, closePolicy, WhatsAppSocketClient } from './src/socket-client.mjs'
import { bindBridgeDirectory, readBridgeConfig } from './src/runtime.mjs'

const env = (name, fallback) => process.env[name] ?? fallback
let config
try { config = readBridgeConfig(); bindBridgeDirectory(config) }
catch (error) { console.error(error.message); process.exit(1) }
const { token, workspaceId, directory, authDirectory, qrPage, url } = config
const bridgeId = randomUUID()
const statusUrl = `${url}/api/whatsapp/status?workspaceId=${encodeURIComponent(workspaceId)}`
const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${token}`, 'X-Burkut-Bridge-Id': bridgeId }
const logger = pino({ level: 'silent' })
const state = { status: 'starting', qr: null, account: null, scan: null }
const boundedNumber = (name, fallback, max) => Math.max(1, Math.min(max, Math.trunc(Number(env(name, fallback))) || fallback))
const ingestClient = new IngestClient({ url, token, workspaceId, bridgeId })
const ingest = new IngestOutbox(config.outboxDirectory, (message) => ingestClient.send(message))
mkdirSync(directory, { recursive: true, mode: 0o700 })
const history = new GroupHistory(config.historyFile, {
  codec: BufferJSON, days: boundedNumber('BACKFILL_DAYS', 30, 365),
})
let current = null
let groupBridge = null
let stopping = false
let closing = false
let pushing = false
let ackCommandId = null
let commandRunning = null
let retryTimer = null
let historyTimer = null
let heartbeat = null
let outboxTimer = null
let reportTask = null
let delay = 3000
let resetCount = 0
let qrSequence = 0
let rescanning = false
let rescanAgain = false
let networkFailures = 0
let version
let versionCheckedAt = 0

function clearQR() { rmSync(qrPage, { force: true }) }
function setState(status, qr = null, account = null) {
  Object.assign(state, { status, qr, account })
  if (status !== 'ready') state.scan = null
  if (status !== 'qr') { qrSequence += 1; clearQR() }
  void push()
}
async function report(body) {
  return fetch(statusUrl, { method: 'POST', signal: AbortSignal.timeout(10_000), headers, body: JSON.stringify({ ...body, ackCommandId }) })
}
async function push(initial = false) {
  if (pushing || stopping) return false
  pushing = true
  try {
    reportTask = report(state)
    const response = await reportTask
    if (!response.ok) {
      const details = await response.json().catch(() => ({}))
      if (initial || [401, 403, 409].includes(response.status)) console.error(details.error || `Sunucu bağlantıyı reddetti (${response.status}).`)
      if (!initial && [401, 403, 409].includes(response.status)) void stop(1)
      return false
    }
    networkFailures = 0
    const { command, commandId } = await response.json()
    if (command && commandId && commandId !== ackCommandId && !commandRunning) {
      commandRunning = commandId
      void (async () => {
        try {
          if (command === 'logout') await resetConnection()
          if (command === 'rescan') await rescan()
          ackCommandId = commandId
        } catch (error) { console.error('Bağlantı işlemi tamamlanamadı:', error.message) }
        finally { commandRunning = null; void push() }
      })()
    }
    return true
  } catch {
    if (initial || ++networkFailures === 3) console.error('Uygulama sunucusuna ulaşılamadı. Ağ bağlantısı tekrar denenecek.')
    return false
  } finally { pushing = false }
}
async function stop(code = 0) {
  if (stopping) return
  stopping = true
  clearTimeout(retryTimer); clearTimeout(historyTimer)
  clearInterval(heartbeat); clearInterval(outboxTimer)
  try {
    await current?.destroy()
    await reportTask?.catch(() => {})
    await report({ status: 'offline' })
  } catch { /* Lease expires automatically if the application is unreachable. */ }
  clearQR()
  try { history.close() } catch { /* Already closed after a failed startup. */ }
  process.exit(code)
}
async function reconnect(client, code) {
  if (stopping || closing || current !== client) return
  closing = true
  current = null
  setState('disconnected')
  try {
    await client.destroy()
    const policy = closePolicy(code)
    if (!policy.retry) {
      console.error(code === 440 ? 'Bu WhatsApp oturumu başka bir yerde açıldı. Diğer köprüyü kapatıp tekrar başlatın.' : `WhatsApp bağlantıyı kabul etmedi (${code}).`)
      await stop(1)
      return
    }
    if (policy.reset) {
      if (++resetCount > 1) { console.error('WhatsApp eşleştirmeyi kapattı. Telefonda Bağlı Cihazlar bölümünü kontrol edip tekrar başlatın.'); await stop(1); return }
      await archiveAuth(authDirectory)
      console.log('WhatsApp oturumu kapandı. Yeni QR hazırlanıyor.')
    }
    const wait = policy.delay ?? delay
    delay = Math.min(delay * 2, 60_000)
    console.log(code === 515 ? 'Eşleştirme kaydedildi. WhatsApp bağlantısı açılıyor.' : `WhatsApp bağlantısı yenileniyor (${code || 'ağ'}), ${wait / 1000} sn.`)
    retryTimer = setTimeout(() => { retryTimer = null; void start() }, wait)
  } catch (error) { console.error('Oturum yenilenemedi:', error.message); await stop(1) }
  finally { closing = false }
}
async function resetConnection() {
  if (stopping || closing) throw new Error('Bağlantı yenileniyor, biraz sonra tekrar deneyin.')
  closing = true
  const client = current
  current = null
  clearTimeout(retryTimer); clearTimeout(historyTimer)
  setState('disconnecting')
  try {
    try { await client?.logout() } finally { await client?.destroy() }
    await archiveAuth(authDirectory)
    resetCount = 0
  } finally { closing = false }
  await start()
}
function scheduleHistoryScan() {
  if (stopping || env('BACKFILL', 'true') !== 'true') return
  clearTimeout(historyTimer)
  historyTimer = setTimeout(() => { historyTimer = null; void rescan() }, 2000)
}
async function rescan() {
  if (!current || state.status !== 'ready' || stopping) return
  if (rescanning) { rescanAgain = true; return }
  const client = current
  const bridge = groupBridge
  rescanning = true
  state.scan = { status: 'running', groups: 0, scanned: 0, failed: 0, limited: 0, messages: 0 }
  try {
    const totals = await bridge.backfill((progress) => { if (current === client) state.scan = { status: 'running', ...progress } })
    if (current === client) state.scan = { status: 'complete', ...totals }
    console.log(`Grup taraması: ${totals.scanned}/${totals.groups} grup, ${totals.messages} mesaj. Telefonda paylaşılan ek geçmiş geldikçe tarama güncellenir.`)
  } catch (error) {
    if (current === client) state.scan = { ...state.scan, status: 'failed' }
    console.error('Grup geçmişi okunamadı:', error.message)
  } finally {
    rescanning = false
    void push()
    if (rescanAgain) { rescanAgain = false; scheduleHistoryScan() }
  }
}
async function replay() {
  if (state.status !== 'ready' || stopping) return
  try { await ingest.replay() } catch (error) { console.error('Bekleyen aktarım okunamadı:', error.message) }
}
async function start() {
  if (stopping || current || closing) return
  setState('starting')
  if (Date.now() - versionCheckedAt > 3600_000) {
    const latest = await fetchLatestWaWebVersion({ signal: AbortSignal.timeout(12_000) })
    if (latest.isLatest) { version = latest.version; versionCheckedAt = Date.now() }
  }
  if (stopping) return
  const client = new WhatsAppSocketClient({
    authDirectory, history, logger, contentOf: extractMessageContent, browser: Browsers.windows('Chrome'), version,
    loadAuth: async (path) => {
      const auth = await useMultiFileAuthState(path)
      auth.state.keys = makeCacheableSignalKeyStore(auth.state.keys, logger)
      return auth
    },
    makeSocket: makeWASocket,
    download: (raw, socket) => downloadMediaMessage(raw, 'stream', { options: { timeout: 15_000 } }, { logger, reuploadRequest: socket.updateMediaMessage }),
  })
  current = client
  groupBridge = new WhatsAppGroupBridge({ client, ingest, allowlist: parseAllowlist(env('GROUP_ALLOWLIST', '')),
    backfillLimit: boundedNumber('BACKFILL_LIMIT', 200, 2000), backfillDays: boundedNumber('BACKFILL_DAYS', 30, 365),
  }).attach()
  client.on('qr', async (raw) => {
    const sequence = ++qrSequence
    try {
      const image = await QRCode.toDataURL(raw, { width: 360, margin: 2 })
      if (stopping || current !== client || sequence !== qrSequence || state.status === 'ready') return
      setState('qr', image)
      writeFileSync(qrPage, `<!doctype html><html lang="tr"><meta charset="utf-8"><meta http-equiv="refresh" content="4"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Bürküt GYO · WhatsApp</title><body style="font-family:system-ui;text-align:center;padding:24px;background:#f4f7f5;color:#163e30"><h1>Bürküt GYO</h1><p>WhatsApp → Bağlı Cihazlar → Cihaz Bağla</p><img src="${image}" alt="WhatsApp eşleştirme QR kodu" style="max-width:100%;width:360px"><p>QR kodu süre dolunca yenilenir.</p></body></html>`, { mode: 0o600 })
      console.log('QR hazır. Uygulamada WhatsApp kaynak akışını açıp telefonunuzla okutun.')
    } catch (error) { console.error('QR hazırlanamadı:', error.message) }
  })
  client.on('authenticated', () => { if (current === client) setState('authenticated') })
  client.on('ready', () => {
    if (stopping || current !== client) return
    delay = 3000
    resetCount = 0
    setState('ready', null, { name: client.info?.pushname || '', tail: client.info?.wid?.user?.slice(-4) || '' })
    console.log('WhatsApp bağlandı. Grup ilanları izleniyor.')
    if (env('BACKFILL', 'true') === 'true') scheduleHistoryScan()
    else state.scan = { status: 'disabled' }
    void replay()
  })
  client.on('history', () => scheduleHistoryScan())
  client.on('disconnected', (code, reason) => {
    if (current === client && reason && code !== 515) console.error('Bağlantı açıklaması:', String(reason).slice(0, 180))
    void reconnect(client, code)
  })
  client.on('bridge_error', (error) => {
    if (current !== client || stopping) return
    console.error('WhatsApp işlem hatası:', error.message)
    if (error.fatal) void stop(1)
    else void reconnect(client, 0)
  })
  try { await client.initialize() }
  catch (error) { console.error('WhatsApp bağlantısı açılamadı:', error.message); await reconnect(client, 0) }
}

process.once('SIGINT', () => { void stop() })
process.once('SIGTERM', () => { void stop() })
if (!await push(true)) { history.close(); process.exit(1) }
if (env('BRIDGE_RESET_AUTH', '0') === '1') await archiveAuth(authDirectory)
console.log(`Bürküt GYO köprü 2 · Firma: ${workspaceId} · Tarayıcı gerektirmeyen bağlantı`)
heartbeat = setInterval(() => { void push() }, 3000)
outboxTimer = setInterval(() => { void replay() }, 30_000)
await start()
