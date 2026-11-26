import { randomBytes } from 'node:crypto'
import { hashPassword } from './password.mjs'
import { subscriptionExpired, validSubscriptionEndDate } from './subscription.mjs'

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/u
const roles = ['owner', 'admin', 'member']
const selectCompany = `SELECT w.id, w.display_name AS name, w.region, w.user_limit AS userLimit, w.subscription_end_date AS subscriptionEndDate,
  (SELECT count(*) FROM memberships WHERE workspace_id = w.id) AS userCount FROM workspaces w`

const clean = (value) => typeof value === 'string' ? value.trim() : ''
const validEmail = (email) => email.length <= 254 && emailPattern.test(email)
const validLimit = (limit) => Number.isSafeInteger(limit) && limit >= 1
const id = () => randomBytes(12).toString('hex')
const issue = (status, error) => ({ status, data: { error } })
const ok = (data, status = 200) => ({ status, data })
const companyPayload = (company) => ({ ...company, subscriptionExpired: subscriptionExpired(company.subscriptionEndDate) })
export const fullWorkspaceMessage = 'Firmanın kullanıcı limiti dolu. Platform yöneticisi limiti artırabilir.'

export function withWriteLock(db, run) {
  db.exec('BEGIN IMMEDIATE')
  try {
    const result = run()
    db.exec('COMMIT')
    return result
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  }
}

export function workspaceSeatUsage(db, workspaceId) {
  return db.prepare(`SELECT w.user_limit AS userLimit,
    (SELECT count(*) FROM memberships WHERE workspace_id = w.id) AS userCount
    FROM workspaces w WHERE w.id = ?`).get(workspaceId)
}

export function seatsFull(workspace) {
  return workspace.userLimit !== null && workspace.userCount >= workspace.userLimit
}

export function workspaceMembers(db, workspaceId) {
  return db.prepare(`SELECT u.id, u.email, u.display_name AS name, m.role FROM memberships m
    JOIN users u ON u.id = m.user_id WHERE m.workspace_id = ?
    ORDER BY CASE m.role WHEN 'owner' THEN 0 WHEN 'admin' THEN 1 ELSE 2 END, u.display_name`).all(workspaceId)
}

export function configurePlatformAdmin(db) {
  const email = clean(process.env.BURKUT_PLATFORM_ADMIN_EMAIL).toLowerCase()
  const name = clean(process.env.BURKUT_PLATFORM_ADMIN_NAME)
  const password = process.env.BURKUT_PLATFORM_ADMIN_PASSWORD ?? ''
  delete process.env.BURKUT_PLATFORM_ADMIN_PASSWORD
  if (!email) return null
  if (!validEmail(email) || (process.env.NODE_ENV === 'production' && email === 'demo@burkut.test')) {
    console.error('[platform] Platform yöneticisi e-posta ayarı geçersiz.')
    return null
  }
  return withWriteLock(db, () => {
    if (db.prepare('SELECT 1 FROM users WHERE email = ?').get(email)) return email
    if (name.length < 2 || name.length > 80 || password.length < 12 || password.length > 256) {
      console.error('[platform] Platform yöneticisi hesabı bulunamadı. Yeni hesap için ad ve en az 12 karakterli parola gerekli.')
      return email
    }
    db.prepare('INSERT INTO users (id, email, display_name, password_hash) VALUES (?, ?, ?, ?)')
      .run(id(), email, name, hashPassword(password))
    return email
  })
}

