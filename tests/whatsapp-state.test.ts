import { mkdtempSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it } from 'vitest'

const nodeRequire = createRequire(import.meta.url)
const { openDatabase } = nodeRequire('../server/store.mjs')
const { createWhatsAppBridges } = nodeRequire('../server/whatsapp.mjs')
const bridgeId = 'whatsapp-instance-one'
const secondId = 'whatsapp-instance-two'
const qr = 'data:image/png;base64,AA=='

function setup() {
  const oldDirectory = process.env.DATA_DIR
  process.env.DATA_DIR = mkdtempSync(join(tmpdir(), 'burkut-whatsapp-test-'))
  const { db } = openDatabase()
  const second = openDatabase()
  if (oldDirectory === undefined) delete process.env.DATA_DIR
  else process.env.DATA_DIR = oldDirectory
  db.exec("INSERT INTO workspaces (id, display_name) VALUES ('istanbul', 'İstanbul'), ('second-firm', 'İkinci Firma')")
  const options = { legacyWorkspaceId: 'istanbul', legacyToken: () => 'legacy-test-key' }
  return { db, second: second.db, primaryBridge: createWhatsAppBridges(db, options), otherWorker: createWhatsAppBridges(second.db, options) }
}

it('sunucu süreçleri QR ve komutları firma bazında paylaşır, aynı firmada ikinci köprüyü reddeder', () => {
  const { db, second, primaryBridge, otherWorker } = setup()
  try {
    const company = 'second-firm'
    const { token } = primaryBridge.changeKey(company, true)
    const auth = `Bearer ${token}`
    expect(primaryBridge.report(company, auth, bridgeId, { status: 'qr', qr }, 1_000).status).toBe(200)
    expect(otherWorker.view(company, true, 2_000).qr).toBe(qr)
    expect(otherWorker.view(company, false, 2_000).qr).toBeNull()
    expect(otherWorker.view('istanbul', true, 2_000).status).toBe('offline')
    expect(otherWorker.report(company, auth, secondId, { status: 'ready' }, 2_000).data.code).toBe('BRIDGE_IN_USE')
    expect(primaryBridge.report(company, auth, bridgeId, { status: 'qr', qr }, 67_000).status).toBe(200)
    expect(otherWorker.view(company, true, 67_000).qr).toBeNull()
    expect(primaryBridge.report(company, auth, bridgeId, { status: 'qr', qr }, 68_000).status).toBe(200)
    expect(otherWorker.view(company, true, 68_000).qr).toBeNull()
    primaryBridge.report(company, auth, bridgeId, { status: 'ready' }, 69_000)
    expect(otherWorker.command(company, 'rescan', 70_000).status).toBe(202)
    const first = primaryBridge.report(company, auth, bridgeId, { status: 'ready' }, 71_000).data
    expect(first.command).toBe('rescan')
    expect(primaryBridge.report(company, auth, bridgeId, { status: 'ready' }, 72_000).data.commandId).toBe(first.commandId)
    expect(primaryBridge.report(company, auth, bridgeId, { status: 'ready', ackCommandId: first.commandId }, 73_000).data.command).toBeNull()
    expect(primaryBridge.report(company, auth, bridgeId, { status: 'offline' }, 74_000).status).toBe(200)
    expect(primaryBridge.report(company, auth, secondId, { status: 'starting' }, 75_000).status).toBe(200)
  } finally { db.close(); second.close() }
})

it('İstanbul anahtarı eski köprüye açıktır ve yeni firma anahtarı eski anahtarı iptal eder', () => {
  const { db, second, primaryBridge } = setup()
  try {
    const legacy = 'Bearer legacy-test-key'
    expect(primaryBridge.authenticate('second-firm', legacy)).toBeNull()
    expect(primaryBridge.report('istanbul', legacy, undefined, { status: 'ready' }, 1_000).status).toBe(200)
    expect(primaryBridge.canIngest(primaryBridge.authenticate('istanbul', legacy), undefined, 2_000)).toBe(true)
    const { token } = primaryBridge.changeKey('istanbul', true)
    const newKey = `Bearer ${token}`
    expect(primaryBridge.authenticate('istanbul', legacy)).toBeNull()
    expect(primaryBridge.authenticate('second-firm', newKey)).toBeNull()
    expect(primaryBridge.report('istanbul', newKey, undefined, { status: 'ready' }, 3_000).status).toBe(400)
    expect(primaryBridge.report('istanbul', newKey, bridgeId, { status: 'ready' }, 3_000).status).toBe(200)
    primaryBridge.changeKey('istanbul', false)
    expect(primaryBridge.authenticate('istanbul', newKey)).toBeNull()
    expect(primaryBridge.authenticate('istanbul', legacy)).toBeNull()
    expect(primaryBridge.view('istanbul', true, 4_000).bridgeAccess).toBe('none')
  } finally { db.close(); second.close() }
})
