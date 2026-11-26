// Separate-process test bridge. Only the WhatsApp socket is simulated. Auth,
// history, mapping, media, durable outbox and HTTP ingestion use production code.
import { EventEmitter } from 'node:events'
import { createHash, randomUUID } from 'node:crypto'
import { readdir, readFile } from 'node:fs/promises'
import { BufferJSON, extractMessageContent, useMultiFileAuthState } from '../../whatsapp-bridge/node_modules/baileys/lib/index.js'
import { readBridgeConfig, bindBridgeDirectory } from '../../whatsapp-bridge/src/runtime.mjs'
import { GroupHistory } from '../../whatsapp-bridge/src/history.mjs'
import { WhatsAppSocketClient, archiveAuth } from '../../whatsapp-bridge/src/socket-client.mjs'
import { IngestClient, WhatsAppGroupBridge } from '../../whatsapp-bridge/src/bridge.mjs'
import { IngestOutbox } from '../../whatsapp-bridge/src/outbox.mjs'

const config = readBridgeConfig()
bindBridgeDirectory(config)
const bridgeId = randomUUID()
const headers = { Authorization: `Bearer ${config.token}`, 'X-Burkut-Bridge-Id': bridgeId, 'Content-Type': 'application/json' }
const statusURL = `${config.url}/api/whatsapp/status?workspaceId=${config.workspaceId}`
const quiet = { info() {}, warn() {}, error() {} }
async function report(body) {
  const response = await fetch(statusURL, { method: 'POST', headers, body: JSON.stringify(body) })
  const data = await response.json()
  if (!response.ok) throw new Error(`Status ${response.status}: ${data.code ?? data.error}`)
  return data
}
await report({ status: 'starting' })
const history = new GroupHistory(config.historyFile, { codec: BufferJSON })
const transport = new IngestClient({ url: config.url, token: config.token, workspaceId: config.workspaceId, bridgeId })
let offline = false
let online = true
let lastResult
const outbox = new IngestOutbox(config.outboxDirectory, async (message) => {
  if (offline) throw new Error('Test: firma sunucu bağlantısı geçici kapalı')
  lastResult = await transport.send(message)
  return lastResult
}, quiet)
const groupId = '120363000000000000@g.us'
const socket = { ev: new EventEmitter(), user: { id: '905550001234:1@s.whatsapp.net', name: config.workspaceId },
  groupFetchAllParticipating: async () => ({ [groupId]: { subject: 'Ortak Emlak Grubu' } }), end() {}, logout: async () => {} }
const client = new WhatsAppSocketClient({
  authDirectory: config.authDirectory, history,
  loadAuth: useMultiFileAuthState, makeSocket: () => socket, contentOf: extractMessageContent,
  download: async function* (raw) { yield Buffer.from(raw.fixtureMedia, 'base64') }, logger: quiet,
})
const bridge = new WhatsAppGroupBridge({ client, ingest: outbox, log: quiet }).attach()
const flush = () => new Promise((resolve) => setImmediate(resolve))
await client.initialize()
socket.ev.emit('creds.update', {})
socket.ev.emit('connection.update', { connection: 'open' })
await flush()
await client.saving
await report({ status: 'ready', account: { name: config.workspaceId, tail: '1234' } })

async function snapshot() {
  const creds = JSON.parse(await readFile(`${config.authDirectory}/creds.json`, 'utf8'), BufferJSON.reviver)
  return {
    pid: process.pid, bridgeId, workspaceId: config.workspaceId, online,
    authDirectory: config.authDirectory, historyFile: config.historyFile, outboxDirectory: config.outboxDirectory,
    authFingerprint: createHash('sha256').update(creds.noiseKey.public).digest('hex'),
    pending: await readdir(config.outboxDirectory).catch(() => []),
    cached: history.list(groupId).length, lastResult,
  }
}
let chain = Promise.resolve()
process.on('message', (request) => {
  chain = chain.then(async () => {
    try {
      let result
      if (request.type === 'deliver') {
        if (!online) throw new Error('Bu test köprüsü kapalı')
        const raw = { key: { remoteJid: groupId, id: request.id, participant: '905550009876@s.whatsapp.net' },
          messageTimestamp: request.timestamp ?? Math.floor(Date.now() / 1000), pushName: request.sender ?? config.workspaceId,
          message: request.media ? { videoMessage: { caption: request.text, mimetype: 'video/mp4' } } : { conversation: request.text },
          fixtureMedia: request.media,
        }
        socket.ev.emit('messages.upsert', { type: 'notify', messages: [raw] })
        await flush()
        await bridge.liveQueue
        result = await snapshot()
      } else if (request.type === 'offline') { offline = request.value; result = await snapshot() }
      else if (request.type === 'replay') { await outbox.replay(); result = await snapshot() }
      else if (request.type === 'snapshot') result = await snapshot()
      else if (request.type === 'poll') {
        const reply = await report({ status: online ? 'ready' : 'offline' })
        if (reply.command === 'logout') {
          await client.destroy()
          await archiveAuth(config.authDirectory)
          online = false
          await report({ status: 'offline', ackCommandId: reply.commandId })
        }
        result = { ...reply, online }
      } else if (request.type === 'stop') {
        await client.destroy()
        await report({ status: 'offline' }).catch(() => {})
        history.close()
        process.send?.({ rpc: request.rpc, result: { stopped: true } }, () => process.exit(0))
        return
      } else throw new Error('Unknown test command')
      process.send?.({ rpc: request.rpc, result })
    } catch (error) { process.send?.({ rpc: request.rpc, error: error.message }) }
  })
})
process.send?.({ ready: true, ...(await snapshot()) })
