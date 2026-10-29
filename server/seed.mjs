import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const fixturePath = resolve(here, '../shared/offices.json')

/**
 * Demo ofislerini ve örnek ilanlarını veritabanına tohumlar.
 * Fixture'lar `is_custom = 0` ile yazılır: kullanıcı düzenlediğinde ya da
 * sildiğinde bunlar da gerçek kayıt gibi davranır, ama yeniden tohumlanmaz.
 */
export function seedFixtures(db) {
  const { offices } = JSON.parse(readFileSync(fixturePath, 'utf8'))
  const workspaceCount = db.prepare('SELECT COUNT(*) AS count FROM workspaces').get().count
  const insertWorkspace = db.prepare('INSERT OR IGNORE INTO workspaces (id, display_name, region, groups_json) VALUES (?, ?, ?, ?)')
  for (const office of offices) {
    insertWorkspace.run(office.id, office.name, office.area, JSON.stringify(office.groups))
  }
  // İlanları yalnızca ilk kurulumda yaz; sonraki açılışlarda kullanıcı
  // düzenlemeleri korunur.
  const listingCount = db.prepare('SELECT COUNT(*) AS count FROM listings').get().count
  if (listingCount > 0) return { seeded: 0, workspaces: workspaceCount }
  const insertListing = db.prepare('INSERT OR IGNORE INTO listings (workspace_id, id, payload, is_custom, status) VALUES (?, ?, ?, 0, ?)')
  let seeded = 0
  for (const office of offices) {
    for (const listing of office.listings) {
      insertListing.run(office.id, listing.id, JSON.stringify(listing), listing.status ?? 'active')
      seeded += 1
    }
  }
  return { seeded, workspaces: workspaceCount }
}
