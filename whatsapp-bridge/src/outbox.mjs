import { createHash } from 'node:crypto'
import { mkdir, readdir, readFile, stat, unlink, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

const retentionMs = 7 * 24 * 60 * 60 * 1000

export class IngestOutbox {
  constructor(directory, deliver, log = console) {
    this.directory = directory
    this.deliver = deliver
    this.log = log
    this.active = new Set()
    this.replaying = false
  }

  async send(message) {
    const id = createHash('sha256').update(String(message.id)).digest('hex')
    const name = `${String(Math.floor(message.timestamp || Date.now() / 1000)).padStart(12, '0')}-${id}.json`
    if (this.active.has(name)) return null
    this.active.add(name)
    try {
      await mkdir(this.directory, { recursive: true, mode: 0o700 })
      const path = join(this.directory, name)
      await writeFile(path, JSON.stringify(message), { mode: 0o600, flush: true })
      const result = await this.deliver(message)
      await unlink(path)
      return result
    } finally {
      this.active.delete(name)
    }
  }

  async replay() {
    if (this.replaying) return
    this.replaying = true
    try {
      const files = await readdir(this.directory).catch((error) => {
        if (error.code === 'ENOENT') return []
        throw error
      })
      let blocked = false
      for (const name of files.sort()) {
        const key = name
        if (!/^\d+-[a-f0-9]{64}\.json$/u.test(key) || this.active.has(key)) continue
        this.active.add(key)
        try {
          const path = join(this.directory, name)
          if (Date.now() - (await stat(path)).mtimeMs > retentionMs) {
            await unlink(path)
            this.log.warn?.('WhatsApp aktarım kuyruğunda bir kaydın saklama süresi doldu.')
          } else if (!blocked) {
            await this.deliver(JSON.parse(await readFile(path, 'utf8')))
            await unlink(path)
          }
        } catch (error) {
          this.log.warn?.(`Bekleyen WhatsApp aktarımı tamamlanamadı: ${error.message}`)
          if (!(error instanceof SyntaxError) && (!error.fatal || [401, 403].includes(error.status))) blocked = true
        } finally {
          this.active.delete(key)
        }
      }
    } finally {
      this.replaying = false
    }
  }
}
