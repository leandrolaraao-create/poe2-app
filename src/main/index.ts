import { app, BrowserWindow, ipcMain } from 'electron'
import { join } from 'node:path'
import type { AppSettings, CopyKeyTrace, Diagnostics, EngineStatus, EvaluationRecord, ImportResult, Result, SealPayload } from '@shared/ipc'
import { electronMemory, processMemoryMB, processPrivateMB } from './engine/diagnostics'
import type { GameWindowState } from './overlay/attach'
import { sealContent } from '@shared/sealFormat'
import { nodeGainRows } from '@shared/nodeGains'
import { EngineProcess } from './engine/EngineProcess'
import { resolveEnginePaths } from './engine/paths'
import { EngineUpdater } from './engine/EngineUpdater'
import { existsSync, readFileSync } from 'node:fs'
import { BuildService } from './build/BuildService'
import { ItemEvaluator } from './item/ItemEvaluator'
import { Overlay } from './overlay/Overlay'
import { attachToGame } from './overlay/attach'
import { combosFor, startGameInput } from './input/GameInput'
import { panelCombos } from './input/panelKey'
import { Settings, sanitizeRect } from './settings/Settings'
import type { KeyGate } from './input/KeyGate'

let engineStatus: EngineStatus = { state: 'parado' }
let engine: EngineProcess | undefined
let builds: BuildService | undefined
let evaluator: ItemEvaluator | undefined
let buildLoaded = false
const overlay = new Overlay()
let settings: Settings
let mainWindow: BrowserWindow | undefined
let keyGate: KeyGate | undefined
let panelGate: KeyGate | undefined
let clearGate: KeyGate | undefined
let editGate: KeyGate | undefined
let overlayError: string | undefined
let keysSeen: (() => { total: number; withGameFocus: number }) | undefined
let lastCopyKey: (() => CopyKeyTrace | undefined) | undefined
let gameState: GameWindowState | undefined
let engineBootMs: number | undefined
let lastEvaluationMs: number | undefined
const sealTtl = () => settings.get().sealSeconds * 1000 // plano: o selo some sozinho em cerca de 2 segundos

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
  // App instalado: usa o motor atualizado (se houver um que passou no autoteste) e procura versão nova.
  let updater: EngineUpdater | undefined
  const selfTest = join(process.resourcesPath, 'engine', 'selftest.xml')
  if (app.isPackaged && existsSync(selfTest)) {
    updater = new EngineUpdater({
      userDir: app.getPath('userData'),
      bundled: paths,
      selfTestXml: readFileSync(selfTest, 'utf8'),
      userAgent: `poe2-app/${app.getVersion()}`
    })
  }
  engine = new EngineProcess(updater ? updater.currentPaths() : paths)
  builds = new BuildService(engine)
  evaluator = new ItemEvaluator(engine, dataDir())
  try {
    const t0 = Date.now()
    const ready = await engine.start()
    engineBootMs = Date.now() - t0
    engineStatus = { state: 'pronto', pobVersion: ready.pobVersion }
    if (updater) {
      void updater.checkAndUpdate().then((r) => {
        engineStatus.update =
          r.status === 'atualizado' ? `motor do PoB atualizado para ${r.to}; vale na próxima vez que o app abrir`
          : r.status === 'ja-na-ultima' ? 'motor do PoB na versão mais nova'
          : `não deu para procurar versão nova do PoB: ${r.error}`
      })
    }
  } catch (err) {
    engineStatus = { state: 'erro', message: (err as Error).message }
  }
}

// Último selo mostrado. Se a tecla vem sem texto novo na área de transferência, o app não sabe se é o
// mesmo item de novo ou a tecla fora de um item: repete o selo avisando, sem criar outra avaliação.
type SealContent = Omit<SealPayload, 'x' | 'y'>
let lastSeal: { text: string; seal: SealContent } | undefined
const SAME_TEXT_LINE = 'mesmo texto da cópia anterior'

function showAndRemember(text: string, seal: SealContent): void {
  lastSeal = { text, seal }
  overlay.showSeal(seal)
}

function onGameCopy(text: string, fresh: boolean, cursor: { x: number; y: number }): void {
  if (!fresh && lastSeal && lastSeal.text === text) {
    overlay.showSeal({ ...lastSeal.seal, lines: [...lastSeal.seal.lines, SAME_TEXT_LINE], ttlMs: sealTtl() })
    return
  }
  void onItemText(text, cursor)
}

