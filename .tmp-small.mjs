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
await page.waitForTimeout(800)
const offenders = await page.evaluate(() => {
  const map = new Map()
  for (const el of document.querySelectorAll('*')) {
    const size = parseFloat(getComputedStyle(el).fontSize)
    if (!(size > 0) || size >= 11) continue
    if (!el.textContent.trim() && !el.getAttribute('aria-label')) continue
    const key = `${Math.round(size)}px :: ${el.className || el.tagName}`
    map.set(key, (map.get(key) ?? 0) + 1)
  }
  return [...map.entries()].sort((a, b) => parseFloat(a[0]) - parseFloat(b[0])).map(([k, v]) => `${k} (${v})`)
})
console.log(offenders.join('\n'))
await browser.close()
