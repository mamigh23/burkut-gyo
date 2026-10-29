import { defineConfig, devices } from '@playwright/test'

// Testler derlenmiş uygulamayı gerçek üretim sunucusuna karşı çalıştırır.
// Veritabanı her koşuda ayrı bir klasörde tutulur; geliştirme verisine dokunmaz.
export default defineConfig({
  testDir: './e2e',
  timeout: 60_000,
  fullyParallel: false,
  workers: 1,
  reporter: [['list']],
  use: {
    baseURL: 'http://127.0.0.1:4180',
    trace: 'retain-on-failure',
    ...devices['Desktop Chrome'],
  },
  webServer: {
    command: 'node e2e/serve.mjs',
    url: 'http://127.0.0.1:4180/api/session',
    reuseExistingServer: false,
    timeout: 30_000,
    env: {
      PORT: '4180',
      HOST: '127.0.0.1',
      DATA_DIR: 'e2e/.data',
      BURKUT_DEMO_PASSWORD: 'BurkutDemo2026!',
    },
  },
})
