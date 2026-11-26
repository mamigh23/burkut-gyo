import { expect, test } from '@playwright/test'

test('iki firmanın WhatsApp anahtarı, QR kodu, komutları ve ilanları ayrıdır', async ({ page, playwright, baseURL }) => {
  await expect(await page.request.post('/api/auth/login', { data: { email: 'platform@burkut.test', password: 'PlatformTest2026!' } })).toBeOK()
  const initialPassword = 'WhatsAppTestFirmasi2026!'
  const createCompany = async (name: string, email: string) => {
    const response = await page.request.post('/api/platform/companies', { data: { name, region: 'İstanbul', userLimit: 3 } })
    await expect(response).toBeOK()
    const { company } = await response.json()
    await expect(await page.request.post(`/api/platform/companies/${company.id}/users`, { data: { name, email, password: initialPassword, role: 'owner' } })).toBeOK()
    return String(company.id)
  }
  const firmA = await createCompany('WhatsApp Birinci Firma', 'wa-owner-one@burkut.test')
  const firmB = await createCompany('WhatsApp İkinci Firma', 'wa-owner-two@burkut.test')
  const member = { name: 'WhatsApp Danışmanı', email: 'wa-member@burkut.test', password: initialPassword, role: 'member' }
  await expect(await page.request.post(`/api/platform/companies/${firmA}/users`, { data: member })).toBeOK()
  const ownerA = await playwright.request.newContext({ baseURL })
  const ownerB = await playwright.request.newContext({ baseURL })
  const advisor = await playwright.request.newContext({ baseURL })
  try {
    await expect(await ownerA.post('/api/auth/login', { data: { email: 'wa-owner-one@burkut.test', password: initialPassword } })).toBeOK()
    await expect(await ownerB.post('/api/auth/login', { data: { email: 'wa-owner-two@burkut.test', password: initialPassword } })).toBeOK()
    await expect(await advisor.post('/api/auth/login', { data: member })).toBeOK()
    await page.context().addCookies((await ownerA.storageState()).cookies)
    await page.goto('/')
    await page.getByRole('button', { name: 'WhatsApp kaynak akışı' }).click()
    const dialog = page.getByRole('dialog', { name: 'WhatsApp bağlantısı' })
    await dialog.getByRole('button', { name: 'Firma anahtarı oluştur' }).click()
    const keyField = dialog.getByLabel('Firma bağlantı anahtarı', { exact: true })
    await expect(keyField).toHaveValue(/^bgyo1\./)
    const keyA = await keyField.inputValue()

    const key = (id: string) => `/api/whatsapp/key?workspaceId=${id}`
    const status = (id: string) => `/api/whatsapp/status?workspaceId=${id}`
    const commands = (verb: string, id: string) => `/api/whatsapp/${verb}?workspaceId=${id}`
    const issuedB = await ownerB.post(key(firmB))
    await expect(issuedB).toBeOK()
    const { token: keyB } = await issuedB.json()
    expect(keyA).not.toBe(keyB)
    expect((await advisor.post(key(firmA))).status()).toBe(403)
    expect((await ownerA.delete(key(firmB))).status()).toBe(403)
    expect((await ownerA.get(status(firmB))).status()).toBe(403)

    const headersA = { Authorization: `Bearer ${keyA}`, 'X-Burkut-Bridge-Id': 'test-bridge-for-company-a' }
    const headersB = { Authorization: `Bearer ${keyB}`, 'X-Burkut-Bridge-Id': 'test-bridge-for-company-b' }
    const qr = 'data:image/png;base64,AA=='
    expect((await ownerA.post(status(firmB), { headers: headersA, data: { status: 'starting' } })).status()).toBe(401)
    await expect(await ownerA.post(status(firmA), { headers: headersA, data: { status: 'qr', qr } })).toBeOK()
    await expect(await ownerB.post(status(firmB), { headers: headersB, data: { status: 'ready', account: { name: 'İkinci WhatsApp' } } })).toBeOK()
    expect(await (await ownerA.get(status(firmA))).json()).toMatchObject({ status: 'qr', qr, bridgeAccess: 'key' })
    expect(await (await advisor.get(status(firmA))).json()).toMatchObject({ status: 'qr', qr: null, canManage: false })
    expect(await (await ownerB.get(status(firmB))).json()).toMatchObject({ status: 'ready', qr: null, account: { name: 'İkinci WhatsApp' } })

    await expect(await ownerA.post(status(firmA), { headers: headersA, data: { status: 'ready' } })).toBeOK()
    expect((await advisor.post(commands('rescan', firmA))).status()).toBe(403)
    await expect(await ownerA.post(commands('rescan', firmA))).toBeOK()
    expect((await (await ownerB.post(status(firmB), { headers: headersB, data: { status: 'ready' } })).json()).command).toBeNull()
    expect((await (await ownerA.post(status(firmA), { headers: headersA, data: { status: 'ready' } })).json()).command).toBe('rescan')

    const message = { id: 'same-whatsapp-message-id', text: 'Kağıthane Çağlayan SATILIK 2+1 daire 105 m², 4.850.000 TL' }
    const delivery = (group: string) => ({ messages: [{ ...message, group }] })
    expect((await ownerA.post(`/api/ingest/${firmB}`, { headers: headersA, data: delivery('Yanlış kaynak') })).status()).toBe(401)
    await expect(await ownerA.post(`/api/ingest/${firmA}`, { headers: headersA, data: delivery('Birinci firma grubu') })).toBeOK()
    await expect(await ownerB.post(`/api/ingest/${firmB}`, { headers: headersB, data: delivery('İkinci firma grubu') })).toBeOK()
    const firstPortfolio = await (await advisor.get(`/api/workspaces/${firmA}`)).json()
    const secondPortfolio = await (await ownerB.get(`/api/workspaces/${firmB}`)).json()
    expect(firstPortfolio.listings).toHaveLength(1)
    expect(secondPortfolio.listings).toHaveLength(1)
    expect(firstPortfolio.listings[0].groups).toEqual(['Birinci firma grubu'])
    expect(secondPortfolio.listings[0].groups).toEqual(['İkinci firma grubu'])

    await dialog.getByRole('button', { name: 'Anahtarı iptal et' }).click()
    await dialog.getByRole('button', { name: 'Anahtarı iptal et' }).click()
    await expect(dialog.getByText('Firma bağlantı anahtarı iptal edildi.')).toBeVisible()
    expect((await ownerA.post(status(firmA), { headers: headersA, data: { status: 'starting' } })).status()).toBe(401)
    await expect(await ownerB.post(status(firmB), { headers: headersB, data: { status: 'ready' } })).toBeOK()
  } finally {
    await Promise.all([ownerA.dispose(), ownerB.dispose(), advisor.dispose()])
  }
})
