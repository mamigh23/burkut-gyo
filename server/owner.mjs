import { randomBytes } from 'node:crypto'
import { hashPassword } from './password.mjs'
import { fullWorkspaceMessage, seatsFull, workspaceSeatUsage } from './platform.mjs'
import { ensureDefaultWorkspace } from './store.mjs'

export function createOwner(db, { email: rawEmail = '', name: rawName = '', password = '', firstOnly = false } = {}) {
  db.exec('PRAGMA busy_timeout = 5000; BEGIN IMMEDIATE')
  try {
    if (firstOnly && db.prepare('SELECT 1 FROM users LIMIT 1').get()) {
      db.exec('COMMIT')
      return false
    }
    const email = rawEmail.trim().toLowerCase()
    const name = rawName.trim()
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/u.test(email) || email.length > 254 || email === 'demo@burkut.test') throw new Error('Geçerli bir yönetici e-posta adresi girin.')
    if (name.length < 2 || name.length > 80) throw new Error('Yönetici adı 2–80 karakter olmalı.')
    if (password.length < 12 || password.length > 128 || /[\r\n]/u.test(password)) throw new Error('Parola tek satır ve 12–128 karakter olmalı.')
    ensureDefaultWorkspace(db)
    const workspaceId = process.env.WORKSPACE_ID || 'istanbul'
    const usage = workspaceSeatUsage(db, workspaceId)
    if (!usage) throw new Error('Çalışma alanı bulunamadı.')
    if (seatsFull(usage)) throw new Error(fullWorkspaceMessage)
    if (db.prepare('SELECT 1 FROM users WHERE email = ?').get(email)) throw new Error('Bu e-posta ile zaten bir hesap var.')
    const id = randomBytes(12).toString('hex')
    db.prepare('INSERT INTO users (id, email, display_name, password_hash) VALUES (?, ?, ?, ?)').run(id, email, name, hashPassword(password))
    db.prepare("INSERT INTO memberships (workspace_id, user_id, role) VALUES (?, ?, 'owner')").run(workspaceId, id)
    db.exec('COMMIT')
    return true
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  }
}
