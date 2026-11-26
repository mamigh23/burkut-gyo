import { expect, test, type Locator, type Page } from '@playwright/test'

async function expectFits(page: Page, control: Locator) {
  await expect(control).toBeVisible()
  const rect = await control.boundingBox()
  const viewport = page.viewportSize()!
  expect(rect!.x).toBeGreaterThanOrEqual(0)
  expect(rect!.x + rect!.width).toBeLessThanOrEqual(viewport.width + 1)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(viewport.width)
}

for (const colorScheme of ['light', 'dark'] as const) {
  test(`dar ekranlarda portföy, filtre, düzenleme ve QR kullanılabilir (${colorScheme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' })
    await page.setViewportSize({ width: 320, height: 540 })
    await page.goto('/')
    const login = page.getByRole('button', { name: 'Giriş yap', exact: true })
    await expectFits(page, login)
    await page.getByLabel('E-posta').fill('demo@burkut.test')
    await page.getByLabel('Parola').fill('BurkutDemo2026!')
    await login.click()
    const firstListing = page.locator('.card-body').first()
    await expectFits(page, firstListing)

    for (const width of [320, 768, 900]) {
      await page.setViewportSize({ width, height: 540 })
      const filters = page.getByRole('button', { name: 'Filtreler', exact: true })
      await expectFits(page, filters)
      await filters.click()
      await expectFits(page, page.locator('.mobile-filter-panel select').first())
      if (colorScheme === 'dark') {
        await expect(filters).toHaveCSS('color', 'rgb(48, 209, 88)')
      }
      await filters.click()
    }

    await page.setViewportSize({ width: 320, height: 480 })
    await firstListing.click()
    const detail = page.locator('.detail-modal')
    await expectFits(page, detail)
    await detail.getByRole('button', { name: 'Düzenle', exact: true }).click()
    await expectFits(page, detail.locator('input[type=file]'))
    await detail.getByRole('button', { name: 'Kapat', exact: true }).click()

    await page.route('**/api/whatsapp/status?**', (route) => route.fulfill({
      json: { status: 'qr', canManage: true, qr: 'data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22 width=%22300%22 height=%22300%22%3E%3C/svg%3E' },
    }))
    await page.getByRole('button', { name: 'WhatsApp kaynak akışı', exact: true }).click()
    const qr = page.getByRole('img', { name: 'WhatsApp eşleştirme QR kodu' })
    await expectFits(page, qr)
    expect((await qr.boundingBox())!.width).toBeLessThan(300)
    await expectFits(page, page.getByRole('dialog').getByRole('button', { name: 'Kapat' }))
  })
}
