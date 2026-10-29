import { describe, expect, it } from 'vitest'
import {
  extractMessagePrice, matchesSavedSearch, parseNumber, parseWhatsAppExport,
  possibleDuplicateMessageInfo, sameListingIdentity, type ExportMessage, type SavedSearch,
} from '../src/parse'
import type { Listing } from '../src/data'

const listing = (overrides: Partial<Listing> = {}): Listing => ({
  id: 'BK-1', title: 'Çağlayan 2+1 daire', type: 'Satılık', property: 'Daire', city: 'İstanbul',
  district: 'Kağıthane', neighborhood: 'Çağlayan', price: 4_850_000, rooms: '2+1', area: 105,
  features: ['Metroya 4 dk'], deed: 'Kat mülkiyetli', loan: 'Krediye uygun',
  poster: 'Ece Y.', posterInitials: 'EY', groups: ['İstanbul Avrupa Yakası'], posts: 1,
  updated: 'Az önce', image: '', tone: 'blue', description: 'Ferah daire.', history: [], ...overrides,
})

const message = (id: string, text: string, sender = 'Ece Y.'): ExportMessage => ({ id, date: '22 Eki', sender, text, status: 'pending' })

describe('parseNumber', () => {
  it('binlik noktayı ayırır', () => expect(parseNumber('4.850.000')).toBe(4_850_000))
  it('virgüllü ondalığı okur', () => expect(parseNumber('4,85')).toBe(4.85))
  it('boşluklu binliği okur', () => expect(parseNumber('4 850 000')).toBe(4_850_000))
  it('boş girdide null döner', () => expect(parseNumber('   ')).toBeNull())
  it('sayı olmayanda null döner', () => expect(parseNumber('belirtilmemiş')).toBeNull())
})

describe('extractMessagePrice', () => {
  it('₺ işaretli fiyatı bulur', () => expect(extractMessagePrice('Fiyat ₺4.850.000')).toBe(4_850_000))
  it('TL son ekini bulur', () => expect(extractMessagePrice('4.850.000 TL')).toBe(4_850_000))
  it('etiketli fiyatı bulur', () => expect(extractMessagePrice('Fiyat: 4.850.000')).toBe(4_850_000))
  it('fiyat yoksa undefined döner', () => expect(extractMessagePrice('Kağıthane 2+1')).toBeUndefined())
})

const baseSearch: SavedSearch = {
  id: 's1', workspaceId: 'istanbul', name: 'test', query: '', type: 'Tümü', propertyType: 'Tümü',
  district: 'Tümü', neighborhood: 'Tümü', room: 'Tümü', floor: 'Tümü', deed: 'Tümü',
  priceMin: '', priceMax: '', areaMin: '', areaMax: '', loanOnly: false, selectedGroup: '',
}

describe('matchesSavedSearch', () => {
  it('boş arama her ilanla eşleşir', () => expect(matchesSavedSearch(baseSearch, listing())).toBe(true))
  it('milyon altı kalıbını fiyata uygular', () => {
    expect(matchesSavedSearch({ ...baseSearch, query: "5 milyon altı" }, listing({ price: 4_850_000 }))).toBe(true)
    expect(matchesSavedSearch({ ...baseSearch, query: "4 milyon altı" }, listing({ price: 4_850_000 }))).toBe(false)
  })
  it('ilçe filtresinde Türkçe büyük/küçük harf eşleşir', () => {
    expect(matchesSavedSearch({ ...baseSearch, district: 'KAĞITHANE' }, listing())).toBe(true)
    expect(matchesSavedSearch({ ...baseSearch, district: 'Bakırköy' }, listing())).toBe(false)
  })
  it('kredi filtresi yalnızca uygun ilanları geçirir', () => {
    expect(matchesSavedSearch({ ...baseSearch, loanOnly: true }, listing())).toBe(true)
    expect(matchesSavedSearch({ ...baseSearch, loanOnly: true }, listing({ loan: 'Krediye uygun değil' }))).toBe(false)
  })
  it('fiyat aralığı sınırlarını uygular', () => {
    expect(matchesSavedSearch({ ...baseSearch, priceMin: '5.000.000' }, listing())).toBe(false)
    expect(matchesSavedSearch({ ...baseSearch, priceMax: '5.000.000' }, listing())).toBe(true)
  })
})

