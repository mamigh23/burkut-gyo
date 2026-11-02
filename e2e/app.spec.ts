import { expect, test, type Page } from '@playwright/test'

async function login(page: Page) {
  await page.goto('/')
  await page.fill('input[type=email]', 'demo@burkut.test')
  await page.fill('input[type=password]', 'BurkutDemo2026!')
  await page.getByRole('button', { name: /Demo çalışma alanını aç/ }).click()
  await expect(page.locator('.listing-card').first()).toBeVisible()
}

const firstCard = (page: Page) => page.locator('.listing-card').first()

test('demo hesapla giriş yapılır ve portföy sunucudan yüklenir', async ({ page }) => {
  await login(page)
  await expect(page.locator('.listing-card')).toHaveCount(6)
  await expect(page.locator('.office-switch')).toContainText('Bürküt GYO')
})

test('ilan düzenlenir, durumu değişir ve yenilemede korunur', async ({ page }) => {
  await login(page)
  await firstCard(page).locator('.card-body').click()
  await expect(page.locator('.detail-modal')).toBeVisible()

  await page.getByRole('button', { name: /Düzenle/ }).click()
  const titleInput = page.locator('.listing-edit-form input').first()
  await titleInput.fill('E2E düzenlenmiş ilan')
  await page.locator('.listing-edit-form input').nth(1).fill('6123000')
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
  await page.locator('.office-switch').click()
  await page.getByRole('button', { name: /Ankara Merkez Emlak/ }).first().click()
  await expect(page.locator('.office-switch strong')).toHaveText('Ankara Merkez Emlak')
  await page.reload()
  await expect(page.locator('.office-switch strong')).toHaveText('Ankara Merkez Emlak')
  await expect(page.locator('.listing-card')).toHaveCount(3)
})

test('mesajdan ilan eşleşen kaydı bulur', async ({ page }) => {
  await login(page)
  await page.locator('.quick-intake-button').click()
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

test('yeni ofiste kaynak grubu elle yazılarak ilan eklenir', async ({ page }) => {
  await login(page)
  await page.locator('.office-switch').click()
  await page.getByRole('button', { name: /Yeni çalışma alanı oluştur/ }).click()
  const modal = page.locator('.team-modal')
  await modal.locator('input').nth(0).fill('E2E Ofis')
  await modal.locator('input').nth(1).fill('İzmir')
  await page.getByRole('button', { name: /Çalışma alanını oluştur/ }).click()
  await expect(page.locator('.empty-state')).toBeVisible()

  await page.locator('.quick-intake-button').click()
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

test('çıkış yapılınca giriş ekranına dönülür', async ({ page }) => {
  await login(page)
  await page.locator('.profile-button').click()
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
  await page.locator('.listing-edit-form input').nth(1).fill('4321000')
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
