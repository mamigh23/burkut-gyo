import { randomBytes, scryptSync } from 'node:crypto'

export function hashPassword(password) {
  const salt = randomBytes(16).toString('base64url')
  const hash = scryptSync(password, salt, 64).toString('base64url')
  return `${salt}:${hash}`
}
