import { createHash, randomBytes } from 'node:crypto'
import { mkdirSync, unlinkSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'

const MEDIA_EXTENSIONS = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'video/mp4': 'mp4', 'video/quicktime': 'mov', 'video/webm': 'webm' }
const MAX_MEDIA_BYTES = 40 * 1024 * 1024
const MAX_MEDIA_PER_LISTING = 8
export const MAX_BATCH = 200

const KNOWN_DISTRICTS = ['Adalar', 'Arnavutköy', 'Ataşehir', 'Avcılar', 'Bağcılar', 'Bahçelievler', 'Bakırköy', 'Başakşehir', 'Bayrampaşa', 'Beşiktaş', 'Beykoz', 'Beylikdüzü', 'Beyoğlu', 'Büyükçekmece', 'Çatalca', 'Çekmeköy', 'Esenler', 'Esenyurt', 'Eyüpsultan', 'Fatih', 'Gaziosmanpaşa', 'Güngören', 'Kadıköy', 'Kağıthane', 'Kartal', 'Küçükçekmece', 'Maltepe', 'Pendik', 'Sancaktepe', 'Sarıyer', 'Silivri', 'Sultanbeyli', 'Sultangazi', 'Şile', 'Şişli', 'Tuzla', 'Ümraniye', 'Üsküdar', 'Zeytinburnu', 'Çankaya', 'Keçiören', 'Yenimahalle', 'Mamak', 'Etimesgut', 'Sincan', 'Altındağ', 'Gölbaşı', 'Pursaklar']

const NEIGHBORHOOD_STOP = new Set(['satilik', 'kiralik', 'kiraya', 'daire', 'villa', 'arsa', 'fiyat', 'acil', 'firsat', 'yeni', 'mahallesi', 'mah', 'merkezi', 'sahibinden', 'bilgi', 'brut', 'net'])

export function fold(value) {
  return String(value ?? '').toLocaleLowerCase('tr-TR').replace(/ı/gu, 'i').normalize('NFD').replace(/[\u0300-\u036f]/gu, '')
}

function parseNumber(value) {
  const normalized = String(value ?? '').trim().replace(/\s/gu, '').replace(/\.(?=\d{3}(?:\D|$))/gu, '').replace(',', '.')
  const number = Number(normalized)
  return normalized && Number.isFinite(number) ? number : null
}

const PRICE_NUMBER = String.raw`\d{1,3}(?:[. \t]\d{3})+(?:,\d+)?|\d+(?:[.,]\d+)?`

function extractPrice(text) {
  const lines = fold(text).split(/\r?\n/u)
  const label = new RegExp(String.raw`\b(?:fiyat(?:i|imiz)?|satis bedeli|kira bedeli|bedel)\b[ \t]*[:\-]?[ \t]*₺?[ \t]*(${PRICE_NUMBER})(?:[ \t]*(milyon|mln)\b)?`, 'u')
  for (const line of lines) {
    const match = line.match(label)
    if (!match || /\b(?:kredi|rayic|emsal|aidat|depozito|kapora)\b/u.test(line.slice(0, match.index))) continue
    const value = parseNumber(match[1])
    if (value > 0) return match[2] ? Math.round(value * 1_000_000) : value
  }
  text = lines.filter((line) => !/\b(?:kredi(?:si)?|rayic|emsal|aidat|depozito|kapora)\b[^\d]*\d/u.test(line)).join('\n')
  const million = text.match(/(\d+(?:[.,]\d+)?)\s*(?:milyon|mln)\b/u)
  const explicit = text.match(new RegExp(String.raw`(${PRICE_NUMBER})[ \t]*(?:tl\b|₺)`, 'iu'))
  const prefixed = text.match(new RegExp(String.raw`(?:₺|\btl)[ \t]*(${PRICE_NUMBER})`, 'iu'))
  const standalone = text.match(/^[\t ]*(?:[💰💵💸] *)?(\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?)[\t ]*$/mu)
  const direct = parseNumber(explicit?.[1] ?? prefixed?.[1] ?? standalone?.[1] ?? '')
  if (million) {
    const value = parseNumber(million[1])
    if (value && value > 0) return Math.round(value * 1_000_000)
  }
  return direct && direct > 0 ? direct : undefined
}

