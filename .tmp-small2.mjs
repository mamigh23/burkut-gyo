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
await page.waitForTimeout(700)
const rows = await page.evaluate(() => [...document.querySelectorAll('*')].filter((el) => {
  const s = parseFloat(getComputedStyle(el).fontSize); return s > 0 && s < 11 && el.textContent.trim()
}).map((el) => {
  const path = []; let n = el; for (let i = 0; i < 4 && n; i++) { path.unshift(n.className || n.tagName); n = n.parentElement }
  return `${getComputedStyle(el).fontSize} ${path.join(' > ')}`
})).join('\n')))
await browser.close()
