import { chromium } from 'playwright'
const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 1440, height: 940 } })
await page.goto('http://localhost:4173', { waitUntil: 'networkidle' })
await page.fill('input[type=email]', 'demo@burkut.test')
await page.fill('input[type=password]', 'BurkutDemo2026!')
await page.click('button[type=submit]')
await page.waitForSelector('.listing-card')
await page.locator('.listing-card .card-body').first().click()
await page.waitForSelector('.detail-modal')
await page.waitForTimeout(600)
console.log(await page.evaluate(() => {
  const el = document.querySelector('.quick-card > span:nth-of-type(2)')
  return el ? `${el.textContent.trim()} | ${getComputedStyle(el).fontSize}` : 'none'
}))
await page.screenshot({ path: 'hig-detail.png' })
await browser.close()
