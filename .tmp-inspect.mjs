import { chromium } from 'playwright'
const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 1440, height: 940 } })
await page.goto('http://localhost:4173', { waitUntil: 'networkidle' })
await page.fill('input[type=email]', 'demo@burkut.test')
await page.fill('input[type=password]', 'BurkutDemo2026!')
await page.click('button[type=submit]')
await page.waitForSelector('.listing-card')
await page.waitForTimeout(1200)
const info = await page.evaluate(() => {
  const card = document.querySelector('.listing-card')
  const h3 = card.querySelector('h3')
  const body = card.querySelector('.card-body')
  const grid = document.querySelector('.listing-grid')
  const small = [...document.querySelectorAll('*')].filter((el) => parseFloat(getComputedStyle(el).fontSize) < 11 && el.textContent.trim())
    .slice(0, 8).map((el) => `${el.className || el.tagName}:${getComputedStyle(el).fontSize}`)
  return {
    h3: { color: getComputedStyle(h3).color, size: getComputedStyle(h3).fontSize },
    body: { color: getComputedStyle(body).color, opacity: getComputedStyle(body).opacity },
    card: { opacity: getComputedStyle(card).opacity, bg: getComputedStyle(card).backgroundColor },
    grid: getComputedStyle(grid).gridTemplateColumns,
    small,
    imgs: [...document.querySelectorAll('.card-image')].slice(0,2).map((e) => getComputedStyle(e).backgroundImage.slice(0, 80)),
  }
})
console.log(JSON.stringify(info, null, 2))
await browser.close()
