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
const rows = await page.evaluate(() => {
  const out = []
  for (const el of document.querySelectorAll('*')) {
    const size = parseFloat(getComputedStyle(el).fontSize)
    if (!(size > 0 && size < 11) || !el.textContent.trim()) continue
    const path = []
    let node = el
    for (let i = 0; i < 4 && node; i += 1) { path.unshift(node.className || node.tagName); node = node.parentElement }
    out.push(`${size} ${path.join(' > ')}`)
  }
  return out
})
console.log(rows.join('\n'))
await browser.close()
