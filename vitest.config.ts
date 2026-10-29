import { defineConfig } from 'vitest/config'

// Birim testleri yalnızca `tests/` altında; uçtan uca testler Playwright ile çalışır.
export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts'],
  },
})
