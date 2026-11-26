import { readFileSync } from 'node:fs'
import { createOwner } from './owner.mjs'
import { openDatabase } from './store.mjs'

try {
  const [, , email, name] = process.argv
  if (!process.env.DATA_DIR) throw new Error('Yayın veritabanının DATA_DIR ayarını yükleyin.')
  if (process.stdin.isTTY) throw new Error('Parolayı standart giriş üzerinden gönderin. Yayın kılavuzundaki komutu kullanın.')
  const password = readFileSync(0, 'utf8').replace(/\r?\n$/u, '')
  const { db } = openDatabase()
  try {
    createOwner(db, { email, name, password })
    console.log('Yönetici hesabı oluşturuldu.')
  } finally {
    db.close()
  }
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
}
