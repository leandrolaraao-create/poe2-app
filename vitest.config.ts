import { resolve } from 'node:path'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  resolve: { alias: { '@shared': resolve('src/shared') } },
  test: { include: ['tests/**/*.test.ts'], testTimeout: 60000, hookTimeout: 120000 } // motor com o PoB dev + PRs: o boot no Windows da CI passa de 10 s
})
