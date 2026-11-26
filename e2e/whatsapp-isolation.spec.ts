import { expect, test } from '@playwright/test'
import { fork, type ChildProcess } from 'node:child_process'
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

type Worker = { process: ChildProcess; ready: any; call: (type: string, payload?: object) => Promise<any>; close: () => Promise<void> }
async function startWorker(key: string, baseURL: string, root: string): Promise<Worker> {
  const process = fork(fileURLToPath(new URL('../tests/fixtures/company-bridge.mjs', import.meta.url)), [], {
    env: { ...globalThis.process.env, INGEST_TOKEN: key, INGEST_URL: baseURL, BRIDGE_DATA_DIR: root },
    windowsHide: true, stdio: ['ignore', 'ignore', 'pipe', 'ipc'],
  })
  let stderr = ''
  process.stderr?.on('data', (chunk) => { stderr = `${stderr}${chunk}`.slice(-2000) })
  let sequence = 0
  const call = (type: string, payload = {}) => new Promise<any>((resolve, reject) => {
    const rpc = ++sequence
    const timer = setTimeout(() => { cleanup(); reject(new Error(`Bridge ${type} timed out: ${stderr}`)) }, 20_000)
    const cleanup = () => { clearTimeout(timer); process.off('message', receive); process.off('exit', died) }
    const receive = (message: any) => { if (message.rpc !== rpc) return; cleanup(); message.error ? reject(new Error(message.error)) : resolve(message.result) }
    const died = (code: number | null) => { cleanup(); reject(new Error(`Bridge stopped ${code}: ${stderr}`)) }
    process.on('message', receive); process.once('exit', died)
    process.send({ rpc, type, ...payload })
  })
  const ready = await new Promise<any>((resolve, reject) => {
    const timer = setTimeout(() => { cleanup(); process.kill(); reject(new Error(`Bridge startup timed out: ${stderr}`)) }, 15_000)
    const cleanup = () => { clearTimeout(timer); process.off('message', receive); process.off('exit', died) }
    const receive = (message: any) => { if (!message.ready) return; cleanup(); resolve(message) }
    const died = (code: number | null) => { cleanup(); reject(new Error(`Bridge startup failed ${code}: ${stderr}`)) }
    process.on('message', receive); process.once('exit', died)
  })
  return { process, ready, call, close: async () => {
    if (process.exitCode !== null) return
    try { await call('stop') } catch { process.kill() }
    if (process.exitCode === null) await new Promise<void>((resolve) => process.once('exit', () => resolve()))
  } }
}

