import { chromium } from 'playwright'

const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 1440, height: 940 } })

const audit = () => page.evaluate(() => {
  const parse = (c) => {
    const m = c.match(/rgba?\(([^)]+)\)/)
    if (!m) return null
    const [r, g, b, a = '1'] = m[1].split(',').map((v) => parseFloat(v))
    return { r, g, b, a: Number(a) }
  }
  const lum = ({ r, g, b }) => {
    const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4 }
    return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b)
  }
  const blend = (fg, bg) => ({ r: fg.r * fg.a + bg.r * (1 - fg.a), g: fg.g * fg.a + bg.g * (1 - fg.a), b: fg.b * fg.a + bg.b * (1 - fg.a), a: 1 })
  const effectiveBg = (el) => {
    let node = el, acc = null
    while (node && node !== document.documentElement) {
      const bg = parse(getComputedStyle(node).backgroundColor)
      if (bg && bg.a > 0) { acc = acc ? blend(acc, bg) : bg; if (bg.a >= 0.99) return acc }
      node = node.parentElement
    }
    const body = parse(getComputedStyle(document.body).backgroundColor) ?? { r: 255, g: 255, b: 255, a: 1 }
    return acc ? blend(acc, body) : body
  }
  const out = []
  for (const el of document.querySelectorAll('*')) {
    if (!el.childNodes.length) continue
    const text = [...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent.trim()).join('')
    if (!text) continue
    const style = getComputedStyle(el)
    if (style.visibility === 'hidden' || style.display === 'none' || style.opacity === '0') continue
    const fgRaw = parse(style.color)
    if (!fgRaw) continue
    const bg = effectiveBg(el)
    const fg = blend(fgRaw, bg)
    const l1 = lum(fg), l2 = lum(bg)
    const ratio = (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05)
    const size = parseFloat(style.fontSize)
    const bold = Number(style.fontWeight) >= 700
    const large = size >= 24 || (size >= 18.66 && bold)
    const min = large ? 3 : 4.5
    if (ratio < min) out.push({ text: text.slice(0, 40), ratio: Math.round(ratio * 100) / 100, min, cls: (el.className || el.tagName).toString().slice(0, 50), color: style.color, bg: `rgb(${Math.round(bg.r)},${Math.round(bg.g)},${Math.round(bg.b)})` })
  }
  return out
})

await page.goto('http://localhost:4173', { waitUntil: 'networkidle' })
const screens = []
screens.push(['login', async () => {}])
screens.push(['portfolio', async () => {
  await page.fill('input[type=email]', 'demo@burkut.test')
  await page.fill('input[type=password]', 'BurkutDemo2026!')
  await page.click('button[type=submit]')
  await page.waitForSelector('.listing-card')
}])
screens.push(['detail', async () => { await page.locator('.listing-card .card-body').first().click(); await page.waitForSelector('.detail-modal') }])
screens.push(['team', async () => { await page.locator('.detail-modal .close-button').click(); await page.locator('.nav-link', { hasText: 'Ekip ve erişim' }).click(); await page.waitForSelector('.team-view') }])
screens.push(['groups', async () => { await page.locator('.nav-link', { hasText: 'Kaynak gruplar' }).click(); await page.waitForTimeout(400) }])

for (const scheme of ['light', 'dark']) {
  await page.emulateMedia({ colorScheme: scheme })
  await page.goto('http://localhost:4173', { waitUntil: 'networkidle' })
  for (const [name, act] of screens) {
    if (name === 'login' && scheme === 'dark') { /* login shown first anyway */ }
    await act()
    await page.waitForTimeout(350)
    const bad = await audit()
    console.log(`${scheme.padEnd(5)} ${name.padEnd(10)} violations=${bad.length}`)
    if (bad.length) console.log(bad.slice(0, 6).map((b) => `   ${b.ratio} < ${b.min}  "${b.text}"  fg=${b.color} bg=${b.bg}  .${b.cls}`).join('\n'))
  }
}
await browser.close()