function detectProperty(folded) {
  if (/\bvilla\b|mustakil/u.test(folded)) return 'Villa'
  if (/\barsa\b/u.test(folded)) return 'Arsa'
  if (/isyeri|dukkan|\bofis\b/u.test(folded)) return 'İşyeri'
  if (/daire|apartman|\b\d+\s*\+\s*\d+\b/u.test(folded)) return 'Daire'
  return undefined
}

const FEATURE_RULES = [[/deniz\s+manzara/iu, 'Deniz manzarası'], [/bahce|bahceli/iu, 'Bahçeli'], [/otopark/iu, 'Otopark'], [/guvenlik/iu, 'Güvenlik'], [/esyali/iu, 'Eşyalı'], [/site\s+ic/iu, 'Site içinde'], [/metroya?\s+(?:yakin|\d+\s*dk)/iu, 'Metroya yakın'], [/asansor/iu, 'Asansör'], [/havuz/iu, 'Havuz'], [/teras/iu, 'Teras']]

function initials(name) {
  return name.split(/\s+/u).filter(Boolean).slice(0, 2).map((part) => part[0]?.toLocaleUpperCase('tr-TR') ?? '').join('') || 'WA'
}

/**
 * Ham mesajı ilan alanlarına çevirir. Zorunlu alan eksikse `{ reason }` döner;
 * tahmin uydurulmaz. `locations` ofisteki bilinen ilçe/mahalle çiftleridir.
 */
export function parseListingMessage(text, locations = [], { allowPartial = false } = {}) {
  text = text.normalize('NFKC').replace(/[\u200B-\u200F\u202A-\u202E\u2060\uFEFF]/gu, '')
  const folded = fold(text)
  const type = /\b(?:kiralik|kiraya|kiraliktir|kiralanacaktir)\b/u.test(folded) ? 'Kiralık' : /\b(?:satilik|satisa|satista|satiliktir|satilacaktir)\b/u.test(folded) ? 'Satılık' : undefined
  const property = detectProperty(folded)
  const room = text.match(/\b(\d+)\s*\+\s*(\d+)\b/u)
  const gross = text.match(/(?:br[uü]t)\s*[:\-]?\s*(\d{2,4})/iu)
  const anyArea = text.match(/(\d{2,4})\s*(?:m²|m2|metrekare)/iu)
  const net = text.match(/net\s*[:\-]?\s*(\d{2,4})/iu)
  const labeledArea = text.match(/\b(?:m2|metrekare)[ \t]*[:\-][ \t]*(\d{2,5})\b/iu)
  const area = Number(gross?.[1] ?? labeledArea?.[1] ?? anyArea?.[1])
  const price = extractPrice(text)

  const known = locations.slice().sort((a, b) => (b.district.length + b.neighborhood.length) - (a.district.length + a.neighborhood.length))
  const knownHit = known.find((item) => folded.includes(fold(item.neighborhood)) && folded.includes(fold(item.district)))
    ?? known.find((item) => item.neighborhood.length > 3 && folded.includes(fold(item.neighborhood)))
  let district = knownHit?.district
  let neighborhood = knownHit?.neighborhood
  if (!district) district = KNOWN_DISTRICTS.slice().sort((a, b) => b.length - a.length).find((name) => folded.includes(fold(name)))
  if (!neighborhood) {
    const labeled = text.match(/([\p{L}0-9.\-]+(?:[ \t]+[\p{L}0-9.\-]+){0,3})[ \t]+(?:mahallesi|mah)\b\.?/iu)
    if (labeled) neighborhood = labeled[1].trim().split(/\s+/u).filter((word) => !district || fold(word) !== fold(district)).join(' ') || undefined
  }

  if (!neighborhood && district) {
    const after = text.match(new RegExp(`${district}['’]?\\s*[,/\\-]?\\s*(\\p{Lu}[\\p{L}]{2,})`, 'u'))
    if (after && !NEIGHBORHOOD_STOP.has(fold(after[1]))) neighborhood = after[1]
  }

  const missing = []
  if (!type) missing.push('tür (satılık/kiralık)')
  if (!property) missing.push('emlak türü')
  if (!room) missing.push('oda sayısı')
  if (!Number.isFinite(area) || area <= 0) missing.push('metrekare')
  if (!price) missing.push('fiyat')
  if (!district) missing.push('ilçe')
  if (!neighborhood) missing.push('mahalle')
  if (allowPartial) {
    if (/\b(?:araniyor|ariyorum|arayan|talebim|ihtiyacim)\b/u.test(folded)) return { reason: 'Alıcı veya kiracı talebi.' }
    const strongListing = property && ((price && (room || district || Number.isFinite(area))) || (room && district && Number.isFinite(area)))
    if (type ? !property && !district && !price : !strongListing) return { reason: 'İlanı tanımak için yeterli bilgi yok.' }
  } else if (missing.length) return { reason: `Eksik alan: ${missing.join(', ')}` }

  const floorNumber = folded.match(/\bkat[ \t]*:[ \t]*(\d{1,2})\b/u)?.[1]
  const floor = floorNumber ? `${floorNumber}. kat` : text.match(/(?:\b(\d{1,2})\s*\.\s*kat\b|\bzemin kat\b|\bbahçe katı\b|\bgiriş kat\b)/iu)?.[0]
  const deed = /kat\s+mulkiyet(?:li|\s+tapulu)\b/u.test(folded) ? 'Kat mülkiyetli' : /kat\s+irtifakli\b/u.test(folded) ? 'Kat irtifaklı' : /hisseli\s+tapu/u.test(folded) ? 'Hisseli tapu' : undefined
  const loan = /krediye\s+uygun\s+degil|kredi\s+cikmaz/u.test(folded) ? 'Krediye uygun değil' : /krediye\s+uygun|kredi\s+cikar|bankalarina\s+uygundur/u.test(folded) ? 'Krediye uygun' : undefined
  const firstLine = text.split(/\r?\n/u).map((line) => line.trim()).find((line) => line.length > 4 && !/\b(?:fiyat|tl|m²|m2|satılık|kiralık)\b/iu.test(line))
  const netValue = Number(net?.[1])
  return {
    type: type ?? 'Belirtilmemiş', property: property ?? 'Belirtilmemiş', district: district ?? 'Belirtilmemiş', neighborhood: neighborhood ?? 'Belirtilmemiş', price: price ?? 0, area: Number.isFinite(area) && area > 0 ? area : 0,
    rooms: room ? `${room[1]}+${room[2]}` : 'Belirtilmemiş',
    netArea: Number.isFinite(netValue) && netValue > 0 ? netValue : undefined,
    floor, deed, loan,
    features: FEATURE_RULES.filter(([pattern]) => pattern.test(folded)).map(([, label]) => label),
    title: (firstLine ?? [district, neighborhood, room && `${room[1]}+${room[2]}`, type, property].filter(Boolean).join(' ')).slice(0, 80),
  }
}

