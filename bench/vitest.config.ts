import { resolve } from 'node:path'
import { defineConfig } from 'vitest/config'

// Banco de provas: fora da suíte normal (demora). Rodar com `npm run banco`.
export default defineConfig({
  resolve: { alias: { '@shared': resolve(__dirname, '../src/shared') } },
  test: { include: ['bench/**/*.bench-test.ts'], testTimeout: 7200000, root: resolve(__dirname, '..') }
})
