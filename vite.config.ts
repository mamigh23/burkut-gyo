import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { databaseApi } from './server/api.mjs'

export default defineConfig({ plugins: [react(), databaseApi()], server: { watch: { ignored: ['**/.wwebjs_auth/**', '**/.wwebjs_cache/**', '**/.ingest-outbox/**', '**/data/**'] } } })
