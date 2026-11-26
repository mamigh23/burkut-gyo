import { expect, test, type Page } from '@playwright/test'

async function login(page: Page) {
  await page.goto('/')
  await page.fill('input[type=email]', 'demo@burkut.test')
  await page.fill('input[type=password]', 'BurkutDemo2026!')
  await page.getByRole('button', { name: 'Giriş yap', exact: true }).click()
  await expect(page.locator('.listing-card').first()).toBeVisible()
}

const firstCard = (page: Page) => page.locator('.listing-card').first()
const openTeam = (page: Page) => page.getByRole('button', { name: 'Ekip ve erişim', exact: true }).click()
async function openMessageReview(page: Page) {
  await page.locator('.export-import-button').click()
  await page.getByRole('button', { name: 'Tek mesaj incele' }).click()
}

test('demo hesapla giriş yapılır ve portföy sunucudan yüklenir', async ({ page }) => {
  await login(page)
  await expect(page.locator('.listing-card')).toHaveCount(6)
  await expect(page.getByRole('button', { name: 'Bürküt GYO ana sayfa' })).toBeVisible()
  await expect(page.locator('link[rel="icon"]')).toHaveAttribute('href', '/favicon.ico?v=2')
  await expect(page.locator('.topbar .brand-emblem')).toHaveJSProperty('complete', true)
  const icon = await page.request.get('/favicon.ico?v=2')
  await expect(icon).toBeOK()
  expect(icon.headers()['content-type']).toContain('image/x-icon')
  await expect(page.locator('.topbar .office-switch')).toHaveCount(0)
})

test('hatalı adres sunucuyu durdurmaz', async ({ request }) => {
  const invalid = await request.get('/%ZZ')
  expect(invalid.status()).toBe(400)
  await expect(await request.get('/')).toBeOK()
})

test('aynı hesapta ikinci giriş ilk oturumu kapatır, davetli hesabı açık kalır', async ({ page, browser, baseURL, playwright }) => {
  await login(page)
  const secondContext = await browser.newContext({ baseURL })
  const member = await playwright.request.newContext({ baseURL })
  try {
    const invite = await page.request.post('/api/workspaces/istanbul/invitations', { data: { email: 'oturum-testi@burkut.test' } })
    await expect(invite).toBeOK()
    const { invitation } = await invite.json()
    await expect(await member.post('/api/auth/accept-invitation', { data: { token: invitation.token, name: 'Test Danışman', password: 'TestDanisman2026!' } })).toBeOK()

    const secondPage = await secondContext.newPage()
    await login(secondPage)
    expect((await page.request.get('/api/workspaces/istanbul')).status()).toBe(401)
    await expect(page.getByText('Oturumunuz sona erdi.', { exact: false })).toBeVisible({ timeout: 10_000 })
    await expect(await secondPage.request.get('/api/workspaces/istanbul')).toBeOK()
    await expect(await member.get('/api/workspaces/istanbul')).toBeOK()
  } finally {
    await secondContext.close()
    await member.dispose()
  }
})

test('fotoğrafsız ve bozuk kapaklarda marka görünür, video rozeti korunur', async ({ page }) => {
  await login(page)
  const response = await page.request.get('/api/workspaces/istanbul?limit=48')
  await expect(response).toBeOK()
  const portfolio = await response.json()
  const [photo, video, broken] = portfolio.listings
  const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+VKzsAAAAASUVORK5CYII='
  portfolio.listings = [
    { ...photo, image: png, media: [] },
    { ...video, image: '', media: [{ id: 'video-cover', name: 'Tur', type: 'video', mimeType: 'video/mp4', url: '/test-video.mp4' }] },
    { ...broken, image: '/test-broken-cover.png', media: [] },
  ]
  await page.route('**/test-broken-cover.png', (route) => route.fulfill({ status: 404 }))
  await page.route(/\/api\/workspaces\/istanbul\?/, (route) => route.fulfill({ json: portfolio }))
  await page.reload()
  const cards = page.locator('.listing-card')
  await expect(cards.nth(0).locator('.card-cover-photo')).toBeVisible()
  await expect(cards.nth(0).locator('.card-cover-brand')).toHaveCount(0)
  await expect(cards.nth(1).locator('.card-cover-brand')).toHaveText('BürkütGYO')
  await expect(cards.nth(1).locator('.card-media-count')).toHaveText('1 video')
  await expect(cards.nth(2).locator('.card-cover-brand')).toBeVisible()
})

