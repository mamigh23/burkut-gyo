import { createRequire } from 'node:module'
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it } from 'vitest'
const require = createRequire(import.meta.url)
const { readBridgeConfig, bindBridgeDirectory } = require('../whatsapp-bridge/src/runtime.mjs')
const key = (id: string) => `bgyo1.${id}.${'a'.repeat(43)}`

it('aynı kökte üç firmanın oturum, geçmiş, QR ve aktarım kuyruğu farklıdır', () => {
  const root = mkdtempSync(join(tmpdir(), 'burkut-company-paths-'))
  const configs = ['istanbul', 'company-a', 'company-b'].map((id) => readBridgeConfig({ INGEST_TOKEN: key(id), BRIDGE_DATA_DIR: root }))
  for (const field of ['directory', 'authDirectory', 'historyFile', 'qrPage', 'outboxDirectory', 'ingestEndpoint']) {
    expect(new Set(configs.map((config: any) => config[field])).size).toBe(3)
  }
  configs.forEach(bindBridgeDirectory)
  expect(readFileSync(join(configs[1].directory, '.connection-scope.json'), 'utf8')).not.toContain(key('company-a'))
})

it('firma anahtarı başka bir firma kimliğiyle başlatılamaz', () => {
  expect(() => readBridgeConfig({ INGEST_TOKEN: key('company-a'), WORKSPACE_ID: 'company-b' })).toThrow(/kimliği geçersiz/)
  expect(readBridgeConfig({ INGEST_TOKEN: key('company-a') }).workspaceId).toBe('company-a')
})

it('başka kurulum aynı klasördeki WhatsApp kimliğini ve geçmişi kullanamaz', () => {
  const root = mkdtempSync(join(tmpdir(), 'burkut-company-binding-'))
  const first = readBridgeConfig({ INGEST_TOKEN: key('company-a'), BRIDGE_DATA_DIR: root, INGEST_URL: 'https://first.example' })
  const other = readBridgeConfig({ INGEST_TOKEN: key('company-a'), BRIDGE_DATA_DIR: root, INGEST_URL: 'https://second.example' })
  bindBridgeDirectory(first)
  expect(() => bindBridgeDirectory(first)).not.toThrow()
  expect(() => bindBridgeDirectory(other)).toThrow(/başka bir firma veya uygulamaya ait/)
})

it('yanlış ayarlanan eski İstanbul köprüsü başka firmanın oturum klasörünü kullanamaz', () => {
  const root = mkdtempSync(join(tmpdir(), 'burkut-wrong-company-folder-'))
  const company = readBridgeConfig({ INGEST_TOKEN: key('company-a'), BRIDGE_DATA_DIR: root })
  bindBridgeDirectory(company)
  const wronglyConfigured = readBridgeConfig({ INGEST_TOKEN: key('istanbul'), BRIDGE_DATA_DIR: company.directory })
  expect(wronglyConfigured.authDirectory).toBe(company.authDirectory)
  expect(() => bindBridgeDirectory(wronglyConfigured)).toThrow(/başka bir firma veya uygulamaya ait/)
})
