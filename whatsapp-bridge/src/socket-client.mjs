import { EventEmitter } from 'node:events'
import { mkdir, rename } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { basename, dirname, join } from 'node:path'
import { MAX_MEDIA_BYTES, ACCEPTED_MEDIA, normalizeMime } from './mapper.mjs'
import { messageSeconds } from './history.mjs'

export function closePolicy(code) {
  if (code === 515) return { retry: true, delay: 1000, reset: false }
  if (code === 401 || code === 500) return { retry: true, delay: 3000, reset: true }
  if ([403, 411, 440].includes(code)) return { retry: false, reset: false }
  return { retry: true, reset: false }
}

export async function archiveAuth(directory) {
  try {
    await rename(directory, join(dirname(directory), `${basename(directory)}-previous-${randomUUID()}`))
    return true
  } catch (error) { if (error.code === 'ENOENT') return false; throw error }
}

export function normalizeMessage(raw, { contentOf, download, chat, ownUser }) {
  if (!raw?.key?.remoteJid?.endsWith('@g.us') || !raw.key.id || !raw.message) return null
  const content = contentOf(raw.message) ?? {}
  const media = content.imageMessage ?? content.videoMessage ?? content.documentMessage
  const type = content.imageMessage ? 'image' : content.videoMessage ? 'video' : content.documentMessage ? 'document' : 'chat'
  const location = content.locationMessage ?? content.liveLocationMessage
  const locationText = location && Number.isFinite(location.degreesLatitude) && Number.isFinite(location.degreesLongitude)
    ? [location.name, location.address, `Konum: https://maps.google.com/?q=${location.degreesLatitude},${location.degreesLongitude}`].filter(Boolean).join('\n') : ''
  const text = media?.caption ?? content.conversation ?? content.extendedTextMessage?.text ?? locationText
  const author = raw.key.participantAlt ?? raw.key.participant ?? (raw.key.fromMe ? ownUser?.id : undefined) ?? ''
  const mime = normalizeMime(media?.mimetype)
  return {
    id: { _serialized: `wa:${raw.key.remoteJid}:${raw.key.id}` },
    from: raw.key.remoteJid, to: raw.key.remoteJid, fromMe: Boolean(raw.key.fromMe), author,
    body: typeof text === 'string' ? text : '', type, timestamp: messageSeconds(raw),
    hasMedia: Boolean(media && ACCEPTED_MEDIA.has(mime)),
    getChat: async () => chat(raw.key.remoteJid),
    getContact: async () => ({ pushname: raw.pushName || (raw.key.fromMe ? ownUser?.name : '') || author.split('@')[0] || 'Belirtilmemiş' }),
    downloadMedia: async () => {
      if (!media || !ACCEPTED_MEDIA.has(mime) || Number(media.fileLength ?? 0) > MAX_MEDIA_BYTES) return null
      const stream = await download(raw)
      const chunks = []
      let size = 0
      try {
        for await (const chunk of stream) {
          size += chunk.length
          if (size > MAX_MEDIA_BYTES) return null
          chunks.push(chunk)
        }
      } finally { stream.destroy?.() }
      return { mimetype: mime, filename: media.fileName || `whatsapp-${raw.key.id}`, data: Buffer.concat(chunks).toString('base64') }
    },
  }
}