const HEADER_PATTERNS = [
  /^\[(\d{1,2}[./]\d{1,2}[./]\d{2,4},?\s+\d{1,2}:\d{2}(?::\d{2})?(?:\s?[AP]M)?)\]\s+(.+)$/iu,
  /^(\d{1,2}[./]\d{1,2}[./]\d{2,4},?\s+\d{1,2}:\d{2}(?::\d{2})?(?:\s?[AP]M)?)\s+-\s+(.+)$/iu,
]

/** WhatsApp .txt dışa aktarımını mesaj listesine ayırır (sınırsız, filtre yok). */
export function splitWhatsAppExport(content) {
  const messages = []
  for (const line of String(content).replace(/^\uFEFF/u, '').split(/\r?\n/u)) {
    const header = HEADER_PATTERNS.map((pattern) => line.match(pattern)).find(Boolean)
    if (header) {
      const separator = header[2].indexOf(': ')
      if (separator > 0) messages.push({ date: header[1], sender: header[2].slice(0, separator).trim(), text: header[2].slice(separator + 2).trim() })
    } else if (messages.length) messages[messages.length - 1].text += `\n${line}`
  }
  return messages.map((message) => ({ ...message, text: message.text.trim() }))
}

function sameIdentity(left, right) {
  const fields = ['type', 'property', 'district', 'neighborhood', 'rooms']
  if (!fields.every((field) => left[field] && left[field] !== 'Belirtilmemiş' && fold(left[field]).replace(/[^a-z0-9]/gu, '') === fold(right[field]).replace(/[^a-z0-9]/gu, ''))) return false
  const a = Number(left.area)
  const b = Number(right.area)
  return a > 0 && b > 0 && Math.abs(a - b) / Math.max(a, b) <= 0.15
}

