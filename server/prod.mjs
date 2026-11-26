import { createReadStream, existsSync, statSync } from 'node:fs'
import { createServer } from 'node:http'
import { dirname, extname, join, normalize, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const distDirectory = resolve(here, '../dist')
const port = Number(process.env.PORT ?? 4173)
const host = process.env.HOST ?? '127.0.0.1'

process.env.NODE_ENV ??= 'production'
const { createApiHandler } = await import('./api.mjs')

const contentTypes = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
}

if (!existsSync(join(distDirectory, 'index.html'))) {
  console.error('Derlenmiş uygulama bulunamadı. Önce `npm run build` çalıştırın.')
  process.exit(1)
}

const handleApi = createApiHandler()

function sendFile(req, res, filePath) {
  const extension = extname(filePath).toLowerCase()
  const stats = statSync(filePath)
  res.statusCode = 200
  res.setHeader('Content-Type', contentTypes[extension] ?? 'application/octet-stream')
  res.setHeader('Content-Length', stats.size)
  const immutable = filePath.includes(`${sep}assets${sep}`) && /\.[0-9a-f]{8}\./u.test(filePath)
  res.setHeader('Cache-Control', immutable ? 'public, max-age=31536000, immutable' : 'no-cache')
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('Referrer-Policy', 'same-origin')
  res.setHeader('X-Frame-Options', 'DENY')
  if (req.method === 'HEAD') return res.end()
  createReadStream(filePath).pipe(res)
}

const server = createServer((req, res) => {
  let url
  let pathname
  try {
    url = new URL(req.url ?? '/', 'http://localhost')
    pathname = decodeURIComponent(url.pathname)
  } catch {
    res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' })
    return res.end('Geçersiz adres.')
  }

  if (pathname.startsWith('/api/')) {
    // api.mjs uç noktaları kök göreli bekler (`/api` öneki Vite tarafından
    // kırpılır); burada da aynı biçime getiriyoruz.
    req.url = pathname.slice('/api'.length) + url.search
    req.on('error', () => { /* İstemci isteği yarıda kesebilir; gövde okuyucu kendi hatasını verir. */ })
    void handleApi(req, res, () => {
      res.statusCode = 404
      res.setHeader('Content-Type', 'application/json; charset=utf-8')
      res.end(JSON.stringify({ error: 'Uç nokta bulunamadı.' }))
    })
    return
  }

  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.statusCode = 405
    res.end('Method Not Allowed')
    return
  }

  const requested = normalize(pathname).replace(/^([/\\])+/u, '')
  const filePath = join(distDirectory, requested)
  const insideDist = filePath === distDirectory || filePath.startsWith(distDirectory + sep)

  if (insideDist && requested && existsSync(filePath) && statSync(filePath).isFile()) {
    return sendFile(req, res, filePath)
  }

  // Tek sayfa uygulaması: bilinmeyen yollar index.html'e düşer.
  return sendFile(req, res, join(distDirectory, 'index.html'))
})

server.listen(port, host, () => {
  console.log(`Bürküt GYO çalışıyor → http://localhost:${port}`)
  console.log(`Veri dizini → ${process.env.DATA_DIR ?? resolve(here, '../data')}`)
})

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    console.log('\nSunucu kapatılıyor…')
    server.close(() => process.exit(0))
  })
}
