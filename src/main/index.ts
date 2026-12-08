import { app, BrowserWindow, ipcMain } from 'electron'
import { join } from 'node:path'
import type { EngineStatus } from '@shared/ipc'
import { EngineProcess } from './engine/EngineProcess'
import { resolveEnginePaths } from './engine/paths'
import { BuildService } from './build/BuildService'
import type { ImportResult, Result } from '@shared/ipc'

let engineStatus: EngineStatus = { state: 'parado' }
let engine: EngineProcess | undefined
let builds: BuildService | undefined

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
  try {
    const ready = await engine.start()
    engineStatus = { state: 'pronto', pobVersion: ready.pobVersion }
  } catch (err) {
    engineStatus = { state: 'erro', message: (err as Error).message }
  }
}

app.whenReady().then(() => {
  ipcMain.handle('engine:status', () => engineStatus)
  ipcMain.handle('build:importPobCode', async (_e, code: unknown): Promise<Result<ImportResult>> => {
    if (!builds) return { ok: false, error: engineStatus.message ?? 'motor não está pronto' }
    if (typeof code !== 'string') return { ok: false, error: 'código inválido' }
    try {
      return { ok: true, value: await builds.importPobCode(code) }
    } catch (err) {
      return { ok: false, error: (err as Error).message }
    }
  })
  createMainWindow()
  void startEngine()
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
