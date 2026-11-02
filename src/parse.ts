import type { Listing, ListingStatus } from './data'

export type SavedSearch = { id: string; workspaceId: string; name: string; authorName?: string; query: string; type: string; propertyType: string; district: string; neighborhood: string; room: string; floor: string; deed: string; priceMin: string; priceMax: string; areaMin: string; areaMax: string; loanOnly: boolean; selectedGroup: string }

export type StatusScope = 'live' | 'all' | 'sold' | 'archived'

/** Portföyün canlı sayılan durumları: satılan, arşivlenen ve çekilen ilanlar düşer. */
const LIVE_STATUSES = new Set<ListingStatus>(['active', 'reserved', 'rented'])

/**
 * Seçili durum kapsamını sunucunun `status` parametresine çevirir.
 * `all` için parametre gönderilmez; dönen `undefined` "kısıtlama yok" demektir.
 */
export function mapStatusScopeToParam(scope: StatusScope): string | undefined {
  if (scope === 'live') return 'active,reserved,rented'
  if (scope === 'sold') return 'sold'
  if (scope === 'archived') return 'archived,withdrawn'
  return undefined
}

/**
 * Bir ilanın seçili durum kapsamına girip girmediğini söyler.
 * "live" pilotta portföyün varsayılan görünümüdür; "sold" satılanları,
 * "archived" arşivlenen ve çekilenleri bir araya getirir.
 */
export function matchesStatusScope(status: ListingStatus | undefined, scope: StatusScope) {
  const value = status ?? 'active'
  if (scope === 'all') return true
  if (scope === 'live') return LIVE_STATUSES.has(value)
  if (scope === 'sold') return value === 'sold'
  return value === 'archived' || value === 'withdrawn'
}

export type ExportMessage = { id: string; date: string; sender: string; text: string; status: 'pending' | 'imported' | 'skipped'; linkedListingId?: string; suggestedListingId?: string }

/** "4.850.000", "4,85", "4850" gibi Türkçe biçimleri sayıya çevirir. */
export function parseNumber(value: string) {
  if (!value.trim()) return null
  const normalized = value.trim().replace(/\s/g, '').replace(/\.(?=\d{3}(?:\D|$))/g, '').replace(',', '.')
  const number = Number(normalized)
  return Number.isFinite(number) ? number : null
}

const PRICE_NUMBER = String.raw`\d{1,3}(?:[.\s]\d{3})+(?:,\d+)?|\d+(?:[.,]\d+)?`

export function extractMessagePrice(text: string) {
  // Fiyat hem sayıdan sonra ("4.850.000 TL") hem önce ("₺4.850.000") yazılabilir.
  const explicit = text.match(new RegExp(String.raw`(${PRICE_NUMBER})\s*(?:tl\b|₺)`, 'iu'))
  const prefixed = text.match(new RegExp(String.raw`(?:₺|\btl)\s*(${PRICE_NUMBER})`, 'iu'))
  const labeled = text.match(new RegExp(String.raw`(?:fiyat|bedel)\s*[:\-]?\s*₺?\s*(\d[\d.\s,]*)`, 'iu'))
  return parseNumber(explicit?.[1] ?? prefixed?.[1] ?? labeled?.[1] ?? '') ?? undefined
}

export function normalizeIdentity(value: string) {
  return value.toLocaleLowerCase('tr-TR').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]/gu, '')
}

const SEARCH_IGNORED = new Set(['de', 'da', 'ile', 've', 'bir', 'olan', 'icin', 'için', 'altı', 'altinda', 'altında', 'kadar', 'en', 'fazla', 'milyon', 'tl'])

