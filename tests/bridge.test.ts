import { mkdtempSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { EventEmitter } from 'node:events'
import { describe, expect, it } from 'vitest'

const nodeRequire = createRequire(import.meta.url)
const { createIngest } = nodeRequire('../server/ingest.mjs') as typeof import('../server/ingest.mjs')
const { openDatabase } = nodeRequire('../server/store.mjs')

const mp4 = Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from('ftypisom'), Buffer.alloc(16)]).toString('base64')
const ad = 'Kağıthane Çağlayan satılık 2+1 daire\n105 m² brüt, 4.850.000 TL, krediye uygun'

type FakeMsg = Record<string, any>
function fakeMsg(over: FakeMsg): FakeMsg {
  return { from: '120363@g.us', author: '905551@c.us', timestamp: 1_800_000_000, body: '', hasMedia: false, id: { _serialized: `id-${Math.random()}` },
    getContact: async () => ({ pushname: 'Ece Y.' }), getChat: async () => ({ name: 'Kağıthane Gayrimenkul' }), ...over }
}

async function setup() {
  process.env.DATA_DIR = mkdtempSync(join(tmpdir(), 'burkut-bridge-'))
  const { db, mediaDirectory } = openDatabase()
  db.prepare("INSERT INTO workspaces (id, display_name) VALUES ('w1', 'Test')").run()
  const ingest = createIngest(db, mediaDirectory)
  const { IngestClient, WhatsAppGroupBridge } = await import('../whatsapp-bridge/src/bridge.mjs')
  const fetchImpl = async (_url: string, init: { body: string }) => {
    const result = ingest('w1', JSON.parse(init.body))
    return { ok: true, status: 200, json: async () => result, text: async () => '' }
  }
  const client = new EventEmitter() as any
  const quiet = { info() {}, warn() {}, error() {} }
  const bridge = new WhatsAppGroupBridge({ client, ingest: new IngestClient({ url: 'http://x', token: 't', workspaceId: 'w1', fetchImpl, log: quiet }), log: quiet })
  return { db, bridge, client }
}

