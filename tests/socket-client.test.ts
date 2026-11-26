import { EventEmitter } from 'node:events'
import { mkdtempSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createRequire } from 'node:module'
import { expect, it, vi } from 'vitest'
const require = createRequire(import.meta.url)
const { GroupHistory } = require('../whatsapp-bridge/src/history.mjs')
const { archiveAuth, closePolicy, normalizeMessage, WhatsAppSocketClient } = require('../whatsapp-bridge/src/socket-client.mjs')

const now = Math.floor(Date.now() / 1000)
const raw = (over = {}) => ({ key: { remoteJid: 'first@g.us', id: 'one', participant: '905551@s.whatsapp.net' }, pushName: 'Ece', messageTimestamp: now, message: { conversation: 'Satılık 2+1 100 m² daire 3.000.000 TL' }, ...over })
const flush = () => new Promise((resolve) => setImmediate(resolve))
const contentOf = (content: any): any => content.ephemeralMessage ? contentOf(content.ephemeralMessage.message) : content
const options = (download = async () => []) => ({ contentOf, download, chat: () => ({ name: 'G' }), ownUser: { id: '90555:1@s.whatsapp.net', name: 'Ofis' } })

it('grup metnini ve videonun açıklamasını alır, özel sohbetleri dışarıda bırakır', async () => {
  const message = normalizeMessage(raw(), options())
  expect(message.body).toContain('3.000.000')
  expect(message.id._serialized).toBe('wa:first@g.us:one')
  expect(await message.getContact()).toEqual({ pushname: 'Ece' })
  const video = normalizeMessage(raw({ message: { ephemeralMessage: { message: { videoMessage: { caption: 'Satılık 2+1', mimetype: 'video/mp4', fileName: 'daire.mp4' } } } } }), options(async function* () { yield Buffer.from('media') }))
  expect(video.body).toBe('Satılık 2+1')
  expect(await video.downloadMedia()).toEqual({ filename: 'daire.mp4', mimetype: 'video/mp4', data: Buffer.from('media').toString('base64') })
  expect(normalizeMessage(raw({ key: { remoteJid: 'person@s.whatsapp.net', id: 'one' } }), options())).toBeNull()
})

it('büyük medya dosyasını indirmeden reddeder, büyüyen akışı da sınırlar', async () => {
  const download = vi.fn(async function* () { yield Buffer.alloc(40 * 1024 * 1024 + 1) })
  const video = (fileLength: number) => raw({ message: { videoMessage: { mimetype: 'video/mp4', fileLength } } })
  expect(await normalizeMessage(video(50 * 1024 * 1024), options(download)).downloadMedia()).toBeNull()
  expect(download).not.toHaveBeenCalled()
  expect(await normalizeMessage(video(0), options(download)).downloadMedia()).toBeNull()
})

it('firmaların grup geçmişlerini ayırır ve özel mesajları diske yazmaz', () => {
  const path = mkdtempSync(join(tmpdir(), 'burkut-socket-history-'))
  const first = new GroupHistory(join(path, 'first', 'history.sqlite'))
  const second = new GroupHistory(join(path, 'second', 'history.sqlite'))
  try {
    first.remember(raw())
    first.remember(raw())
    expect(first.remember(raw({ key: { remoteJid: 'private@s.whatsapp.net', id: 'two' } }))).toBe(false)
    expect(first.remember(raw({ messageTimestamp: now - 90 * 86400 }))).toBe(false)
    expect(first.list('first@g.us')).toHaveLength(1)
    expect(second.list('first@g.us')).toEqual([])
    expect(first.get(raw().key).message).toEqual(raw().message)
  } finally { first.close(); second.close() }
  const restarted = new GroupHistory(join(path, 'first', 'history.sqlite'))
  try { expect(restarted.list('first@g.us')).toHaveLength(1) } finally { restarted.close() }
})

