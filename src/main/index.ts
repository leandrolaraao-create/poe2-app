import { app, BrowserWindow, ipcMain } from 'electron'
import { join } from 'node:path'
import type { EngineStatus, ImportResult, Result } from '@shared/ipc'
import { sealContent } from '@shared/sealFormat'
import { EngineProcess } from './engine/EngineProcess'
import { resolveEnginePaths } from './engine/paths'
import { BuildService } from './build/BuildService'
import { ItemEvaluator } from './item/ItemEvaluator'
import { Overlay } from './overlay/Overlay'
import { attachToGame } from './overlay/attach'
import { startGameInput } from './input/GameInput'

let engineStatus: EngineStatus = { state: 'parado' }
let engine: EngineProcess | undefined
let builds: BuildService | undefined
let evaluator: ItemEvaluator | undefined
let buildLoaded = false
const overlay = new Overlay()
const SEAL_TTL_MS = 2000 // plano: o selo some sozinho em cerca de 2 segundos

function dataDir(): string {
  return app.isPackaged ? join(process.resourcesPath, 'data', 'trade2') : join(app.getAppPath(), 'data', 'trade2')
}

function createMainWindow(): BrowserWindow {
  const win = new BrowserWindow({
    width: 1000,
    height: 700,
    title: 'PoE2 App',
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false
    }
  })
  if (process.env['ELECTRON_RENDERER_URL']) {
    void win.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    void win.loadFile(join(__dirname, '../renderer/index.html'))
  }
  return win
}

async function startEngine(): Promise<void> {
  const paths = resolveEnginePaths(app.getAppPath(), app.isPackaged ? process.resourcesPath : undefined)
  if (!paths) {
    engineStatus = { state: 'erro', message: 'motor não encontrado (rode npm run engine:setup)' }
    return
  }
  engineStatus = { state: 'iniciando' }
  engine = new EngineProcess(paths)
  builds = new BuildService(engine)
  evaluator = new ItemEvaluator(engine, dataDir())
  try {
    const ready = await engine.start()
    engineStatus = { state: 'pronto', pobVersion: ready.pobVersion }
  } catch (err) {
    engineStatus = { state: 'erro', message: (err as Error).message }
  }
}

async function onItemText(text: string): Promise<void> {
  if (!evaluator) return
  if (!buildLoaded) {
    overlay.showSeal({ verdict: 'erro', lines: ['importe a sua build primeiro'], ttlMs: SEAL_TTL_MS })
    return
  }
  const out = await evaluator.evaluateText(text)
  if (!out.ok || !out.evaluation) {
    overlay.showSeal({ verdict: 'erro', lines: [out.error ?? 'não deu para avaliar'], ttlMs: SEAL_TTL_MS })
    return
  }
  const c = sealContent(out.evaluation, out.skippedLines.length)
  overlay.showSeal({ verdict: c.verdict, title: c.title, lines: c.lines, ttlMs: SEAL_TTL_MS })
}

async function startOverlay(): Promise<void> {
  const win = overlay.create(process.env['ELECTRON_RENDERER_URL'], join(__dirname, '../renderer'))
  try {
    let gate: { reset(): void } | undefined
    const game = await attachToGame(win, (b) => overlay.setGameBounds(b), () => gate?.reset())
    const input = await startGameInput({ gameHasFocus: () => game.hasFocus(), onItemText: (t) => void onItemText(t) })
    gate = input.gate
    app.on('before-quit', () => input.stop())
  } catch (err) {
    // Sem as libs nativas (ex.: ambiente de teste sem tela): o app segue sem overlay.
    console.error('overlay indisponível:', (err as Error).message)
  }
}

app.whenReady().then(() => {
  ipcMain.handle('engine:status', () => engineStatus)
  ipcMain.handle('build:importPobCode', async (_e, code: unknown): Promise<Result<ImportResult>> => {
    if (!builds) return { ok: false, error: engineStatus.message ?? 'motor não está pronto' }
    if (typeof code !== 'string') return { ok: false, error: 'código inválido' }
    try {
      const r = await builds.importPobCode(code)
      buildLoaded = true
      return { ok: true, value: r }
    } catch (err) {
      return { ok: false, error: (err as Error).message }
    }
  })
  createMainWindow()
  void startEngine()
  void startOverlay()
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createMainWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})

app.on('before-quit', () => {
  void engine?.stop()
})