describe('WhatsApp köprüsü', () => {
  it('yeni bağlantı motorunun video mesajını API üzerinden tek ilana aktarır', async () => {
    const { normalizeMessage } = nodeRequire('../whatsapp-bridge/src/socket-client.mjs')
    const { db, bridge } = await setup()
    try {
      const raw = {
        key: { remoteJid: '120363@g.us', id: 'new-engine-video', participant: '905551@s.whatsapp.net' },
        pushName: 'Ece', messageTimestamp: Math.floor(Date.now() / 1000),
        message: { videoMessage: { caption: ad, mimetype: 'video/mp4', fileName: 'daire.mp4' } },
      }
      const message = normalizeMessage(raw, {
        contentOf: (content: unknown) => content,
        chat: async () => ({ name: 'Emlak Grubu' }),
        download: async function* () { yield Buffer.from(mp4, 'base64') },
      })
      expect(await bridge.handle(message, { name: 'Emlak Grubu' })).toMatchObject({ outcome: 'created', mediaAdded: 1 })
      expect((await bridge.handle(message, { name: 'Emlak Grubu' })).outcome).toBe('duplicate-message')
      expect(db.prepare('SELECT COUNT(*) AS c FROM listings').get().c).toBe(1)
      expect(db.prepare('SELECT COUNT(*) AS c FROM listing_media').get().c).toBe(1)
    } finally { db.close() }
  })
  it('sunucu kesintisinde bekleyen mesajı yeni köprü örneğinden teslim eder', async () => {
    const { mkdtemp, readdir, rmdir, unlink } = await import('node:fs/promises')
    const { tmpdir } = await import('node:os')
    const { join } = await import('node:path')
    const { IngestOutbox } = await import('../whatsapp-bridge/src/outbox.mjs')
    const directory = await mkdtemp(join(tmpdir(), 'burkut-outbox-'))
    const message = { id: 'pending-message', text: ad, timestamp: 1800000000 }
    try {
      const offline = new IngestOutbox(directory, async () => { throw new Error('Sunucu kapalı') })
      await expect(offline.send(message)).rejects.toThrow('Sunucu kapalı')
      expect(await readdir(directory)).toHaveLength(1)
      const delivered: unknown[] = []
      const restarted = new IngestOutbox(directory, async (item: unknown) => { delivered.push(item); return { outcome: 'created' } })
      await restarted.replay()
      await restarted.replay()
      expect(delivered).toEqual([message])
      expect(await readdir(directory)).toEqual([])
    } finally {
      for (const name of await readdir(directory)) await unlink(join(directory, name))
      await rmdir(directory)
    }
  })
  it('ilan mesajını ve ardından gelen başlıksız videoyu aynı ilana bağlar', async () => {
    const { db, bridge } = await setup()
    const chat = { name: 'Kağıthane Gayrimenkul' }
    const text = fakeMsg({ body: ad })
    const video = fakeMsg({ hasMedia: true, timestamp: text.timestamp + 60, downloadMedia: async () => ({ mimetype: 'video/mp4', data: mp4, filename: 'tur.mp4' }) })
    expect((await bridge.handle(text, chat))?.outcome).toBe('created')
    expect((await bridge.handle(video, chat))?.outcome).toBe('media-attached')
    expect(db.prepare('SELECT COUNT(*) AS c FROM listing_media').get().c).toBe(1)
    expect(db.prepare('SELECT COUNT(*) AS c FROM listings WHERE id LIKE ?').get('WA-%').c).toBe(1)
    db.close()
  })

  it('15 dakikadan eski medyayı bağlamaz', async () => {
    const { db, bridge } = await setup()
    const chat = { name: 'G' }
    await bridge.handle(fakeMsg({ body: ad }), chat)
    const late = fakeMsg({ hasMedia: true, timestamp: 1_800_000_000 + 3600, downloadMedia: async () => ({ mimetype: 'video/mp4', data: mp4 }) })
    expect(await bridge.handle(late, chat)).toBeNull()
    expect(db.prepare('SELECT COUNT(*) AS c FROM listing_media').get().c).toBe(0)
    db.close()
  })

  it('açıklamadan hemen önce gelen videoyu aynı gönderenin ilanına bağlar', async () => {
    const { db, bridge } = await setup()
    const chat = { name: 'G' }
    const video = fakeMsg({ type: 'video', body: 'Dairenin videosu', hasMedia: true, downloadMedia: async () => ({ mimetype: 'video/mp4', data: mp4 }) })
    await bridge.handle(video, chat)
    const result = await bridge.handle(fakeMsg({ body: ad, timestamp: video.timestamp + 30 }), chat)
    expect(db.prepare('SELECT listing_id AS id FROM listing_media').all()).toEqual([{ id: result?.listingId }])
    db.close()
  })

  it('indirilemeyen videonun açıklamasından ilanı ve satış fiyatını çıkarır', async () => {
    const { db, bridge } = await setup()
    const caption = '🏆 YENİ DAİREMİZ SATIŞTA 🏆\n📌Kat: 10\n📌Oda: 2+1\n📌m² : 125\n📌Kredi: 2.600.000₺\n📌KAT MÜLKİYET TAPULU\n💸FİYAT 3.850.000₺💸\n📍NECİP FAZIL KISAKÜREK MAH.\nTÜM KATILIM BANKALARINA UYGUNDUR'
    const result = await bridge.handle(fakeMsg({ rawData: { caption }, hasMedia: false }), { name: 'Emlak Grubu' })
    expect(result?.outcome).toBe('created')
    const row = db.prepare('SELECT payload FROM listings WHERE id = ?').get(result?.listingId)
    expect(JSON.parse(row.payload)).toMatchObject({ type: 'Satılık', price: 3850000, rooms: '2+1', area: 125, floor: '10. kat', deed: 'Kat mülkiyetli', loan: 'Krediye uygun' })
    db.close()
  })

  it('arşivdeki grupları geçmişten tarar, grup dışı sohbeti atlar', async () => {
    const { db, bridge, client } = await setup()
    const now = Date.now() / 1000
    const archived = { name: 'Arşiv Grubu', isGroup: true, archived: true, id: { _serialized: 'a@g.us' }, fetchMessages: async () => [fakeMsg({ body: ad, timestamp: now - 3600, from: 'a@g.us' })] }
    const direct = { name: 'Kişi', isGroup: false, id: { _serialized: 'k@c.us' }, fetchMessages: async () => { throw new Error('okunmamalı') } }
    client.getChats = async () => [archived, direct]
    const totals = await bridge.backfill()
    expect(totals).toMatchObject({ groups: 1, archived: 1, messages: 1 })
    expect(db.prepare('SELECT COUNT(*) AS c FROM listings WHERE id LIKE ?').get('WA-%').c).toBe(1)
    db.close()
  })

  it('aynı mesaj tekrar gelirse çift ilan oluşturmaz', async () => {
    const { db, bridge } = await setup()
    const msg = fakeMsg({ body: ad })
    await bridge.handle(msg, { name: 'G' })
    expect((await bridge.handle(msg, { name: 'G' }))?.outcome).toBe('duplicate-message')
    db.close()
  })

  it('geçmiş isteği hata verince yerel grup önbelleğini tarar', async () => {
    const { db, bridge, client } = await setup()
    const fetchMessages = async (options?: unknown) => {
      if (options) throw new Error('Eski mesajlar yüklenemedi')
      return [fakeMsg({ body: ad, timestamp: Math.floor(Date.now() / 1000) })]
    }
    client.getChats = async () => [{ name: 'G', isGroup: true, fetchMessages }]
    expect(await bridge.backfill()).toMatchObject({ scanned: 1, limited: 1, failed: 0, messages: 1 })
    expect(db.prepare("SELECT COUNT(*) AS c FROM listings WHERE id LIKE 'WA-%'").get().c).toBe(1)
    db.close()
  })

  it('bağlı hesaptan gruba gönderilen canlı ilanı işler ve özel sohbeti atlar', async () => {
    const { db, bridge } = await setup()
    const ownMessage = { body: ad, fromMe: true, from: '123@c.us' }
    await bridge.handleLive(fakeMsg({ ...ownMessage, to: '456@c.us' }))
    await bridge.handleLive(fakeMsg({ ...ownMessage, to: '789@g.us' }))
    expect(db.prepare("SELECT COUNT(*) AS c FROM listings WHERE id LIKE 'WA-%'").get().c).toBe(1)
    db.close()
  })
})
