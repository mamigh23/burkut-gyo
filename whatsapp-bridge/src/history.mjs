import { DatabaseSync } from 'node:sqlite'
import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'

export const messageSeconds = (message) => Number(message?.messageTimestamp?.toNumber?.() ?? message?.messageTimestamp ?? 0)

// Each company's cache lives next to its own authentication files. Private chats
// never enter this database. WhatsApp decides how much phone history it supplies.
export class GroupHistory {
  constructor(path, { codec = JSON, days = 30, perGroup = 2000 } = {}) {
    mkdirSync(dirname(path), { recursive: true, mode: 0o700 })
    this.db = new DatabaseSync(path)
    this.codec = codec
    this.days = days
    this.perGroup = perGroup
    this.writes = 0
    this.db.exec(`PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000;
      CREATE TABLE IF NOT EXISTS messages (jid TEXT, id TEXT, timestamp INTEGER, payload TEXT, PRIMARY KEY (jid, id));
      CREATE INDEX IF NOT EXISTS message_time ON messages (jid, timestamp);
      CREATE TABLE IF NOT EXISTS groups (jid TEXT PRIMARY KEY, name TEXT, archived INTEGER DEFAULT 0);`)
    this.put = this.db.prepare('INSERT INTO messages VALUES (?, ?, ?, ?) ON CONFLICT(jid, id) DO UPDATE SET timestamp=excluded.timestamp, payload=excluded.payload')
    this.prune()
  }
  remember(message) {
    const { remoteJid: jid, id } = message?.key ?? {}
    if (!jid?.endsWith('@g.us') || !id || !message.message) return false
    const timestamp = messageSeconds(message)
    if (!Number.isFinite(timestamp) || timestamp < Date.now() / 1000 - this.days * 86400) return false
    this.put.run(jid, id, Math.trunc(timestamp), JSON.stringify(message, this.codec.replacer))
    if (++this.writes % 100 === 0) this.prune()
    return true
  }
  rememberGroups(groups) {
    const put = this.db.prepare(`INSERT INTO groups VALUES (?, ?, ?) ON CONFLICT(jid) DO UPDATE SET
      name=CASE WHEN excluded.name='' THEN groups.name ELSE excluded.name END, archived=excluded.archived`)
    for (const group of groups) {
      if (group.id?.endsWith('@g.us')) put.run(group.id, group.subject || group.name || '', group.archived ? 1 : 0)
    }
  }
  groups() { return this.db.prepare('SELECT jid AS id, name, archived FROM groups').all() }
  list(jid, limit = this.perGroup) {
    return this.db.prepare('SELECT payload FROM messages WHERE jid=? ORDER BY timestamp DESC, id DESC LIMIT ?')
      .all(jid, Math.min(limit, this.perGroup)).reverse().map((row) => JSON.parse(row.payload, this.codec.reviver))
  }
  get(key) {
    const row = this.db.prepare('SELECT payload FROM messages WHERE jid=? AND id=?').get(key.remoteJid ?? '', key.id ?? '')
    return row ? JSON.parse(row.payload, this.codec.reviver) : undefined
  }
  prune() {
    this.db.prepare('DELETE FROM messages WHERE timestamp < ?').run(Math.floor(Date.now() / 1000 - this.days * 86400))
    this.db.prepare(`DELETE FROM messages WHERE rowid IN (SELECT rowid FROM (
      SELECT rowid, ROW_NUMBER() OVER (PARTITION BY jid ORDER BY timestamp DESC, id DESC) AS rank FROM messages
    ) WHERE rank > ?)`).run(this.perGroup)
  }
  close() { this.prune(); this.db.close() }
}