export function matchesSavedSearch(search: SavedSearch, listing: Listing) {
  const normalize = (value: string) => value.toLocaleLowerCase('tr-TR').normalize('NFD').replace(/[̀-ͯ]/g, '')
  const text = normalize([listing.title, listing.property, listing.city, listing.district, listing.neighborhood, listing.rooms, listing.features.join(' '), listing.loan ?? '', listing.deed ?? '', listing.description].join(' '))
  const maxPriceMatch = normalize(search.query).match(/(\d+(?:[.,]\d+)?)\s*milyon\s*(?:alt[ıi](?:nda)?|kadar)/u)
  const maxPrice = maxPriceMatch ? Number(maxPriceMatch[1].replace(',', '.')) * 1_000_000 : null
  const terms = normalize(search.query).replace(/[’']/g, ' ').replace(/[.,!?]/g, ' ').split(/\s+/u).filter((term) => term && !SEARCH_IGNORED.has(term) && !(maxPriceMatch && /^\d+(?:[.,]\d+)?$/u.test(term)))
  return (!terms.length || terms.every((term) => text.includes(term))) && (maxPrice === null || listing.price < maxPrice) &&
    (search.type === 'Tümü' || listing.type === search.type) && (search.propertyType === 'Tümü' || listing.property === search.propertyType) &&
    (search.district === 'Tümü' || normalize(listing.district) === normalize(search.district)) && (search.neighborhood === 'Tümü' || normalize(listing.neighborhood) === normalize(search.neighborhood)) &&
    (search.room === 'Tümü' || normalize(listing.rooms) === normalize(search.room)) && (search.floor === 'Tümü' || (listing.floor ?? 'Belirtilmemiş') === search.floor) &&
    (search.deed === 'Tümü' || (listing.deed ?? 'Belirtilmemiş') === search.deed) && (parseNumber(search.priceMin) === null || listing.price >= (parseNumber(search.priceMin) ?? 0)) &&
    (parseNumber(search.priceMax) === null || listing.price <= (parseNumber(search.priceMax) ?? Infinity)) && (parseNumber(search.areaMin) === null || listing.area >= (parseNumber(search.areaMin) ?? 0)) &&
    (parseNumber(search.areaMax) === null || listing.area <= (parseNumber(search.areaMax) ?? Infinity)) && (!search.loanOnly || listing.loan === 'Krediye uygun') && (!search.selectedGroup || listing.groups.includes(search.selectedGroup))
}

const HEADER_PATTERNS = [  /^\[(\d{1,2}[./]\d{1,2}[./]\d{2,4},?\s+\d{1,2}:\d{2}(?::\d{2})?(?:\s?[AP]M)?)\]\s+(.+)$/iu,
  /^(\d{1,2}[./]\d{1,2}[./]\d{2,4},?\s+\d{1,2}:\d{2}(?::\d{2})?(?:\s?[AP]M)?)\s+-\s+(.+)$/iu,
]

/** WhatsApp .txt dışa aktarımını ilan adaylarına ayırır. En fazla `limit` aday döner. */
export function parseWhatsAppExport(content: string, limit = 500, idPrefix = String(Date.now())): ExportMessage[] {
  const messages: Array<{ date: string; sender: string; text: string }> = []
  for (const line of content.replace(/^﻿/u, '').split(/\r?\n/u)) {
    const header = HEADER_PATTERNS.map((pattern) => line.match(pattern)).find(Boolean)
    if (header) {
      const rest = header[2]
      const separator = rest.indexOf(': ')
      if (separator > 0) messages.push({ date: header[1], sender: rest.slice(0, separator).trim(), text: rest.slice(separator + 2).trim() })
      else messages.push({ date: header[1], sender: 'Sistem mesajı', text: rest.trim() })
    } else if (messages.length) messages[messages.length - 1].text += `${messages[messages.length - 1].text ? '\n' : ''}${line}`
  }
  return messages
    .filter((message) => message.sender !== 'Sistem mesajı' && message.text.length > 10 && /satılık|kiralık|satilik|kiralik|fiyat|\b\d+\s*\+\s*\d+\b|\bm[²2]\b|₺/iu.test(message.text))
    .slice(0, limit)
    .map((message, index) => ({ ...message, text: message.text.slice(0, 5000), id: `export-${idPrefix}-${index}`, status: 'pending' as const }))
}

export type DuplicateCluster = { clusterId: string; count: number; hasPriceDifference: boolean; minPrice?: number; maxPrice?: number; type: 'Kiralık' | 'Satılık' }

const DUPLICATE_STOP_WORDS = new Set(['satilik', 'kiralik', 'kiraya', 'fiyat', 'bedel', 'tl', 'm2', 'metrekare', 'daire', 'konut', 'emlak', 'acil', 'firsat', 'yeni', 'pazarlik', 'var', 'bilgi', 'lutfen', 'icin', 've', 'ile', 'bir', 'kat', 'oda', 'satisa', 'sunulmustur', 'sahibinden', 'komisyon', 'detay', 'ayrinti', 'iletisim', 'numara'])

/**
 * Kuyruktaki mesajlar arasında olası tekrar kümelerini bulur.
 * Kural: bilinen konum + tür + oda aynı ve alan farkı ≤ %25 ise; konum yoksa
 * ayırt edici kelimelerin ≥ %80 örtüşmesi (en az 4 ortak kelime) ise bağlar.
 * Bu bir inceleme ipucudur, otomatik birleştirme kararı değildir.
 */
export function possibleDuplicateMessageInfo(messages: ExportMessage[], listings: Listing[]) {
  type Entry = { id: string; area?: number; price?: number; type?: 'Kiralık' | 'Satılık'; rooms?: string; property?: string; locationKey?: string; tokens: Set<string> }
  const normalize = (value: string) => value.toLocaleLowerCase('tr-TR').replace(/ı/gu, 'i').normalize('NFD').replace(/[̀-ͯ]/gu, '').replace(/[^a-z0-9]/gu, '')
  const locations = Array.from(new Map(listings.map((listing) => [`${normalize(listing.district)}:${normalize(listing.neighborhood)}`, { district: listing.district, neighborhood: listing.neighborhood }])).values())
    .filter((location) => location.district && location.neighborhood)
    .sort((left, right) => (right.district.length + right.neighborhood.length) - (left.district.length + left.neighborhood.length))
  const entries: Entry[] = []
  for (const message of messages) {
    const normalizedText = message.text.toLocaleLowerCase('tr-TR').replace(/ı/gu, 'i').normalize('NFD').replace(/[̀-ͯ]/gu, '')
    const normalized = normalize(normalizedText)
    const type = /\bkiralik\b|\bkiraya\b/u.test(normalizedText) ? 'Kiralık' : /\bsatilik\b/u.test(normalizedText) ? 'Satılık' : undefined
    const rooms = message.text.match(/(\d+)\s*\+\s*(\d+)/u)
    const area = message.text.match(/(?:brut\s*)?(\d{2,4})\s*(?:m²|m2|metrekare)/iu)
    const location = locations.find((item) => normalized.includes(normalize(item.district)) && normalized.includes(normalize(item.neighborhood)))
    const property = /\bvilla\b|mustakil/u.test(normalizedText) ? 'villa' : /\barsa\b/u.test(normalizedText) ? 'arsa' : /isyeri|dukkan|ofis/u.test(normalizedText) ? 'isyeri' : /daire|apartman/u.test(normalizedText) ? 'daire' : undefined
    const areaValue = area ? Number(area[1]) : undefined
    const tokens = new Set((normalizedText.match(/[a-z0-9]{3,}/gu) ?? []).filter((word) => !DUPLICATE_STOP_WORDS.has(word) && !/^\d+$/u.test(word)))
    entries.push({ id: message.id, area: Number.isFinite(areaValue) && areaValue && areaValue > 0 ? areaValue : undefined, price: extractMessagePrice(message.text), type, rooms: rooms ? `${rooms[1]}+${rooms[2]}` : undefined, property, locationKey: location ? `${normalize(location.district)}:${normalize(location.neighborhood)}` : undefined, tokens })
  }
  const parents = new Map(entries.map((entry) => [entry.id, entry.id]))
  const find = (id: string): string => {
    const parent = parents.get(id) ?? id
    if (parent === id) return id
    const root = find(parent)
    parents.set(id, root)
    return root
  }
  const union = (left: string, right: string) => { const leftRoot = find(left); const rightRoot = find(right); if (leftRoot !== rightRoot) parents.set(rightRoot, leftRoot) }

  const identityGroups = new Map<string, Entry[]>()
  for (const entry of entries) {
    if (!entry.type || !entry.rooms || !entry.area || !entry.locationKey) continue
    const key = [entry.type, entry.locationKey, entry.rooms].join(':')
    const group = identityGroups.get(key) ?? []
    group.push(entry)
    identityGroups.set(key, group)
  }
  for (const group of identityGroups.values()) {
    group.sort((left, right) => (left.area ?? 0) - (right.area ?? 0))
    for (let left = 0; left < group.length; left += 1) {
      for (let right = left + 1; right < group.length && (group[right].area ?? 0) / (group[left].area ?? 1) <= 1.15; right += 1) union(group[left].id, group[right].id)
    }
  }

  for (let left = 0; left < entries.length; left += 1) {
    const first = entries[left]
    if (!first.type || first.tokens.size < 4) continue
    for (let right = left + 1; right < entries.length; right += 1) {
      const second = entries[right]
      if (first.type !== second.type || second.tokens.size < 4) continue
      if (first.rooms && second.rooms && first.rooms !== second.rooms) continue
      if (first.property && second.property && first.property !== second.property) continue
      if (first.locationKey && second.locationKey && first.locationKey !== second.locationKey) continue
      if (first.area && second.area && Math.abs(first.area - second.area) / Math.max(first.area, second.area) > 0.25) continue
      const smaller = first.tokens.size <= second.tokens.size ? first.tokens : second.tokens
      const larger = smaller === first.tokens ? second.tokens : first.tokens
      let shared = 0
      for (const word of smaller) if (larger.has(word)) shared += 1
      if (shared >= 4 && shared / smaller.size >= 0.8) union(first.id, second.id)
    }
  }

  const clusters = new Map<string, Entry[]>()
  for (const entry of entries) {
    const root = find(entry.id)
    const group = clusters.get(root) ?? []
    group.push(entry)
    clusters.set(root, group)
  }
  const duplicateInfo = new Map<string, DuplicateCluster>()
  for (const cluster of clusters.values()) {
    if (cluster.length < 2) continue
    const prices = cluster.map((item) => item.price).filter((price): price is number => price !== undefined).sort((left, right) => left - right)
    const hasPriceDifference = new Set(prices).size > 1
    const clusterType = cluster.find((item) => item.type)?.type
    if (!clusterType) continue
    const clusterId = cluster.map((item) => item.id).sort().join('|')
    cluster.forEach((item) => duplicateInfo.set(item.id, { clusterId, count: cluster.length, hasPriceDifference, minPrice: hasPriceDifference ? prices[0] : undefined, maxPrice: hasPriceDifference ? prices[prices.length - 1] : undefined, type: clusterType }))
  }
  return duplicateInfo
}

/**
 * Aynı ilan kimliği: tür, emlak türü, ilçe, mahalle ve oda birebir aynı;
 * alan farkı en fazla %15. Sunucudaki `sameListingIdentity` ile aynı kuraldır.
 */
export function sameListingIdentity(left: Pick<Listing, 'type' | 'property' | 'district' | 'neighborhood' | 'rooms' | 'area'>, right: Pick<Listing, 'type' | 'property' | 'district' | 'neighborhood' | 'rooms' | 'area'>) {
  const sameFields = (['type', 'property', 'district', 'neighborhood', 'rooms'] as const)
    .every((field) => normalizeIdentity(left[field]) && normalizeIdentity(left[field]) === normalizeIdentity(right[field]))
  const leftArea = Number(left.area)
  const rightArea = Number(right.area)
  return sameFields && Number.isFinite(leftArea) && Number.isFinite(rightArea) && leftArea > 0 && rightArea > 0 && Math.abs(leftArea - rightArea) / Math.max(leftArea, rightArea) <= 0.15
}