export function createPlatform(db, reservedEmail) {
  const companyById = db.prepare(`${selectCompany} WHERE w.id = ?`)
  const companies = db.prepare(`${selectCompany} ORDER BY w.display_name COLLATE NOCASE, w.id`)
  const findAccount = db.prepare('SELECT id, email, display_name AS name FROM users WHERE email = ?')
  const findMember = db.prepare(`SELECT u.id, u.email, u.display_name AS name, m.role FROM memberships m
    JOIN users u ON u.id = m.user_id WHERE m.workspace_id = ? AND m.user_id = ?`)
  const companyCount = db.prepare('SELECT count(*) AS count FROM memberships WHERE user_id = ?')
  const addMember = db.prepare('INSERT INTO memberships (workspace_id, user_id, role) VALUES (?, ?, ?)')
  const closeSessions = db.prepare('DELETE FROM sessions WHERE user_id = ?')
  const protectedEmail = (email) => email === reservedEmail() || email === 'demo@burkut.test'
  const memberPayload = (user) => ({ ...user, companyCount: companyCount.get(user.id).count, fixedEmail: protectedEmail(user.email) })

  function manageMember(method, companyId, userId, body) {
    if (method !== 'PATCH' && method !== 'DELETE') return issue(405, 'Bu yöntem desteklenmiyor.')
    return withWriteLock(db, () => {
      const member = findMember.get(companyId, userId)
      if (!member) return issue(404, 'Bu firmada kullanıcı bulunamadı.')
      if (method === 'DELETE') {
        db.prepare('DELETE FROM memberships WHERE workspace_id = ? AND user_id = ?').run(companyId, userId)
        db.prepare('DELETE FROM invitations WHERE workspace_id = ? AND email = ? AND accepted_at IS NULL').run(companyId, member.email)
        if (member.email !== reservedEmail() && companyCount.get(userId).count === 0) closeSessions.run(userId)
        return ok({ company: companyPayload(companyById.get(companyId)) })
      }

      const name = body?.name === undefined ? member.name : clean(body.name)
      const email = body?.email === undefined ? member.email : clean(body.email).toLowerCase()
      const role = body?.role === undefined ? member.role : body.role
      if (name.length < 2 || name.length > 80 || !validEmail(email) || !roles.includes(role)) {
        return issue(400, 'Geçerli bir ad, e-posta ve firma rolü girin.')
      }
      if (email !== member.email) {
        if (protectedEmail(member.email)) return issue(403, 'Bu hesabın e-postası sunucu ayarından yönetilir.')
        if (protectedEmail(email) || findAccount.get(email)) return issue(409, 'Bu e-posta başka bir hesap tarafından kullanılıyor.')
        db.prepare('DELETE FROM invitations WHERE email = ? AND accepted_at IS NULL').run(member.email)
        closeSessions.run(userId)
      }
      db.prepare('UPDATE users SET display_name = ?, email = ? WHERE id = ?').run(name, email, userId)
      db.prepare('UPDATE memberships SET role = ? WHERE workspace_id = ? AND user_id = ?').run(role, companyId, userId)
      return ok({ user: memberPayload({ id: userId, name, email, role }) })
    })
  }

  return function manage(method, path, body) {
    if (path === '/platform/companies') {
      if (method === 'GET') return ok({ companies: companies.all().map(companyPayload) })
      if (method !== 'POST') return issue(405, 'Bu yöntem desteklenmiyor.')
      const name = clean(body?.name)
      const region = clean(body?.region)
      const userLimit = body?.userLimit
      const endDate = body?.subscriptionEndDate === undefined ? null : body.subscriptionEndDate
      if (name.length < 2 || name.length > 80 || region.length < 2 || region.length > 80 || !validLimit(userLimit)) {
        return issue(400, 'Firma adı, şehir ve en az 1 kişilik kullanıcı limiti girin.')
      }
      if (!validSubscriptionEndDate(endDate)) return issue(400, 'Geçerli bir üyelik bitiş tarihi girin.')
      const companyId = id()
      db.prepare('INSERT INTO workspaces (id, display_name, region, user_limit, subscription_end_date) VALUES (?, ?, ?, ?, ?)').run(companyId, name, region, userLimit, endDate)
      return ok({ company: companyPayload(companyById.get(companyId)) }, 201)
    }

    const match = /^\/platform\/companies\/([a-z0-9-]+)(\/users(?:\/([a-zA-Z0-9_-]+))?)?$/u.exec(path)
    if (!match) return issue(404, 'İşlem bulunamadı.')
    const [, companyId, usersPath, userId] = match
    if (userId) return manageMember(method, companyId, userId, body)

    if (method === 'GET' && !usersPath) {
      const company = companyById.get(companyId)
      if (!company) return issue(404, 'Firma bulunamadı.')
      return ok({ company: companyPayload(company), users: workspaceMembers(db, companyId).map(memberPayload) })
    }

    if (method === 'PATCH' && !usersPath) {
      const limit = body?.userLimit
      const endDate = body?.subscriptionEndDate
      if (limit === undefined && endDate === undefined) return issue(400, 'Güncellenecek üyelik tarihi veya kullanıcı limiti girin.')
      if (limit !== undefined && !validLimit(limit)) return issue(400, 'Kullanıcı limiti en az 1 olmalı.')
      if (endDate !== undefined && !validSubscriptionEndDate(endDate)) return issue(400, 'Geçerli bir üyelik bitiş tarihi girin.')
      return withWriteLock(db, () => {
        const company = companyById.get(companyId)
        if (!company) return issue(404, 'Firma bulunamadı.')
        if (limit !== undefined && limit < company.userCount) return issue(409, `Bu firmada ${company.userCount} kullanıcı var. Limit mevcut kullanıcı sayısından düşük olamaz.`)
        db.prepare('UPDATE workspaces SET user_limit = ?, subscription_end_date = ? WHERE id = ?').run(
          limit ?? company.userLimit, endDate === undefined ? company.subscriptionEndDate : endDate, companyId,
        )
        return ok({ company: companyPayload(companyById.get(companyId)) })
      })
    }

    if (method !== 'POST' || !usersPath) return issue(405, 'Bu yöntem desteklenmiyor.')
    const name = clean(body?.name)
    const email = clean(body?.email).toLowerCase()
    const password = typeof body?.password === 'string' ? body.password : ''
    const role = body?.role
    const existing = body?.existing === true
    if (!validEmail(email) || !roles.includes(role)) return issue(400, 'Geçerli bir e-posta ve firma rolü girin.')
    if (!existing && (name.length < 2 || name.length > 80 || password.length < 12 || password.length > 256)) {
      return issue(400, 'Geçerli bir ad, e-posta, rol ve en az 12 karakterli parola girin.')
    }
    return withWriteLock(db, () => {
      const company = companyById.get(companyId)
      if (!company) return issue(404, 'Firma bulunamadı.')
      if (seatsFull(company)) return issue(409, fullWorkspaceMessage)
      if (protectedEmail(email)) return issue(409, 'Bu e-posta sistem hesabı olarak ayrılmıştır.')
      let account = findAccount.get(email)
      if (existing) {
        if (!account) return issue(404, 'Bu e-posta ile kayıtlı hesap bulunamadı.')
        if (findMember.get(companyId, account.id)) return issue(409, 'Bu hesap zaten firmanın kullanıcısı.')
      } else {
        if (account) return issue(409, 'Bu e-posta kayıtlı. Mevcut hesabı ekle seçeneğini kullanın.')
        account = { id: id(), email, name }
        db.prepare('INSERT INTO users (id, email, display_name, password_hash) VALUES (?, ?, ?, ?)').run(account.id, email, name, hashPassword(password))
      }
      addMember.run(companyId, account.id, role)
      return ok({ company: companyPayload(companyById.get(companyId)), user: memberPayload({ ...account, role }) }, 201)
    })
  }
}
