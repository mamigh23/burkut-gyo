import { ATTACH_WINDOW_SECONDS, groupAllowed, isGroupChat, messageText, toIngestMessage, toMedia } from './mapper.mjs'

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const MEDIA_TYPES = new Set(['image', 'video', 'document'])
const MEDIA_BEFORE_TEXT_SECONDS = 90

export class IngestClient {
  constructor({ url, token, workspaceId, bridgeId, fetchImpl = fetch, log = console }) {
    this.endpoint = `${url.replace(/\/$/u, '')}/api/ingest/${encodeURIComponent(workspaceId)}`
    this.token = token
    this.bridgeId = bridgeId
    this.fetch = fetchImpl
    this.log = log
  }

  async send(message) {
    let lastError
    for (let attempt = 1; attempt <= 4; attempt += 1) {
      try {
        const response = await this.fetch(this.endpoint, {
          method: 'POST',
          signal: AbortSignal.timeout(30_000),
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${this.token}`, ...(this.bridgeId ? { 'X-Burkut-Bridge-Id': this.bridgeId } : {}) },
          body: JSON.stringify({ messages: [message] }),
        })
        if (response.ok) {
          const result = (await response.json()).results?.[0]
          if (!result?.outcome) throw new Error('Aktarım sonucu alınamadı.')
          return result
        }
        if (response.status >= 400 && response.status < 500 && ![408, 429].includes(response.status)) {
          throw Object.assign(new Error(`Aktarım reddedildi (${response.status}).`), { fatal: true, status: response.status })
        }
        lastError = new Error(`Ingest ${response.status}`)
      } catch (error) {
        if (error.fatal) throw error
        lastError = error
      }
      if (attempt < 4) await sleep(500 * 2 ** attempt)
    }
    throw lastError
  }
}

export class WhatsAppGroupBridge {
  constructor({ client, ingest, allowlist = [], backfillLimit = 200, backfillDays = 30, log = console }) {
    this.client = client
    this.ingest = ingest
    this.allowlist = allowlist
    this.backfillLimit = backfillLimit
    this.backfillDays = backfillDays
    this.log = log
    this.recentText = new Map()
    this.pendingMedia = new Map()
    this.stats = { sent: 0, failed: 0, mediaDownloaded: 0, mediaUnavailable: 0 }
  }

  attach() {
    this.liveQueue = Promise.resolve()
    this.client.on('message_create', (msg) => {
      this.liveQueue = this.liveQueue.then(() => this.handleLive(msg)).catch((error) => this.log.error?.(error.message))
    })
    return this
  }

  async downloadMedia(msg) {
    const download = async () => {
      if (!msg.hasMedia && typeof msg.reload === 'function') await msg.reload()
      if (!msg.hasMedia) return null
      let media = await msg.downloadMedia()
      if (!media && typeof msg.reload === 'function') {
        await sleep(800)
        await msg.reload()
        media = await msg.downloadMedia()
      }
      return toMedia(media) ?? null
    }
    let timeout
    try {
      const media = await Promise.race([download().catch(() => null), new Promise((resolve) => { timeout = setTimeout(() => resolve(null), 20_000) })])
      this.stats[media ? 'mediaDownloaded' : 'mediaUnavailable'] += 1
      return media
    } catch {
      this.stats.mediaUnavailable += 1
      return null
    } finally {
      clearTimeout(timeout)
    }
  }

  async handle(msg, chat) {
    const groupId = msg.fromMe ? msg.to : msg.from
    const groupName = chat.name || groupId
    if (!groupAllowed(groupName, this.allowlist)) return null
    const body = messageText(msg)
    const mediaMessage = msg.hasMedia || MEDIA_TYPES.has(msg.type)
    const key = `${groupId}:${msg.author ?? ''}`
    const recent = this.recentText.get(key)
    const withinWindow = recent && msg.timestamp >= recent.timestamp && msg.timestamp - recent.timestamp <= ATTACH_WINDOW_SECONDS
    const rememberMedia = () => {
      const pending = (this.pendingMedia.get(key) ?? []).filter((item) => Math.abs(msg.timestamp - item.timestamp) <= MEDIA_BEFORE_TEXT_SECONDS)
      this.pendingMedia.set(key, [...pending.slice(-7), msg])
      if (this.pendingMedia.size > 500) this.pendingMedia.delete(this.pendingMedia.keys().next().value)
    }
    if (body.length < 10 && mediaMessage && !withinWindow) { rememberMedia(); return null }
    const media = mediaMessage ? await this.downloadMedia(msg) : null
    if (!body && !media) return null
    let senderName = msg.author ?? 'WhatsApp'
    try {
      const contact = await msg.getContact()
      senderName = contact.pushname || contact.name || contact.number || senderName
    } catch { /* Kişi bilgisi alınamazsa kimlik numarası kullanılır. */ }

    const message = toIngestMessage({ msg, groupName, senderName, media, recentText: recent })
    try {
      let result = await this.ingest.send(message)
      if (body.length >= 10 && mediaMessage && result?.outcome === 'skipped') {
        if (media && withinWindow) result = await this.ingest.send({ ...message, text: '', attachToId: recent.id })
        else if (!withinWindow) rememberMedia()
        this.stats.sent += 1
        return result
      }
      if (body.length >= 10 && result?.listingId && msg.timestamp >= (this.recentText.get(key)?.timestamp ?? 0)) {
        this.recentText.set(key, { id: message.id, sender: msg.author, group: groupId, timestamp: msg.timestamp })
      }
      if (body.length >= 10 && result?.listingId && this.pendingMedia.has(key)) {
        const pending = this.pendingMedia.get(key)
        this.pendingMedia.delete(key)
        for (const item of pending) {
          if (item.timestamp > msg.timestamp || msg.timestamp - item.timestamp > MEDIA_BEFORE_TEXT_SECONDS) continue
          const file = await this.downloadMedia(item)
          if (!file) continue
          const attachment = toIngestMessage({ msg: item, groupName, senderName, media: file })
          await this.ingest.send({ ...attachment, text: '', attachToId: message.id })
        }
      }
      this.stats.sent += 1
      return result
    } catch (error) {
      if (error.fatal && [401, 403, 409].includes(error.status)) this.client.emit('bridge_error', error)
      this.stats.failed += 1
      this.log.error?.(`Mesaj gönderilemedi (${groupName}): ${error.message}`)
      return null
    }
  }

  async handleLive(msg) {
    try {
      if (!String(msg.fromMe ? msg.to : msg.from).endsWith('@g.us')) return
      const id = msg.fromMe ? msg.to : msg.from
      let chat = this.groupChats?.get(id)
      if (!chat) chat = await msg.getChat()
      const result = await this.handle(msg, chat)
      if (result) this.log.info?.(`[${chat.name}] ${result.outcome}${result.reason ? ` · ${result.reason}` : ''}`)
    } catch (error) {
      this.log.error?.(`Canlı mesaj işleme hatası: ${error.message}`)
    }
  }

  async listGroupChats() {
    const chats = (await this.client.getChats()).filter(isGroupChat)
    this.groupChats = new Map(chats.map((chat) => [chat.id?._serialized, chat]))
    return chats
  }

  async syncGroupHistory(chats) {
    let requested = 0
    for (const chat of chats) {
      if (typeof chat.syncHistory !== 'function') continue
      try {
        if (await chat.syncHistory()) requested += 1
      } catch { /* Başka grupların ve yerelde yüklü mesajların taranmasına devam et. */ }
    }
    return requested
  }

  async backfill(onProgress = () => {}) {
    const since = Date.now() / 1000 - this.backfillDays * 86400
    const chats = (await this.listGroupChats()).filter((chat) => isGroupChat(chat) && groupAllowed(chat.name, this.allowlist))
    const totals = { groups: chats.length, archived: chats.filter((chat) => chat.archived).length, scanned: 0, failed: 0, limited: 0, messages: 0 }
    const diagnostics = new Map()
    onProgress({ ...totals })
    const requested = await this.syncGroupHistory(chats)
    if (requested) {
      this.log.info?.(`Telefon geçmişi ${requested} grup için istendi.`)
      await sleep(15_000)
    }
    for (const chat of chats) {
      let fetched
      try { fetched = await chat.fetchMessages({ limit: this.backfillLimit }) }
      catch {
        try { fetched = await chat.fetchMessages(); totals.limited += 1 }
        catch {
          totals.failed += 1
          this.log.warn?.('Bir grubun mesaj geçmişi okunamadı.')
          onProgress({ ...totals })
          continue
        }
      }
      const messages = fetched.filter((msg) => msg.timestamp >= since).sort((a, b) => a.timestamp - b.timestamp).slice(-this.backfillLimit)
      for (const msg of messages) {
        const result = ['gp2', 'notification_template', 'e2e_notification', 'ciphertext', 'protocol', 'revoked'].includes(msg.type) ? null : await this.handle(msg, chat)
        if (process.env.WHATSAPP_SCAN_DIAGNOSTICS === '1') {
          const text = messageText(msg)
          const kind = String(msg.type ?? 'unknown')
          const key = [kind, text.length >= 10 ? 'text' : 'short', /f[iİı]yat|sat[ıi]l|\d\s*\+\s*\d/iu.test(text) ? 'property-signal' : '-', result?.outcome ?? 'ignored'].join('/')
          diagnostics.set(key, (diagnostics.get(key) ?? 0) + 1)
        }
        totals.messages += 1
      }
      totals.scanned += 1
      onProgress({ ...totals })
      this.log.info?.(`Geçmiş tarandı: ${chat.name}${chat.archived ? ' (arşiv)' : ''} · ${messages.length} mesaj`)
    }
    if (diagnostics.size) this.log.info?.('Mesaj tanılaması:', JSON.stringify({ ...Object.fromEntries(diagnostics), mediaDownloaded: this.stats.mediaDownloaded, mediaUnavailable: this.stats.mediaUnavailable }))
    return totals
  }
}
