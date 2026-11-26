import type { Listing } from '../src/data'

export type SearchParams = {
  q?: string
  type?: string
  property?: string
  district?: string
  neighborhood?: string
  rooms?: string
  floor?: string
  deed?: string
  minPrice?: number | null
  maxPrice?: number | null
  minArea?: number | null
  maxArea?: number | null
  loanOnly?: boolean
  group?: string
  statuses?: string[]
  sort?: 'newest' | 'price-asc' | 'price-desc'
}

const STOP_WORDS = new Set(['de', 'da', 'ile', 've', 'bir', 'olan', 'icin', 'için', 'altı', 'altinda', 'altında', 'kadar', 'en', 'fazla', 'milyon', 'tl'])

function fold(value: string) {
  return value.toLocaleLowerCase('tr-TR').normalize('NFD').replace(/[̀-ͯ]/g, '')
}

/** Arama metnini tek tek aranacak sözcüklere ve varsa üst fiyat sınırına çevirir. */
export function parseQuery(q: string) {
  const raw = q.toLocaleLowerCase('tr-TR').trim()
  const maxPriceMatch = raw.match(/(\d+(?:[.,]\d+)?)\s*milyon\s*(?:alt[ıi](?:nda)?|kadar)/u)
  const maxPrice = maxPriceMatch ? Number(maxPriceMatch[1].replace(',', '.')) * 1_000_000 : null
  // Sözcükler de aksan katlamasından geçmeli; "Kağıthane" araması
  // "kagithane" metniyle eşleşsin.
  const terms = fold(raw.replace(/[’']/g, ' ').replace(/[.,!?]/g, ' '))
    .split(/\s+/u)
    .filter((term) => term && !STOP_WORDS.has(term) && !(maxPriceMatch && /^\d+(?:[.,]\d+)?$/u.test(term)))
  return { terms, maxPrice }
}

function searchableText(listing: Listing) {
  return fold([listing.title, listing.property, listing.city, listing.district, listing.neighborhood, listing.rooms, (listing.features ?? []).join(' '), listing.loan ?? '', listing.deed ?? '', listing.description ?? ''].join(' '))
}

/**
 * İlan listesini filtreler. Fonksiyon saf: aynı girdiye aynı sonucu verir,
 * sunucuda ve istemcide aynı kurallar geçerli olsun diye dışa açıktır.
 */
export function filterListings<T extends Listing>(listings: T[], params: SearchParams): T[] {
  const { terms, maxPrice: queryMaxPrice } = parseQuery(params.q ?? '')
  const maxPrice = params.maxPrice ?? queryMaxPrice
  const text = new Map<T, string>()
  const filtered = listings.filter((listing) => {
    if (params.statuses?.length && !params.statuses.includes(listing.status ?? 'active')) return false
    if (params.type && params.type !== 'Tümü' && listing.type !== params.type) return false
    if (params.property && params.property !== 'Tümü' && listing.property !== params.property) return false
    if (params.district && params.district !== 'Tümü' && fold(listing.district) !== fold(params.district)) return false
    if (params.neighborhood && params.neighborhood !== 'Tümü' && fold(listing.neighborhood) !== fold(params.neighborhood)) return false
    if (params.rooms && params.rooms !== 'Tümü' && fold(listing.rooms) !== fold(params.rooms)) return false
    if (params.floor && params.floor !== 'Tümü' && (listing.floor ?? 'Belirtilmemiş') !== params.floor) return false
    if (params.deed && params.deed !== 'Tümü' && (listing.deed ?? 'Belirtilmemiş') !== params.deed) return false
    if ((params.minPrice != null || maxPrice != null) && !(listing.price > 0)) return false
    if ((params.minArea != null || params.maxArea != null) && !(listing.area > 0)) return false
    if (params.minPrice != null && listing.price < params.minPrice) return false
    if (maxPrice != null && listing.price > maxPrice) return false
    if (params.minArea != null && listing.area < params.minArea) return false
    if (params.maxArea != null && listing.area > params.maxArea) return false
    if (params.loanOnly && listing.loan !== 'Krediye uygun') return false
    if (params.group && !(listing.groups ?? []).includes(params.group)) return false
    if (!terms.length) return true
    let haystack = text.get(listing)
    if (haystack === undefined) { haystack = searchableText(listing); text.set(listing, haystack) }
    return terms.every((term) => haystack.includes(term))
  })
  if (params.sort === 'price-asc') return [...filtered].sort((a, b) => a.price - b.price)
  if (params.sort === 'price-desc') return [...filtered].sort((a, b) => b.price - a.price)
  return filtered
}

/** Sayfalanmış sonuç; `nextCursor` bir sonraki sayfanın başlangıç sırasıdır. */
export function paginate<T>(items: T[], cursor = 0, limit = 50) {
  const start = Math.max(0, Math.min(cursor, items.length))
  const end = Math.min(start + limit, items.length)
  return { items: items.slice(start, end), total: items.length, nextCursor: end < items.length ? end : null }
}

/**
 * Kayıtlı aramanın sunucuya yazılabilen alanları. İstemcideki `SavedSearch`
 * tipinin `id`/`workspaceId` dışıdır; sunucu kimliği kendisi üretir.
 */
export type SavedSearchCriteria = {
  name: string
  query: string
  type: string
  propertyType: string
  district: string
  neighborhood: string
  room: string
  floor: string
  deed: string
  priceMin: string
  priceMax: string
  areaMin: string
  areaMax: string
  loanOnly: boolean
  selectedGroup: string
}

const CRITERIA_TEXT_FIELDS = ['query', 'type', 'propertyType', 'district', 'neighborhood', 'room', 'floor', 'deed', 'selectedGroup'] as const
const CRITERIA_NUMBER_FIELDS = ['priceMin', 'priceMax', 'areaMin', 'areaMax'] as const

/**
 * Kayıtlı arama gövdesini sistem sınırında doğrular. Saf: aynı girdiye aynı
 * sonucu verir; sunucu ve istemci aynı kuralı uygular.
 */
export function validateSavedSearchCriteria(input: unknown): { ok: true; value: SavedSearchCriteria } | { ok: false; error: string } {
  if (!input || typeof input !== 'object') return { ok: false, error: 'Geçersiz arama kaydı.' }
  const body = input as Record<string, unknown>
  const name = typeof body.name === 'string' ? body.name.trim() : ''
  if (!name || name.length > 60) return { ok: false, error: 'Arama adı 1–60 karakter olmalı.' }
  const value = { name } as SavedSearchCriteria
  for (const field of CRITERIA_TEXT_FIELDS) {
    const raw = body[field]
    if (raw !== undefined && typeof raw !== 'string') return { ok: false, error: 'Geçersiz arama kaydı.' }
    const text = (typeof raw === 'string' ? raw : field === 'query' || field === 'selectedGroup' ? '' : 'Tümü').slice(0, 100)
    value[field] = text
  }
  for (const field of CRITERIA_NUMBER_FIELDS) {
    const raw = body[field]
    if (raw !== undefined && typeof raw !== 'string') return { ok: false, error: 'Geçersiz arama kaydı.' }
    value[field] = (typeof raw === 'string' ? raw : '').slice(0, 32)
  }
  if (body.loanOnly !== undefined && typeof body.loanOnly !== 'boolean') return { ok: false, error: 'Geçersiz arama kaydı.' }
  value.loanOnly = body.loanOnly === true
  return { ok: true, value }
}