test('iki ayrı köprü süreci aynı mesaj kimliği, grup, medya ve bekleyen kuyrukla birbirine veri sızdırmaz', async ({ playwright, browser, baseURL }) => {
  test.setTimeout(90_000)
  const root = await mkdtemp(join(tmpdir(), 'burkut-isolation-'))
  const platform = await playwright.request.newContext({ baseURL })
  const ownerA = await playwright.request.newContext({ baseURL })
  const ownerB = await playwright.request.newContext({ baseURL })
  const workers: Worker[] = []
  try {
    await expect(await platform.post('/api/auth/login', { data: { email: 'platform@burkut.test', password: 'PlatformTest2026!' } })).toBeOK()
    const createFirm = async (name: string, owner: typeof ownerA, email: string) => {
      const created = await platform.post('/api/platform/companies', { data: { name, region: 'İstanbul', userLimit: 3 } })
      await expect(created).toBeOK()
      const { company } = await created.json()
      const password = 'IsolationCompany2026!'
      await expect(await platform.post(`/api/platform/companies/${company.id}/users`, { data: { name, email, password, role: 'owner' } })).toBeOK()
      await expect(await owner.post('/api/auth/login', { data: { email, password } })).toBeOK()
      const issued = await owner.post(`/api/whatsapp/key?workspaceId=${company.id}`)
      await expect(issued).toBeOK()
      return { id: company.id as string, token: (await issued.json()).token as string }
    }
    const a = await createFirm('A İzolasyon Firması', ownerA, 'isolation-a@burkut.test')
    const b = await createFirm('B İzolasyon Firması', ownerB, 'isolation-b@burkut.test')
    const started = await Promise.allSettled([startWorker(a.token, baseURL!, root), startWorker(b.token, baseURL!, root)])
    for (const result of started) if (result.status === 'fulfilled') workers.push(result.value)
    const failure = started.find((result) => result.status === 'rejected')
    if (failure?.status === 'rejected') throw failure.reason
    const [workerA, workerB] = workers
    expect(workerA.ready.pid).not.toBe(workerB.ready.pid)
    for (const field of ['authDirectory', 'historyFile', 'outboxDirectory', 'authFingerprint', 'bridgeId']) expect(workerA.ready[field]).not.toBe(workerB.ready[field])
    await expect(startWorker(a.token, baseURL!, root)).rejects.toThrow('409')

    const ad = 'Kağıthane Çağlayan satılık 2+1 daire 105 m² 4.850.000 TL'
    const bytes = Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from('ftypisom'), Buffer.alloc(16)])
    const media = bytes.toString('base64')
    await Promise.all([workerA.call('deliver', { id: 'same-id', text: ad, media, sender: 'A Danışmanı' }), workerB.call('deliver', { id: 'same-id', text: ad, media, sender: 'B Danışmanı' })])
    const portfolio = async (owner: typeof ownerA, id: string) => {
      const response = await owner.get(`/api/workspaces/${id}`)
      await expect(response).toBeOK()
      return response.json()
    }
    let [first, second] = await Promise.all([portfolio(ownerA, a.id), portfolio(ownerB, b.id)])
    expect(first.listings).toHaveLength(1); expect(second.listings).toHaveLength(1)
    expect(first.listings[0].poster).toBe('A Danışmanı'); expect(second.listings[0].poster).toBe('B Danışmanı')
    const mediaA = first.listings[0].media[0]
    const mediaB = second.listings[0].media[0]
    expect(mediaA.id).not.toBe(mediaB.id)
    expect(await (await ownerA.get(mediaA.url)).body()).toEqual(bytes)
    expect(await (await ownerB.get(mediaB.url)).body()).toEqual(bytes)
    expect((await ownerB.get(mediaA.url)).status()).toBe(403)
    expect((await ownerA.get(mediaB.url)).status()).toBe(403)
    expect((await ownerB.get(`/api/workspaces/${b.id}/media/${mediaA.id}`)).status()).toBe(404)
    expect((await ownerA.get(`/api/workspaces/${b.id}`)).status()).toBe(403)
    expect((await ownerB.get(`/api/workspaces/${a.id}/listings/${first.listings[0].id}`)).status()).toBe(403)

    await Promise.all([workerA.call('deliver', { id: 'same-id', text: ad, media }), workerB.call('deliver', { id: 'same-id', text: ad, media })])
    await workerA.call('deliver', { id: 'price-change', text: ad.replace('4.850.000', '4.500.000'), timestamp: Math.floor(Date.now() / 1000) + 5 })
    ;[first, second] = await Promise.all([portfolio(ownerA, a.id), portfolio(ownerB, b.id)])
    expect(first.listings).toHaveLength(1); expect(second.listings).toHaveLength(1)
    expect(first.listings[0].price).toBe(4500000); expect(second.listings[0].price).toBe(4850000)
    expect(first.listings[0].media).toHaveLength(1); expect(second.listings[0].media).toHaveLength(1)
    expect(Object.values(second.events).flat().some((event: any) => event.price === 4500000)).toBe(false)

    const contextA = await browser.newContext({ baseURL, storageState: await ownerA.storageState() })
    const contextB = await browser.newContext({ baseURL, storageState: await ownerB.storageState() })
    try {
      const [pageA, pageB] = await Promise.all([contextA.newPage(), contextB.newPage()])
      await Promise.all([pageA.goto('/'), pageB.goto('/')])
      await expect(pageA.locator('.listing-card')).toHaveCount(1)
      await expect(pageB.locator('.listing-card')).toHaveCount(1)
      await expect(pageA.locator('.listing-card')).toContainText('4.500.000')
      await expect(pageB.locator('.listing-card')).toContainText('4.850.000')
      await expect(pageB.locator('.listing-card')).not.toContainText('4.500.000')
      await Promise.all([pageA.getByRole('button', { name: 'WhatsApp kaynak akışı' }).click(), pageB.getByRole('button', { name: 'WhatsApp kaynak akışı' }).click()])
      await expect(pageA.getByRole('dialog', { name: 'WhatsApp bağlantısı' })).toContainText('A İzolasyon Firması')
      await expect(pageB.getByRole('dialog', { name: 'WhatsApp bağlantısı' })).toContainText('B İzolasyon Firması')
      await expect(pageA.getByRole('dialog')).not.toContainText('B İzolasyon Firması')
      await expect(pageB.getByRole('dialog')).not.toContainText('A İzolasyon Firması')
    } finally { await Promise.all([contextA.close(), contextB.close()]) }

    const headersA = { Authorization: `Bearer ${a.token}`, 'X-Burkut-Bridge-Id': workerA.ready.bridgeId }
    const headersB = { Authorization: `Bearer ${b.token}`, 'X-Burkut-Bridge-Id': workerB.ready.bridgeId }
    expect((await ownerA.post(`/api/ingest/${b.id}`, { headers: headersA, data: { messages: [{ id: 'wrong', group: 'G', text: ad }] } })).status()).toBe(401)
    expect((await ownerB.post(`/api/ingest/${a.id}`, { headers: headersB, data: { messages: [{ id: 'wrong', group: 'G', text: ad }] } })).status()).toBe(401)
    expect((await ownerB.post(`/api/ingest/${b.id}`, { headers: { ...headersB, 'X-Burkut-Bridge-Id': workerA.ready.bridgeId }, data: { text: ad } })).status()).toBe(403)

    await Promise.all([workerA.call('offline', { value: true }), workerB.call('offline', { value: true })])
    const queuedTime = Math.floor(Date.now() / 1000)
    const queued = await Promise.all([
      workerA.call('deliver', { id: 'same-queued-id', text: 'Beykoz Acarlar satılık villa 5+2 300 m² 20.000.000 TL', media, timestamp: queuedTime }),
      workerB.call('deliver', { id: 'same-queued-id', text: 'Beykoz Acarlar satılık villa 5+2 300 m² 24.000.000 TL', media, timestamp: queuedTime }),
    ])
    expect(queued[0].pending).toHaveLength(1); expect(queued[1].pending).toHaveLength(1)
    expect(queued[0].pending[0]).toBe(queued[1].pending[0])
    expect((await portfolio(ownerA, a.id)).listings).toHaveLength(1)
    expect((await portfolio(ownerB, b.id)).listings).toHaveLength(1)
    await workerA.call('offline', { value: false })
    expect((await workerA.call('replay')).pending).toEqual([])
    expect((await workerB.call('snapshot')).pending).toHaveLength(1)
    expect((await portfolio(ownerA, a.id)).listings).toHaveLength(2)
    expect((await portfolio(ownerB, b.id)).listings).toHaveLength(1)
    await workerB.call('offline', { value: false })
    await workerB.call('replay')
    const bVilla = (await portfolio(ownerB, b.id)).listings.find((listing: any) => listing.property === 'Villa')
    expect(bVilla.price).toBe(24000000)

    await expect(await ownerA.post(`/api/whatsapp/disconnect?workspaceId=${a.id}`)).toBeOK()
    expect((await workerB.call('poll')).command).toBeNull()
    expect((await workerA.call('poll')).command).toBe('logout')
    expect((await workerB.call('snapshot')).online).toBe(true)
    expect((await readdir(workerB.ready.authDirectory))).toContain('creds.json')
    await workerB.call('deliver', { id: 'after-other-logout', text: 'Beykoz Acarlar satılık villa 5+2 300 m² 23.000.000 TL', timestamp: Math.floor(Date.now() / 1000) + 15 })
    expect((await portfolio(ownerB, b.id)).listings.find((listing: any) => listing.property === 'Villa').price).toBe(23000000)
    await expect(await ownerA.delete(`/api/whatsapp/key?workspaceId=${a.id}`)).toBeOK()
    expect((await ownerB.post(`/api/whatsapp/check?workspaceId=${b.id}`, { headers: headersB })).status()).toBe(200)
    expect((await workerB.call('poll')).online).toBe(true)

    // A clean process restart keeps B's auth identity and cache, with no A data.
    const beforeRestart = await workerB.call('snapshot')
    await workerB.close()
    const restarted = await startWorker(b.token, baseURL!, root)
    workers.push(restarted)
    expect(restarted.ready.authFingerprint).toBe(beforeRestart.authFingerprint)
    expect(restarted.ready.cached).toBe(beforeRestart.cached)
    const rows = await readdir(join(root, 'firms'))
    expect(rows.sort()).toEqual([a.id, b.id].sort())
    const scope = JSON.parse(await readFile(join(root, 'firms', b.id, '.connection-scope.json'), 'utf8'))
    expect(scope.workspaceId).toBe(b.id)
  } finally {
    await Promise.allSettled(workers.map((worker) => worker.close()))
    await Promise.all([platform.dispose(), ownerA.dispose(), ownerB.dispose()])
    await rm(root, { recursive: true, force: true })
  }
})