/** cursor só vem da tecla no jogo; texto colado na janela do app não ganha número no overlay */
async function onItemText(text: string, cursor?: { x: number; y: number }): Promise<EvaluationRecord | undefined> {
  if (!evaluator) return
  if (!buildLoaded) {
    overlay.showSeal({ verdict: 'erro', lines: ['importe a sua build primeiro'], ttlMs: sealTtl() })
    return { at: new Date().toISOString(), ok: false, error: 'importe a sua build primeiro', skippedLines: [], pobUnsupported: [], mismatches: [] }
  }
  const t0 = Date.now()
  const out = await evaluator.evaluateText(text)
  lastEvaluationMs = Date.now() - t0
  const record: EvaluationRecord = {
    at: new Date().toISOString(), ms: lastEvaluationMs, itemName: out.itemName, ok: out.ok, error: out.error, evaluation: out.evaluation,
    skippedLines: out.skippedLines.map((l) => l.pt), pobUnsupported: out.pobUnsupported, mismatches: out.mismatches
  }
  mainWindow?.webContents.send('evaluation', record)
  if (!out.ok || !out.evaluation) {
    showAndRemember(text, { verdict: 'erro', lines: [out.error ?? 'não deu para avaliar'], ttlMs: sealTtl() })
    overlay.addPanelError({ at: record.at, name: out.itemName ?? 'item', error: out.error ?? 'não deu para avaliar' })
    return record
  }
  const c = sealContent(out.evaluation, out.skippedLines.length + out.pobUnsupported.length)
  if (out.mismatches.length > 0) c.lines.push('⚠ o PoB e o jogo discordam neste item: veja o painel')
  showAndRemember(text, { verdict: c.verdict, title: c.title, lines: c.lines, ttlMs: sealTtl() })
  // Janela de análise no overlay: ranking por slot da sessão.
  overlay.addRanked({ key: text, name: out.itemName ?? out.evaluation.item.name ?? 'item', at: record.at, slots: out.evaluation.slots }, cursor)
  return record
}

async function startOverlay(): Promise<void> {
  const win = overlay.create(process.env['ELECTRON_RENDERER_URL'], join(__dirname, '../renderer'))
  overlay.setPanelRect(settings.get().panelRect)
  try {
    let gates: { reset(): void }[] = []
    const game = await attachToGame(win, (b) => overlay.setGameBounds(b), () => gates.forEach((g) => g.reset()), settings.get().gameWindowTitle)
    const s = settings.get()
    const input = await startGameInput(
      { gameHasFocus: () => game.hasFocus(), onItemText: onGameCopy },
      combosFor(s.copyKeys),
      [
        { combos: panelCombos(s.panelKey), onPress: () => overlay.togglePanel() },
        { combos: panelCombos(s.clearKey), onPress: () => overlay.clearMarkers() },
        { combos: panelCombos(s.editKey), onPress: () => overlay.toggleEdit() }
      ]
    )
    gates = [input.gate, ...input.hotkeyGates]
    keyGate = input.gate
    lastCopyKey = input.lastCopyKey
    keysSeen = input.keysSeen
    ;[panelGate, clearGate, editGate] = input.hotkeyGates
    gameState = game
    app.on('before-quit', () => input.stop())
  } catch (err) {
    // Sem as libs nativas (ex.: ambiente de teste sem tela): o app segue sem overlay.
    overlayError = (err as Error).message
    console.error('overlay indisponível:', overlayError)
  }
}

