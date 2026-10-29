import { rmSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

// Uçtan uca testler her koşuda temiz bir veritabanıyla başlar.
const here = dirname(fileURLToPath(import.meta.url))
rmSync(resolve(here, '.data'), { recursive: true, force: true })
await import('../server/prod.mjs')
