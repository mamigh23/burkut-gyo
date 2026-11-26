export const MAX_MEDIA_BYTES = 40 * 1024 * 1024
export const ACCEPTED_MEDIA = new Set(['image/jpeg', 'image/png', 'image/webp', 'video/mp4', 'video/quicktime', 'video/webm'])
export const ATTACH_WINDOW_SECONDS = 15 * 60

export function normalizeMime(value) {
  return String(value ?? '').split(';')[0].trim().toLowerCase()
}

export function messageText(msg) {
  for (const value of [msg.rawData?.caption, msg.body]) {
    if (typeof value === 'string' && value.trim()) return value.trim()
  }
  return ''
}

export function toMedia(downloaded) {
  if (!downloaded || typeof downloaded.data !== 'string') return null
  const reportedType = normalizeMime(downloaded.mimetype)
  const mimeType = reportedType === 'image/jpg' ? 'image/jpeg' : reportedType
  if (!ACCEPTED_MEDIA.has(mimeType)) return null
  if (Math.floor(downloaded.data.length * 0.75) > MAX_MEDIA_BYTES) return null
  return { name: downloaded.filename || 'whatsapp-medya', mimeType, dataBase64: downloaded.data }
}

/**
 * Normalize edilmiş grup mesajını /api/ingest gövdesindeki tek mesaja çevirir.
 * `recentText` aynı gönderenin kısa süre önceki metinli mesajıdır; başlıksız
 * video/fotoğraf bu mesajın ilanına bağlanır.
 */
export function toIngestMessage({ msg, groupName, senderName, media, recentText }) {
  const body = messageText(msg)
  const groupId = msg.fromMe ? msg.to : msg.from
  const date = new Date(msg.timestamp * 1000)
  const message = {
    id: msg.id?._serialized ?? `${groupId}:${msg.timestamp}:${msg.author ?? ''}`,
    group: groupName,
    timestamp: msg.timestamp,
    sender: senderName,
    date: date.toLocaleString('tr-TR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }),
    text: body,
  }
  if (media) message.media = [media]
  if (media && body.length < 10 && recentText
    && recentText.sender === msg.author
    && recentText.group === groupId
    && msg.timestamp - recentText.timestamp >= 0
    && msg.timestamp - recentText.timestamp <= ATTACH_WINDOW_SECONDS) {
    message.attachToId = recentText.id
  }
  return message
}

export function isGroupChat(chat) {
  return Boolean(chat?.isGroup) || String(chat?.id?._serialized ?? '').endsWith('@g.us')
}

export function groupAllowed(groupName, allowlist) {
  if (!allowlist.length) return true
  const folded = String(groupName).toLocaleLowerCase('tr-TR')
  return allowlist.some((item) => folded.includes(item))
}

export function parseAllowlist(value) {
  return String(value ?? '').split(',').map((item) => item.trim().toLocaleLowerCase('tr-TR')).filter(Boolean)
}
