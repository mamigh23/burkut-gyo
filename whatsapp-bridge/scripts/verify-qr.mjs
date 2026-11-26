// Real QR check against the production application API, with temporary company
// keys, database and WhatsApp identities. No live company data is used.
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { spawn } from 'node:child_process'
import { mkdtemp, readFile, realpath, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { openDatabase } from '../../server/store.mjs'
import { createWhatsAppBridges } from '../../server/whatsapp.mjs'

const count = process.argv.includes('--two-companies') ? 2 : 1
const directory = await mkdtemp(join(tmpdir(), 'burkut-qr-check-'))
process.env.DATA_DIR = join(directory, 'app')
process.env.NODE_ENV = 'test'
for (const name of Object.keys(process.env)) if (/^BURKUT_(?:OWNER|PLATFORM_ADMIN)_/u.test(name)) delete process.env[name]
const api = await import('../../server/api.mjs')
const handler = api.createApiHandler()
const { db } = openDatabase()
const bridges = createWhatsAppBridges(db, { legacyWorkspaceId: 'istanbul', legacyToken: () => undefined })
const companies = Array.from({ length: count }, (_, i) => {
  const id = `qr-company-${i + 1}`
  db.prepare('INSERT INTO workspaces (id, display_name) VALUES (?, ?)').run(id, `QR test company ${i + 1}`)
  return { id, key: bridges.changeKey(id, true).token }
})
const states = new Map()
const reports = new Map()
const children = []
let accept
let fail
const ready = new Promise((resolve, reject) => { accept = resolve; fail = reject })
const server = createServer((request, response) => {
  const url = new URL(request.url, 'http://localhost')
  const workspace = url.searchParams.get('workspaceId')
  response.on('finish', () => {
    if (!workspace || response.statusCode !== 200) return
    const state = bridges.view(workspace, true)
    if (state.status === 'qr' && state.qr?.startsWith('data:image/png;base64,iVBOR')) {
      states.set(workspace, state)
      reports.set(workspace, (reports.get(workspace) ?? 0) + 1)
      if (companies.every((company) => (reports.get(company.id) ?? 0) >= 2)) accept()
    }
  })
  request.url = `${url.pathname.replace(/^\/api/u, '')}${url.search}`
  void handler(request, response, () => { response.writeHead(404); response.end() })
})
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
const application = `http://127.0.0.1:${server.address().port}`
const dataRoot = join(directory, 'bridge')
const timer = setTimeout(() => fail(new Error('Tüm firmaların QR kodu 75 saniyede alınamadı.')), 75_000)
try {
  for (const company of companies) {
    const child = spawn(process.execPath, [fileURLToPath(new URL('../index.mjs', import.meta.url))], {
      env: { ...process.env, INGEST_URL: application, INGEST_TOKEN: company.key, WORKSPACE_ID: company.id, BRIDGE_DATA_DIR: dataRoot, BRIDGE_RESET_AUTH: '0' },
      windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'],
    })
    children.push(child)
    child.stdout.on('data', (chunk) => process.stdout.write(chunk))
    child.stderr.on('data', (chunk) => process.stderr.write(chunk))
    child.on('error', fail)
    child.on('exit', (code) => { if (code) fail(new Error(`Test köprüsü erken durdu (${code}).`)) })
  }
  await ready
  assert.equal(states.size, count)
  assert.equal(new Set([...states.values()].map((state) => state.qr)).size, count, 'QR kodları firmalar arasında paylaşılamaz')
  const authDirectories = []
  for (const company of companies) {
    const path = join(dataRoot, 'firms', company.id, '.socket_auth', 'group-monitor-session')
    authDirectories.push(await realpath(path))
    const binding = JSON.parse(await readFile(join(dataRoot, 'firms', company.id, '.connection-scope.json'), 'utf8'))
    assert.equal(binding.workspaceId, company.id)
    const other = companies.find((item) => item.id !== company.id)
    if (other) {
      const denied = await fetch(`${application}/api/whatsapp/status?workspaceId=${other.id}`, {
        method: 'POST', headers: { Authorization: `Bearer ${company.key}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ status: 'starting' }),
      })
      assert.equal(denied.status, 401, 'Diğer firmanın QR durumuna yazılamaz')
    }
  }
  assert.equal(new Set(authDirectories).size, count, 'WhatsApp kimlik klasörleri ayrı olmalı')
  const instances = db.prepare('SELECT instance_id FROM whatsapp_bridges WHERE workspace_id LIKE ?').all('qr-company-%')
  assert.equal(new Set(instances.map((row) => row.instance_id)).size, count)
  console.log('Gerçek eş zamanlı QR kontrolü:', JSON.stringify({ companies: count, independentQR: true, independentAuthDirectories: true, independentProcesses: new Set(children.map((child) => child.pid)).size === count, heartbeatsVerified: true, crossCompanyWriteDenied: count > 1 }))
} catch (error) { console.error(error.message); process.exitCode = 1 }
finally {
  clearTimeout(timer)
  await Promise.all(children.map(async (child) => {
    if (child.exitCode !== null) return
    const exited = new Promise((resolve) => child.once('exit', resolve))
    child.kill('SIGTERM')
    await exited
  }))
  await new Promise((resolve) => server.close(resolve))
  api.closeDatabase()
  db.close()
  const checked = await realpath(directory)
  if (!checked.startsWith((await realpath(tmpdir())) + sep)) throw new Error('Test temizleme dizini doğrulanamadı.')
  await rm(resolve(checked), { recursive: true, force: true })
}