test('ilan düzenlenir, durumu değişir ve yenilemede korunur', async ({ page }) => {
  await login(page)
  await firstCard(page).locator('.card-body').click()
  await expect(page.locator('.detail-modal')).toBeVisible()

  await page.getByRole('button', { name: /Düzenle/ }).click()
  const titleInput = page.locator('.listing-edit-form').getByLabel('Başlık')
  await titleInput.fill('E2E düzenlenmiş ilan')
  await page.locator('.listing-edit-form').getByLabel('Fiyat (TL)', { exact: true }).fill('6123000')
  await page.getByRole('button', { name: 'Değişiklikleri kaydet' }).click()

  await expect(page.locator('.listing-edit-form')).toHaveCount(0)
  await expect(page.locator('.detail-content > h2')).toHaveText('E2E düzenlenmiş ilan')
  await expect(page.locator('.detail-price-row > strong')).toContainText('6.123.000')

  await page.locator('.status-control select').selectOption('reserved')
  await expect(page.locator('.status-pill')).toHaveText('Rezerve')

  await page.locator('.detail-modal .close-button').click()
  await expect(firstCard(page).locator('h3')).toHaveText('E2E düzenlenmiş ilan')

  await page.reload()
  await expect(page.locator('.listing-card').first().locator('h3')).toHaveText('E2E düzenlenmiş ilan')
})

test('ilan silinir ve portföyden kalkar', async ({ page }) => {
  await login(page)
  const before = await page.locator('.listing-card').count()
  await firstCard(page).locator('.card-body').click()
  await page.getByRole('button', { name: /İlanı sil/ }).click()
  await page.getByRole('button', { name: 'Evet, sil' }).click()
  await expect(page.locator('.detail-modal')).toHaveCount(0)
  await expect(page.locator('.listing-card')).toHaveCount(before - 1)
})

test('seçilen çalışma alanı yenilemede korunur', async ({ page }) => {
  await login(page)
  await openTeam(page)
  await page.locator('.office-switch').click()
  await page.getByRole('button', { name: /Ankara Merkez Emlak/ }).first().click()
  await expect(page.locator('.listing-card')).toHaveCount(3)
  await page.reload()
  await expect(page.locator('.listing-card')).toHaveCount(3)
  await openTeam(page)
  await expect(page.locator('.office-switch strong')).toHaveText('Ankara Merkez Emlak')
})

test('mesajdan ilan eşleşen kaydı bulur', async ({ page }) => {
  await login(page)
  await openMessageReview(page)
  await page.locator('.intake-message textarea').fill('SATILIK 2+1 Kağıthane Çağlayan 106 m²\nFiyat: 4.900.000 TL')
  await page.getByRole('button', { name: /Alanları bul/ }).click()
  await expect(page.locator('.intake-field').filter({ hasText: 'İlçe' }).locator('input')).toHaveValue('Kağıthane')
  await expect(page.locator('.intake-field').filter({ hasText: 'Mahalle' }).locator('input')).toHaveValue('Çağlayan')
  await expect(page.locator('.duplicate-review')).toBeVisible()
})

test('sohbet dışa aktarımı adayları ve olası tekrarları listeler', async ({ page }) => {
  await login(page)
  await page.locator('.export-import-button').click()
  const content = [
    '[22.10.2026, 19:52:10] Ece Y.: SATILIK 2+1 Kağıthane Çağlayan 105 m²',
    'Fiyat: 4.850.000 TL',
    '[22.10.2026, 20:01:00] Burak T.: SATILIK 2+1 Kağıthane Çağlayan 106 m²',
    'Fiyat: 4.900.000 TL',
    '[22.10.2026, 20:09:00] Mert A.: Kiralık 1+1 Beşiktaş 72 m² 32.500 TL',
  ].join('\n')
  await page.locator('.batch-file input').setInputFiles({ name: 'sohbet.txt', mimeType: 'text/plain', buffer: Buffer.from(content) })
  await expect(page.locator('.batch-message')).toHaveCount(3)
  await expect(page.locator('.batch-duplicate-badge').first()).toBeVisible()
})