// No browser, page evaluation or process-tree termination is involved here.
export class WhatsAppSocketClient extends EventEmitter {
  constructor({ authDirectory, history, loadAuth, makeSocket, contentOf, download, logger, browser, version }) {
    super()
    Object.assign(this, { authDirectory, history, loadAuth, makeSocket, contentOf, download, logger, browser, version })
    this.closed = false
    this.listeners = []
    this.saving = Promise.resolve()
    this.liveQueue = Promise.resolve()
    this.online = false
    this.requestedGroups = new Set()
  }
  async initialize() {
    await mkdir(this.authDirectory, { recursive: true, mode: 0o700 })
    const { state, saveCreds } = await this.loadAuth(this.authDirectory)
    if (this.closed) return
    const socket = this.socket = this.makeSocket({
      auth: state, logger: this.logger, browser: this.browser,
      ...(this.version ? { version: this.version } : {}),
      syncFullHistory: true, markOnlineOnConnect: false,
      connectTimeoutMs: 45_000, defaultQueryTimeoutMs: 30_000, keepAliveIntervalMs: 20_000,
      shouldSyncHistoryMessage: () => true,
      shouldIgnoreJid: (jid) => jid === 'status@broadcast' || jid.endsWith('@newsletter'),
      getMessage: async (key) => this.history.get(key)?.message,
    })
    const bind = (name, handler) => {
      const listener = (...args) => {
        if (this.closed) return
        Promise.resolve().then(() => { if (!this.closed) return handler(...args) })
          .catch((error) => { if (!this.closed) this.emit('bridge_error', error) })
      }
      this.listeners.push([name, listener])
      socket.ev.on(name, listener)
    }
    bind('creds.update', () => {
      this.saving = this.saving.then(() => saveCreds())
      return this.saving
    })
    bind('connection.update', (update) => {
      if (update.connection === 'close') {
        this.online = false
        this.emit('disconnected', Number(update.lastDisconnect?.error?.output?.statusCode ?? update.lastDisconnect?.error?.statusCode ?? 0), update.lastDisconnect?.error?.message)
        return
      }
      if (update.isNewLogin) this.emit('authenticated')
      if (update.connection === 'open') {
        this.online = true
        this.info = { pushname: socket.user?.name || '', wid: { user: socket.user?.id?.split(':')[0]?.split('@')[0] || '' } }
        this.emit('ready')
      } else if (update.qr && !this.online) this.emit('qr', update.qr)
    })
    bind('messaging-history.set', ({ chats = [], messages = [], isLatest, progress }) => {
      this.history.rememberGroups(chats)
      const accepted = messages.filter((raw) => this.history.remember(raw)).length
      this.emit('history', { messages: accepted, isLatest, progress })
    })
    bind('chats.upsert', (chats) => this.history.rememberGroups(chats))
    bind('groups.upsert', (groups) => this.history.rememberGroups(groups))
    bind('groups.update', (groups) => this.history.rememberGroups(groups))
    bind('messages.upsert', ({ messages = [] }) => {
      for (const raw of messages) {
        if (!this.history.remember(raw)) continue
        if (!this.online) { this.emit('history', { messages: 1 }); continue }
        const message = this.wrap(raw)
        if (message) this.emit('message_create', message)
      }
    })
  }
  wrap(raw) {
    return normalizeMessage(raw, {
      contentOf: this.contentOf, ownUser: this.socket?.user,
      download: (message) => this.download(message, this.socket), chat: (id) => this.getChatById(id),
    })
  }
  async getChats() {
    if (!this.online || this.closed) throw new Error('WhatsApp bağlantısı hazır değil.')
    // The authoritative membership list excludes groups the account has left.
    const groups = await this.socket.groupFetchAllParticipating()
    this.history.rememberGroups(Object.entries(groups).map(([id, metadata]) => ({ ...metadata, id })))
    return Object.keys(groups).map((id) => this.getChatById(id))
  }
  getChatById(id) {
    const metadata = this.history.groups().find((group) => group.id === id)
    return {
      id: { _serialized: id }, name: metadata?.name || id, isGroup: id.endsWith('@g.us'), archived: Boolean(metadata?.archived),
      fetchMessages: async ({ limit = 200 } = {}) => this.history.list(id, limit).map((raw) => this.wrap(raw)).filter(Boolean),
      syncHistory: async () => {
        const oldest = this.history.list(id, 200)[0]
        if (!oldest || !this.online || this.requestedGroups.has(id) || typeof this.socket.fetchMessageHistory !== 'function') return false
        this.requestedGroups.add(id)
        await this.socket.fetchMessageHistory(200, oldest.key, oldest.messageTimestamp)
        return true
      },
    }
  }
  async destroy() {
    if (this.closed) return
    this.closed = true
    this.online = false
    for (const [name, listener] of this.listeners) this.socket?.ev.off(name, listener)
    this.listeners = []
    this.socket?.end(undefined)
    await this.saving
  }
  async logout() { await this.socket?.logout() }
}
