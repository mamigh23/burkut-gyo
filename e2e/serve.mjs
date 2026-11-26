import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { openDatabase } from '../server/store.mjs'
import { seedFixtures } from './seed.mjs'

process.env.DATA_DIR = mkdtempSync(join(tmpdir(), 'burkut-e2e-'))
process.env.NODE_ENV = 'test'
process.env.BURKUT_PLATFORM_ADMIN_EMAIL = 'platform@burkut.test'
process.env.BURKUT_PLATFORM_ADMIN_NAME = 'Platform Test'
process.env.BURKUT_PLATFORM_ADMIN_PASSWORD = 'PlatformTest2026!'
const { db } = openDatabase()
seedFixtures(db)
const { createApiHandler } = await import('../server/api.mjs')
createApiHandler()
db.exec(`INSERT OR IGNORE INTO memberships (workspace_id, user_id, role)
  SELECT w.id, u.id, 'owner' FROM workspaces w CROSS JOIN users u WHERE u.email = 'demo@burkut.test'`)
db.close()
await import('../server/prod.mjs')