app.whenReady().then(() => {
  settings = new Settings(join(app.getPath('userData'), 'config.json'))
  ipcMain.handle('engine:status', () => ({ ...engineStatus, appVersion: app.getVersion(), appCommit: typeof __APP_COMMIT__ === 'string' ? __APP_COMMIT__ : undefined }))
  ipcMain.handle('settings:get', () => settings.get())
  ipcMain.handle('diagnostics', async (): Promise<Diagnostics> => {
    const mem = electronMemory(app.getAppMetrics())
    return {
    platform: `${process.platform} ${process.arch}`,
    engineBootMs,
    engineRamMB: await processMemoryMB(engine?.pid),
    enginePrivateMB: await processPrivateMB(engine?.pid),
    electronRamMB: mem.workingSetMB,
    electronPrivateMB: mem.privateMB,
    electronByType: mem.byType,
    lastEvaluationMs,
    gameAttached: gameState?.attached() ?? false,
    gameFullscreen: gameState?.fullscreen(),
    keyboardHook: keyGate !== undefined,
    lastCopyKey: lastCopyKey?.(),
    overlayError,
    keysSeen: keysSeen?.()
    }
  })
  ipcMain.handle('settings:set', (_e, s: AppSettings) => {
    // posição/tamanho da janela de análise só muda pelo modo de ajuste no jogo
    const saved = settings.set({ ...s, panelRect: settings.get().panelRect })
    keyGate?.setCombos(combosFor(saved.copyKeys))
    panelGate?.setCombos(panelCombos(saved.panelKey))
    clearGate?.setCombos(panelCombos(saved.clearKey))
    editGate?.setCombos(panelCombos(saved.editKey))
    return saved
  })
  // Avaliar um texto de item colado no painel (mesmo caminho da tecla, sem o jogo).
  ipcMain.handle('item:evaluateText', async (_e, text: unknown) => {
    if (typeof text !== 'string' || !text.trim()) return
    await onItemText(text.trim())
  })
  ipcMain.handle('build:skills', async () => {
    if (!builds || !buildLoaded) return { ok: false, error: 'importe a build primeiro' }
    try { return { ok: true, value: await builds.skills() } } catch (err) { return { ok: false, error: (err as Error).message } }
  })
  ipcMain.handle('build:setMainSkill', async (_e, group: unknown, active: unknown) => {
    if (!builds || !buildLoaded) return { ok: false, error: 'importe a build primeiro' }
    if (typeof group !== 'number' || typeof active !== 'number') return { ok: false, error: 'skill inválida' }
    try {
      const value = await builds.setMainSkill(group, active)
      // O DPS do ranking é da skill principal: trocou a skill, o ranking antigo não vale mais.
      overlay.clearPanel()
      lastSeal = undefined
      return { ok: true, value }
    } catch (err) { return { ok: false, error: (err as Error).message } }
  })
  ipcMain.handle('build:setResistPenalty', async (_e, value: unknown) => {
    if (!builds || !buildLoaded) return { ok: false, error: 'importe a build primeiro' }
    const v = value === null ? null : Number(value)
    const saved = settings.set({ ...settings.get(), resistPenalty: v })
    try {
      const summary = await builds.setResistPenalty(saved.resistPenalty)
      // As resistências mudaram: o ranking antigo não vale mais.
      overlay.clearPanel()
      lastSeal = undefined
      return { ok: true, value: summary }
    } catch (err) { return { ok: false, error: (err as Error).message } }
  })
  // Modo de ajuste: o overlay manda a posição/tamanho novos da janela de análise; o app guarda.
  overlay.onRectChanged = (rect) => {
    const saved = settings.set({ ...settings.get(), panelRect: sanitizeRect(rect) })
    overlay.setPanelRect(saved.panelRect)
  }
  ipcMain.handle('overlay:toggleEdit', () => overlay.toggleEdit())
  ipcMain.handle('build:nodeGains', async (_e, maxDist: unknown) => {
    if (!engine || !buildLoaded) return { ok: false, error: 'importe a build primeiro' }
    const d = Math.min(3, Math.max(1, Math.round(Number(maxDist) || 1)))
    try { return { ok: true, value: nodeGainRows(await engine.request('node_gains', { maxDist: d })) } } catch (err) { return { ok: false, error: (err as Error).message } }
  })
  ipcMain.handle('build:importPobCode', async (_e, code: unknown): Promise<Result<ImportResult>> => {
    if (!builds) return { ok: false, error: engineStatus.message ?? 'motor não está pronto' }
    if (typeof code !== 'string') return { ok: false, error: 'código inválido' }
    try {
      let r = await builds.importPobCode(code)
      buildLoaded = true
      // A penalidade escolhida no app vale para toda build importada.
      const pen = settings.get().resistPenalty
      if (pen !== null) r = { ...r, summary: await builds.setResistPenalty(pen) }
      overlay.clearPanel()
      lastSeal = undefined
      return { ok: true, value: r }
    } catch (err) {
      return { ok: false, error: (err as Error).message }
    }
  })
  mainWindow = createMainWindow()
  void startEngine()
  void startOverlay()
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) mainWindow = createMainWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})

app.on('before-quit', () => {
  void engine?.stop()
})