function nowLabel() {
  return new Date().toLocaleString('tr-TR', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })
}

function hasSignature(mimeType, bytes) {
  if (mimeType === 'image/jpeg') return bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff
  if (mimeType === 'image/png') return bytes.length >= 8 && bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
  if (mimeType === 'image/webp') return bytes.length >= 12 && bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP'
  if (mimeType === 'video/mp4' || mimeType === 'video/quicktime') return bytes.length >= 12 && bytes.toString('ascii', 4, 8) === 'ftyp'
  if (mimeType === 'video/webm') return bytes.length >= 4 && bytes.subarray(0, 4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3]))
  return false
}

export function createIngest(db, mediaDirectory) {
  db.exec(`CREATE TABLE IF NOT EXISTS ingest_messages (
    workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    external_id TEXT NOT NULL,
    outcome TEXT NOT NULL,
    listing_id TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    PRIMARY KEY (workspace_id, external_id)
  )`)
  const seen = db.prepare('SELECT outcome, listing_id AS listingId FROM ingest_messages WHERE workspace_id = ? AND external_id = ?')
  const remember = db.prepare(`INSERT INTO ingest_messages (workspace_id, external_id, outcome, listing_id) VALUES (?, ?, ?, ?)
    ON CONFLICT(workspace_id, external_id) DO UPDATE SET outcome = excluded.outcome, listing_id = excluded.listing_id
    WHERE ingest_messages.outcome = 'skipped'`)
  const liveListings = db.prepare('SELECT id, payload FROM listings WHERE workspace_id = ? AND deleted_at IS NULL')
  const upsert = db.prepare(`INSERT INTO listings (workspace_id, id, payload, is_custom, updated_at) VALUES (?, ?, ?, 1, datetime('now'))
    ON CONFLICT(workspace_id, id) DO UPDATE SET payload = excluded.payload, updated_at = datetime('now')`)
  const insertShare = db.prepare('INSERT INTO listing_shares (workspace_id, listing_id, payload) VALUES (?, ?, ?)')
  const workspaceGroups = db.prepare('SELECT groups_json FROM workspaces WHERE id = ?')
  const setGroups = db.prepare('UPDATE workspaces SET groups_json = ? WHERE id = ?')
  const mediaCount = db.prepare('SELECT COUNT(*) AS count FROM listing_media WHERE workspace_id = ? AND listing_id = ?')
  const mediaExists = db.prepare('SELECT 1 FROM listing_media WHERE id = ?')
  const listingExists = db.prepare('SELECT 1 FROM listings WHERE workspace_id = ? AND id = ? AND deleted_at IS NULL')
  const insertMedia = db.prepare('INSERT INTO listing_media (id, workspace_id, listing_id, storage_name, original_name, mime_type, size_bytes) VALUES (?, ?, ?, ?, ?, ?, ?)')

  function externalIdFor(message) {
    if (typeof message.id === 'string' && message.id.trim()) return message.id.trim().slice(0, 200)
    return createHash('sha256').update([message.group, message.sender, message.date, message.text].join('\u0000')).digest('hex')
  }

  function attachMedia(workspaceId, listingId, media) {
    let added = 0
    let count = mediaCount.get(workspaceId, listingId).count
    for (const item of Array.isArray(media) ? media : []) {
      if (count >= MAX_MEDIA_PER_LISTING) break
      const mimeType = String(item?.mimeType ?? '').toLowerCase()
      if (!MEDIA_EXTENSIONS[mimeType] || typeof item.dataBase64 !== 'string') continue
      const bytes = Buffer.from(item.dataBase64, 'base64')
      if (!bytes.length || bytes.length > MAX_MEDIA_BYTES || !hasSignature(mimeType, bytes)) continue
      const id = createHash('sha256').update(workspaceId).update('\0').update(listingId).update('\0').update(bytes).digest('hex').slice(0, 32)
      if (mediaExists.get(id)) continue
      const directory = resolve(mediaDirectory, workspaceId)
      mkdirSync(directory, { recursive: true })
      const storageName = `${id}.${MEDIA_EXTENSIONS[mimeType]}`
      const path = resolve(directory, storageName)
      writeFileSync(path, bytes)
      try {
        const name = String(item.name ?? 'whatsapp-medya').replace(/[\\/\u0000-\u001f]/gu, '').slice(0, 120) || 'whatsapp-medya'
        insertMedia.run(id, workspaceId, listingId, storageName, name, mimeType, bytes.length)
        added += 1
        count += 1
      } catch (error) {
        try { unlinkSync(path) } catch { /* Asıl hata veritabanı hatasıdır. */ }
        throw error
      }
    }
    return added
  }

  function ingestOne(workspaceId, message, options) {
    const text = typeof message.text === 'string' ? message.text.trim().slice(0, 5000) : ''
    const group = typeof message.group === 'string' ? message.group.trim().slice(0, 100) : ''
    const sender = typeof message.sender === 'string' && message.sender.trim() ? message.sender.trim().slice(0, 80) : 'WhatsApp'
    const externalId = externalIdFor({ ...message, text, group, sender })
    const previous = seen.get(workspaceId, externalId)
    if (previous && previous.outcome !== 'skipped') {
      const listingId = previous.listingId ?? undefined
      const mediaAdded = listingId && Array.isArray(message.media) && message.media.length && listingExists.get(workspaceId, listingId)
        ? attachMedia(workspaceId, listingId, message.media)
        : 0
      return { externalId, outcome: mediaAdded ? 'media-attached' : 'duplicate-message', listingId, mediaAdded }
    }
    if (!group) return { externalId, outcome: 'skipped', reason: 'Kaynak grup adı gerekli.' }
    const attachTo = typeof message.attachToId === 'string' ? message.attachToId.trim().slice(0, 200) : ''
    if (attachTo && text.length < 10) {
      const target = seen.get(workspaceId, attachTo)
      if (!target?.listingId) return { externalId, outcome: 'skipped', reason: 'Medyanın bağlanacağı ilan bulunamadı.' }
      const mediaAdded = attachMedia(workspaceId, target.listingId, message.media)
      if (!mediaAdded) return { externalId, outcome: 'skipped', reason: 'Eklenebilecek yeni medya yok.' }
      remember.run(workspaceId, externalId, 'media-attached', target.listingId)
      return { externalId, outcome: 'media-attached', listingId: target.listingId, mediaAdded }
    }
    if (text.length < 10) return { externalId, outcome: 'skipped', reason: 'Mesaj metni çok kısa.' }

    const rows = liveListings.all(workspaceId).map((row) => ({ id: row.id, listing: JSON.parse(row.payload) }))
    const locations = Array.from(new Map(rows.filter((row) => row.listing.district && row.listing.neighborhood && row.listing.district !== 'Belirtilmemiş' && row.listing.neighborhood !== 'Belirtilmemiş').map((row) => [`${fold(row.listing.district)}:${fold(row.listing.neighborhood)}`, { district: row.listing.district, neighborhood: row.listing.neighborhood }])).values())
    const parsed = parseListingMessage(text, locations, { allowPartial: true })
    if (parsed.reason) {
      remember.run(workspaceId, externalId, 'skipped', null)
      return { externalId, outcome: 'skipped', reason: parsed.reason }
    }
    if (options.properties && !options.properties.includes(parsed.property)) {
      remember.run(workspaceId, externalId, 'skipped', null)
      return { externalId, outcome: 'skipped', reason: `Emlak türü kapsam dışı: ${parsed.property}` }
    }

    const sourceTime = Number.isFinite(message.timestamp) && message.timestamp > 0 ? message.timestamp : undefined
    const history = { date: String(message.date ?? nowLabel()).slice(0, 40), label: 'WhatsApp arşivinden otomatik eklendi', value: parsed.price ? new Intl.NumberFormat('tr-TR', { style: 'currency', currency: 'TRY', maximumFractionDigits: 0 }).format(parsed.price) : 'Belirtilmemiş', group, person: sender, price: parsed.price || undefined, sourceTime }
    const candidates = rows.filter((row) => sameIdentity(row.listing, parsed))
    const match = candidates.length === 1 ? candidates[0] : undefined
    let listingId
    let outcome
    db.exec('BEGIN IMMEDIATE')
    try {
      if (match) {
        listingId = match.id
        outcome = 'matched'
        const existing = match.listing
        const updatePrice = Boolean(parsed.price) && (!existing.price || !existing.priceSourceTime || (sourceTime != null && sourceTime >= existing.priceSourceTime))
        const updated = {
          ...existing,
          price: updatePrice ? parsed.price : existing.price,
          priceSourceTime: updatePrice ? sourceTime : existing.priceSourceTime,
          floor: parsed.floor || existing.floor,
          netArea: parsed.netArea ?? existing.netArea,
          deed: parsed.deed || existing.deed,
          loan: parsed.loan || existing.loan,
          features: Array.from(new Set([...(existing.features ?? []), ...parsed.features])),
          groups: Array.from(new Set([...(existing.groups ?? []), group])),
          updated: 'Az önce',
        }
        const event = { ...history, label: updatePrice && Number(existing.price) !== parsed.price ? 'Yeni fiyat · WhatsApp' : 'Tekrar paylaşım · WhatsApp' }
        upsert.run(workspaceId, listingId, JSON.stringify(updated))
        insertShare.run(workspaceId, listingId, JSON.stringify(event))
      } else {
        listingId = `WA-${randomBytes(5).toString('hex').toUpperCase()}`
        outcome = 'created'
        const listing = {
          id: listingId, title: parsed.title, type: parsed.type, property: parsed.property, city: 'Belirtilmemiş', district: parsed.district, neighborhood: parsed.neighborhood,
          price: parsed.price, priceSourceTime: parsed.price ? sourceTime : undefined, rooms: parsed.rooms, area: parsed.area, netArea: parsed.netArea, floor: parsed.floor, features: parsed.features, deed: parsed.deed, loan: parsed.loan,
          poster: sender, posterInitials: initials(sender), groups: [group], posts: 1, updated: 'Az önce', image: '', tone: 'blue', description: 'Açıklama belirtilmemiş.',
          history: [{ ...history, label: candidates.length > 1 ? 'Olası tekrar · eşleşme kontrolü gerekli' : 'İlan ilk kez bulundu · WhatsApp' }],
        }
        upsert.run(workspaceId, listingId, JSON.stringify(listing))
      }
      const groups = JSON.parse(workspaceGroups.get(workspaceId)?.groups_json ?? '[]')
      if (!groups.some((name) => fold(name) === fold(group))) setGroups.run(JSON.stringify([...groups, group]), workspaceId)
      const mediaAdded = attachMedia(workspaceId, listingId, message.media)
      remember.run(workspaceId, externalId, outcome, listingId)
      db.exec('COMMIT')
      return { externalId, outcome, listingId, mediaAdded }
    } catch (error) {
      db.exec('ROLLBACK')
      throw error
    }
  }

  return function ingest(workspaceId, body) {
    const properties = Array.isArray(body.properties) && body.properties.length ? body.properties.map(String) : null
    let messages = []
    if (typeof body.export === 'string') {
      const group = typeof body.group === 'string' ? body.group : ''
      messages = splitWhatsAppExport(body.export).map((message) => ({ ...message, group }))
    } else if (Array.isArray(body.messages)) messages = body.messages
    else if (body.text !== undefined) messages = [body]
    if (!messages.length) throw new Error('JSON: messages, text veya export gerekli.')
    if (messages.length > MAX_BATCH) throw new Error(`JSON: bir istekte en fazla ${MAX_BATCH} mesaj işlenebilir.`)
    const results = messages.map((message) => ingestOne(workspaceId, message && typeof message === 'object' ? message : {}, { properties }))
    const summary = { total: results.length, created: 0, matched: 0, attached: 0, skipped: 0, duplicates: 0 }
    for (const result of results) {
      if (result.outcome === 'created') summary.created += 1
      else if (result.outcome === 'matched') summary.matched += 1
      else if (result.outcome === 'media-attached') { /* Medya dosyaları aşağıda sayılır. */ }
      else if (result.outcome === 'duplicate-message') summary.duplicates += 1
      else summary.skipped += 1
      summary.attached += result.mediaAdded ?? 0
    }
    return { summary, results }
  }
}