test('platform yöneticisi firma ve kullanıcı açar, kontenjanı ve firma erişimini sınırlar', async ({ page, browser, playwright, baseURL }) => {
  await page.goto('/')
  await page.getByLabel('E-posta').fill('platform@burkut.test')
  await page.getByLabel('Parola').fill('PlatformTest2026!')
  await page.getByRole('button', { name: 'Giriş yap', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Platform yönetimi' })).toBeVisible()
  await page.getByRole('button', { name: 'Yeni firma', exact: true }).click()
  await page.getByLabel('Firma adı').fill('E2E Ofis')
  await page.getByLabel('Şehir / bölge').fill('İzmir')
  await page.getByLabel('Kullanıcı limiti', { exact: true }).fill('2')
  await page.getByRole('dialog', { name: 'Yeni firma' }).getByLabel('Üyelik süresi').selectOption('unlimited')
  await page.getByRole('button', { name: 'Firma oluştur' }).click()
  await expect(page.getByRole('heading', { name: 'E2E Ofis' })).toBeVisible()
  await page.getByRole('button', { name: 'Yeni kullanıcı', exact: true }).click()
  await page.getByLabel('Ad soyad').fill('Ofis Sahibi')
  await page.getByLabel('E-posta').fill('ofis-sahibi@burkut.test')
  await page.getByLabel('Başlangıç parolası').fill('FirmaSahibi2026!')
  await expect(page.getByLabel('Firma rolü')).toHaveValue('owner')
  await page.getByRole('button', { name: 'Kullanıcı oluştur' }).click()
  await expect(page.getByRole('status').filter({ hasText: 'Ofis Sahibi için hesap oluşturuldu' })).toBeVisible()

  const tenant = await browser.newContext({ baseURL })
  const invited = await playwright.request.newContext({ baseURL })
  try {
    const ownerPage = await tenant.newPage()
    await ownerPage.goto('/')
    await ownerPage.getByLabel('E-posta').fill('ofis-sahibi@burkut.test')
    await ownerPage.getByLabel('Parola').fill('FirmaSahibi2026!')
    await ownerPage.getByRole('button', { name: 'Giriş yap', exact: true }).click()
    await expect(ownerPage.locator('.empty-state')).toBeVisible()
    const { workspaces } = await (await ownerPage.request.get('/api/session')).json()
    const [workspace] = workspaces
    expect(workspaces).toHaveLength(1)
    expect(workspace.display_name).toBe('E2E Ofis')
    const path = `/api/platform/companies/${workspace.id}`
    const invites = `/api/workspaces/${workspace.id}/invitations`
    const invite = await ownerPage.request.post(invites, { data: { email: 'davetli@burkut.test' } })
    expect(invite.status()).toBe(201)
    const { invitation } = await invite.json()
    expect((await ownerPage.request.get('/api/platform/companies')).status()).toBe(403)
    expect((await ownerPage.request.patch(path, { data: { userLimit: 99 } })).status()).toBe(403)
    expect((await ownerPage.request.post('/api/workspaces', { data: { name: 'Yetkisiz firma', region: 'İzmir', userLimit: 2 } })).status()).toBe(403)
    expect((await ownerPage.request.get('/api/workspaces/istanbul')).status()).toBe(403)
    expect((await page.request.get(`/api/workspaces/${workspace.id}`)).status()).toBe(403)
    const account = { name: 'İkinci Danışman', email: 'ikinci@burkut.test', role: 'member', password: 'DanismanTest2026!' }
    const race = await Promise.all([
      page.request.post(`${path}/users`, { data: account }),
      page.request.post(`${path}/users`, { data: { ...account, email: 'ucuncu@burkut.test' } }),
    ])
    expect(race.map((response) => response.status()).sort()).toEqual([201, 409])
    expect((await ownerPage.request.post(invites, { data: { email: 'baska@burkut.test' } })).status()).toBe(409)
    const invitedUser = { token: invitation.token, name: 'Davetli Danışman', password: 'DavetTest2026!' }
    expect((await invited.post('/api/auth/accept-invitation', { data: invitedUser })).status()).toBe(409)
    expect((await invited.post('/api/auth/login', { data: { email: 'davetli@burkut.test', password: invitedUser.password } })).status()).toBe(401)
    expect((await page.request.patch(path, { data: { userLimit: 1 } })).status()).toBe(409)
    await page.getByRole('button', { name: 'Firma ayarları', exact: true }).click()
    await page.getByLabel('Yeni kullanıcı limiti').fill('3')
    await page.getByRole('button', { name: 'Limiti kaydet' }).click()
    await expect(page.getByRole('status').filter({ hasText: 'Kullanıcı limiti güncellendi' })).toBeVisible()
    await expect(await invited.post('/api/auth/accept-invitation', { data: invitedUser })).toBeOK()
    const { company, users } = await (await page.request.get(path)).json()
    expect(company).toMatchObject({ userCount: 3, userLimit: 3 })
    expect(users).toHaveLength(3)
  } finally {
    await tenant.close()
    await invited.dispose()
  }
})

test('üyeliği dolan firma yenileme ekranına geçer ve yenilemeyle portföyü açılır', async ({ page, browser, baseURL }) => {
  await expect(await page.request.post('/api/auth/login', { data: { email: 'platform@burkut.test', password: 'PlatformTest2026!' } })).toBeOK()
  await page.goto('/')
  await page.getByRole('button', { name: 'Yeni firma', exact: true }).click()
  const newCompany = page.getByRole('dialog', { name: 'Yeni firma' })
  await newCompany.getByLabel('Firma adı').fill('Süre Test Ofisi')
  await newCompany.getByLabel('Şehir / bölge').fill('İstanbul')
  await newCompany.getByLabel('Kullanıcı limiti').fill('3')
  await newCompany.getByLabel('Üyelik süresi').selectOption('dated')
  await newCompany.locator('input[name=subscriptionEndDate]').fill('2099-12-31')
  await newCompany.getByRole('button', { name: 'Firma oluştur' }).click()
  await expect(page.getByRole('heading', { name: 'Süre Test Ofisi' })).toBeVisible()

  const companyResponse = await page.request.get('/api/platform/companies')
  const { companies } = await companyResponse.json()
  const company = companies.find((item: { name: string }) => item.name === 'Süre Test Ofisi')
  expect(company).toMatchObject({ userLimit: 3, subscriptionEndDate: '2099-12-31', subscriptionExpired: false })
  const path = `/api/platform/companies/${company.id}`
  const workspace = `/api/workspaces/${company.id}`
  const credentials = { name: 'Süre Test Kullanıcı', email: 'sure-testi@burkut.test', password: 'TenantTest2026!', role: 'owner' }
  await expect(await page.request.post(`${path}/users`, { data: credentials })).toBeOK()
  expect((await page.request.patch(path, { data: { subscriptionEndDate: '2099-02-30' } })).status()).toBe(400)

  const tenant = await browser.newContext({ baseURL })
  try {
    const ownerPage = await tenant.newPage()
    await expect(await ownerPage.request.post('/api/auth/login', { data: credentials })).toBeOK()
    const invite = await ownerPage.request.post(`${workspace}/invitations`, { data: { email: 'sure-davet@burkut.test' } })
    expect(invite.status()).toBe(201)
    const { invitation } = await invite.json()
    await ownerPage.goto('/')
    await expect(ownerPage.getByRole('heading', { name: 'İlan portföyü' })).toBeVisible()
    expect((await ownerPage.request.patch(path, { data: { subscriptionEndDate: null } })).status()).toBe(403)

    await page.getByRole('button', { name: 'Firma ayarları', exact: true }).click()
    const subscription = page.getByRole('heading', { name: 'Firma üyeliği' }).locator('..')
    await subscription.locator('input[name=subscriptionEndDate]').fill('2000-01-01')
    await subscription.getByRole('button', { name: 'Üyelik süresini kaydet' }).click()
    await expect(subscription.getByText(/Süresi doldu/)).toBeVisible()
    await expect(ownerPage.getByRole('heading', { name: 'Üyeliğinizi yenileyin' })).toBeVisible({ timeout: 12000 })
    await expect(ownerPage.getByRole('button', { name: 'WhatsApp kaynak akışı' })).toHaveCount(0)
    for (const url of [workspace, `${workspace}/media/example`, `${workspace}/members`, `/api/whatsapp/status?workspaceId=${company.id}`, `/api/invitations/${invitation.token}`]) {
      const denied = await ownerPage.request.get(url)
      expect(denied.status()).toBe(403)
      expect(await denied.json()).toMatchObject({ code: 'SUBSCRIPTION_EXPIRED' })
    }
    const deniedInvite = await page.request.post('/api/auth/accept-invitation', { data: { token: invitation.token } })
    expect(deniedInvite.status()).toBe(403)
    expect(await deniedInvite.json()).toMatchObject({ code: 'SUBSCRIPTION_EXPIRED' })
    await ownerPage.reload()
    await expect(ownerPage.getByRole('heading', { name: 'Üyeliğinizi yenileyin' })).toBeVisible()

    await subscription.getByLabel('Üyelik süresi').selectOption('unlimited')
    await subscription.getByRole('button', { name: 'Üyelik süresini kaydet' }).click()
    await expect(subscription.getByText('Süresiz üyelik', { exact: true })).toBeVisible()
    await expect(ownerPage.getByRole('heading', { name: 'İlan portföyü' })).toBeVisible({ timeout: 12000 })
    await expect(await ownerPage.request.get(workspace)).toBeOK()
    const { company: renewed } = await (await page.request.get(path)).json()
    expect(renewed).toMatchObject({ userCount: 1, userLimit: 3, subscriptionEndDate: null, subscriptionExpired: false })
  } finally {
    await tenant.close()
  }
})

test('platform kullanıcısı düzenlenir, firmadan çıkarılır ve geri eklenir', async ({ page, browser, baseURL }) => {
  await expect(await page.request.post('/api/auth/login', { data: { email: 'platform@burkut.test', password: 'PlatformTest2026!' } })).toBeOK()
  const createCompany = async (name: string) => {
    const response = await page.request.post('/api/platform/companies', { data: { name, region: 'İstanbul', userLimit: 2 } })
    await expect(response).toBeOK()
    return (await response.json()).company.id as string
  }
  const principal = await createCompany('Düzenleme Test Firması')
  const secondary = await createCompany('Diğer Test Firması')
  const member = { name: 'Test Danışmanı', email: 'duzenleme@burkut.test', password: 'DuzenlemeTest2026!', role: 'member' }
  const membersPath = `/api/platform/companies/${principal}/users`
  const created = await page.request.post(membersPath, { data: member })
  await expect(created).toBeOK()
  const { user } = await created.json()
  const userPath = `${membersPath}/${user.id}`
  await expect(await page.request.post(`/api/platform/companies/${secondary}/users`, { data: { existing: true, email: member.email, role: 'member' } })).toBeOK()

  await page.setViewportSize({ width: 1366, height: 650 })
  await page.goto('/')
  await page.getByRole('button', { name: /Düzenleme Test Firması/ }).click()
  let edit = page.getByRole('button', { name: 'Test Danışmanı düzenle' })
  await expect(edit).toBeInViewport()
  expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBeLessThanOrEqual(651)
  await edit.click()
  const editDialog = page.getByRole('dialog', { name: 'Kullanıcıyı düzenle' })
  await expect(editDialog.getByText(/tüm firmalarda güncellenir/)).toBeVisible()
  await editDialog.getByLabel('Ad soyad').fill('Güncel Danışman')
  const updatedEmail = 'guncellenen@burkut.test'
  await editDialog.getByLabel('E-posta').fill(updatedEmail)
  await editDialog.getByLabel('Firma rolü').selectOption('admin')
  await editDialog.getByRole('button', { name: 'Değişiklikleri kaydet' }).click()
  const list = page.getByRole('list', { name: 'Firma kullanıcıları' })
  await expect(list.getByText(updatedEmail)).toBeVisible()
  await expect(list.getByText('Firma yöneticisi')).toBeVisible()

  const tenant = await browser.newContext({ baseURL })
  try {
    const tenantPage = await tenant.newPage()
    expect((await tenantPage.request.post('/api/auth/login', { data: member })).status()).toBe(401)
    await expect(await tenantPage.request.post('/api/auth/login', { data: { ...member, email: updatedEmail } })).toBeOK()
    expect((await tenantPage.request.delete(userPath)).status()).toBe(403)
    await tenantPage.addInitScript((id) => localStorage.setItem('burkut-demo-workspace', JSON.stringify(id)), principal)
    await tenantPage.goto('/')
    await expect(tenantPage.getByRole('heading', { name: 'İlan portföyü' })).toBeVisible()

    await page.setViewportSize({ width: 390, height: 740 })
    const remove = page.getByRole('button', { name: 'Güncel Danışman sil' })
    await expect(remove).toBeInViewport()
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
    await remove.click()
    const confirm = page.getByRole('dialog', { name: 'Kullanıcıyı firmadan çıkar' })
    await expect(confirm.getByText('Düzenleme Test Firması')).toBeVisible()
    await confirm.getByRole('button', { name: 'Firmadan çıkar' }).click()
    await expect(page.getByText('Güncel Danışman firmadan çıkarıldı.')).toBeVisible()
    expect((await tenantPage.request.get(`/api/workspaces/${principal}`)).status()).toBe(403)
    await expect(await tenantPage.request.get(`/api/workspaces/${secondary}`)).toBeOK()
    await expect.poll(() => tenantPage.evaluate(() => JSON.parse(localStorage.getItem('burkut-demo-workspace') ?? 'null')), { timeout: 12000 }).toBe(secondary)

    await page.getByRole('button', { name: 'Yeni kullanıcı', exact: true }).click()
    const add = page.getByRole('dialog', { name: 'Yeni kullanıcı' })
    await add.getByLabel('Mevcut hesabı ekle').check()
    await add.getByLabel('E-posta').fill(updatedEmail)
    await add.getByRole('button', { name: 'Hesabı firmaya ekle' }).click()
    await expect(list.getByText(updatedEmail)).toBeVisible()
    await expect(await tenantPage.request.get(`/api/workspaces/${principal}`)).toBeOK()
  } finally {
    await tenant.close()
  }
})

test('yeni ofiste kaynak grubu elle yazılarak ilan eklenir', async ({ page }) => {
  const admin = await page.request.post('/api/auth/login', { data: { email: 'platform@burkut.test', password: 'PlatformTest2026!' } })
  await expect(admin).toBeOK()
  const created = await page.request.post('/api/platform/companies', { data: { name: 'İlan Test Ofisi', region: 'İzmir', userLimit: 1 } })
  const { company } = await created.json()
  const email = 'ilan-testi@burkut.test'
  const password = 'FirmaSahibi2026!'
  await expect(await page.request.post(`/api/platform/companies/${company.id}/users`, { data: { name: 'İlan Testi', email, password, role: 'owner' } })).toBeOK()
  await expect(await page.request.post('/api/auth/login', { data: { email, password } })).toBeOK()
  await page.goto('/')
  await expect(page.locator('.empty-state')).toBeVisible()
  await expect(page.locator('.empty-state')).toBeVisible()

  await openMessageReview(page)
  await page.locator('.intake-message textarea').fill('SATILIK 3+1 Bornova 140 m²\nFiyat: 6.250.000 TL')
  await page.getByRole('button', { name: /Alanları bul/ }).click()
  await page.locator('.intake-field').filter({ hasText: 'İlçe' }).locator('input').fill('Bornova')
  await page.locator('.intake-field').filter({ hasText: 'Mahalle' }).locator('input').fill('Evka 3')
  await page.locator('.intake-field').filter({ hasText: 'Kaynak grup' }).locator('input').fill('Bornova Emlak Ağı')
  await page.locator('.intake-field').filter({ hasText: 'Paylaşan kişi' }).locator('input').fill('Test Danışman')
  await page.getByRole('button', { name: /Portföye ekle/ }).click()

  await expect(page.locator('.intake-modal')).toHaveCount(0)
  await expect(page.locator('.listing-card')).toHaveCount(1)
  await page.reload()
  await expect(page.locator('.listing-card')).toHaveCount(1)
})

test('profil hesabı açık tutar, yalnızca profil sayfasından çıkış yapılır', async ({ page }) => {
  await login(page)
  await page.setViewportSize({ width: 390, height: 844 })
  await page.getByRole('button', { name: 'WhatsApp kaynak akışı' }).click()
  const connection = page.getByRole('dialog', { name: 'WhatsApp bağlantısı' })
  await expect(connection).toBeVisible()
  await connection.getByRole('button', { name: 'Kapat' }).click()
  await page.getByRole('button', { name: 'Profil ve ayarlar' }).click()
  await expect(page.getByRole('heading', { name: 'Profil ve ayarlar' })).toBeVisible()
  await expect(page.getByText('demo@burkut.test')).toBeVisible()
  await expect(page.locator('.auth-card')).toHaveCount(0)
  await page.getByRole('button', { name: 'Çıkış yap', exact: true }).click()
  await expect(page.locator('.auth-card')).toBeVisible()
})

test('satılan ilan canlı portföyden düşer, satılanlar filtresinde görünür', async ({ page }) => {
  await login(page)
  const before = await page.locator('.listing-card').count()
  await firstCard(page).locator('.card-body').click()
  await page.locator('.status-control select').selectOption('sold')
  await expect(page.locator('.status-pill')).toHaveText('Satıldı')
  await page.locator('.detail-modal .close-button').click()
  await expect(page.locator('.listing-card')).toHaveCount(before - 1)

  await page.locator('.status-scope-control select').selectOption('sold')
  await expect(page.locator('.listing-card')).toHaveCount(1)

  await page.locator('.status-scope-control select').selectOption('all')
  await expect(page.locator('.listing-card')).toHaveCount(before)
})

test('kaydedilen ilan ve arama sunucuda durur, yenilemede korunur', async ({ page }) => {
  await login(page)
  const firstTitle = await firstCard(page).locator('h3').innerText()

  // İlanı kalp simgesiyle kaydet, sayaç artsın.
  await firstCard(page).locator('.save-button').click()
  await expect(page.locator('.sidebar .nav-link', { hasText: 'Kaydedilenler' }).locator('.nav-count')).toHaveText('1')

  // Kaydedilenler görünümünde ilan görünsün.
  await page.locator('.sidebar .nav-link', { hasText: 'Kaydedilenler' }).click()
  await expect(page.locator('.listing-card h3').first()).toHaveText(firstTitle)

  // Yenilemede seçim korunur (sunucudan gelir, tarayıcıdan değil).
  await page.reload()
  await expect(page.locator('.listing-card').first()).toBeVisible()
  await page.locator('.sidebar .nav-link', { hasText: 'Kaydedilenler' }).click()
  await expect(page.locator('.listing-card h3').first()).toHaveText(firstTitle)

  // Arama kuralı kaydet, listede görünsün, yenilemede dursun.
  await page.locator('.sidebar .nav-link', { hasText: 'Portföy' }).click()
  await page.getByRole('button', { name: /Arama kuralı kaydet/ }).click()
  await page.locator('.save-search-form input').fill('E2E alarm')
  await page.locator('.save-search-form button[type=submit]').click()
  await expect(page.locator('.saved-search-list')).not.toBeVisible()
  await page.getByRole('button', { name: /Aramalarım ve alarmlar/ }).click()
  await expect(page.locator('.saved-search-row').first()).toContainText('E2E alarm')
  await page.reload()
  await page.getByRole('button', { name: /Aramalarım ve alarmlar/ }).click()
  await expect(page.locator('.saved-search-row').first()).toContainText('E2E alarm')
})

test('durum ve fiyat değişikliği paylaşım geçmişine yazılır', async ({ page }) => {
  await login(page)
  await firstCard(page).locator('.card-body').click()
  const id = (await page.locator('.listing-id').innerText()).replace('İLAN ', '')
  const originalPrice = await page.locator('.detail-price-row > strong').innerText()

  await page.getByRole('button', { name: /Düzenle/ }).click()
  await page.locator('.listing-edit-form').getByLabel('Fiyat (TL)', { exact: true }).fill('4321000')
  await page.getByRole('button', { name: 'Değişiklikleri kaydet' }).click()
  await expect(page.locator('.listing-edit-form')).toHaveCount(0)

  await page.locator('.status-control select').selectOption('sold')
  await expect(page.locator('.status-pill')).toHaveText('Satıldı')

  await page.getByRole('button', { name: /Paylaşım geçmişi/ }).click()
  const timeline = page.locator('.timeline')
  await expect(timeline.locator('.timeline-heading strong').first()).toHaveText('Durum değişti · Satıldı')
  await expect(timeline.locator('.timeline-heading strong').nth(1)).toHaveText('Fiyat güncellendi')
  // Durum olayı fiyatı sıfırlamamalı.
  await expect(page.locator('.detail-price-row > strong')).toContainText('4.321.000')
  expect(originalPrice).toContain('₺')
  expect(id).toMatch(/^BK-/)
})
