import { mkdtempSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { createRequire } from 'node:module'
const nodeRequire = createRequire(import.meta.url)
const { createIngest, parseListingMessage, splitWhatsAppExport } = nodeRequire('../server/ingest.mjs') as typeof import('../server/ingest.mjs')
const { openDatabase } = nodeRequire('../server/store.mjs')

const mp4 = Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from('ftypisom'), Buffer.alloc(16)]).toString('base64')
const ad = 'Kağıthane Çağlayan satılık 2+1 daire\n105 m² brüt, 4.850.000 TL, krediye uygun, asansör'

function setup() {
  process.env.DATA_DIR = mkdtempSync(join(tmpdir(), 'burkut-ingest-'))
  const { db, mediaDirectory } = openDatabase()
  db.prepare("INSERT INTO workspaces (id, display_name) VALUES ('w1', 'Test')").run()
  return { db, mediaDirectory, ingest: createIngest(db, mediaDirectory) }
}

describe('parseListingMessage', () => {
  it('ilan alanlarını çıkarır', () => {
    const parsed = parseListingMessage(ad, [{ district: 'Kağıthane', neighborhood: 'Çağlayan' }])
    expect(parsed).toMatchObject({ type: 'Satılık', property: 'Daire', rooms: '2+1', area: 105, price: 4850000, district: 'Kağıthane', neighborhood: 'Çağlayan', loan: 'Krediye uygun' })
  })
  it('eksik alanda neden döner, tahmin etmez', () => {
    expect(parseListingMessage('Satılık güzel daire, arayın', []).reason).toMatch(/Eksik alan/)
  })
  it('işlem türü ve para birimi yazılmamış ilanı kaydeder', () => {
    expect(parseListingMessage('Esenyurt 2+1\n100 m²\n💰 3.250.000', [], { allowPartial: true }))
      .toMatchObject({ type: 'Belirtilmemiş', property: 'Daire', rooms: '2+1', area: 100, price: 3250000 })
    expect(parseListingMessage('Esenyurt 2+1\n100 m²\nDaire arıyorum', [], { allowPartial: true }))
      .toMatchObject({ reason: 'Alıcı veya kiracı talebi.' })
  })
})

describe('splitWhatsAppExport', () => {
  it('çok satırlı mesajları birleştirir', () => {
    const rows = splitWhatsAppExport('12.03.2026 10:15 - Ece Y.: Kağıthane satılık 2+1\n105 m²\n12.03.2026 10:16 - Ali: tamam')
    expect(rows).toHaveLength(2)
    expect(rows[0].text).toContain('105 m²')
  })
})

describe('ingest', () => {
  it('eksik ilanı saklar ve eski kaynak fiyatını güncel fiyatın üzerine yazmaz', () => {
    const { db, ingest } = setup()
    const result = ingest('w1', { messages: [
      { id: 'partial', group: 'G', text: 'Satılık daire, detaylar için arayın' },
      { id: 'new', group: 'G', text: ad, timestamp: 1800000000 },
      { id: 'old', group: 'G2', text: ad.replace('4.850.000', '4.700.000'), timestamp: 1799999000 },
    ] })
    expect(result.summary).toMatchObject({ created: 2, matched: 1 })
    const read = (id: string) => JSON.parse(db.prepare('SELECT payload FROM listings WHERE id = ?').get(id).payload)
    expect(read(result.results[0].listingId)).toMatchObject({ price: 0, area: 0, neighborhood: 'Belirtilmemiş' })
    expect(read(result.results[1].listingId)).toMatchObject({ price: 4850000, groups: ['G', 'G2'] })
    db.close()
  })
  it('onaysız ilan ve video oluşturur, tekrarı tekilleştirir', () => {
    const { db, mediaDirectory, ingest } = setup()
    const first = ingest('w1', { messages: [{ id: 'm1', group: 'Grup A', sender: 'Ece Y.', text: ad, media: [{ name: 'tur.mp4', mimeType: 'video/mp4', dataBase64: mp4 }] }] })
    expect(first.summary).toMatchObject({ created: 1, skipped: 0 })
    expect(first.results[0].mediaAdded).toBe(1)
    const media = db.prepare('SELECT storage_name AS s, mime_type AS m FROM listing_media').all()
    expect(media).toHaveLength(1)
    expect(existsSync(join(mediaDirectory, 'w1', media[0].s))).toBe(true)

    const replay = ingest('w1', { messages: [{ id: 'm1', group: 'Grup A', sender: 'Ece Y.', text: ad }] })
    expect(replay.summary.duplicates).toBe(1)

    const second = ingest('w1', { messages: [{ id: 'm2', group: 'Grup B', sender: 'Burak T.', text: ad.replace('105', '100').replace('4.850.000', '4.700.000') }] })
    expect(second.summary.matched).toBe(1)
    expect(db.prepare('SELECT COUNT(*) AS c FROM listings').get().c).toBe(1)
    const payload = JSON.parse(db.prepare('SELECT payload FROM listings').get().payload)
    expect(payload.price).toBe(4700000)
    expect(payload.groups).toEqual(['Grup A', 'Grup B'])
    db.close()
  })
  it('villa ilanını alır ve sohbet mesajını atlar', () => {
    const { db, ingest } = setup()
    const result = ingest('w1', { messages: [{ id: 'a', group: 'G', sender: 'X', text: 'Satılık villa Beykoz 5+2 300 m² 20.000.000 TL Acarlar mahallesi' }, { id: 'b', group: 'G', sender: 'X', text: 'Merhaba, günaydın herkese iyi çalışmalar' }] })
    expect(result.summary).toMatchObject({ created: 1, skipped: 1 })
    db.close()
  })
  it('yeniden taramada daha önce eklenen ilana medyayı ekler ve dosyayı çoğaltmaz', () => {
    const { db, ingest } = setup()
    const message = { id: 'video-replay', group: 'G', text: ad }
    const first = ingest('w1', { messages: [message] })
    const retry = { ...message, media: [{ name: 'tur.mp4', mimeType: 'video/mp4', dataBase64: mp4 }] }
    expect(ingest('w1', { messages: [retry] }).results[0]).toMatchObject({ outcome: 'media-attached', listingId: first.results[0].listingId, mediaAdded: 1 })
    expect(ingest('w1', { messages: [retry] }).summary).toMatchObject({ attached: 0, duplicates: 1 })
    expect(db.prepare('SELECT COUNT(*) AS c FROM listing_media').get().c).toBe(1)
    db.close()
  })
})