describe('parseWhatsAppExport', () => {
  const exportText = [
    '[22.10.2026, 19:52:10] Ece Y.: SATILIK 2+1 Kağıthane Çağlayan 105 m²',
    'Fiyat: 4.850.000 TL',
    '[22.10.2026, 20:01:00] Burak T.: Kiralık 1+1 Beşiktaş 72 m2 32.500 TL',
    '[22.10.2026, 20:02:00] Ece Y.: Yarin goruselim',
    '[22.10.2026, 20:03:00] Mert A.: 3+1 daire satılık 145 m² 3.980.000 TL',
  ].join('\n')

  it('kök ve satır sonu biçimlerini okur', () => {
    const parsed = parseWhatsAppExport(exportText)
    expect(parsed).toHaveLength(3)
    expect(parsed[0].sender).toBe('Ece Y.')
    expect(parsed[1].sender).toBe('Burak T.')
  })
  it('çok satırlı mesajı tek adayda birleştirir', () => {
    const parsed = parseWhatsAppExport(exportText)
    expect(parsed[0].text).toContain('Fiyat: 4.850.000 TL')
  })
  it('ilan adayı olmayan sohbeti eler', () => {
    expect(parseWhatsAppExport('[22.10.2026, 20:02:00] Ece Y.: Yarin goruselim')).toHaveLength(0)
  })
  it('kısa çizgi ayraçlı biçimi okur', () => {
    const parsed = parseWhatsAppExport('22.10.2026, 19:52 - Ece Y.: Satılık 2+1 105 m² 4.850.000 TL')
    expect(parsed).toHaveLength(1)
  })
  it('BOM ile başlayan dosyayı okur', () => {
    expect(parseWhatsAppExport(`﻿${exportText}`)).toHaveLength(3)
  })
  it('id önekiyle çağrılabilir', () => {
    expect(parseWhatsAppExport(exportText, 500, 'abc')[0].id).toBe('export-abc-0')
  })
  it('limiti uygular', () => {
    expect(parseWhatsAppExport(exportText, 2)).toHaveLength(2)
  })
})

describe('possibleDuplicateMessageInfo', () => {
  const listings = [listing()]

  it('aynı konum, oda ve yakın alanı kümeler', () => {
    const info = possibleDuplicateMessageInfo([
      message('a', 'Satılık 2+1 Kağıthane Çağlayan 105 m² fiyat 4.850.000 TL'),
      message('b', 'Satılık 2+1 Kağıthane Çağlayan 110 m² fiyat 4.900.000 TL'),
    ], listings)
    expect(info.get('a')?.count).toBe(2)
    expect(info.get('a')?.clusterId).toBe(info.get('b')?.clusterId)
    expect(info.get('a')?.hasPriceDifference).toBe(true)
  })

  it('alan farkı %15 üstünde olanı kümelemez', () => {
    const info = possibleDuplicateMessageInfo([
      message('a', 'Satılık 2+1 Kağıthane Çağlayan 100 m² 4.850.000 TL'),
      message('b', 'Satılık 2+1 Kağıthane Çağlayan 130 m² 5.500.000 TL'),
    ], listings)
    expect(info.size).toBe(0)
  })

  it('farklı oda düzenini kümelemez', () => {
    const info = possibleDuplicateMessageInfo([
      message('a', 'Satılık 2+1 Kağıthane Çağlayan 105 m² 4.850.000 TL'),
      message('b', 'Satılık 3+1 Kağıthane Çağlayan 108 m² 5.100.000 TL'),
    ], listings)
    expect(info.size).toBe(0)
  })

  it('kiralık ile satılığı aynı kümeye almaz', () => {
    const info = possibleDuplicateMessageInfo([
      message('a', 'Satılık 2+1 Kağıthane Çağlayan 105 m² 4.850.000 TL'),
      message('b', 'Kiralık 2+1 Kağıthane Çağlayan 106 m² 32.000 TL'),
    ], listings)
    expect(info.size).toBe(0)
  })

  it('bilinmeyen konumda benzer kelimeleri kümeleme ipucu olarak kullanır', () => {
    const text = 'Satılık villa havuzlu geniş bahçeli mustakil site icinde guvenlikli otoparkli'
    const info = possibleDuplicateMessageInfo([message('a', text), message('b', `${text} acil`)], [])
    expect(info.get('a')?.count).toBe(2)
  })

  it('tek mesajda küme üretmez', () => {
    expect(possibleDuplicateMessageInfo([message('a', 'Satılık 2+1 Kağıthane Çağlayan 105 m²')], listings).size).toBe(0)
  })
})

describe('sameListingIdentity', () => {
  it('aynı ilanı eşler', () => expect(sameListingIdentity(listing(), listing({ area: 110 }))).toBe(true))
  it('%15 alan farkını tolere eder', () => expect(sameListingIdentity(listing(), listing({ area: 120.7 }))).toBe(true))
  it('%15 üstünde farkı reddeder', () => expect(sameListingIdentity(listing(), listing({ area: 124 }))).toBe(false))
  it('farklı mahalleyi reddeder', () => expect(sameListingIdentity(listing(), listing({ neighborhood: 'Gültepe' }))).toBe(false))
  it('farklı ilan türünü reddeder', () => expect(sameListingIdentity(listing(), listing({ type: 'Kiralık' }))).toBe(false))
  it('Türkçe karakter farkını normalize eder', () => expect(sameListingIdentity(listing({ district: 'Kağıthane' }), listing({ district: 'KAGITHANE' }))).toBe(true))
})
