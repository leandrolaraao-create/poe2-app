import { resolve } from 'node:path'
import { defineConfig } from 'electron-vite'
import vue from '@vitejs/plugin-vue'

export default defineConfig({
  main: {
    // hookChild = processo separado da escuta do teclado (religar = processo novo)
    build: { rollupOptions: { input: { index: resolve('src/main/index.ts'), hookChild: resolve('src/main/input/hookChild.ts') } } },
    resolve: { alias: { '@shared': resolve('src/shared') } },
    // Qual build é este: número da execução da CI e commit (fora da CI: "local").
    define: {
      __APP_COMMIT__: JSON.stringify((process.env.GITHUB_SHA ?? 'local').slice(0, 7)),
      __APP_BUILD__: JSON.stringify(process.env.GITHUB_RUN_NUMBER ?? "local")
    }
  },
  preload: {
    build: { rollupOptions: { input: { index: resolve('src/preload/index.ts'), overlay: resolve('src/preload/overlay.ts') } } }
  },
  renderer: {
    root: resolve('src/renderer'),
    resolve: { alias: { '@shared': resolve('src/shared') } },
    plugins: [vue()],
    build: { rollupOptions: { input: { index: resolve('src/renderer/index.html'), overlay: resolve('src/renderer/overlay.html') } } }
  }
})