it('çıkışta yalnızca seçili firmanın kimliğini kaldırır', async () => {
  const { mkdir, writeFile } = await import('node:fs/promises')
  const path = mkdtempSync(join(tmpdir(), 'burkut-auth-'))
  await mkdir(join(path, 'first'))
  await mkdir(join(path, 'other'))
  await writeFile(join(path, 'first', 'creds.json'), '{}')
  expect(await archiveAuth(join(path, 'first'))).toBe(true)
  expect(await archiveAuth(join(path, 'first'))).toBe(false)
  expect(readdirSync(path)).toContain('other')
  expect(readdirSync(path).filter((name) => name.startsWith('first-previous-'))).toHaveLength(1)
})

it('ağ kesintisini yeniden dener, eşleştirme sonrasında kimliği korur ve çakışmada durur', () => {
  expect(closePolicy(408)).toMatchObject({ retry: true, reset: false })
  expect(closePolicy(515)).toEqual({ retry: true, delay: 1000, reset: false })
  expect(closePolicy(401)).toMatchObject({ retry: true, reset: true })
  expect(closePolicy(440)).toMatchObject({ retry: false, reset: false })
  expect(closePolicy(403)).toMatchObject({ retry: false })
})

it('QR, oturum ve geçmiş olaylarını işler; kapandıktan sonra eski olayları çalıştırmaz', async () => {
  const path = mkdtempSync(join(tmpdir(), 'burkut-socket-events-'))
  const history = new GroupHistory(join(path, 'history.sqlite'))
  const socket = { ev: new EventEmitter(), user: { id: '905551234567:1@s.whatsapp.net', name: 'Ofis' }, end: vi.fn(),
    groupFetchAllParticipating: vi.fn(async () => ({ 'first@g.us': { subject: 'Emlak' } })), fetchMessageHistory: vi.fn(async () => {}) }
  const saveCreds = vi.fn(async () => {})
  const makeSocket = vi.fn(() => socket)
  const client = new WhatsAppSocketClient({ authDirectory: join(path, 'auth'), history, loadAuth: async () => ({ state: {}, saveCreds }), makeSocket, contentOf, download: async () => [], logger: {}, browser: ['Windows', 'Desktop', '10'] })
  const qr = vi.fn()
  const ready = vi.fn()
  const live = vi.fn()
  const disconnected = vi.fn()
  const error = vi.fn()
  client.on('qr', qr); client.on('ready', ready); client.on('message_create', live); client.on('disconnected', disconnected); client.on('bridge_error', error)
  try {
    await client.initialize()
    socket.ev.emit('connection.update', { qr: 'test-qr' })
    socket.ev.emit('creds.update', {})
    socket.ev.emit('messaging-history.set', { chats: [{ id: 'first@g.us', name: 'Emlak' }], messages: [raw()] })
    await flush()
    expect(qr).toHaveBeenCalledWith('test-qr')
    expect(saveCreds).toHaveBeenCalledOnce()
    expect(history.list('first@g.us')).toHaveLength(1)
    socket.ev.emit('connection.update', { connection: 'open' })
    await flush()
    expect(ready).toHaveBeenCalledOnce()
    expect(client.info.wid.user).toBe('905551234567')
    socket.ev.emit('messages.upsert', { type: 'notify', messages: [raw()] })
    await flush()
    expect(live).toHaveBeenCalledOnce()
    const chats = await client.getChats()
    expect(chats[0].name).toBe('Emlak')
    expect(await chats[0].fetchMessages()).toHaveLength(1)
    expect(await chats[0].syncHistory()).toBe(true)
    expect(await chats[0].syncHistory()).toBe(false)
    expect(socket.fetchMessageHistory).toHaveBeenCalledOnce()
    expect(makeSocket.mock.calls[0][0]).toMatchObject({ syncFullHistory: true, markOnlineOnConnect: false })
    await client.destroy()
    socket.ev.emit('connection.update', { qr: 'stale', connection: 'close', lastDisconnect: { error: { output: { statusCode: 401 } } } })
    socket.ev.emit('messages.upsert', { messages: [raw()] })
    await flush()
    expect(qr).toHaveBeenCalledOnce()
    expect(live).toHaveBeenCalledOnce()
    expect(disconnected).not.toHaveBeenCalled()
    expect(error).not.toHaveBeenCalled()
    expect(socket.end).toHaveBeenCalledOnce()
  } finally { await client.destroy(); history.close() }
})
