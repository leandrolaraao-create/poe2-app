import { Calibracoes } from './build/Calibracoes'
import { app, BrowserWindow, clipboard, dialog, ipcMain, Menu, screen, shell, globalShortcut } from 'electron'
import { readFile, writeFile } from 'node:fs/promises'
import { execFile } from 'node:child_process'
import { initLog, log } from './log'
import { APP_EXE, ENGINE_EXE, isStale, killIfNamed, readAlive, writeAlive } from './instance'
import { hotKeyLabel } from '@shared/hotkeys'
import { basename, join, resolve, sep } from 'node:path'
import { ENEMY_TYPES, type BuildSummary, type EnemyType } from '@shared/engine'
import { alvoNome } from '@shared/danoDefesa'
import type { AppSettings, CopyKeyTrace, Diagnostics, EngineStatus, EvaluationRecord, ImportResult, RefGuiaEtapa, Result, SealPayload } from '@shared/ipc'
import { electronMemory, processMemoryMB, processPrivateMB } from './engine/diagnostics'
import type { GameWindowState } from './overlay/attach'
import { SLOT_PT, sealContent } from '@shared/sealFormat'
import { bestSlot } from '@shared/ranking'
import { pesosDe } from '@shared/nota'
import { linhaAlvo } from '@shared/compraAlvo'
import { classPtFrom, metasValidas } from '@shared/montar'
import { nodePt } from '@shared/nodeNames'
import { gameTermsEn, setGameTermsLang } from '@shared/gameTerms'
import { runTreeAuto } from '@shared/treeAuto'
import { runTreeSolver, type SolverResult } from '@shared/treeSolver'
import { HighsWorker } from './build/HighsWorker'
import { runAuto, type AutoMetas } from '@shared/itemAuto'
import type { SlotEvaluation } from '@shared/evaluate'
import { nodeGainRows, withConditions } from '@shared/nodeGains'
import { conditionView, faltaConfig } from '@shared/conditions'
import { EXPLAIN_LABEL, explainView } from '@shared/explain'
import type { ExplainStat } from '@shared/engine'
import type { ConditionBoxOff, ConditionBoxOn, ConditionGain } from '@shared/engine'
import type { PlannerConv, PotencialInfo } from '@shared/engine'
import { COND_ESTADOS, COND_TEXT } from './build/condData'
import { supportView } from '@shared/supportRanking'
import { juntarPacotesGrafo } from '@shared/pacotes'
import { electronAccelerator } from '@shared/hotkeys'
import { rankGems } from './build/GemRanker'
import { rankMods } from './build/ModRanker'
import { checkXml, decodePobCode, encodePobCode } from './build/pobCode'
import type { GemRankMode } from '@shared/gemRank'
import { EngineProcess } from './engine/EngineProcess'
import { resolveEnginePaths } from './engine/paths'
import { EngineUpdater } from './engine/EngineUpdater'
import pobAprovado from '../../engine/pob-aprovado.json'
import { existsSync, readFileSync, readdirSync, statSync, unlinkSync, writeFileSync } from 'node:fs'
import { BuildService } from './build/BuildService'
import { UltimaBuild } from './build/UltimaBuild'
import { classeTxt } from '@shared/personagem'
import { Paralelo } from './build/Paralelo'
import { GuiaSeguido } from './build/GuiaSeguido'
import { linhasParalelo } from '@shared/paralelo'
import { gemPt } from '@shared/gemNames'
import { BolsaSessao } from './item/BolsaSessao'
import { DESTINO_LABEL, naoIdentificado, type RespostaAlvo } from '@shared/bolsa'
import { ItemEvaluator } from './item/ItemEvaluator'
import { Overlay } from './overlay/Overlay'
import { attachToGame } from './overlay/attach'
import { combosFor, startGameInput } from './input/GameInput'
import { ChildHook } from './input/ChildHook'
import { gameElevation } from './instance'
import { panelCombos } from './input/panelKey'
import { Settings, sanitizeRect } from './settings/Settings'
import type { KeyGate } from './input/KeyGate'
import { Cambio } from './precos/Cambio'
import { Bau } from './precos/Bau'
import type { BauLayout } from '@shared/bau'
import { TradeApi } from './precos/TradeApi'
import { CompraAlvo } from './precos/CompraAlvo'
import { FiltroLoot, type FiltroPedido } from './build/FiltroLoot'
import filtroDados from '@shared/data/filtro-loot.json'
import { nomeDeFiltro, type FiltroDados } from '@shared/filtroLoot'
import { TradeLogin } from './precos/TradeLogin'
import { HistoricoApp } from './historico/HistoricoApp'
import { PatchApp } from './patch/PatchApp'
import type { Nomes } from '@shared/historico'
import { CraftApp } from './precos/CraftApp'
import { MedirCraft } from './precos/MedirCraft'
import { idade, textoAnuncios, type TradeResultado } from '@shared/tradeLink'
import type { BuscaDoItem } from './precos/buscaItem'
import { acharPorNome, nomeEPilha, textoHora, textoTaxas, type CambioNomes } from '@shared/cambio'
import { urlTrade, urlTradeValida } from '@shared/tradeLink'
import type { CambioItem, CambioTela } from '@shared/ipc'

let engineStatus: EngineStatus = { state: 'parado' }
let engine: EngineProcess | undefined
/** caminhos do motor em uso (o ranking de gemas liga um segundo motor igual) */
let enginePaths: ReturnType<typeof resolveEnginePaths>
let builds: BuildService | undefined
let evaluator: ItemEvaluator | undefined
let buildLoaded = false
const overlay = new Overlay()
// U5: faixa de teclas na janela de análise (só as teclas ligadas nas Configurações)
overlay.teclasDe = () => {
  if (!settings) return []
  const st = settings.get()
  const t: { nome: string; tecla: string }[] = []
  if (st.copyKeys.ctrlC) t.push({ nome: 'avaliar item', tecla: 'Ctrl+C' })
  else if (st.copyKeys.ctrlAltC) t.push({ nome: 'avaliar item', tecla: 'Ctrl+Alt+C' })
  for (const [k, nome] of [[st.panelKey, 'mostrar/esconder'], [st.equipKey, 'acabei de equipar'], [st.editKey, 'mover e rolar'], [st.refreshKey, 'atualizar personagem'], [st.clearKey, 'limpar números'], [st.bauKey, 'preços do baú']] as const) {
    if (k) t.push({ nome, tecla: hotKeyLabel(k) })
  }
  return t
}
overlay.gameTerms = () => settings?.get().gameTerms ?? 'en'
/** tecla de limpar: os números somem; a lista junto só se a pessoa escolheu assim */
function clearKeyPressed(): void {
  if (settings.get().clearAlsoList) overlay.clearSession()
  else overlay.clearMarkers()
}
/** números de rank: ficam até a tecla de limpar, ou somem sozinhos depois do tempo escolhido */
function applyMarkerMode(): void {
  const s = settings.get()
  overlay.setRankOrder(s.rankOrder, s.rankOrderBySlot)
  overlay.setMarkerTimeout(s.markersStay ? undefined : s.markerSeconds * 1000)
}
let settings: Settings
let mainWindow: BrowserWindow | undefined
// 0.1.80: guia em paralelo (você agora / guia / melhor variação). A build da pessoa é o personagem quando ela não veio
// do próprio guia (.build); sem personagem, a variação parte do guia sem os itens dela.
const paralelo = new Paralelo({
  paths: () => enginePaths,
  principal: () => (buildLoaded ? engine : undefined),
  temPersonagem: () => buildLoaded && !!builds && builds.currentSource?.kind !== 'arquivo-build',
  settings: () => settings.get(),
  condicoes: (w, st) => condWorker(w, st),
  enviar: (e) => { bolsaVigiaGuia(); if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('paralelo', e) },
  guardar: (g) => { try { guiaSeguido().guardar(g) } catch (err) { log(`não deu para guardar o guia seguido para a próxima abertura: ${(err as Error).message}`) } },
  log: (m) => log(m),
  slotPt: (x) => SLOT_PT[x] ?? x,
  noPt: (id, en) => (en ? nodePt(id, en) ?? (gameTermsEn() ? en : `${en} (en)`) : String(id)),
  gemaPt: (en) => gemPt(en) ?? en
})
let keyGate: KeyGate | undefined
let panelGate: KeyGate | undefined
let clearGate: KeyGate | undefined
let editGate: KeyGate | undefined
let refreshGate: KeyGate | undefined
let equipGate: KeyGate | undefined
let bauGate: KeyGate | undefined
/** chamado quando o jogo ganha o foco (vigia da escuta do teclado) */
let onGameFocus: (() => void) | undefined
let onGameAttach: (() => void) | undefined
/** reconfere os atalhos registrados no Windows (depois de salvar as Configurações) */
let syncShortcuts: (() => void) | undefined
/** O mesmo atalho pode chegar pela escuta e pelo Windows na mesma tecla: só a primeira vale (400 ms). */
const lastFire = new Map<string, number>()
function fireHotkey(name: string, fn: () => void): void {
  const now = Date.now()
  if (now - (lastFire.get(name) ?? 0) < 400) return
  lastFire.set(name, now)
  fn()
}
let overlayError: string | undefined
/** problema da escuta do teclado, explicado para a pessoa (Diagnóstico) */
let hookProblem: string | undefined
let keysSeen: (() => { total: number; withGameFocus: number }) | undefined
let lastCopyKey: (() => CopyKeyTrace | undefined) | undefined
let gameState: GameWindowState | undefined
let engineBootMs: number | undefined
let lastEvaluationMs: number | undefined
const sealTtl = () => settings.get().sealSeconds * 1000 // plano: o selo some sozinho em cerca de 2 segundos

function dataRoot(): string {
  return app.isPackaged ? join(process.resourcesPath, 'data') : join(app.getAppPath(), 'data')
}

// Fase 6a: câmbio oficial (nomes vêm da tabela do jogo, gerada na bancada em data/cambio/nomes.json)
let cambio: Cambio | undefined
let cambioNomes: Set<string> | undefined
function cambioInit(): Cambio | undefined {
  if (cambio) return cambio
  try {
    const n = JSON.parse(readFileSync(join(dataRoot(), 'cambio', 'nomes.json'), 'utf8')) as { itens: CambioNomes }
    cambioNomes = new Set(Object.values(n.itens).flatMap(([en, pt]) => [en.toLowerCase(), ...(pt ? [pt.toLowerCase()] : [])]))
    cambio = new Cambio(n.itens, app.getPath('userData'), `poe2-app/${app.getVersion()}`)
  } catch (err) {
    log(`câmbio: sem a lista de nomes (${(err as Error).message})`)
  }
  return cambio
}
const ligaAtual = (): string => settings.get().liga || cambio?.estado().ligaPadrao || ''

// Fase 18a: preço em cima das casas do baú (posições das tabelas do jogo; sem ler a tela)
let bau: Bau | undefined
function bauInit(): Bau | undefined {
  if (bau) return bau
  try {
    bau = new Bau({
      layout: JSON.parse(readFileSync(join(dataRoot(), 'bau', 'layout.json'), 'utf8')) as BauLayout,
      arquivo: join(app.getPath('userData'), 'bau.json'),
      janela: () => overlay.janela(),
      mouse: () => overlay.mouse(),
      tabela: async () => {
        if (!settings.get().cambioLigado) return { erro: 'o câmbio oficial está desligado na aba Preços: sem dado' }
        const c = cambioInit()
        await c?.atualizar()
        return { tab: c?.tabela(ligaAtual()), erro: c?.estado().erro ?? (c ? undefined : 'sem a lista de nomes do câmbio') }
      },
      tecla: () => hotKeyLabel(settings.get().bauKey),
      pt: () => !gameTermsEn(),
      enviar: (p) => overlay.sendBau(p),
      log
    })
    overlay.onBauAba = (a, s) => bau?.escolher(a, s)
    overlay.onReloaded = () => bau?.enviar()
    overlay.onBauAcao = (a) => (a === 'fechar' ? bau?.fechar() : bau?.ajustar())
  } catch (err) { log(`baú: sem o layout das abas (${(err as Error).message})`) }
  return bau
}
function bauTecla(): void { void bauInit()?.tecla().catch((err: Error) => log(`ERRO baú: ${err.message}`)) }

/** Item de câmbio (moeda, núcleo, fragmento...): o selo mostra o preço da última hora fechada. */
async function cambioDoTexto(text: string): Promise<CambioItem | undefined> {
  if (!settings.get().cambioLigado) return undefined
  const c = cambioInit()
  const { nome, pilha } = nomeEPilha(text)
  if (!c || !nome || !cambioNomes?.has(nome.toLowerCase())) return undefined
  await c.atualizar()
  const est = c.estado()
  const liga = ligaAtual()
  const tab = c.tabela(liga)
  if (!tab) return { nome, liga, horaIni: est.horaIni ?? 0, pilha, semDado: est.erro ? `câmbio oficial fora do ar: ${est.erro}` : 'sem o resumo do câmbio oficial' }
  const p = acharPorNome(tab, nome)
  if (p === 'ambiguo') return { nome, liga, horaIni: tab.horaIni, pilha, semDado: 'dois itens do jogo com este nome: sem dado para escolher' }
  if (!p) return { nome, liga, horaIni: tab.horaIni, pilha, semDado: 'sem negócio deste item na hora, nesta liga' }
  return { nome, liga, horaIni: tab.horaIni, pilha, preco: p }
}

function seloCambio(ci: CambioItem): SealContent {
  const lines = ci.preco
    ? [`1 = ${textoTaxas(ci.preco)}`, ...(ci.pilha && ci.pilha > 1 ? [`pilha de ${ci.pilha} = ${textoTaxas(ci.preco, ci.pilha)}`] : []), `média pela quantidade negociada, ${textoHora(ci.horaIni)}`]
    : [ci.semDado ?? 'sem dado']
  return { verdict: ci.preco ? 'igual' : 'sem-dado', title: `Câmbio oficial · ${ci.liga || 'liga sem dado'}`, lines, ttlMs: Math.max(sealTtl(), 5000) }
}

// Fase 6c: preços do trade no overlay (endereços fora da doc, risco 7i aceito pelo Leandro). Uma consulta por tecla.
let tradeApi: TradeApi | undefined
// login opcional no site do trade (Leandro 20/12): só a busca da fase 11 usa
const tradeLogin = new TradeLogin((m) => log(m))
// Fase 15c: build de referência (código do PoB ou etapa do .build), num motor separado. Fica só na memória.
let refXml: string | undefined
// Fase 11: comprar pela build de referência (pesos e "no alvo" na referência, "agora" na sua build)
const compra = new CompraAlvo({
  paths: () => enginePaths,
  principal: () => (buildLoaded ? engine : undefined),
  referencia: () => paralelo.guiaAtual() ?? (refXml ? { xml: refXml, nome: 'build de referência' } : undefined),
  settings: () => settings.get(),
  condicoes: (w, st) => condWorker(w, st),
  trade: () => (tradeApi ??= new TradeApi(`poe2-app/${app.getVersion()}`, fetch, Date.now, tradeLogin)),
  cambio: () => (settings.get().cambioLigado ? cambioInit()?.tabela(ligaAtual()) : undefined),
  liga: () => ligaAtual(),
  progresso: (p) => { if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('compra:progresso', p) },
  log: (m) => log(m)
})
const nomesTela: Nomes = {
  gema: (en) => gemPt(en) ?? en,
  no: (n) => nodePt(n.id, n.nome) ?? `${n.nome} (en)`,
  linha: (en) => (gameTermsEn() ? en : evaluator?.dict.toPt(en) ?? `${en} (en)`)
}
// Fase 17: craft assistido (só indica o passo; quem usa a moeda é a pessoa)
const craft = new CraftApp({
  dados: () => join(dataRoot(), 'craft', 'craft.json'),
  statsTrade: () => join(dataRoot(), 'trade2', 'stats-en.json'),
  arquivo: () => join(app.getPath('userData'), 'craft-plano.json'),
  liga: ligaAtual,
  trade: () => (tradeApi ??= new TradeApi(`poe2-app/${app.getVersion()}`, fetch, Date.now, tradeLogin)),
  cambio: () => (settings.get().cambioLigado ? cambioInit()?.tabela(ligaAtual()) : undefined),
  log: (m) => log(m)
})
const medirCraft = new MedirCraft({
  motor: (xml, nome) => compra.motor(xml, nome),
  principal: () => (buildLoaded ? engine : undefined),
  settings: () => settings.get(),
  craft: () => craft.craft(),
  progresso: (p) => { if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('craft:progresso', p) },
  log: (m) => log(m)
})
// Fase 8: histórico de builds (uma foto por importação, num arquivo local)
const historico = new HistoricoApp({
  arquivo: () => join(app.getPath('userData'), 'historico.sqlite'),
  paths: () => enginePaths,
  principal: () => (buildLoaded ? engine : undefined),
  origem: () => (buildLoaded ? builds?.currentSource : undefined),
  importado: () => builds?.importedXml,
  referencia: () => paralelo.guiaAtual() ?? (refXml ? { xml: refXml, nome: 'build de referência' } : undefined),
  settings: () => settings.get(),
  pob: () => engineStatus.pobVersion,
  condicoes: (w, st) => condWorker(w, st),
  nomes: nomesTela,
  mudou: () => { if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('historico:mudou') },
  progresso: (p) => { if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('historico:progresso', p) },
  log: (m) => log(m)
})
// Fase 14: o que os patches mudaram na build carregada
const patch = new PatchApp({
  arquivo: () => join(app.getPath('userData'), 'patch-visto.json'),
  principal: () => (buildLoaded ? engine : undefined), pob: () => engineStatus.pobVersion, nomes: nomesTela, log: (m) => log(m)
})
// Fase 13: filtro de loot da build importada ou da referência
const filtro = new FiltroLoot({
  motor: (xml, nome) => compra.motor(xml, nome),
  principal: () => (buildLoaded ? engine : undefined),
  referencia: () => paralelo.guiaAtual() ?? (refXml ? { xml: refXml, nome: 'build de referência' } : undefined),
  settings: () => settings.get(),
  dados: () => filtroDados as unknown as FiltroDados,
  progresso: (p) => { if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('filtro:progresso', p) },
  log: (m) => log(m)
})
const tradeRegistros: EvaluationRecord[] = []
// Fase 7: destino de cada item avaliado na sessão. Cada resposta que chega (referência, base, preço) decide de novo.
const registroDe = new Map<string, EvaluationRecord>()
const bolsa = new BolsaSessao({
  minimo: () => ({ valor: settings.get().vendaMinValor, moeda: settings.get().vendaMinMoeda }),
  cambio: () => (settings.get().cambioLigado ? cambio?.tabela(ligaAtual()) : undefined),
  mudou: (key, item) => {
    const rec = registroDe.get(key)
    if (rec) { rec.destino = item; if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('evaluation', rec) }
    overlay.refresh()
    // só o item que a pessoa acabou de copiar: um cálculo que termina tarde não abre selo do nada
    if (lastSeal?.text === key && lastCopy.text === key && Date.now() - lastCopy.at < 10000) showAndRemember(key, lastSeal.seal)
  }
})
overlay.bolsa = bolsa
/** o valor mínimo ou o câmbio mudou: os destinos são decididos de novo com o que já se sabe (sem consulta nova) */
function bolsaRedecidir(): void { for (const k of bolsa.chaves()) bolsa.atualizar(k, {}) }
/** a nota na referência e a base para craft de um item já avaliado na sua build */
async function bolsaCompletar(key: string, raw: string, alvoPronto?: RespostaAlvo): Promise<void> {
  if (alvoPronto) bolsa.atualizar(key, { alvo: alvoPronto })
  else if (!paralelo.guiaAtual() && !refXml) bolsa.atualizar(key, { alvo: { estado: 'sem-referencia' } })
  else {
    const a = await compra.notaNoAlvo(raw)
    bolsa.atualizar(key, { alvo: a ? { estado: 'ok', ...a } : { estado: 'sem-dado', motivo: 'o motor não respondeu' } })
  }
  bolsa.atualizar(key, { base: await compra.baseBoa(raw) })
}
/** o guia em paralelo trocou de etapa, começou ou parou */
let bolsaGuiaXml: string | undefined
function bolsaVigiaGuia(): void {
  const xml = paralelo.guiaAtual()?.xml
  if (xml === bolsaGuiaXml) return
  bolsaGuiaXml = xml
  if (bolsa.chaves().length) bolsaReferenciaMudou()
}
/** a referência mudou: as respostas dela para os itens da lista são refeitas */
function bolsaReferenciaMudou(): void {
  void (async () => {
    for (const key of bolsa.chaves()) {
      const raw = registroDe.get(key)?.pobRaw
      if (raw) await bolsaCompletar(key, raw)
    }
  })().catch((err) => log(`bolsa: ${(err as Error).message}`))
}
function linhasTrade(r: TradeResultado): string[] {
  if (!r.ok) return [`trade: ${r.erro ?? 'sem dado'}`]
  if (!r.anuncios.length) return [`trade: nenhum à venda com estes filtros (${settings.get().tradeMinPct}% dos valores)`]
  return [`trade: ${r.total ?? '?'} à venda · mais baratos: ${textoAnuncios(r.anuncios, 6)}`, `o mais barato publicado ${idade(r.anuncios[0]?.publicado)}`]
}
async function consultarTrade(record: EvaluationRecord, text?: string): Promise<void> {
  if (!record.trade) return
  tradeApi ??= new TradeApi(`poe2-app/${app.getVersion()}`, fetch, Date.now, tradeLogin)
  const r = await tradeApi.consultar(record.trade.busca)
  record.tradeResultado = r
  const chave = text ?? [...registroDe].find(([, x]) => x === record)?.[0]
  if (chave !== undefined) bolsa.atualizar(chave, { preco: r.ok ? { estado: 'ok', resultado: r } : { estado: 'sem-dado', motivo: r.erro ?? 'o trade não respondeu' } })
  mainWindow?.webContents.send('evaluation', record)
  log(`trade: ${r.ok ? `${r.total ?? 0} achados, ${r.anuncios.length} preços` : r.erro}`)
  if (text !== undefined) {
    tradeLinhas = { text, lines: linhasTrade(r) }
    if (lastSeal?.text === text) showAndRemember(text, lastSeal.seal)
  }
}
function tradeDoBusca(b: BuscaDoItem): EvaluationRecord['trade'] {
  return { url: urlTrade(b.busca), liga: b.busca.liga, filtros: b.busca.filtros, fora: b.fora, busca: b.busca }
}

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
    log('ERRO motor não encontrado')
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
      userAgent: `poe2-app/${app.getVersion()}`,
      approved: (pobAprovado.aprovadas as { versao: string }[]).map((a) => a.versao)
    })
    const ign = updater.ignoredVersion()
    if (ign) log(`motor do PoB ${ign} baixado antes não está aprovado nos testes do app: usando o do instalador`)
  }
  enginePaths = updater ? updater.currentPaths() : paths
  engine = new EngineProcess(enginePaths)
  builds = new BuildService(engine)
  builds.aoMudar = () => {
    const g = builds?.guardada
    try { if (g) ultimaBuild().guardar(g) } catch (err) { log(`não deu para guardar a build para a próxima abertura: ${(err as Error).message}`) }
  }
  evaluator = new ItemEvaluator(engine, dataDir())
  evaluator.pesos = pesosDe(settings.get().notaObjetivo, settings.get().notaPesoDano)
  // fase 6a: já busca o resumo da última hora do câmbio oficial (um pedido; depois, no máximo um por hora)
  if (settings.get().cambioLigado) void cambioInit()?.atualizar()
  try {
    const t0 = Date.now()
    const ready = await engine.start()
    engineBootMs = Date.now() - t0
    engineStatus = { state: 'pronto', pobVersion: ready.pobVersion }
    log(`motor pronto em ${engineBootMs} ms (PoB ${ready.pobVersion})`)
    await engine.request('set_defense', { modo: settings.get().notaDefesa })
    if (updater) {
      void updater.checkAndUpdate().then((r) => {
        engineStatus.update =
          r.status === 'atualizado' ? `motor do PoB atualizado para ${r.to}; vale na próxima vez que o app abrir`
          : r.status === 'ja-na-ultima' ? 'motor do PoB na versão mais nova'
          : r.status === 'nao-aprovada' ? `o PoB ${r.to} saiu, mas ainda não passou nos testes do app; o app segue no ${r.from} (testado)`
          : `não deu para procurar versão nova do PoB: ${r.error}`
      })
    }
  } catch (err) {
    engineStatus = { state: 'erro', message: (err as Error).message }
    log(`ERRO motor: ${(err as Error).message}`)
  }
}

// Último selo mostrado. Se a tecla vem sem texto novo na área de transferência, o app não sabe se é o
// mesmo item de novo ou a tecla fora de um item: repete o selo avisando, sem criar outra avaliação.
type SealContent = Omit<SealPayload, 'x' | 'y'>
let lastSeal: { text: string; seal: SealContent } | undefined
const SAME_TEXT_LINE = 'mesmo texto da cópia anterior'

/** fase 6c: linhas do trade do último texto (ficam no selo mesmo quando outra parte o refaz) */
let tradeLinhas: { text: string; lines: string[] } | undefined
function showAndRemember(text: string, seal: SealContent): void {
  lastSeal = { text, seal }
  const extra = tradeLinhas?.text === text ? tradeLinhas.lines : []
  const s = comDestino(text, seal)
  overlay.showSeal(extra.length ? { ...s, lines: [...s.lines, ...extra], ttlMs: Math.max(s.ttlMs, 8000) } : s, lastCopy.text === text ? lastCopy.cursor : undefined)
}
/** fase 7: o selo ganha o destino do item (upgrade agora já está no veredito em palavras) */
function comDestino(text: string, seal: SealContent): SealContent {
  const d = bolsa.item(text)
  if (!d || (d.destino === 'upgrade' && (seal.tom === 'agora' || seal.tom === 'futuro'))) return seal
  return { ...seal, destino: { tipo: d.destino, texto: d.destino === 'pendente' ? d.motivos[0] ?? '' : `${DESTINO_LABEL[d.destino]}${d.motivos[0] ? `: ${d.motivos[0]}` : ''}` } }
}

// Evita avaliar duas vezes a mesma cópia em menos de 2 s.
let lastCopy: { text: string; at: number; cursor?: { x: number; y: number } } = { text: '', at: 0 }
function onGameCopy(text: string, fresh: boolean, cursor: { x: number; y: number }): void {
  if (fresh && lastCopy.text === text && Date.now() - lastCopy.at < 2000) return
  lastCopy = { text, at: Date.now(), cursor }
  if (!fresh && lastSeal && lastSeal.text === text) {
    const s = comDestino(text, lastSeal.seal)
    overlay.showSeal({ ...s, lines: [...s.lines, SAME_TEXT_LINE], ttlMs: sealTtl() })
    return
  }
  void onItemText(text, cursor)
}

/** cursor só vem da tecla no jogo; texto colado na janela do app não ganha número no overlay */
async function onItemText(text: string, cursor?: { x: number; y: number }): Promise<EvaluationRecord | undefined> {
  // fase 6a: item de câmbio não passa pelo PoB; mostra o preço (mesmo sem build importada)
  try {
    const ci = await cambioDoTexto(text)
    if (ci) {
      const record: EvaluationRecord = { at: new Date().toISOString(), itemName: ci.nome, ok: true, skippedLines: [], pobUnsupported: [], mismatches: [], cambio: ci }
      mainWindow?.webContents.send('evaluation', record)
      showAndRemember(text, seloCambio(ci))
      log(`câmbio: ${ci.nome} ${ci.preco ? 'com preço' : ci.semDado ?? ''}`)
      return record
    }
  } catch (err) { log(`câmbio: ${(err as Error).message}`) }
  // fase 17: a base do craft em andamento mostra o próximo passo no lugar da comparação (só a tecla no jogo)
  if (cursor) try {
    const passo = craft.passo(text)
    if (passo) { showAndRemember(text, passo); return undefined }
  } catch (err) { log(`craft: ${(err as Error).message}`) }
  if (!evaluator) return
  { evaluator.liga = ligaAtual(); evaluator.tradeFracao = settings.get().tradeMinPct / 100 }
  if (!buildLoaded) {
    // fase 6c: sem build não há comparação, mas o preço do trade sai (se a pessoa ligou)
    const b = cursor && settings.get().tradeNoOverlay ? evaluator.buscaDoTexto(text) : undefined
    if (b) {
      const rec: EvaluationRecord = { at: new Date().toISOString(), ok: false, error: 'importe a sua build para comparar; abaixo, só o preço', skippedLines: [], pobUnsupported: [], mismatches: [], trade: tradeDoBusca(b), itemName: b.busca.nome ?? b.busca.base }
      tradeRegistros.unshift(rec)
      const seal: SealContent = { verdict: 'sem-dado', title: rec.itemName, lines: ['sem build: só o preço'], ttlMs: 8000 }
      showAndRemember(text, seal)
      void consultarTrade(rec, text)
      return rec
    }
    overlay.showSeal({ verdict: 'erro', lines: ['importe a sua build primeiro'], ttlMs: sealTtl() })
    return { at: new Date().toISOString(), ok: false, error: 'importe a sua build primeiro', skippedLines: [], pobUnsupported: [], mismatches: [] }
  }
  const t0 = Date.now()
  // "Acabei de equipar" vale para o item desta cópia: se ele não puder ser avaliado, o anterior não entra no lugar
  lastEquipable = undefined
  const vez = ++vezDaCopia
  const out = await evaluator.evaluateText(text, { outrosDepois: true })
  lastEvaluationMs = Date.now() - t0
  const record: EvaluationRecord = {
    at: new Date().toISOString(), ms: lastEvaluationMs, itemName: out.itemName, ok: out.ok, error: out.error, evaluation: out.evaluation,
    skippedLines: out.skippedLines.map((l) => l.pt), pobUnsupported: out.pobUnsupported, mismatches: out.mismatches,
    conditions: out.conditions,
    pobRaw: out.pobRaw,
    trade: out.trade ? tradeDoBusca(out.trade) : undefined
  }
  tradeRegistros.unshift(record); tradeRegistros.length = Math.min(tradeRegistros.length, 30)
  mainWindow?.webContents.send('evaluation', record)
  // fase 7: o item entra na lista da bolsa; o que falta (referência, base, preço) chega depois
  const vaiConsultar = !!(cursor && record.trade && settings.get().tradeNoOverlay)
  registroDe.delete(text); registroDe.set(text, record)
  for (const k of registroDe.keys()) { if (registroDe.size <= BolsaSessao.MAX) break; registroDe.delete(k) }
  const nomeItem = out.itemName ?? out.evaluation?.item.name ?? 'item'
  const identificado = !naoIdentificado(text)
  if (!out.naoEItem) bolsa.por({
    key: text, nome: nomeItem, identificado, slots: out.ok ? out.evaluation?.slots : undefined, erroAvaliacao: out.error,
    linhasSemDado: out.skippedLines.length + out.pobUnsupported.length,
    semMods: out.semMods, modsForaDaBusca: out.trade?.explicitosFora,
    alvo: out.pobRaw && identificado ? { estado: 'pendente' } : { estado: 'sem-dado', motivo: 'item não comparado' },
    base: out.pobRaw && identificado ? { estado: 'pendente' } : { estado: 'sem-dado', motivo: 'item não comparado' },
    preco: vaiConsultar ? { estado: 'pendente' } : !record.trade ? { estado: 'sem-dado', motivo: 'sem busca no trade para este item' } : !settings.get().tradeNoOverlay ? { estado: 'desligado' } : { estado: 'sem-dado', motivo: 'toque em "Consultar preços aqui" no item' }
  })
  if (out.pobRaw && /^(Rarity|Raridade): (Unique|Única|Únic[oa])\s*$/m.test(text)) void complementarUnico(out.pobRaw)
  // fase 6c: uma consulta ao trade por tecla (só a tecla no jogo; no app, o botão do item)
  if (tradeLinhas?.text === text) tradeLinhas = undefined
  if (vaiConsultar) void consultarTrade(record, text)
  // fase 6b: opção "abrir o trade ao copiar" (só pela tecla no jogo; texto colado no app não abre)
  if (cursor && record.trade && settings.get().tradeAoCopiar && urlTradeValida(record.trade.url)) void shell.openExternal(record.trade.url).catch(() => undefined)
  log(out.ok ? `item avaliado em ${lastEvaluationMs} ms` : `item não avaliado: ${out.error ?? 'sem motivo'}`)
  if (!out.ok || !out.evaluation) {
    showAndRemember(text, { verdict: 'erro', lines: [out.error ?? 'não deu para avaliar'], ttlMs: sealTtl() })
    overlay.addPanelError({ at: record.at, name: out.itemName ?? 'item', error: out.error ?? 'não deu para avaliar' })
    if (cursor) overlay.marcar(text, cursor)
    return record
  }
  const c = sealContent(out.evaluation, out.skippedLines.length + out.pobUnsupported.length)
  if (out.mismatches.length > 0) c.lines.push('⚠ o PoB e o jogo discordam neste item: veja o painel')
  const parados = (out.conditions ?? []).filter((r) => r.status === 'inativo').length
  if (parados > 0) c.lines.push(`⚠ ${parados} mod${parados > 1 ? 's' : ''} parado${parados > 1 ? 's' : ''} na sua build (nada aplica o estado)`)
  showAndRemember(text, { verdict: c.verdict, title: c.title, lines: c.lines, palavra: c.palavra, tom: c.tom, ttlMs: sealTtl() })
  if (out.pobRaw && vez === vezDaCopia) lastEquipable = { key: text, name: nomeItem, raw: out.pobRaw, slots: out.evaluation.slots }
  // Janela de análise no overlay: ranking por slot da sessão.
  overlay.addRanked({ key: text, name: nomeItem, at: record.at, slots: out.evaluation.slots }, cursor)
  // a lista "outros efeitos" (mods que não mudam nada) chega depois do selo: é a parte mais demorada e não muda número
  void out.completarOutros?.().then(() => {
    if (registroDe.get(text) !== record) return // o mesmo item já foi avaliado de novo: vale a avaliação nova
    if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('evaluation', record)
    overlay.refresh()
  })
  // 0.1.80: guia em paralelo: a nota do item contra o guia e contra a variação (motor do Ctrl+C, depois do selo)
  let alvo: RespostaAlvo | undefined
  if (paralelo.ativo && out.pobRaw) {
    const p = await paralelo.avaliarItem(out.pobRaw)
    if (p) {
      alvo = p.guia ? { estado: 'ok', nome: paralelo.guiaAtual()?.nome ?? 'guia', ...p.guia } : { estado: 'sem-dado', motivo: 'o PoB não comparou com o guia' }
      record.paralelo = p
      mainWindow?.webContents.send('evaluation', record)
      if (lastSeal?.text === text) showAndRemember(text, { verdict: c.verdict, title: c.title, lines: [...c.lines, ...linhasParalelo(p, (s) => SLOT_PT[s] ?? s)], palavra: c.palavra, tom: c.tom, ttlMs: sealTtl() })
    }
  }
  // fase 11 (Leandro 20/12): a nota do item na build de referência (o alvo), com a mesma conta. Com o guia em paralelo,
  // o "vs guia" acima já é o alvo.
  if (!paralelo.ativo && refXml && out.pobRaw) {
    const a = await compra.notaNoAlvo(out.pobRaw)
    alvo = a ? { estado: 'ok', ...a } : { estado: 'sem-dado', motivo: 'o motor não respondeu' }
    if (a) {
      record.alvo = a
      mainWindow?.webContents.send('evaluation', record)
      if (lastSeal?.text === text) showAndRemember(text, { ...lastSeal.seal, lines: [...lastSeal.seal.lines, linhaAlvo(a, (x) => SLOT_PT[x] ?? x)] })
    }
  }
  if (out.pobRaw && identificado) await bolsaCompletar(text, out.pobRaw, alvo)
  return record
}

/** Fase 4a: último item avaliado, para a tecla "Acabei de equipar". */
let vezDaCopia = 0
let lastEquipable: { key: string; name: string; raw: string; slots: SlotEvaluation[] } | undefined

/**
 * "Acabei de equipar": o último item avaliado passa a ser o equipado no motor, no slot em que ele fica melhor.
 * A pessoa equipou no jogo; o app só registra (nada é enviado ao jogo). A próxima importação confirma ou desfaz.
 */
async function equipLast(): Promise<void> {
  if (!builds || !buildLoaded) { overlay.showSeal({ verdict: 'erro', lines: ['importe a sua build primeiro'], ttlMs: sealTtl() }); return }
  const it = lastEquipable
  if (!it) { overlay.showSeal({ verdict: 'erro', lines: ['avalie um item primeiro (Ctrl+C nele)'], ttlMs: sealTtl() }); return }
  const s = settings.get()
  const best = bestSlot(it.slots, s.rankOrder, s.rankOrderBySlot)
  if (!best) { overlay.showSeal({ verdict: 'erro', lines: ['o item não cabe em nenhuma parte do equipamento'], ttlMs: sealTtl() }); return }
  try {
    const summary = await builds.equip(it.raw, best.slot)
    lastEquipable = undefined
    bolsa.tirar([it.key]) // agora é a peça em uso: sai da lista do que fazer com a bolsa
    log(`acabei de equipar: ${it.name} em ${best.slot}`)
    overlay.showSeal({ verdict: 'igual', title: 'Equipado no app', lines: [`${it.name} · ${SLOT_PT[best.slot] ?? best.slot}`, 'as próximas avaliações comparam com ele; a próxima importação confirma'], ttlMs: sealTtl() })
    await refreshOverlaySkills()
    await recalcRanked()
    mainWindow?.webContents.send('build:summary', summary)
    paralelo.mudou()
  } catch (err) {
    overlay.showSeal({ verdict: 'erro', lines: [`não deu para equipar: ${(err as Error).message}`], ttlMs: sealTtl() })
  }
}

/** Skills da build para a janela de análise (modo interativo); marcada = a principal agora. */
async function refreshOverlaySkills(): Promise<void> {
  if (!builds || !buildLoaded) return overlay.setSkills([])
  try {
    const list = await builds.skills()
    const tracked = new Set(settings.get().trackedSkills)
    const all = list.groups.flatMap((g) => g.actives
      .filter((a) => a.name)
      .map((a) => ({ group: g.index, active: a.index, name: a.name!, selected: list.mainGroup === g.index && g.mainActive === a.index, tracked: tracked.has(a.name!) })))
    overlay.setSkills(all)
    // a principal já vem no cálculo normal; as outras marcadas ganham a sua linha de DPS
    if (evaluator) evaluator.track = all.filter((s) => s.tracked && !s.selected).map((s) => ({ group: s.group, active: s.active }))
  } catch (err) { log(`ERRO lista de skills: ${(err as Error).message}`) }
}

/** Skill ou config mudou: avalia de novo os itens da sessão com o texto que já foi copiado (nada é suposto). */
let recalcChain: Promise<void> = Promise.resolve()
function recalcRanked(): Promise<void> {
  recalcChain = recalcChain.then(async () => {
    const keys = overlay.rankedKeys()
    lastSeal = undefined
    if (!evaluator || keys.length === 0) return
    overlay.setBusy(`recalculando ${keys.length} ${keys.length === 1 ? 'item' : 'itens'}…`)
    const t0 = Date.now()
    for (const key of keys) {
      try {
        const out = await evaluator.evaluateText(key)
        overlay.replaceSlots(key, out.ok && out.evaluation ? out.evaluation.slots : undefined)
        bolsa.atualizar(key, { slots: out.ok ? out.evaluation?.slots : undefined, erroAvaliacao: out.error })
      } catch { overlay.replaceSlots(key, undefined) }
    }
    log(`ranking recalculado: ${keys.length} itens em ${Date.now() - t0} ms`)
    overlay.setBusy(undefined)
    // os pesos da nota ou a Configuração podem ter mudado: a referência e a base são refeitas (sem consulta ao trade)
    bolsaReferenciaMudou()
  })
  return recalcChain
}

/** Marca/desmarca uma skill para acompanhar; recalcula os itens da sessão para trazer a linha dela. */
async function trackSkill(name: string, on: boolean): Promise<string[]> {
  const cur = settings.get()
  const list = on ? [...cur.trackedSkills.filter((n) => n !== name), name] : cur.trackedSkills.filter((n) => n !== name)
  const saved = settings.set({ ...cur, trackedSkills: list })
  log(`skills acompanhadas: ${saved.trackedSkills.join(', ') || 'nenhuma'}`)
  await refreshOverlaySkills()
  await recalcRanked()
  return saved.trackedSkills
}

async function changeMainSkill(group: number, active: number): Promise<BuildSummary> {
  if (!builds) throw new Error('motor não está pronto')
  const value = await builds.setMainSkill(group, active)
  log(`skill principal trocada: ${value.mainSkill?.name ?? '?'}`)
  // O DPS do ranking é da skill principal: recalcula os itens da sessão com a skill nova.
  await refreshOverlaySkills()
  await recalcRanked()
  mainWindow?.webContents.send('build:summary', value)
  paralelo.mudou() // a habilidade comparada no guia em paralelo segue a principal da lateral
  return value
}

/** Grafo de condições: o texto do JSON vai ao motor (ele guarda em memória). */
/** caixas que o app ligou nesta build (para mostrar e desfazer) */
let condOn: ConditionBoxOn[] = []
/** ganho de cada caixa medido com as caixas do app desligadas (o PoB supõe 100% do tempo) */
let condGains: ConditionGain[] = []
/** peça 4: caixas que a Configuração honesta desligou (para mostrar e desfazer) */
let condOff: ConditionBoxOff[] = []
/** motor separado (funções automáticas): a mesma Configuração do motor principal */
async function condWorker(w: EngineProcess, st: AppSettings): Promise<void> {
  if (st.conditionsHonest) await w.request('conditions_honest', { data: COND_TEXT, ligar: st.conditionsAuto })
  else if (st.conditionsAuto) await w.request('conditions_apply', { data: COND_TEXT })
}
const listOf = <T>(x: T[] | Record<string, never>): T[] => (Array.isArray(x) ? x : [])

/** Com a opção ligada, liga as caixas dos casos em que a build aplica o estado e o PoB calcula. Build recém-carregada: nada ligado antes. */
async function applyConditions(fresh: boolean): Promise<BuildSummary | undefined> {
  if (fresh) { condOn = []; condGains = []; condOff = [] }
  if (!engine) return undefined
  // peça 4: Configuração honesta (desliga as caixas sem fonte) antes de ligar as que a build sustenta
  let honesta: BuildSummary | undefined
  if (settings.get().conditionsHonest) {
    const h = await engine.request('conditions_honest', { data: COND_TEXT })
    const novas = listOf(h.desligadas).filter((c) => !condOff.some((o) => o.var === c.var))
    condOff = [...condOff, ...novas]
    if (novas.length) log(`Configuração honesta: ${novas.length} caixa(s) sem fonte desligada(s)`)
    honesta = h.summary
  }
  if (!settings.get().conditionsAuto) return honesta
  if (!condOn.length) condGains = listOf((await engine.request('conditions_gain', { data: COND_TEXT })).ganhos)
  const r = await engine.request('conditions_apply', { data: COND_TEXT })
  condOn = [...condOn, ...listOf(r.ligadas)]
  if (condOn.length) log(`condições: ${condOn.length} caixa(s) ligada(s) pelo app`)
  return r.summary
}

async function conditionsNow() {
  // sem caixas do app ligadas, mede o ganho de cada caixa agora; com elas ligadas, usa o que foi medido antes de ligar
  const report = condOn.length ? await engine!.request('conditions', { data: COND_TEXT }) : await engine!.request('conditions_gain', { data: COND_TEXT })
  if (!condOn.length) condGains = listOf((report as { ganhos?: ConditionGain[] | Record<string, never> }).ganhos ?? [])
  const toPt = (l: string) => evaluator?.dict.toPt(l)
  // linhas com aplicadores da medição: com as caixas ligadas, a linha vira "ativo" mas os aplicadores continuam nela
  return conditionView(report, condOn, settings.get().conditionsAuto, toPt, COND_ESTADOS, condGains, condOff, settings.get().conditionsHonest)
}

/** Penalidade e alvo escolhidos no app valem para toda build importada (fase 3: o alvo vale para o app inteiro). */
async function applyAppConfig(r: ImportResult): Promise<ImportResult> {
  if (!builds) return r
  const { resistPenalty: pen, enemyType } = settings.get()
  if (pen !== null) r = { ...r, summary: await builds.setResistPenalty(pen) }
  if (enemyType !== null) r = { ...r, summary: await builds.setEnemyType(enemyType) }
  overlay.setAlvo(alvoNome(r.summary.alvo?.tipo))
  return r
}

/** Depois de qualquer importação: penalidade e alvo escolhidos, janela de análise zerada, skills no overlay. */
async function afterImport(r: ImportResult): Promise<ImportResult> {
  buildLoaded = true
  r = await applyAppConfig(r)
  const cs = await applyConditions(true)
  if (cs) r = { ...r, summary: cs }
  overlay.clearPanel()
  lastSeal = undefined
  await refreshOverlaySkills()
  paralelo.mudou()
  return r
}

/** Relê o arquivo da build salvo pelo PoB. Mantém os itens da janela de análise e recalcula com o personagem novo. */
let refreshing = false
async function loadPobFile(file: string, keepRanking: boolean): Promise<ImportResult> {
  if (!builds) throw new Error(engineStatus.message ?? 'motor não está pronto')
  let xml: string
  try { xml = await readFile(file, 'utf8') } catch { throw new Error('não achei o arquivo da build (foi movido ou apagado?); escolha de novo') }
  checkXml(xml, 'o arquivo')
  const r = await builds.importPobFile(xml, file)
  log(`build importada (arquivo do PoB${keepRanking ? ', atualização' : ''})`)
  if (!keepRanking) { const novo = await afterImport(r); await historico.importou(novo); return novo }
  buildLoaded = true
  let out = await applyAppConfig(r)
  const cs = await applyConditions(true)
  if (cs) out = { ...out, summary: cs }
  await refreshOverlaySkills()
  await historico.importou(out)
  await recalcRanked()
  paralelo.mudou()
  return out
}

const guiaSeguido = () => new GuiaSeguido(join(app.getPath('userData'), 'guia-seguido.json'))
/** o guia que a pessoa seguia quando fechou o app: só depois da build dela, para a etapa sair no nível certo; uma vez por abertura */
let guiaRetomado = false
function retomarGuia(): void {
  if (guiaRetomado || !enginePaths) return
  guiaRetomado = true
  const g = guiaSeguido().ler()
  if (!g || paralelo.ativo) return
  paralelo.retomar(g)
  log('guia em paralelo: retomado')
}
const ultimaBuild = () => new UltimaBuild(join(app.getPath('userData'), 'ultima-build.json'))
/**
 * A build que a tela deve mostrar ao abrir. Tela recarregada (idioma dos termos): a que o motor já tem. App aberto de novo: a
 * última que a pessoa usava. O arquivo do PoB é relido, então o que ela salvou lá com o app fechado já vem.
 */
let reabrindo: Promise<ImportResult | undefined> | undefined
async function reabrirBuild(): Promise<ImportResult | undefined> {
  if (!builds || !engine) throw new Error(engineStatus.message ?? 'motor não está pronto')
  if (buildLoaded && builds.currentSource) return { summary: await engine.request('summary', {}), source: builds.currentSource }
  const g = ultimaBuild().ler()
  const file = g ? (g.source.kind === 'arquivo-pob' ? g.source.file : undefined) : settings.get().pobBuildFile
  if (file) {
    const agora = await readFile(file, 'utf8').catch(() => undefined)
    if (agora !== undefined && agora !== g?.importedXml) return loadPobFile(file, false)
    if (!g) return undefined // só o caminho lembrado e o arquivo não está mais lá
  }
  if (!g) return undefined
  const r = await afterImport(await builds.restaurar(g))
  log(`build reaberta (${g.source.kind})`)
  if (g.source.kind !== 'montada' && g.xml === g.importedXml) await historico.importou(r)
  return r
}

/** Arquivo escolhido pela pessoa: só fica lembrado (tecla de atualizar) depois que abriu. */
async function abrirPobFile(file: string): Promise<ImportResult> {
  const r = await loadPobFile(file, false)
  settings.set({ ...settings.get(), pobBuildFile: file })
  return r
}

async function refreshPobFile(): Promise<Result<ImportResult>> {
  const file = settings.get().pobBuildFile
  if (!file) return { ok: false, error: 'escolha primeiro o arquivo da build salvo pelo PoB' }
  if (refreshing) return { ok: false, error: 'já estou atualizando' }
  refreshing = true
  try {
    const r = await loadPobFile(file, buildLoaded)
    mainWindow?.webContents.send('build:refreshed', r)
    return { ok: true, value: r }
  } catch (err) {
    log(`ERRO atualizar personagem: ${(err as Error).message}`)
    return { ok: false, error: (err as Error).message }
  } finally { refreshing = false }
}

/** Tecla de atualizar no jogo: relê o arquivo e mostra um selo com o resultado (só desenha; não mexe no jogo). */
async function refreshFromKey(): Promise<void> {
  const r = await refreshPobFile()
  const s = r.ok ? r.value.summary : undefined
  overlay.showSeal(r.ok
    ? { verdict: 'igual', title: 'Personagem atualizado', lines: [`${classeTxt(s)} · nível ${s?.level ?? 'sem dado'}`.trim(), `dano/s ${s?.stats.CombinedDPS !== undefined ? Math.round(s.stats.CombinedDPS).toLocaleString('pt-BR') : 'sem dado'} · vida ${s?.stats.Life ?? 'sem dado'}`], ttlMs: sealTtl() }
    : { verdict: 'erro', lines: [r.error], ttlMs: sealTtl() })
}

async function startOverlay(): Promise<void> {
  const win = overlay.create(process.env['ELECTRON_RENDERER_URL'], join(__dirname, '../renderer'))
  overlay.setPanelRect(settings.get().panelRect)
  try {
    let gates: { reset(): void }[] = []
    const game = await attachToGame(win, (b) => overlay.setGameBounds(b), () => gates.forEach((g) => g.reset()), settings.get().gameWindowTitle, () => onGameFocus?.(), () => onGameAttach?.())
    const s = settings.get()
    const input = await startGameInput(
      { gameHasFocus: () => game.hasFocus(), onItemText: onGameCopy, log, hook: new ChildHook(log) },
      combosFor(s.copyKeys),
      [
        { name: 'janela de análise', combos: panelCombos(s.panelKey), onPress: () => fireHotkey('janela de análise', () => overlay.togglePanel()) },
        { name: 'limpar números', combos: panelCombos(s.clearKey), onPress: () => fireHotkey('limpar números', () => clearKeyPressed()) },
        { name: 'modo de ajuste', combos: panelCombos(s.editKey), onPress: () => fireHotkey('modo de ajuste', () => overlay.toggleEdit()) },
        { name: 'atualizar personagem', combos: panelCombos(s.refreshKey), onPress: () => fireHotkey('atualizar personagem', () => void refreshFromKey()) },
        { name: 'acabei de equipar', combos: panelCombos(s.equipKey), onPress: () => fireHotkey('acabei de equipar', () => void equipLast()) },
        { name: 'preços do baú', combos: panelCombos(s.bauKey), onPress: () => fireHotkey('preços do baú', bauTecla) }
      ]
    )
    gates = [input.gate, ...input.hotkeyGates]
    keyGate = input.gate
    lastCopyKey = input.lastCopyKey
    keysSeen = input.keysSeen
    ;[panelGate, clearGate, editGate, refreshGate, equipGate, bauGate] = input.hotkeyGates
    gameState = game
    app.on('before-quit', () => input.stop())
    // Vigia da escuta. A escuta roda num processo separado; religar = processo novo.
    // Escuta morta com certeza: o cursor se mexe (o app vê a posição dele sem escuta) e a escuta não recebe nada.
    // Também religa depois de 30 s sem nenhum evento. Se religar não resolve, espera cada vez mais (até 2 min)
    // e confere uma vez se o jogo está rodando como administrador (aí o Windows não deixa a escuta ver as teclas).
    let lastRestart = 0
    let backoff = 0
    let elevationChecked = false
    const HOOK_IDLE_MS = 30_000
    // 0.1.83: religar só o teclado quando há sinal de que ele parou (o mouse pode seguir vivo)
    let lastKeyRestart = 0
    const religarTeclado = (why: string, minGapMs: number): void => {
      if (Date.now() - lastKeyRestart < minGapMs || Date.now() - lastRestart < 3000) return
      lastKeyRestart = lastRestart = Date.now()
      input.restart(why)
    }
    const KEY_IDLE_MS = 90_000
    setInterval(() => {
      const idle = input.idleMs()
      // mouse vivo, jogo em foco e nenhuma tecla há 90 s: religa por garantia (processo novo, 0,4 s sem escuta)
      if (idle < 3000 && game.hasFocus() && !overlay.isInteractive() && input.keyIdleMs() > KEY_IDLE_MS) religarTeclado(`nenhuma tecla há ${Math.round(input.keyIdleMs() / 1000)} s com o jogo em foco`, KEY_IDLE_MS)
      if (idle < 3000) { backoff = 0; return }
      if (!game.hasFocus() || overlay.isInteractive()) return
      const mouseMovedNoEvents = overlay.msSinceCursorMoved() < 2000 && idle > 4000
      if (!mouseMovedNoEvents && idle < HOOK_IDLE_MS) return
      const wait = Math.min(10_000 * 2 ** backoff, 120_000)
      if (Date.now() - lastRestart < wait) return
      lastRestart = Date.now()
      backoff++
      input.restart(`${mouseMovedNoEvents ? 'o mouse se mexe e a escuta não recebe nada' : `${Math.round(idle / 1000)} s sem nenhum evento`} com o jogo em foco${backoff > 1 ? `, tentativa ${backoff}` : ''}`)
      if (backoff >= 2 && !elevationChecked) {
        elevationChecked = true
        void gameElevation().then((e) => {
          hookProblem = e === 'elevado'
            ? 'o jogo está rodando como administrador: o Windows não deixa o app ver as teclas. Feche o jogo e abra de novo normalmente (sem "Executar como administrador"), ou abra o app como administrador.'
            : 'a escuta do teclado parou e não voltou ao religar; os atalhos do app passam a ir pelo Windows (plano B).'
          log(`escuta morta; jogo como administrador: ${e}`)
          overlay.showSeal({ verdict: 'erro', title: 'Teclas do app sem resposta', lines: [hookProblem, 'O Ctrl+C também fica sem resposta até a escuta voltar (regra da GGG: o app só lê a área de transferência depois de uma tecla).'], ttlMs: 12_000 })
        })
      }
    }, 2000).unref()
    // Registro de saúde da escuta, a cada minuto em que o jogo esteve em foco (só a contagem; nenhuma tecla é guardada).
    let focusedThisMinute = false
    setInterval(() => { if (game.hasFocus()) focusedThisMinute = true }, 5000).unref()
    setInterval(() => {
      const n = input.takeEventCount()
      if (focusedThisMinute) log(`escuta do teclado: ${n} eventos no último minuto${n === 0 ? ' (NENHUM com o jogo em foco: escuta morta?)' : ''}`)
      focusedThisMinute = false
    }, 60_000).unref()
    // Assim que o jogo aparece: confere se ele roda como administrador (aí o Windows esconde as teclas do app).
    const elevationMsg = 'o jogo está rodando como administrador: o Windows não deixa o app ver as teclas. Feche o jogo e abra de novo normalmente (sem "Executar como administrador"), ou abra o app como administrador.'
    onGameAttach = () => {
      // 0.1.83: o jogo abrindo/carregando é quando o Windows mais derruba a escuta (logs de 0.1.74 a 0.1.81):
      // religa por garantia 20 s e 60 s depois de o jogo aparecer, sem depender da ordem em que a pessoa abre
      for (const ms of [20_000, 60_000]) setTimeout(() => religarTeclado('o jogo abriu há pouco (o Windows costuma derrubar a escuta no carregamento)', 10_000), ms).unref()
      void gameElevation().then((e) => {
        log(`jogo como administrador: ${e ?? 'não deu para saber'}`)
        if (e === 'elevado') {
          elevationChecked = true
          hookProblem = elevationMsg
          overlay.showSeal({ verdict: 'erro', title: 'Teclas do app sem resposta', lines: [elevationMsg, 'O Ctrl+C também fica sem resposta até a escuta voltar (regra da GGG: o app só lê a área de transferência depois de uma tecla).'], ttlMs: 15_000 })
        }
      })
    }
    // Atalhos do app também pelo Windows (RegisterHotKey), sempre que o jogo está em foco. Não dependem da escuta
    // do teclado, que no PC do Leandro para de receber teclas com o jogo em foco mesmo sem o jogo como administrador
    // (log da 0.1.37). A tecla do atalho não chega ao jogo enquanto ele está em foco (é do app); ao sair do jogo, solta.
    // Se a escuta também vê a tecla, fireHotkey deixa valer só uma vez.
    const hotkeyActions: [() => import('@shared/hotkeys').HotKey | null, string, () => void][] = [
      [() => settings.get().panelKey, 'janela de análise', () => overlay.togglePanel()],
      [() => settings.get().clearKey, 'limpar números', () => clearKeyPressed()],
      [() => settings.get().editKey, 'modo de ajuste', () => overlay.toggleEdit()],
      [() => settings.get().refreshKey, 'atualizar personagem', () => void refreshFromKey()],
      [() => settings.get().equipKey, 'acabei de equipar', () => void equipLast()],
      [() => settings.get().bauKey, 'preços do baú', bauTecla]
    ]
    /** o que está registrado agora (atalho -> nome); comparar com o desejado evita registro velho sobrando */
    let registered = new Map<string, string>()
    let lastLogged = ''
    syncShortcuts = () => {
      const want = new Map<string, [string, () => void]>()
      if (game.hasFocus()) {
        for (const [k, name, fn] of hotkeyActions) { const a = electronAccelerator(k()); if (a) want.set(a, [name, fn]) }
      }
      for (const [a, name] of registered) {
        if (want.get(a)?.[0] !== name) { globalShortcut.unregister(a); registered.delete(a) }
      }
      for (const [a, [name, fn]] of want) {
        if (registered.has(a)) continue
        try {
          if (globalShortcut.register(a, () => {
            // a tecla chegou pelo Windows e a escuta não viu tecla nenhuma: o teclado da escuta parou -> religa já
            // (espera 300 ms: a tecla vista pela escuta chega por outro processo e pode atrasar um pouco)
            setTimeout(() => { if (input.keyIdleMs() > 1200) religarTeclado('o atalho chegou só pelo Windows: a escuta parou de ver as teclas', 3000) }, 300)
            fireHotkey(name, () => { log(`atalho (Windows): ${name}`); fn() })
          })) registered.set(a, name)
          else log(`atalho ${a} (${name}): o Windows não deixou registrar (outro programa usa essa tecla?)`)
        } catch { log(`atalho ${a} (${name}): tecla que o Windows não aceita`) }
      }
      const now = [...registered].map(([a, n]) => `${n} ${a}`).join(', ')
      if (now !== lastLogged) { log(now ? `atalhos pelo Windows: ${now}` : 'atalhos pelo Windows soltos (jogo sem foco)'); lastLogged = now }
    }
    registered = new Map()
    setInterval(() => syncShortcuts?.(), 500).unref()
    app.on('will-quit', () => globalShortcut.unregisterAll())
    onGameFocus = () => {
      if (input.keyIdleMs() < HOOK_IDLE_MS || Date.now() - lastRestart < 5000) return
      lastRestart = Date.now()
      input.restart('jogo voltou ao foco')
    }
  } catch (err) {
    // Sem as libs nativas (ex.: ambiente de teste sem tela): o app segue sem overlay.
    overlayError = (err as Error).message
    log(`ERRO overlay/teclado não ligou: ${overlayError}`)
  }
}

// Uma cópia do app por vez: abrir de novo só traz a janela que já está aberta para a frente.
const firstInstance = app.requestSingleInstanceLock()
/** 0.1.91 (P0b parte 3): único copiado no jogo (Ctrl+C real) que o PoB não tem entra no complemento: o otimizador passa
 * a enxergá-lo. O motor confere (só único, só se o PoB não tiver); o app guarda o texto para os próximos motores. */
async function complementarUnico(raw: string): Promise<void> {
  if (!engine) return
  try {
    const r = await engine.request('unicos_complemento', { itens: [{ fonte: 'ctrlc', texto: raw }] })
    if (r.aceitos.length === 0) return
    const arq = EngineProcess.unicosComplemento
    let atual: { itens: { fonte: string; texto: string; em?: string }[] } = { itens: [] }
    try { atual = JSON.parse(readFileSync(arq, 'utf8')) } catch { /* primeiro */ }
    if (!Array.isArray(atual.itens)) atual.itens = []
    atual.itens.push({ fonte: 'ctrlc', texto: raw, em: new Date().toISOString() })
    writeFileSync(arq, JSON.stringify(atual, null, 1))
    log(`complemento de únicos: ${r.aceitos.map((a) => a.nome).join(', ')} (Ctrl+C)`)
  } catch (err) { log(`complemento de únicos: ${(err as Error).message}`) }
}
const aliveFile = join(app.getPath('userData'), 'alive.json')
if (!firstInstance) {
  // Outra cópia segura a trava. Se ela está viva, ela traz a janela para a frente e esta sai.
  // Se travou (sinal de vida velho), esta encerra a antiga e abre de novo, sem precisar reiniciar o PC.
  void app.whenReady().then(async () => {
    initLog(join(app.getPath('userData'), 'logs', 'app.log'))
    const old = readAlive(aliveFile)
    if (old && isStale(old)) {
      log(`cópia antiga sem sinal de vida há ${Math.round((Date.now() - old.at) / 1000)} s: encerrando e abrindo de novo`)
      await killIfNamed(old.enginePid, ENGINE_EXE, log)
      if (await killIfNamed(old.pid, APP_EXE, log)) {
        app.relaunch()
        return app.exit(0)
      }
    }
    app.quit()
  })
}
app.on('second-instance', () => {
  log('tentaram abrir outra cópia: trazendo a janela existente')
  if (!mainWindow || mainWindow.isDestroyed()) return
  if (mainWindow.isMinimized()) mainWindow.restore()
  mainWindow.show()
  mainWindow.focus()
})
process.on('uncaughtException', (err) => log(`ERRO inesperado: ${err.stack ?? err.message}`))
process.on('unhandledRejection', (err) => log(`ERRO inesperado (promessa): ${(err as Error)?.stack ?? String(err)}`))

if (firstInstance) app.whenReady().then(() => {
  initLog(join(app.getPath('userData'), 'logs', 'app.log'))
  // Sobras de uma cópia que caiu (motor luajit órfão): encerra antes de começar.
  const prev = readAlive(aliveFile)
  if (prev) { void killIfNamed(prev.enginePid, ENGINE_EXE, log); void killIfNamed(prev.pid, APP_EXE, log) }
  const beat = () => writeAlive(aliveFile, { pid: process.pid, enginePid: engine?.pid, at: Date.now() })
  beat()
  setInterval(beat, 2000).unref()
  log(`app iniciou: versão ${app.getVersion()} (${typeof __APP_COMMIT__ === 'string' ? __APP_COMMIT__ : 'dev'}), ${process.platform} ${process.arch}`)
  // Se o jogo rodar como administrador e o app não, o Windows não deixa a escuta ver as teclas do jogo.
  if (process.platform === 'win32') execFile('net', ['session'], { windowsHide: true }, (err) => log(`app ${err ? 'sem' : 'com'} permissão de administrador`))
  settings = new Settings(join(app.getPath('userData'), 'config.json'))
  EngineProcess.comoNoJogo = settings.get().comoNoJogo
  EngineProcess.danoNoAlvo = settings.get().danoNoAlvo
  EngineProcess.potencial = settings.get().potencial
  EngineProcess.buildInteira = settings.get().buildInteira
  EngineProcess.inimigoAndando = settings.get().inimigoAndando
  EngineProcess.rajada = settings.get().rajada
  EngineProcess.missoes = true
  EngineProcess.log = log
  EngineProcess.grafoCondicoes = COND_TEXT
  EngineProcess.unicosComplemento = join(app.getPath('userData'), 'unicos-complemento.json')
  setGameTermsLang(settings.get().gameTerms)
  applyMarkerMode()
  ipcMain.handle('app:openLogs', () => shell.openPath(join(app.getPath('userData'), 'logs')))
  ipcMain.handle('engine:status', () => ({ ...engineStatus, appVersion: app.getVersion(), appCommit: typeof __APP_COMMIT__ === 'string' ? __APP_COMMIT__ : undefined }))
  ipcMain.handle('settings:get', () => settings.get())
  // Leandro 13/12: exportar tudo o que está ativo no app (configurações, build, campos de cada aba) num arquivo,
  // para ver se ele está usando errado. Nada de senha/token: chaves com esses nomes saem.
  ipcMain.handle('diag:exportar', (_e, tela: unknown) => tenta(async () => {
    const limpa = (v: unknown): unknown => {
      if (Array.isArray(v)) return v.map(limpa)
      if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).filter(([k]) => !/token|secret|cookie|senha|password|sessid/i.test(k)).map(([k, x]) => [k, limpa(x)]))
      return v
    }
    let build: unknown = 'nenhuma build carregada'
    if (engine && buildLoaded) {
      const [summary, grupos, itens, xml] = await Promise.all([
        engine.request('summary', {}).catch((e: Error) => `erro: ${e.message}`),
        engine.request('gem_groups', {}).catch((e: Error) => `erro: ${e.message}`),
        engine.request('equipped', {}).catch((e: Error) => `erro: ${e.message}`),
        engine.request('export_xml', {}).then((r) => encodePobCode(r.xml)).catch((e: Error) => `erro: ${e.message}`)
      ])
      build = { summary, grupos, itens, codigoPoB: xml }
    }
    const dados = { app: app.getVersion(), plataforma: `${process.platform} ${process.arch}`, quando: new Date().toISOString(), configuracoes: limpa(settings.get()), build, tela: limpa(tela) }
    const r = await dialog.showSaveDialog({ title: 'Exportar o estado do app', defaultPath: join(app.getPath('documents'), `poe2-app-estado-${app.getVersion()}.json`), filters: [{ name: 'JSON', extensions: ['json'] }] })
    if (r.canceled || !r.filePath) return { salvo: '' }
    await writeFile(r.filePath, JSON.stringify(dados, null, 2), 'utf8')
    return { salvo: r.filePath }
  }))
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
    hookProblem,
    keysSeen: keysSeen?.()
    }
  })
  ipcMain.handle('settings:set', (_e, s: AppSettings) => {
    // posição/tamanho da janela de análise só muda pelo modo de ajuste no jogo
    // posição da janela e arquivo do PoB só mudam pelos próprios caminhos (a tela pode ter uma cópia velha)
    const cur = settings.get()
    const saved = settings.set({ ...s, panelRect: cur.panelRect, pobBuildFile: cur.pobBuildFile, trackedSkills: cur.trackedSkills })
    // termos do jogo (inglês/português) mudaram: os nomes dos itens da sessão são refeitos no idioma novo
    if (saved.gameTerms !== cur.gameTerms) {
      setGameTermsLang(saved.gameTerms)
      overlay.reload()
      log(`termos do jogo: ${saved.gameTerms === 'en' ? 'inglês' : 'português'}`)
      void recalcRanked()
    }
    // fase 4b: pesos da nota mudaram -> os itens da sessão ganham a nota nova
    if (evaluator && (saved.notaObjetivo !== cur.notaObjetivo || saved.notaPesoDano !== cur.notaPesoDano)) {
      evaluator.pesos = pesosDe(saved.notaObjetivo, saved.notaPesoDano)
      void recalcRanked()
    }
    // E2: a medida da defesa mudou -> o motor principal passa a mandar a outra, e os itens da sessão são refeitos
    if (engine && saved.notaDefesa !== cur.notaDefesa) void engine.request('set_defense', { modo: saved.notaDefesa }).then(() => recalcRanked()).catch(() => undefined)
    // fase 11: o motor da referência do Ctrl+C nasce de novo com a Configuração nova
    if (saved.notaDefesa !== cur.notaDefesa || saved.notaFoco !== cur.notaFoco || saved.enemyType !== cur.enemyType || saved.conditionsAuto !== cur.conditionsAuto || saved.conditionsHonest !== cur.conditionsHonest) compra.fechar()
    if (saved.vendaMinValor !== cur.vendaMinValor || saved.vendaMinMoeda !== cur.vendaMinMoeda) bolsaRedecidir()
    applyMarkerMode()
    syncShortcuts?.()
    keyGate?.setCombos(combosFor(saved.copyKeys))
    panelGate?.setCombos(panelCombos(saved.panelKey))
    clearGate?.setCombos(panelCombos(saved.clearKey))
    editGate?.setCombos(panelCombos(saved.editKey))
    refreshGate?.setCombos(panelCombos(saved.refreshKey))
    equipGate?.setCombos(panelCombos(saved.equipKey))
    bauGate?.setCombos(panelCombos(saved.bauKey))
    log(`configurações salvas: copiar ${[saved.copyKeys.ctrlC && 'Ctrl+C', saved.copyKeys.ctrlAltC && 'Ctrl+Alt+C'].filter(Boolean).join(', ') || 'desligado'}; janela ${hotKeyLabel(saved.panelKey)}; limpar ${hotKeyLabel(saved.clearKey)}; ajuste ${hotKeyLabel(saved.editKey)}; atualizar ${hotKeyLabel(saved.refreshKey)}; equipar ${hotKeyLabel(saved.equipKey)}; baú ${hotKeyLabel(saved.bauKey)}`)
    return saved
  })
  // Fase 6a: tabela do câmbio oficial na aba Preços
  // Fase 11: busca no trade pelos pesos da referência (um clique = uma busca)
  ipcMain.handle('compra:buscar', async (_e, o: unknown) => {
    const x = (o && typeof o === 'object' ? o : {}) as Record<string, unknown>
    if (typeof x.slot !== 'string' || !x.slot) return { ok: false, error: 'escolha o lugar da peça' }
    try {
      return { ok: true, value: await compra.buscar({ slot: x.slot, nivelDoPersonagem: x.nivelDoPersonagem !== false, atributosDoPersonagem: x.atributosDoPersonagem === true, unicos: x.unicos === true, max: typeof x.max === 'number' ? x.max : 100 }) }
    } catch (err) {
      log(`compra pela referência: ${(err as Error).message}`)
      return { ok: false, error: ((err as Error).message.split('\n')[0] ?? '').replace(/^.*?\.lua:\d+: /, '') }
    }
  })
  // Fase 13: filtro de loot. Salvar só grava onde a pessoa escolher na janela do sistema.
  ipcMain.handle('filtro:gerar', async (_e, o: unknown) => {
    const x = (o && typeof o === 'object' ? o : {}) as Record<string, unknown>
    const pedido: FiltroPedido = {
      de: x.de === 'referencia' ? 'referencia' : 'minha', mods: x.mods !== false, minMods: typeof x.minMods === 'number' ? x.minMods : 2,
      esconder: x.esconder === 'normais' || x.esconder === 'raros' ? x.esconder : 'nada', importar: typeof x.importar === 'string' ? x.importar : undefined
    }
    try { return { ok: true, value: await filtro.gerar(pedido) } } catch (err) {
      log(`filtro de loot: ${(err as Error).message}`)
      return { ok: false, error: ((err as Error).message.split('\n')[0] ?? '').replace(/^.*?\.lua:\d+: /, '') }
    }
  })
  ipcMain.handle('filtro:cancelar', () => filtro.cancelar())
  ipcMain.handle('filtro:copiar', (_e, texto: unknown) => { if (typeof texto === 'string') clipboard.writeText(texto) })
  ipcMain.handle('filtro:salvar', async (_e, texto: unknown, nome: unknown) => {
    if (typeof texto !== 'string' || !texto) return { ok: false, error: 'gere o filtro primeiro' }
    try {
      const doJogo = join(app.getPath('documents'), 'My Games', 'Path of Exile 2')
      const pasta = existsSync(doJogo) ? doJogo : app.getPath('documents')
      const r = await dialog.showSaveDialog({ title: 'Salvar o filtro de loot', defaultPath: join(pasta, nomeDeFiltro(typeof nome === 'string' ? nome : '') ?? 'minha-build.filter'), filters: [{ name: 'Filtro do Path of Exile 2', extensions: ['filter'] }] })
      if (r.canceled || !r.filePath) return { ok: true, value: { salvo: '' } }
      await writeFile(r.filePath, texto, 'utf8')
      return { ok: true, value: { salvo: r.filePath } }
    } catch (err) { return { ok: false, error: `não deu para salvar: ${(err as Error).message}` } }
  })
  ipcMain.handle('trade:loginEstado', () => tradeLogin.estado())
  ipcMain.handle('trade:entrar', () => tradeLogin.entrar(mainWindow && !mainWindow.isDestroyed() ? mainWindow : undefined))
  ipcMain.handle('trade:sair', () => tradeLogin.sair())
  ipcMain.handle('compra:referencia', () => {
    const r = paralelo.guiaAtual() ?? (refXml ? { nome: 'build de referência' } : undefined)
    return r ? { nome: r.nome, guia: paralelo.ativo } : undefined
  })
  ipcMain.handle('cambio:tabela', async (_e, atualizar: unknown): Promise<CambioTela> => {
    const ligado = settings.get().cambioLigado
    const c = cambioInit()
    if (!c) return { ok: false, ligado, erro: 'sem a lista de nomes do câmbio', ligas: [] }
    if (ligado) await c.atualizar(atualizar === true)
    const e = c.estado()
    const liga = ligaAtual()
    return { ok: e.ok, erro: ligado ? e.erro : 'câmbio desligado nas Configurações', ligado, liga, ligas: e.ligas, buscadoEm: e.buscadoEm, tabela: c.tabela(liga) }
  })
  // Fase 17: craft assistido
  const comCraft = async <T>(fn: () => T | Promise<T>): Promise<Result<T>> => {
    try { return { ok: true, value: await fn() } } catch (err) { return { ok: false, error: (err as Error).message } }
  }
  ipcMain.handle('craft:dados', () => comCraft(() => craft.craft().dados))
  ipcMain.handle('craft:plano', () => craft.plano())
  ipcMain.handle('craft:seguir', (_e, p: unknown) => comCraft(() => craft.seguir(p)))
  ipcMain.handle('craft:medir', (_e, base: unknown) => comCraft(() => medirCraft.medir(base)))
  ipcMain.handle('craft:pararMedida', () => medirCraft.cancelar())
  ipcMain.handle('craft:pronto', (_e, a: unknown) => comCraft(() => craft.pronto(a)))
  // Fase 6c: botão "Consultar preços" no item avaliado (um clique = uma consulta)
  ipcMain.handle('trade:consultar', async (_e, at: unknown): Promise<TradeResultado> => {
    const rec = tradeRegistros.find((r) => r.at === at)
    if (!rec?.trade) return { ok: false, erro: 'item sem busca do trade', anuncios: [] }
    await consultarTrade(rec)
    return rec.tradeResultado ?? { ok: false, erro: 'sem resposta', anuncios: [] }
  })
  // Fase 6b: abre a busca do item no site oficial do trade (só endereços do trade da GGG)
  ipcMain.handle('trade:abrir', async (_e, url: unknown) => {
    if (typeof url !== 'string' || !urlTradeValida(url)) return false
    await shell.openExternal(url)
    log('trade: busca aberta no navegador')
    return true
  })
  // Avaliar um texto de item colado no painel (mesmo caminho da tecla, sem o jogo).
  ipcMain.handle('item:evaluateText', async (_e, text: unknown) => {
    if (typeof text !== 'string' || !text.trim()) return
    await onItemText(text.trim())
  })
  ipcMain.handle('build:supportRanking', async () => {
    if (!engine || !buildLoaded) return { ok: false, error: 'importe a build primeiro' }
    try {
      const t0 = Date.now()
      const r = await engine.request('support_ranking', { seconds: 20 })
      log(`ranking de suportes em ${Date.now() - t0} ms${r.partial ? ' (parcial)' : ''}`)
      return { ok: true, value: supportView(r) }
    } catch (err) { return { ok: false, error: (err as Error).message } }
  })
  // Ranking de gemas pelo nível: roda num motor SEPARADO (o Ctrl+C não espera) que é desligado no fim (memória).
  let gemRun: { cancel: boolean } | undefined
  ipcMain.handle('gems:run', async (_e, mode: unknown, slots: unknown, supLevel: unknown, pairs: unknown) => {
    if (!builds || !buildLoaded || !builds.lastXml || !enginePaths) return { ok: false, error: 'importe a build primeiro' }
    if (gemRun) return { ok: false, error: 'já está calculando' }
    const m: GemRankMode = mode === 'completo' ? 'completo' : 'rapido'
    const n = typeof slots === 'number' && slots >= 1 && slots <= 5 ? Math.floor(slots) : 3
    const supportLevel = typeof supLevel === 'number' && supLevel >= 1 && supLevel <= 5 ? Math.floor(supLevel) : undefined
    const run = (gemRun = { cancel: false })
    const worker = new EngineProcess(enginePaths)
    const send = (p: unknown) => { if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('gems:progress', p) }
    try {
      send({ phase: 'ligando um motor separado', done: 0, total: 1 })
      await worker.start()
      await worker.request('load_xml', { xml: builds.lastXml })
      const pen = settings.get().resistPenalty
      if (pen !== null) await worker.request('set_config', { name: 'resistancePenalty', value: pen })
      await worker.request('set_focus', { key: settings.get().notaFoco })
      await worker.request('set_defense', { modo: settings.get().notaDefesa })
      const alvo = settings.get().enemyType
      if (alvo !== null) await worker.request('set_config', { name: 'enemyIsBoss', value: alvo })
      await condWorker(worker, settings.get())
      const list = await worker.request('skills', {})
      const current = list.groups.flatMap((g) => g.actives.filter((a) => a.name).map((a) => ({ name: a.name!, dps: a.CombinedDPS })))
      const t0 = Date.now()
      const r = await rankGems((c, p) => worker.request(c, p), { mode: m, slots: n, supportLevel, pairs: pairs !== false, current, onProgress: send, cancelled: () => run.cancel })
      log(`ranking de gemas (${m}, ${n} suportes) em ${Date.now() - t0} ms${r.cancelled ? ' (cancelado)' : ''}`)
      return { ok: true, value: r }
    } catch (err) {
      return { ok: false, error: (err as Error).message }
    } finally {
      gemRun = undefined
      worker.stop()
    }
  })
  ipcMain.handle('gems:cancel', () => { if (gemRun) gemRun.cancel = true })
  /** skills X e Y vindas da tela: só grupo e ativa numéricos, no máximo 2 */
  const tracksOf = (v: unknown): { group: number; active: number }[] =>
    (Array.isArray(v) ? v : []).filter((t): t is { group: number; active: number } => !!t && typeof t.group === 'number' && typeof t.active === 'number').slice(0, 2).map((t) => ({ group: t.group, active: t.active }))
  // Fase 9: ranking de atributos pelo tier do mod, também num motor separado.
  let modRun: { cancel: boolean } | undefined
  ipcMain.handle('mods:run', async (_e, lvl: unknown, trk: unknown) => {
    if (!builds || !buildLoaded || !builds.lastXml || !enginePaths) return { ok: false, error: 'importe a build primeiro' }
    if (modRun) return { ok: false, error: 'já está calculando' }
    const level = typeof lvl === 'number' && lvl >= 1 && lvl <= 100 ? Math.floor(lvl) : undefined
    const run = (modRun = { cancel: false })
    const worker = new EngineProcess(enginePaths)
    const send = (p: unknown) => { if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('mods:progress', p) }
    try {
      send({ phase: 'ligando um motor separado', done: 0, total: 1 })
      await worker.start()
      await worker.request('load_xml', { xml: builds.lastXml })
      const st = settings.get()
      if (st.resistPenalty !== null) await worker.request('set_config', { name: 'resistancePenalty', value: st.resistPenalty })
      await worker.request('set_focus', { key: st.notaFoco })
      await worker.request('set_defense', { modo: st.notaDefesa })
      if (st.enemyType !== null) await worker.request('set_config', { name: 'enemyIsBoss', value: st.enemyType })
      await condWorker(worker, st)
      const t0 = Date.now()
      const r = await rankMods((c, p) => worker.request(c, p), { level, tracks: tracksOf(trk), pesos: pesosDe(st.notaObjetivo, st.notaPesoDano), onProgress: send, cancelled: () => run.cancel })
      const toPt = (l: string) => evaluator?.dict.toPt(l) ?? `${l} (en)`
      for (const s of r.slots) for (const row of s.rows) row.testPt = row.test.map(toPt)
      log(`ranking de atributos (nível ${r.level}) em ${Date.now() - t0} ms${r.cancelled ? ' (cancelado)' : ''}`)
      return { ok: true, value: r }
    } catch (err) {
      return { ok: false, error: (err as Error).message }
    } finally {
      modRun = undefined
      worker.stop()
    }
  })
  ipcMain.handle('mods:cancel', () => { if (modRun) modRun.cancel = true })
  // Fase 15a: árvore automática num motor separado; depois a pessoa aplica os passos na build (montagem).
  let treeRun: { cancel: boolean } | undefined
  ipcMain.handle('arvoreAuto:run', async (_e, budget: unknown, trk: unknown, metas: unknown, maxDist: unknown, extra: unknown) => {
    if (!builds || !buildLoaded || !builds.lastXml || !enginePaths) return { ok: false, error: 'importe a build primeiro' }
    if (treeRun) return { ok: false, error: 'já está calculando' }
    const b = typeof budget === 'number' ? Math.floor(budget) : 0
    const ex = (extra && typeof extra === 'object' ? extra : {}) as { ascBudget?: unknown; maxSwaps?: unknown; lock?: unknown; ascIds?: unknown }
    if (b < 0 || b > 130) return { ok: false, error: 'pontos para gastar de 0 a 130' }
    if (b === 0 && !Number(ex.ascBudget) && !Number(ex.maxSwaps)) return { ok: false, error: 'nada para fazer: sem pontos, sem ascensão e sem trocas' }
    const m = (metas && typeof metas === 'object' ? metas : {}) as Record<string, unknown>
    // requisito de atributo das gemas e itens conta como meta (no jogo a gema cai de nível quando falta)
    const metasOk = { ...metasValidas(m), req: true }
    const run = (treeRun = { cancel: false })
    const worker = new EngineProcess(enginePaths)
    const send = (p: unknown) => { if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('arvoreAuto:progress', p) }
    try {
      await worker.start()
      await worker.request('load_xml', { xml: builds.lastXml })
      const st = settings.get()
      if (st.resistPenalty !== null) await worker.request('set_config', { name: 'resistancePenalty', value: st.resistPenalty })
      await worker.request('set_focus', { key: st.notaFoco })
      await worker.request('set_defense', { modo: st.notaDefesa })
      if (st.enemyType !== null) await worker.request('set_config', { name: 'enemyIsBoss', value: st.enemyType })
      await condWorker(worker, st)
      const t0 = Date.now()
      const tracks = tracksOf(trk)
      const before = await worker.request('tree_gains', { ids: [], tracks })
      const r = await runTreeAuto((c, p) => worker.request(c as never, p as never) as never, {
        budget: b, maxDist: typeof maxDist === 'number' ? maxDist : 3, varredura: true, tracks, pesos: pesosDe(st.notaObjetivo, st.notaPesoDano), metas: metasOk,
        ascBudget: Math.min(8, Math.max(0, Math.floor(Number(ex.ascBudget) || 0))), maxSwaps: Math.min(20, Math.max(0, Math.floor(Number(ex.maxSwaps) || 0))),
        lock: (Array.isArray(ex.lock) ? ex.lock : []).filter((x): x is number => typeof x === 'number'),
        ascEscolha: Array.isArray(ex.ascIds) && ex.ascIds.length ? { ids: ex.ascIds.filter((x): x is number => typeof x === 'number').slice(0, 6) } : undefined
      }, send, () => run.cancel)
      log(`árvore automática: ${r.passos.length} passo(s), ${r.gastos}/${b} pontos, ascensão ${r.ascGastos}/${r.ascBudget} em ${Date.now() - t0} ms (${r.motivo}; ${r.motivoAsc ?? '-'}; ${r.motivoTrocas ?? '-'})`)
      return { ok: true, value: { ...r, before: before.before, beforeDps: Array.isArray(before.beforeDps) ? before.beforeDps : [], metas: metasOk } }
    } catch (err) {
      return { ok: false, error: (err as Error).message }
    } finally {
      treeRun = undefined
      worker.stop()
    }
  })
  ipcMain.handle('arvoreAuto:cancel', () => { if (treeRun) treeRun.cancel = true })
  // Fase 15 (solver): a árvore inteira de uma vez pelo HiGHS, com o PoB medindo; depois a árvore automática (guloso)
  // com os mesmos pontos, na mesma build de partida, para comparar. Tudo num motor separado.
  let solverRun: { cancel: boolean; highs?: HighsWorker } | undefined
  ipcMain.handle('arvoreSolver:run', async (_e, params: unknown) => {
    if (!builds || !buildLoaded || !builds.lastXml || !enginePaths) return { ok: false, error: 'importe a build primeiro' }
    if (solverRun || treeRun) return { ok: false, error: 'já está calculando' }
    const o = (params && typeof params === 'object' ? params : {}) as Record<string, unknown>
    const modo = o.modo === 'zero' ? 'zero' : 'livres'
    const livres = Math.max(0, Math.min(130, Math.floor(Number(o.livres) || 0)))
    if (modo === 'livres' && livres < 1) return { ok: false, error: 'sem pontos livres para gastar' }
    const tracks = tracksOf(o.tracks)
    const m = (o.metas && typeof o.metas === 'object' ? o.metas : {}) as Record<string, unknown>
    const metasOk = { ...metasValidas(m, false), req: true }
    const lock = (Array.isArray(o.lock) ? o.lock : []).filter((x): x is number => typeof x === 'number')
    const comparar = o.comparar !== false
    const highs = new HighsWorker()
    const run = (solverRun = { cancel: false, highs })
    const worker = new EngineProcess(enginePaths, 600000)
    const send = (p: unknown) => { if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('arvoreSolver:progress', p) }
    try {
      send({ fase: 'ligando um motor separado', rodada: 0, rodadas: 3 })
      await worker.start()
      const st = settings.get()
      const carregar = async () => {
        await worker.request('load_xml', { xml: builds!.lastXml! })
        if (st.resistPenalty !== null) await worker.request('set_config', { name: 'resistancePenalty', value: st.resistPenalty })
        await worker.request('set_focus', { key: st.notaFoco })
      await worker.request('set_defense', { modo: st.notaDefesa })
        if (st.enemyType !== null) await worker.request('set_config', { name: 'enemyIsBoss', value: st.enemyType })
        await condWorker(worker, st)
      }
      await carregar()
      const pesos = pesosDe(st.notaObjetivo, st.notaPesoDano)
      const t0 = Date.now()
      const r: SolverResult = await runTreeSolver((c, p) => (worker.request as (c: string, p: unknown) => Promise<never>)(c, p), (lp, tempo) => highs.solve(lp, tempo ?? 30),
        { modo, livres, tracks, pesos, metas: metasOk, lock }, send, () => run.cancel)
      log(`solver da árvore (${modo}, ${r.budget} pontos): ${r.rodadas.map((x) => `${x.metodo} ${x.estimada.toFixed(1)}→${x.real?.toFixed(1) ?? x.erro}`).join('; ')}; nota ${r.depois.nota?.toFixed(2)} em ${Date.now() - t0} ms`)
      // comparação: a árvore automática (guloso) com os mesmos pontos, na build de partida
      let guloso: { depois: import('@shared/treeSolver').Medida; passos: number; gastos: number; trocas: number; motivo: string } | undefined
      if (comparar && !run.cancel) {
        send({ fase: 'a árvore automática (guloso) com os mesmos pontos, para comparar', rodada: 0, rodadas: 0 })
        await carregar()
        const ref = r.antes
        const g = await runTreeAuto((c, p) => worker.request(c as never, p as never) as never, {
          budget: livres, maxDist: 3, tracks, pesos, metas: metasOk, ascBudget: 0, maxSwaps: modo === 'zero' ? 10 : 0, lock
        }, undefined, () => run.cancel)
        const d = await worker.request('tree_measure', { tracks, pesos, metas: metasOk, ref })
        guloso = { depois: d, passos: g.passos.length, gastos: g.gastos, trocas: g.passos.filter((x) => x.tipo === 'troca').length, motivo: g.motivo }
      }
      return { ok: true, value: { ...r, guloso, metas: metasOk } }
    } catch (err) {
      return { ok: false, error: (err as Error).message }
    } finally {
      solverRun = undefined
      highs.stop()
      worker.stop()
    }
  })
  ipcMain.handle('arvoreSolver:cancel', () => {
    // cancelar também para a conta do solver que estiver rodando (sem esperar o limite de tempo dela)
    if (solverRun) { solverRun.cancel = true; solverRun.highs?.stop() }
  })

  // Fase 15d: suportes e mods de item automáticos num motor separado; depois a pessoa aplica o resultado na build.
  let autoRun: { cancel: boolean } | undefined
  ipcMain.handle('autoItens:run', async (_e, params: unknown) => {
    if (!builds || !buildLoaded || !builds.lastXml || !enginePaths) return { ok: false, error: 'importe a build primeiro' }
    if (autoRun) return { ok: false, error: 'já está calculando' }
    const o = (params && typeof params === 'object' ? params : {}) as Record<string, unknown>
    const tracks = tracksOf(o.tracks)
    if (!tracks.length) return { ok: false, error: 'escolha a habilidade X' }
    const m = (o.metas && typeof o.metas === 'object' ? o.metas : {}) as Record<string, unknown>
    const metasOk: AutoMetas = { ...metasValidas(m), req: true }
    const sp = (o.supports && typeof o.supports === 'object' ? o.supports : {}) as Record<string, unknown>
    const ip = (o.items && typeof o.items === 'object' ? o.items : {}) as Record<string, unknown>
    const up = (o.uniques && typeof o.uniques === 'object' ? o.uniques : {}) as Record<string, unknown>
    const uniSlots = (Array.isArray(up.slots) ? up.slots : []).filter((x): x is string => typeof x === 'string').slice(0, 20)
    const uniJewels = up.jewels === true
    const bp = (o.buffs && typeof o.buffs === 'object' ? o.buffs : {}) as Record<string, unknown>
    const buffsOn = bp.on === true
    const maxSkills = typeof bp.maxSkills === 'number' && bp.maxSkills >= 0 ? Math.floor(bp.maxSkills) : undefined
    const supSlots = Math.max(0, Math.min(5, Math.floor(Number(sp.slots) || 0)))
    const itemSlots = (Array.isArray(ip.slots) ? ip.slots : []).filter((x): x is string => typeof x === 'string').slice(0, 20)
    if (!supSlots && !itemSlots.length && !uniSlots.length && !uniJewels && !buffsOn) return { ok: false, error: 'nada para fazer: marque os suportes, as skills de apoio, os únicos ou alguma parte do equipamento' }
    const lv = typeof ip.level === 'number' ? ip.level : up.level
    const level = typeof lv === 'number' && lv >= 1 && lv <= 100 ? Math.floor(lv) : undefined
    const range = (ip.range ?? up.range) === 1 ? 1 : 0.5
    const run = (autoRun = { cancel: false })
    const worker = new EngineProcess(enginePaths)
    const send = (p: unknown) => { if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('autoItens:progress', p) }
    try {
      await worker.start()
      await worker.request('load_xml', { xml: builds.lastXml })
      const st = settings.get()
      if (st.resistPenalty !== null) await worker.request('set_config', { name: 'resistancePenalty', value: st.resistPenalty })
      await worker.request('set_focus', { key: st.notaFoco })
      await worker.request('set_defense', { modo: st.notaDefesa })
      if (st.enemyType !== null) await worker.request('set_config', { name: 'enemyIsBoss', value: st.enemyType })
      await condWorker(worker, st)
      const t0 = Date.now()
      const before = await worker.request('tree_gains', { ids: [], tracks })
      const r = await runAuto((c, p) => worker.request(c as 'item_molds', p as Record<string, never>) as never, {
        tracks, pesos: pesosDe(st.notaObjetivo, st.notaPesoDano), metas: metasOk,
        supports: supSlots ? { slots: supSlots, keep: sp.keep === true, keepIds: (Array.isArray(sp.keepIds) ? sp.keepIds : []).filter((x): x is string => typeof x === 'string'), linhagem: sp.linhagem === true, subirTier: sp.subirTier !== false } : undefined,
        items: itemSlots.length ? { slots: itemSlots, level, range } : undefined,
        buffs: buffsOn ? { on: true, keep: bp.keep === true, maxSkills, keepIds: (Array.isArray(bp.keepIds) ? bp.keepIds : []).filter((x): x is string => typeof x === 'string') } : undefined,
        uniques: uniSlots.length || uniJewels ? {
          slots: uniSlots, jewels: uniJewels, level, range, keep: up.keep === true,
          modo: up.modo === 'sem' || up.modo === 'proibidos' ? up.modo : 'livre',
          proibidos: (Array.isArray(up.proibidos) ? up.proibidos : []).filter((x): x is string => typeof x === 'string').slice(0, 500),
          custo: up.custo !== false
        } : undefined
      }, send, () => run.cancel)
      // linhas dos mods em português (trade oficial); sem par = inglês com "(en)"
      const toPt = (l: string) => evaluator?.dict.toPt(l) ?? `${l} (en)`
      for (const p of r.itens?.passos ?? []) p.linesPt = p.lines.map(toPt)
      for (const p of r.unicos?.passos ?? []) p.linesPt = p.lines.map(toPt)
      for (const md of r.itens?.molds ?? []) for (const x of md.mods) x.linesPt = (Array.isArray(x.lines) ? x.lines : []).map(toPt)
      log(`suportes e itens automáticos: ${r.suportes?.passos.length ?? 0} suporte(s), ${r.unicos?.passos.length ?? 0} único(s) (${r.unicos?.motivo ?? '-'}), ${r.itens?.passos.length ?? 0} mod(s) em ${Date.now() - t0} ms (${r.suportes?.motivo ?? '-'}; ${r.itens?.motivo ?? '-'})`)
      return { ok: true, value: { ...r, before: before.before, beforeDps: Array.isArray(before.beforeDps) ? before.beforeDps : [], metas: metasOk } }
    } catch (err) {
      return { ok: false, error: (err as Error).message }
    } finally {
      autoRun = undefined
      worker.stop()
    }
  })
  ipcMain.handle('autoItens:cancel', () => { if (autoRun) autoRun.cancel = true })
  // Fase 15c: build de referência, num motor separado (a build do app não muda). Fica só na memória até fechar o app.
  // 0.1.76: de onde veio a referência, quando foi um arquivo .build (para usar como a build da pessoa)
  let refArquivo: { file: string; level: number } | undefined
  let refBusy = false
  const comRef = async <T>(fn: (w: EngineProcess) => Promise<T>): Promise<Result<T>> => {
    if (!enginePaths) return { ok: false, error: engineStatus.message ?? 'motor não está pronto' }
    if (!refXml) return { ok: false, error: 'carregue a build de referência primeiro' }
    if (refBusy) return { ok: false, error: 'já está calculando' }
    refBusy = true
    const w = new EngineProcess(enginePaths)
    try {
      await w.start()
      await w.request('load_xml', { xml: refXml, name: 'referência' })
      await w.request('set_focus', { key: settings.get().notaFoco })
      await w.request('set_defense', { modo: settings.get().notaDefesa })
      return { ok: true, value: await fn(w) }
    } catch (err) { return { ok: false, error: (err as Error).message } } finally { refBusy = false; w.stop() }
  }
  const selRef = (v: unknown) => {
    const o = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>
    const id = (x: unknown) => (typeof x === 'number' || typeof x === 'string' ? x : undefined)
    return { spec: typeof o.spec === 'number' ? o.spec : undefined, itemSet: id(o.itemSet), skillSet: id(o.skillSet), configSet: id(o.configSet) }
  }
  ipcMain.handle('ref:carregar', async (_e, code: unknown) => {
    if (typeof code !== 'string' || !code.trim()) return { ok: false, error: 'cole o código do PoB da build de referência' }
    const antes = refXml
    try { refXml = decodePobCode(code.trim()) } catch (err) { return { ok: false, error: `código inválido: ${(err as Error).message}` } }
    const r = await comRef(async (w) => {
      const sets = await w.request('ref_sets', {})
      const profile = await w.request('ref_profile', {})
      return { sets, profile }
    })
    // código que não abriu: fica a referência de antes. Código que abriu toma o lugar do guia .build que estava aberto
    if (!r.ok) { refXml = antes; return r }
    guia = refArquivo = undefined
    log(`build de referência carregada (${r.value.sets.specs.length} árvore(s))`)
    bolsaReferenciaMudou()
    return r
  })
  // Leandro 13/12: arquivo .build do planejador (guias do Mobalytics) como build de referência, no nível escolhido
  // 0.1.77: o guia inteiro (um ou vários arquivos .build, um por etapa). As etapas ficam na ordem do tamanho da árvore
  // (cada etapa do guia tem mais nós que a anterior); o nível é automático se a pessoa não escolher.
  let guia: { etapas: { nome: string; file: string; dados: Record<string, unknown> }[]; atual: number } | undefined
  const montarEtapa = async (idx: number, level: unknown): Promise<Result<RefGuiaEtapa>> => {
    if (!enginePaths) return { ok: false, error: engineStatus.message ?? 'motor não está pronto' }
    const et = guia?.etapas[idx]
    if (!guia || !et) return { ok: false, error: 'abra o guia (.build) primeiro' }
    const nivelPedido = typeof level === 'number' && level >= 1 && level <= 100 ? Math.floor(level) : undefined
    const w = new EngineProcess(enginePaths)
    let conv: PlannerConv
    try {
      await w.start()
      conv = await w.request('from_planner', { ...et.dados, level: nivelPedido })
    } catch (err) { return { ok: false, error: (err as Error).message.replace(/^.*?:\d+: /, '') } } finally { w.stop() }
    const antes = { refXml, refArquivo, atual: guia.atual }
    refXml = conv.xml
    refArquivo = { file: et.file, level: conv.nivel }
    guia.atual = idx
    const r = await comRef(async (x) => ({ sets: await x.request('ref_sets', {}), profile: await x.request('ref_profile', {}) }))
    if (!r.ok) { refXml = antes.refXml; refArquivo = antes.refArquivo; guia.atual = antes.atual; return r }
    bolsaReferenciaMudou()
    const lista = <T,>(v: T[] | Record<string, never> | undefined): T[] => (Array.isArray(v) ? v : [])
    log(`guia .build: etapa ${et.nome} no nível ${conv.nivel}${conv.nivelAuto ? ' (automático)' : ''}, ${lista(conv.faltam).length} sem dado, ${lista(conv.planejados).length} nó(s) para depois`)
    return { ok: true, value: { ...r.value, nome: et.nome, etapas: guia.etapas.map((e) => e.nome), etapa: idx, faltam: lista(conv.faltam), avisos: lista(conv.avisos),
      nivelMinimo: conv.nivelMinimo, nivel: conv.nivel, nivelAuto: !!conv.nivelAuto, planejados: lista(conv.planejados).map((n) => n.nome), papeis: lista(conv.papeis) } }
  }
  ipcMain.handle('ref:arquivoBuild', async (_e, level: unknown) => {
    if (!enginePaths) return { ok: false, error: engineStatus.message ?? 'motor não está pronto' }
    const esc = await dialog.showOpenDialog({ title: 'Abrir o guia: um ou vários arquivos .build (um por etapa)', filters: [{ name: 'Build do planejador', extensions: ['build', 'json'] }], properties: ['openFile', 'multiSelections'] })
    if (esc.canceled || !esc.filePaths.length) return { ok: false, error: 'cancelado' }
    const etapas: { nome: string; file: string; dados: Record<string, unknown>; tam: number }[] = []
    for (const f of esc.filePaths) {
      let d: Record<string, unknown>
      try { d = JSON.parse(await readFile(f, 'utf8')) } catch (err) { return { ok: false, error: `arquivo inválido (${basename(f)}): ${(err as Error).message}` } }
      const nos = new Set((Array.isArray(d.passives) ? d.passives : []).map((x) => (typeof x === 'string' ? x : (x as { id?: string })?.id)))
      etapas.push({ nome: typeof d.name === 'string' && d.name ? d.name : basename(f), file: f, dados: d, tam: nos.size })
    }
    etapas.sort((x, y) => x.tam - y.tam || x.nome.localeCompare(y.nome))
    const antes = guia
    guia = { etapas: etapas.map(({ nome, file, dados }) => ({ nome, file, dados })), atual: 0 }
    const r = await montarEtapa(0, level)
    if (!r.ok) guia = antes // o guia que não abriu não toma o lugar do que estava aberto
    return r
  })
  ipcMain.handle('ref:etapaGuia', (_e, idx: unknown, level: unknown) => montarEtapa(typeof idx === 'number' ? idx : 0, level))
  // 0.1.76 (Leandro 17/12): o .build como a build da pessoa; o Ctrl+C passa a comparar os itens com a build do guia
  ipcMain.handle('ref:usarComoMinha', async (): Promise<Result<ImportResult>> => {
    if (!builds) return { ok: false, error: engineStatus.message ?? 'motor não está pronto' }
    if (!refXml || !refArquivo) return { ok: false, error: 'abra um arquivo .build primeiro' }
    try {
      const r = await builds.importPlannerXml(refXml, refArquivo.file, refArquivo.level)
      log(`build da pessoa = arquivo .build (nível ${refArquivo.level})`)
      const novo = await afterImport(r)
      await historico.importou(novo)
      return { ok: true, value: novo }
    } catch (err) { return { ok: false, error: (err as Error).message } }
  })
  // 0.1.80: seguir o guia aberto em paralelo com o personagem (a build do app não muda). Sem personagem, o guia vira a
  // build da pessoa antes (como o "Usar como a minha build") e a variação parte dele.
  ipcMain.handle('paralelo:seguir', async (_e, sel: unknown): Promise<Result<import('@shared/paralelo').ParaleloEstado>> => {
    if (!refXml) return { ok: false, error: 'abra o guia primeiro' }
    const nome = guia?.etapas[guia.atual]?.nome ?? 'build de referência'
    if (guia && refArquivo) {
      paralelo.seguir({ tipo: 'etapas', nome: nome.replace(/^.*? - /, ''), etapas: guia.etapas.map((x) => ({ nome: x.nome, dados: x.dados })), escolhida: guia.atual, nivel: refArquivo.level })
    } else {
      // código do PoB: a etapa escolhida na tela (árvore, itens, gemas) vira o guia
      const r = await comRef(async (w) => { await w.request('ref_profile', selRef(sel)); return (await w.request('export_xml', {})).xml })
      if (!r.ok) return r
      paralelo.seguir({ tipo: 'xml', nome, xml: r.value })
    }
    log('guia em paralelo: seguindo')
    return { ok: true, value: paralelo.estado }
  })
  ipcMain.handle('paralelo:parar', () => { paralelo.parar(); return paralelo.estado })
  ipcMain.handle('paralelo:estado', () => paralelo.estado)
  ipcMain.handle('paralelo:skill', (_e, nome: unknown) => { paralelo.escolherSkill(typeof nome === 'string' ? nome : undefined); return paralelo.estado })
  ipcMain.handle('ref:etapa', (_e, sel: unknown) => comRef((w) => w.request('ref_profile', selRef(sel))))
  // Fase 15e: peças-chave da referência (etapa escolhida; a habilidade X é achada pelo nome)
  ipcMain.handle('ref:pecas', (_e, sel: unknown, skillName: unknown) => comRef(async (w) => {
    const prof = await w.request('ref_profile', selRef(sel))
    const groups = Array.isArray(prof.skills.groups) ? prof.skills.groups : []
    let track: { group: number; active: number } | undefined
    for (const g of groups) for (const a of Array.isArray(g.actives) ? g.actives : []) if (!track && typeof skillName === 'string' && a.name === skillName) track = { group: g.index, active: a.index }
    if (!track && prof.skills.mainGroup) {
      const g = groups.find((x) => x.index === prof.skills.mainGroup)
      track = { group: prof.skills.mainGroup, active: g?.mainActive ?? 1 }
    }
    const skill = track ? groups.find((x) => x.index === track!.group)?.actives.find((x) => x.index === track!.active)?.name : undefined
    const st = settings.get()
    const t0 = Date.now()
    const r = await w.request('pecas_chave', { tracks: track ? [track] : [], pesos: pesosDe(st.notaObjetivo, st.notaPesoDano), condData: COND_TEXT })
    const toPt = (l: string) => evaluator?.dict.toPt(l) ?? `${l} (en)`
    for (const pc of Array.isArray(r.pecas) ? r.pecas : []) if (Array.isArray(pc.semDado)) pc.semDado = pc.semDado.map(toPt)
    log(`peças-chave da referência: ${Array.isArray(r.pecas) ? r.pecas.length : 0} peça(s), ${r.candidatos} par(es) candidatos em ${Date.now() - t0} ms`)
    return { ...r, skill }
  }))
  // Trazer peças da referência para a build do app: item (texto do PoB), suporte (no grupo da X), grupo de habilidade
  // (grupo novo) e nó (pega com o caminho). Cada uma é um passo da montagem; o que falha diz por quê e o resto segue.
  ipcMain.handle('pecas:trazer', (_e, pecas: unknown, xGroup: unknown) => tenta(async () => {
    const list = (Array.isArray(pecas) ? pecas : []).filter((x) => x && typeof x.id === 'string') as import('@shared/pecas').Peca[]
    const feitas: { id: string; ok: boolean; erro?: string }[] = []
    let build: ImportResult | undefined
    for (const pc of list) {
      try {
        if (pc.tipo === 'item' && pc.raw && pc.slot) build = await builds!.montar('equip', { raw: pc.raw, slot: pc.slot })
        else if (pc.tipo === 'suporte' && pc.gemId && typeof xGroup === 'number') {
          const gg = await engine!.request('gem_groups', {})
          const g = gg.groups.find((x) => x.index === xGroup)
          if (!g || g.source) throw new Error('a habilidade X da sua build vem de item ou não existe')
          const atuais = g.gems.filter((x) => x.support && x.id).map((x) => ({ id: x.id!, level: x.level }))
          if (atuais.some((x) => x.id === pc.gemId)) throw new Error('já está na sua build')
          build = await builds!.montar('support_set', { group: xGroup, supports: [...atuais, { id: pc.gemId, level: pc.nivel }] })
        } else if (pc.tipo === 'habilidade') {
          const gems = Array.isArray(pc.gems) ? pc.gems : []
          if (pc.daItem || !gems.length) throw new Error('a habilidade vem de um item: traga o item')
          build = await builds!.montar('gem_group_set', { gems: gems.map((x) => ({ id: x.id, level: x.level ?? 1, quality: x.quality ?? 0 })) })
        } else if (pc.noId !== undefined) build = await builds!.montar('tree_alloc', { id: pc.noId })
        else throw new Error('peça sem dado para trazer')
        feitas.push({ id: pc.id, ok: true })
      } catch (err) { feitas.push({ id: pc.id, ok: false, erro: (err as Error).message }) }
    }
    log(`peças trazidas da referência: ${feitas.filter((f) => f.ok).length} de ${feitas.length}`)
    return { build: build ? await montarFeito(build) : undefined, feitas }
  }))
  // Roteiro rumo ao alvo: as etapas da referência em ordem. A nota usa a habilidade principal da referência (o alvo);
  // a X da pessoa só quando a principal da referência não tem dano e a X tem.
  ipcMain.handle('ref:roteiro', (_e, skillName: unknown) => comRef(async (w) => {
    const prof = await w.request('ref_profile', {})
    const groups = Array.isArray(prof.skills.groups) ? prof.skills.groups : []
    let track: { group: number; active: number } | undefined
    const mg = groups.find((x) => x.index === prof.skills.mainGroup)
    const principal = mg?.actives.find((x) => x.index === (mg.mainActive ?? 1))
    if (mg && principal && (principal.CombinedDPS ?? 0) > 0) track = { group: mg.index, active: principal.index }
    for (const g of groups) for (const a of Array.isArray(g.actives) ? g.actives : []) if (!track && typeof skillName === 'string' && a.name === skillName && (a.CombinedDPS ?? 0) > 0) track = { group: g.index, active: a.index }
    if (!track && prof.skills.mainGroup) {
      const g = groups.find((x) => x.index === prof.skills.mainGroup)
      track = { group: prof.skills.mainGroup, active: g?.mainActive ?? 1 }
    }
    const skill = track ? groups.find((x) => x.index === track!.group)?.actives.find((x) => x.index === track!.active)?.name : undefined
    const st = settings.get()
    const t0 = Date.now()
    const r = await w.request('roteiro_ref', { tracks: track ? [track] : [], pesos: pesosDe(st.notaObjetivo, st.notaPesoDano) })
    log(`roteiro da referência: ${Array.isArray(r.etapas) ? r.etapas.length : 0} etapa(s), ${r.calculos} cálculos em ${Date.now() - t0} ms`)
    return { ...r, skill }
  }))
  // Peça 4: caixas que a referência liga (Configuração do autor) contra o que a build do app aplica: o que falta
  ipcMain.handle('ref:faltaConfig', async (_e, sel: unknown) => {
    if (!engine || !buildLoaded) return { ok: false, error: 'importe a build primeiro' }
    const r = await comRef(async (w) => { await w.request('ref_profile', selRef(sel)); return w.request('conditions_supported', { data: COND_TEXT }) })
    if (!r.ok) return r
    try {
      const minha = await engine.request('conditions_supported', { data: COND_TEXT, todas: true })
      const toPt = (l: string) => evaluator?.dict.toPt(l)
      return { ok: true, value: faltaConfig(listOf(r.value.caixas), listOf(minha.caixas), toPt, COND_ESTADOS) }
    } catch (err) { return { ok: false, error: (err as Error).message } }
  })
  // a build do app no mesmo formato (no motor principal, sem mudar nada)
  ipcMain.handle('ref:minha', async () => {
    if (!engine || !buildLoaded) return { ok: false, error: 'importe a build primeiro' }
    try { return { ok: true, value: await engine.request('ref_profile', {}) } } catch (err) { return { ok: false, error: (err as Error).message } }
  })
  // Fase 10: nós da ascensão atual para as skills X e Y, num motor separado (o Ctrl+C não espera).
  let ascBusy = false
  ipcMain.handle('asc:run', async (_e, trk: unknown) => {
    if (!builds || !buildLoaded || !builds.lastXml || !enginePaths) return { ok: false, error: 'importe a build primeiro' }
    if (ascBusy) return { ok: false, error: 'já está calculando' }
    ascBusy = true
    const worker = new EngineProcess(enginePaths)
    try {
      await worker.start()
      await worker.request('load_xml', { xml: builds.lastXml })
      const st = settings.get()
      if (st.resistPenalty !== null) await worker.request('set_config', { name: 'resistancePenalty', value: st.resistPenalty })
      await worker.request('set_focus', { key: st.notaFoco })
      await worker.request('set_defense', { modo: st.notaDefesa })
      if (st.enemyType !== null) await worker.request('set_config', { name: 'enemyIsBoss', value: st.enemyType })
      await condWorker(worker, st)
      const t0 = Date.now()
      const r = await worker.request('ascend_gains', { tracks: tracksOf(trk) })
      // efeitos dos nós em português (trade oficial); sem par = texto em inglês com "(en)"
      const toPt = (l: string) => evaluator?.dict.toPt(l) ?? `${l} (en)`
      for (const n of [...(Array.isArray(r.add) ? r.add : []), ...(Array.isArray(r.remove) ? r.remove : [])]) n.stats = (Array.isArray(n.stats) ? n.stats : []).map(toPt)
      log(`ascensão (${r.ascendancy ?? 'sem ascensão'}) em ${Date.now() - t0} ms`)
      return { ok: true, value: r }
    } catch (err) {
      return { ok: false, error: (err as Error).message }
    } finally {
      ascBusy = false
      worker.stop()
    }
  })
  ipcMain.handle('build:skills', async () => {
    if (!builds || !buildLoaded) return { ok: false, error: 'importe a build primeiro' }
    try { return { ok: true, value: await builds.skills() } } catch (err) { return { ok: false, error: (err as Error).message } }
  })
  ipcMain.handle('build:trackSkill', async (_e, name: unknown, on: unknown) => {
    if (typeof name !== 'string' || typeof on !== 'boolean') return settings.get().trackedSkills
    return trackSkill(name, on)
  })
  ipcMain.handle('build:setMainSkill', async (_e, group: unknown, active: unknown) => {
    if (!builds || !buildLoaded) return { ok: false, error: 'importe a build primeiro' }
    if (typeof group !== 'number' || typeof active !== 'number') return { ok: false, error: 'skill inválida' }
    try {
      return { ok: true, value: await changeMainSkill(group, active) }
    } catch (err) { return { ok: false, error: (err as Error).message } }
  })
  ipcMain.handle('build:setResistPenalty', async (_e, value: unknown) => {
    if (!builds || !buildLoaded) return { ok: false, error: 'importe a build primeiro' }
    const v = value === null ? null : Number(value)
    const saved = settings.set({ ...settings.get(), resistPenalty: v })
    try {
      const summary = await builds.setResistPenalty(saved.resistPenalty)
      // As resistências mudaram: recalcula os itens da sessão com a penalidade nova.
      await recalcRanked()
      return { ok: true, value: summary }
    } catch (err) { return { ok: false, error: (err as Error).message } }
  })
  ipcMain.handle('build:golpes', async () => {
    if (!engine || !buildLoaded) return { ok: false, error: 'importe a build primeiro' }
    try { return { ok: true, value: await engine.request('golpes', {}) } } catch (err) { return { ok: false, error: (err as Error).message } }
  })
  // fase 5: calibração com o jogo. A pessoa digita os números; aqui só saem os do PoB e as medidas guardadas no PC.
  const calibracoes = new Calibracoes(join(app.getPath('userData'), 'calibracoes.json'), () => ({ versaoApp: app.getVersion(), versaoPob: engineStatus.pobVersion }))
  ipcMain.handle('calibracao:medir', async (_e, group: unknown, active: unknown) => {
    if (!engine || !buildLoaded) return { ok: false, error: 'importe a build primeiro' }
    try {
      const t0 = Date.now()
      const r = await engine.request('calibracao', { ...(typeof group === 'number' ? { group } : {}), ...(typeof active === 'number' ? { active } : {}) })
      log(`calibração: ${Array.isArray(r.hipoteses) ? r.hipoteses.length : 0} suspeitas em ${Date.now() - t0} ms${r.parcial ? ' (parcial)' : ''}`)
      return { ok: true, value: r }
    } catch (err) { return { ok: false, error: (err as Error).message } }
  })
  const calGuardar = (fn: () => unknown) => { try { return { ok: true, value: fn() } } catch (err) { return { ok: false, error: (err as Error).message } } }
  ipcMain.handle('calibracao:lista', () => calGuardar(() => calibracoes.lista()))
  ipcMain.handle('calibracao:salvar', (_e, m: unknown) => calGuardar(() => calibracoes.salvar(m)))
  ipcMain.handle('calibracao:apagar', (_e, id: unknown) => calGuardar(() => calibracoes.apagar(id)))
  // simplificação 24/12: dano, área e propagação (só leitura, no motor da build, como os pacotes)
  ipcMain.handle('build:propagacao', async (_e, trk: unknown, opt: unknown) => {
    if (!engine || !buildLoaded) return { ok: false, error: 'importe a build primeiro' }
    const tracks = (Array.isArray(trk) ? trk : []).filter((t) => t && typeof t.group === 'number' && typeof t.active === 'number').map((t) => ({ group: t.group as number, active: t.active as number }))
    if (!tracks.length) return { ok: false, error: 'escolha a habilidade' }
    const o = (opt && typeof opt === 'object' ? opt : {}) as Record<string, unknown>
    const pesoDano = typeof o.pesoDano === 'number' && Number.isFinite(o.pesoDano) ? Math.min(1, Math.max(0, o.pesoDano)) : 0.6
    const slots = typeof o.slots === 'number' && o.slots >= 0 && o.slots <= 5 ? Math.floor(o.slots) : undefined
    try {
      const t0 = Date.now()
      const r = await engine.request('propagacao', { tracks, pesoDano, ...(slots !== undefined ? { slots } : {}), travados: o.travados === true, seconds: 25 })
      log(`dano/área/propagação em ${Date.now() - t0} ms (${r.cands.length} suportes)${r.parcial ? ' (parcial)' : ''}`)
      return { ok: true, value: r }
    } catch (err) { return { ok: false, error: (err as Error).message } }
  })
  // 0.1.91 (P3, desenho do Leandro 24/12): pacotes do grafo de condições, só leitura; aplicar é um clique na tela
  ipcMain.handle('build:pacotesGrafo', async (_e, trk: unknown, minDano: unknown, minDefesa: unknown) => {
    if (!engine || !buildLoaded) return { ok: false, error: 'importe a build primeiro' }
    const tracks = (Array.isArray(trk) ? trk : []).filter((t) => t && typeof t.group === 'number' && typeof t.active === 'number').map((t) => ({ group: t.group as number, active: t.active as number }))
    const num = (v: unknown) => (typeof v === 'number' && isFinite(v) ? v : undefined)
    try {
      const r = await engine.request('pacotes_grafo', { tracks, condData: COND_TEXT, minDano: num(minDano), minDefesa: num(minDefesa) })
      // 0.1.109: cartão "quem extrai o empalamento" (a build empala e nada extrai), mesma régua e mesmo clique
      try {
        const imp = await engine.request('pacotes_empalamento', { tracks, minDano: num(minDano), minDefesa: num(minDefesa) })
        juntarPacotesGrafo(r, imp)
      } catch (err) { log(`pacotes_empalamento: ${(err as Error).message}`) }
      // 0.1.111: cartão "segunda skill que soma" (Build inteira): lacaio, totem ou skill persistente que a build não tem
      try {
        const soma = await engine.request('pacotes_soma', { tracks, minDano: num(minDano), minDefesa: num(minDefesa) })
        juntarPacotesGrafo(r, soma)
      } catch (err) { log(`pacotes_soma: ${(err as Error).message}`) }
      return { ok: true, value: r }
    } catch (err) { return { ok: false, error: (err as Error).message } }
  })
  ipcMain.handle('build:pacotes', async (_e, trk: unknown) => {
    if (!engine || !buildLoaded) return { ok: false, error: 'importe a build primeiro' }
    const tracks = (Array.isArray(trk) ? trk : []).filter((t) => t && typeof t.group === 'number' && typeof t.active === 'number').map((t) => ({ group: t.group as number, active: t.active as number }))
    if (!tracks.length) return { ok: false, error: 'escolha a skill X' }
    try { return { ok: true, value: await engine.request('pacotes', { tracks }) } } catch (err) { return { ok: false, error: (err as Error).message } }
  })
  // varredura por mecânica (Leandro 18/12): só leitura, no motor da build (como os pacotes)
  ipcMain.handle('build:varredura', async (_e, trk: unknown, level: unknown) => {
    if (!engine || !buildLoaded) return { ok: false, error: 'importe a build primeiro' }
    const tracks = (Array.isArray(trk) ? trk : []).filter((t) => t && typeof t.group === 'number' && typeof t.active === 'number').map((t) => ({ group: t.group as number, active: t.active as number }))
    if (!tracks.length) return { ok: false, error: 'escolha a skill X' }
    const lv = typeof level === 'number' && Number.isFinite(level) ? Math.min(100, Math.max(1, Math.floor(level))) : undefined
    const st = settings.get()
    try { return { ok: true, value: await engine.request('varredura', { tracks, ...(lv ? { level: lv } : {}), pesos: pesosDe(st.notaObjetivo, st.notaPesoDano) }) } } catch (err) { return { ok: false, error: (err as Error).message } }
  })
  ipcMain.handle('build:uniqueNames', async () => {
    if (!engine || !buildLoaded) return { ok: false, error: 'importe a build primeiro' }
    try { const r = await engine.request('unique_names', {}); return { ok: true, value: Array.isArray(r.uniques) ? r.uniques.map((u) => u.name) : [] } } catch (err) { return { ok: false, error: (err as Error).message } }
  })
  ipcMain.handle('build:setEnemyType', async (_e, value: unknown) => {
    if (!builds || !buildLoaded) return { ok: false, error: 'importe a build primeiro' }
    if (value !== null && !ENEMY_TYPES.includes(value as EnemyType)) return { ok: false, error: 'alvo inválido' }
    const saved = settings.set({ ...settings.get(), enemyType: value as EnemyType | null })
    try {
      const summary = await builds.setEnemyType(saved.enemyType)
      overlay.setAlvo(alvoNome(summary.alvo?.tipo))
      // o alvo muda dano e defesa: recalcula os itens da sessão e o selo com o alvo novo
      await recalcRanked()
      return { ok: true, value: summary }
    } catch (err) { return { ok: false, error: (err as Error).message } }
  })
  // Modo de ajuste: o overlay manda a posição/tamanho novos da janela de análise; o app guarda.
  overlay.onRectChanged = (rect) => {
    const saved = settings.set({ ...settings.get(), panelRect: sanitizeRect(rect) })
    overlay.setPanelRect(saved.panelRect)
  }
  ipcMain.handle('overlay:toggleEdit', () => overlay.toggleEdit())
  ipcMain.handle('overlay:clear', () => overlay.clearSession())
  overlay.onCleared = () => { lastSeal = undefined; log('janela de análise limpa') }
  overlay.onSkillTracked = (name, on) => {
    trackSkill(name, on).catch((err: Error) => { overlay.setBusy(undefined); log(`ERRO acompanhar skill: ${err.message}`) })
  }
  overlay.onSkillChosen = (group, active) => {
    changeMainSkill(group, active).catch((err: Error) => { overlay.setBusy(undefined); log(`ERRO trocar skill pelo overlay: ${err.message}`) })
  }
  ipcMain.handle('build:nodeGains', async (_e, maxDist: unknown) => {
    if (!engine || !buildLoaded) return { ok: false, error: 'importe a build primeiro' }
    const d = Math.min(3, Math.max(1, Math.round(Number(maxDist) || 1)))
    try {
      const ng = await engine.request('node_gains', { maxDist: d })
      let rows = nodeGainRows(ng)
      // linhas condicionais de cada nó contra a build: nó parado não é sugerido
      try {
        const k = await engine.request('conditions_keys', { data: COND_TEXT, nodes: rows.map((r) => r.id) })
        const toPt = (l: string) => evaluator?.dict.toPt(l)
        const byId = new Map((Array.isArray(k.nodes) ? k.nodes : []).map((n) => [n.id, conditionView({ linhas: n.linhas, caixasSemFonte: [] }, [], false, toPt, COND_ESTADOS).rows]))
        rows = withConditions(rows, byId)
      } catch (err) { log(`condições dos nós: ${(err as Error).message}`) }
      // stats dos nós em português pela lista oficial do trade; sem par único fica em inglês marcado
      const pt = (l: string) => evaluator?.dict.toPt(l) ?? `${l} (en)`
      return { ok: true, value: rows.map((r) => ({ ...r, stats: r.stats.map(pt) })) }
    } catch (err) { return { ok: false, error: (err as Error).message } }
  })
  ipcMain.handle('build:explain', async (_e, stat: unknown, item: unknown) => {
    if (!engine || !buildLoaded) return { ok: false, error: 'importe a build primeiro' }
    if (typeof stat !== 'string' || !(stat in EXPLAIN_LABEL)) return { ok: false, error: 'número sem explicação' }
    const it = item && typeof item === 'object' ? (item as { raw?: unknown; slot?: unknown }) : undefined
    const params = it && typeof it.raw === 'string' && typeof it.slot === 'string' ? { stat: stat as ExplainStat, raw: it.raw, slot: it.slot } : { stat: stat as ExplainStat }
    try {
      return { ok: true, value: explainView(await engine.request('explain', params)) }
    } catch (err) { return { ok: false, error: (err as Error).message } }
  })
  ipcMain.handle('build:conditions', async () => {
    if (!engine || !buildLoaded) return { ok: false, error: 'importe a build primeiro' }
    try {
      return { ok: true, value: await conditionsNow() }
    } catch (err) { return { ok: false, error: (err as Error).message } }
  })
  // 0.1.80 (Leandro 17/12): padrão = o mínimo do PoB; a chave liga os estágios no máximo, como o painel do jogo
  ipcMain.handle('build:setComoNoJogo', async (_e, on: unknown): Promise<Result<BuildSummary>> => {
    settings.set({ ...settings.get(), comoNoJogo: on === true })
    EngineProcess.comoNoJogo = on === true
    paralelo.reiniciarCmp()
    compra.fechar()
    paralelo.mudou()
    if (!engine || !buildLoaded) return { ok: false, error: 'importe a build primeiro' }
    try {
      const r = await engine.request('set_como_jogo', { on: on === true })
      log(`como no painel do jogo: ${on === true ? 'ligado' : 'desligado'}`)
      await recalcRanked()
      const summary = r.summary ?? (await engine.request('summary', {}))
      mainWindow?.webContents.send('build:summary', summary)
      return { ok: true, value: summary }
    } catch (err) { return { ok: false, error: (err as Error).message } }
  })
  // 0.1.85 (Leandro 18/12): dano no alvo = soma das partes da skill que acertam o mesmo alvo (padrão ligado)
  ipcMain.handle('build:setDanoNoAlvo', async (_e, on: unknown): Promise<Result<BuildSummary>> => {
    settings.set({ ...settings.get(), danoNoAlvo: on === true })
    EngineProcess.danoNoAlvo = on === true
    paralelo.reiniciarCmp()
    compra.fechar()
    paralelo.mudou()
    if (!engine || !buildLoaded) return { ok: false, error: 'importe a build primeiro' }
    try {
      const r = await engine.request('set_dano_alvo', { on: on === true })
      log(`dano no alvo: ${on === true ? 'ligado' : 'desligado'}`)
      await recalcRanked()
      const summary = r.summary ?? (await engine.request('summary', {}))
      mainWindow?.webContents.send('build:summary', summary)
      return { ok: true, value: summary }
    } catch (err) { return { ok: false, error: (err as Error).message } }
  })
  // 0.1.91 (P1, Leandro 19/12): Potencial = ranking com as caixas de estado ligadas (o teto), piso ao lado
  ipcMain.handle('build:setPotencial', async (_e, on: unknown): Promise<Result<BuildSummary>> => {
    settings.set({ ...settings.get(), potencial: on === true })
    EngineProcess.potencial = on === true
    paralelo.reiniciarCmp()
    compra.fechar()
    paralelo.mudou()
    if (!engine || !buildLoaded) return { ok: false, error: 'importe a build primeiro' }
    try {
      const r = await engine.request('set_potencial', { on: on === true })
      log(`potencial: ${on === true ? 'ligado' : 'desligado'}`)
      await recalcRanked()
      const summary = r.summary ?? (await engine.request('summary', {}))
      mainWindow?.webContents.send('build:summary', summary)
      return { ok: true, value: summary }
    } catch (err) { return { ok: false, error: (err as Error).message } }
  })
  // 0.1.91 (P2): Build inteira = soma das skills de dano que não dividem o tempo com a principal
  ipcMain.handle('build:setBuildInteira', async (_e, on: unknown): Promise<Result<BuildSummary>> => {
    settings.set({ ...settings.get(), buildInteira: on === true })
    EngineProcess.buildInteira = on === true
    paralelo.reiniciarCmp()
    compra.fechar()
    paralelo.mudou()
    if (!engine || !buildLoaded) return { ok: false, error: 'importe a build primeiro' }
    try {
      const r = await engine.request('set_build_inteira', { on: on === true })
      log(`build inteira: ${on === true ? 'ligado' : 'desligado'}`)
      await recalcRanked()
      const summary = r.summary ?? (await engine.request('summary', {}))
      mainWindow?.webContents.send('build:summary', summary)
      return { ok: true, value: summary }
    } catch (err) { return { ok: false, error: (err as Error).message } }
  })
  // 0.1.91 (P7): inimigo andando (fora do padrão)
  ipcMain.handle('build:setInimigoAndando', async (_e, on: unknown): Promise<Result<BuildSummary>> => {
    settings.set({ ...settings.get(), inimigoAndando: on === true })
    EngineProcess.inimigoAndando = on === true
    paralelo.reiniciarCmp()
    compra.fechar()
    paralelo.mudou()
    if (!engine || !buildLoaded) return { ok: false, error: 'importe a build primeiro' }
    try {
      const r = await engine.request('set_inimigo_andando', { on: on === true })
      log(`inimigo andando: ${on === true ? 'ligado' : 'desligado'}`)
      await recalcRanked()
      const summary = r.summary ?? (await engine.request('summary', {}))
      mainWindow?.webContents.send('build:summary', summary)
      return { ok: true, value: summary }
    } catch (err) { return { ok: false, error: (err as Error).message } }
  })
  // 0.1.91 (P4 regra 3): lançamentos por rajada (0 = máximo da gema)
  ipcMain.handle('build:setRajada', async (_e, nv: unknown): Promise<Result<BuildSummary>> => {
    const n = typeof nv === 'number' && nv >= 1 ? Math.floor(nv) : 0
    settings.set({ ...settings.get(), rajada: n })
    EngineProcess.rajada = n
    paralelo.reiniciarCmp()
    compra.fechar()
    paralelo.mudou()
    if (!engine || !buildLoaded) return { ok: false, error: 'importe a build primeiro' }
    try {
      const r = await engine.request('set_rajada', { n: n || null })
      log(`rajada: ${n || 'máximo'}`)
      await recalcRanked()
      const summary = r.summary ?? (await engine.request('summary', {}))
      mainWindow?.webContents.send('build:summary', summary)
      return { ok: true, value: summary }
    } catch (err) { return { ok: false, error: (err as Error).message } }
  })
  ipcMain.handle('build:potencialInfo', async (): Promise<Result<PotencialInfo>> => {
    if (!engine || !buildLoaded) return { ok: false, error: 'importe a build primeiro' }
    try { return { ok: true, value: await engine.request('potencial_info', { data: COND_TEXT }) } } catch (err) { return { ok: false, error: (err as Error).message } }
  })
  ipcMain.handle('build:setConditionsHonest', async (_e, on: unknown) => {
    if (!engine || !buildLoaded) return { ok: false, error: 'importe a build primeiro' }
    settings.set({ ...settings.get(), conditionsHonest: on === true })
    try {
      let summary: BuildSummary
      if (on === true) summary = (await applyConditions(false)) ?? (await engine.request('summary', {}))
      else {
        // volta cada caixa desligada ao que veio na build (ligada)
        summary = await engine.request('summary', {})
        for (const c of condOff) summary = await engine.request('set_config', { name: c.var, value: true })
        condOff = []
        log('Configuração honesta desfeita: caixas da build voltaram')
      }
      await recalcRanked()
      mainWindow?.webContents.send('build:summary', summary)
      return { ok: true, value: { view: await conditionsNow(), summary } }
    } catch (err) { return { ok: false, error: (err as Error).message } }
  })
  ipcMain.handle('build:setConditionsAuto', async (_e, on: unknown) => {
    if (!engine || !buildLoaded) return { ok: false, error: 'importe a build primeiro' }
    settings.set({ ...settings.get(), conditionsAuto: on === true })
    try {
      let summary: BuildSummary
      if (on === true) {
        summary = (await applyConditions(false)) ?? (await engine.request('summary', {}))
      } else {
        // volta cada caixa ao que veio na build
        summary = await engine.request('summary', {})
        for (const c of condOn) summary = await engine.request('set_config', { name: c.var, value: null })
        condOn = []
        log('condições: caixas ligadas pelo app desfeitas')
      }
      await recalcRanked()
      mainWindow?.webContents.send('build:summary', summary)
      return { ok: true, value: { view: await conditionsNow(), summary } }
    } catch (err) { return { ok: false, error: (err as Error).message } }
  })
  // ---- Fase 12a: montagem manual. Cada mudança vale para o app inteiro (selo, rankings), até a próxima importação.
  const montarFeito = async (r: ImportResult, nova = false): Promise<ImportResult> => {
    buildLoaded = true
    // build nova: a Configuração do PoB volta ao padrão, então o alvo e a penalidade escolhidos no app são aplicados de novo
    if (nova) r = await applyAppConfig(r)
    // peça 4: a build mudou, então quem aplica cada estado pode ter mudado; a Configuração é derivada de novo
    const cs = await applyConditions(!!nova)
    if (cs) r = { ...r, summary: cs }
    await refreshOverlaySkills()
    await recalcRanked()
    return r
  }
  const tenta = async <T>(fn: () => Promise<T>): Promise<Result<T>> => {
    if (!builds || !engine) return { ok: false, error: engineStatus.message ?? 'motor não está pronto' }
    try { return { ok: true, value: await fn() } } catch (err) { return { ok: false, error: (err as Error).message } }
  }
  ipcMain.handle('montar:classes', () => tenta(async () => {
    const r = await engine!.request('classes', {})
    const classes = (Array.isArray(r.classes) ? r.classes : []).map((c) => ({
      ...c, ascendancies: Array.isArray(c.ascendancies) ? c.ascendancies : [],
      // nome em pt só com fonte oficial: o stat do trade "Pode atribuir habilidades passivas do ponto inicial de X"
      pt: gameTermsEn() ? c.name : classPtFrom(evaluator?.dict.toPt(`Can Allocate Passive Skills from the ${c.name}'s starting point`))
    }))
    return { ...r, classes }
  }))
  ipcMain.handle('montar:nova', (_e, classId: unknown, asc: unknown, level: unknown) => tenta(async () => {
    if (typeof classId !== 'number' || typeof asc !== 'number' || typeof level !== 'number') throw new Error('escolha classe, ascensão e nível')
    const r = await builds!.montarNova(classId, asc, level, 'do zero')
    log(`build montada do zero (classe ${classId}, ascensão ${asc}, nível ${level})`)
    return montarFeito(r, true)
  }))
  ipcMain.handle('montar:nivel', (_e, level: unknown) => tenta(async () => {
    if (typeof level !== 'number') throw new Error('nível inválido')
    return montarFeito(await builds!.montar('set_level', { level }))
  }))
  ipcMain.handle('montar:converterArvore', () => tenta(async () => {
    const r = await builds!.montar('tree_convert', {})
    const c = r.summary.conversao
    log(`árvore convertida de ${c?.de} para ${c?.para}: ${Array.isArray(c?.perdidos) ? c.perdidos.length : 0} nó(s) saíram`)
    const f = await montarFeito(r)
    // o resumo pode vir refeito (Configuração derivada): a lista do que saiu vem da conversão
    return { ...f, summary: { ...f.summary, conversao: c } }
  }))
  ipcMain.handle('montar:gemas', () => tenta(() => engine!.request('gem_groups', {})))
  ipcMain.handle('montar:grupo', (_e, group: unknown, gems: unknown) => tenta(async () => {
    const list = (Array.isArray(gems) ? gems : []).filter((g) => g && typeof g.id === 'string').map((g) => ({ id: g.id as string, level: Number(g.level) || 1, quality: Number(g.quality) || 0 }))
    if (!list.length) throw new Error('o grupo precisa de pelo menos uma gema')
    return montarFeito(await builds!.montar('gem_group_set', { ...(typeof group === 'number' ? { group } : {}), gems: list }))
  }))
  ipcMain.handle('montar:tirarGrupo', (_e, group: unknown) => tenta(async () => {
    if (typeof group !== 'number') throw new Error('grupo inválido')
    return montarFeito(await builds!.montar('gem_group_remove', { group }))
  }))
  // 0.1.91 (P3): pacote com único: o texto do PoB do único (dos dados do PoB) vai direto para a parte
  ipcMain.handle('montar:equiparRaw', (_e, raw: unknown, slot: unknown) => tenta(async () => {
    if (typeof raw !== 'string' || !raw.trim() || typeof slot !== 'string') throw new Error('item ou parte inválidos')
    return montarFeito(await builds!.montar('equip', { raw, slot }))
  }))
  ipcMain.handle('montar:equipar', (_e, text: unknown, slot: unknown) => tenta(async () => {
    if (typeof text !== 'string' || !text.trim() || typeof slot !== 'string') throw new Error('cole o texto do item e escolha a parte do equipamento')
    if (!evaluator) throw new Error('motor não está pronto')
    // o mesmo leitor do Ctrl+C (pt-BR ou inglês) que o selo usa; nada de tecla: o texto foi colado na tela
    const out = await evaluator.evaluateText(text.trim(), { outrosDepois: true }) // só o texto do PoB interessa aqui
    if (!out.ok || !out.pobRaw) throw new Error(out.error ?? 'não consegui ler o item')
    return montarFeito(await builds!.montar('equip', { raw: out.pobRaw, slot }))
  }))
  // correção 11: build nova sem arma: põe a base comum mais forte do tipo que a skill pede, que o nível libera
  ipcMain.handle('montar:armaBase', (_e, types: unknown, level: unknown) => tenta(async () => {
    const tipos = (Array.isArray(types) ? types : []).filter((x): x is string => typeof x === 'string')
    for (const type of tipos) {
      const { name } = await engine!.request('base_arma', { type, level: typeof level === 'number' ? level : 1 })
      if (name) return { name, build: await montarFeito(await builds!.montar('equip', { raw: `Rarity: Normal\n${name}\n`, slot: 'Weapon 1' })) }
    }
    throw new Error('não achei arma base do tipo que a skill pede para este nível')
  }))
  ipcMain.handle('montar:tirarItem', (_e, slot: unknown) => tenta(async () => {
    if (typeof slot !== 'string') throw new Error('parte do equipamento inválida')
    return montarFeito(await builds!.montar('unequip', { slot }))
  }))
  ipcMain.handle('montar:itens', () => tenta(() => engine!.request('equipped', {})))
  ipcMain.handle('montar:exportar', () => tenta(async () => {
    const code = encodePobCode((await engine!.request('export_xml', {})).xml)
    clipboard.writeText(code)
    return code
  }))
  ipcMain.handle('montar:voltar', () => tenta(async () => {
    const r = await builds!.voltar()
    log('voltou à build importada')
    return montarFeito(await afterImport(r))
  }))
  ipcMain.handle('gems:catalog', () => tenta(() => engine!.request('gem_catalog', {})))
  // ---- Fase 12b: árvore passiva. Nomes em pt só dos notáveis (lista oficial do trade); efeitos pelo dicionário do trade, sem par = "(en)".
  const ptStat = (l: string) => evaluator?.dict.toPt(l) ?? `${l} (en)`
  ipcMain.handle('montar:arvore', () => tenta(async () => {
    const st = await engine!.request('tree_state', {})
    const nodes = (Array.isArray(st.nodes) ? st.nodes : []).map((n) => {
      const stats = Array.isArray(n.stats) ? n.stats : []
      return { ...n, stats, namePt: nodePt(n.id, n.name), statsPt: stats.map(ptStat) }
    })
    const attributes = (Array.isArray(st.attributes) ? st.attributes : []).map((a) => ({ ...a, stats: (Array.isArray(a.stats) ? a.stats : []).map(ptStat) }))
    return { ...st, nodes, attributes }
  }))
  ipcMain.handle('montar:arvoreGanhos', (_e, ids: unknown, trk: unknown) => tenta(async () => {
    const list = (Array.isArray(ids) ? ids : []).filter((i): i is number => typeof i === 'number').slice(0, 60)
    const g = await engine!.request('tree_gains', { ids: list, tracks: tracksOf(trk) })
    return { ...g, nodes: (Array.isArray(g.nodes) ? g.nodes : []).map((n) => ({ ...n, path: (Array.isArray(n.path) ? n.path : []), dependents: Array.isArray(n.dependents) ? n.dependents : [], dps: Array.isArray(n.dps) ? n.dps : [] })) }
  }))
  ipcMain.handle('montar:pegar', (_e, id: unknown, attr: unknown) => tenta(async () => {
    if (typeof id !== 'number') throw new Error('nó inválido')
    return montarFeito(await builds!.montar('tree_alloc', { id, ...(typeof attr === 'number' ? { attr } : {}) }))
  }))
  ipcMain.handle('montar:tirarNo', (_e, id: unknown) => tenta(async () => {
    if (typeof id !== 'number') throw new Error('nó inválido')
    return montarFeito(await builds!.montar('tree_dealloc', { id }))
  }))
  // aplica os passos da árvore automática, um por vez, na build do app (mesmos caminhos do PoB)
  ipcMain.handle('montar:ascensoes', () => tenta(async () => {
    const r = await engine!.request('asc_list', {})
    return { current: r.current, ascendancies: Array.isArray(r.ascendancies) ? r.ascendancies : [] }
  }))
  ipcMain.handle('montar:aplicarPassos', (_e, passos: unknown, asc: unknown) => tenta(async () => {
    const list = (Array.isArray(passos) ? passos : []).filter((p) => p && typeof p.id === 'number')
      .map((p) => ({ id: p.id as number, attr: typeof p.attr === 'number' ? (p.attr as number) : undefined, remove: typeof p.remove === 'number' ? (p.remove as number) : undefined, trocaAttr: p.trocaAttr === true }))
    if (!list.length && typeof asc !== 'number') throw new Error('nenhum passo para aplicar')
    let r: ImportResult | undefined
    // 15g: ascensão escolhida do zero (tira os nós de ascensão de hoje) antes dos passos
    if (typeof asc === 'number') r = await builds!.montar('asc_set', { ascendClassId: asc })
    // troca = tirar (com o que sai junto) e depois pegar, na mesma ordem em que o motor separado fez
    for (const p of list) {
      // requisito de atributo: troca a escolha de um nó de atributo que já está pego (não gasta ponto)
      if (p.trocaAttr && p.attr) { r = await builds!.montar('tree_attr', { id: p.id, attr: p.attr }); continue }
      if (p.remove !== undefined) await builds!.montar('tree_dealloc', { id: p.remove })
      r = await builds!.montar('tree_alloc', { id: p.id, ...(p.attr ? { attr: p.attr } : {}) })
    }
    log(`árvore automática aplicada: ${list.length} passo(s)`)
    return montarFeito(r!)
  }))
  ipcMain.handle('arvoreSolver:aplicar', (_e, nodes: unknown) => tenta(async () => {
    const list = (Array.isArray(nodes) ? nodes : []).filter((x) => x && typeof x.id === 'number').map((x) => ({ id: x.id as number, ...(typeof x.attr === 'number' ? { attr: x.attr as number } : {}) }))
    if (!list.length) throw new Error('árvore vazia')
    const r = await builds!.montar('tree_set', { nodes: list })
    log(`árvore do solver aplicada: ${list.length} nó(s)`)
    return montarFeito(r)
  }))
  ipcMain.handle('autoItens:aplicar', (_e, p: unknown) => tenta(async () => {
    const o = (p && typeof p === 'object' ? p : {}) as Record<string, unknown>
    let r: ImportResult | undefined
    const sups = (Array.isArray(o.supports) ? o.supports : []).filter((x) => x && typeof x.id === 'string').map((x) => ({ id: x.id as string, ...(typeof x.level === 'number' ? { level: x.level as number } : {}) }))
    if (typeof o.group === 'number') r = await builds!.montar('support_set', { group: o.group, supports: sups })
    // 15h: skills de apoio (desliga os grupos `off` e põe os novos no fim; os números dos grupos não mudam)
    const bo = (o.buffs && typeof o.buffs === 'object' ? o.buffs : {}) as Record<string, unknown>
    const off = (Array.isArray(bo.off) ? bo.off : []).filter((x): x is number => typeof x === 'number')
    const lvOf = (x: Record<string, unknown>) => (typeof x.level === 'number' ? { level: x.level } : {})
    const add = (Array.isArray(bo.add) ? bo.add : []).filter((x) => x && typeof x.id === 'string').map((x) => ({
      id: x.id as string, ...lvOf(x),
      supports: (Array.isArray(x.supports) ? x.supports : []).filter((y: { id?: unknown }) => y && typeof y.id === 'string').map((y: Record<string, unknown>) => ({ id: y.id as string, ...lvOf(y) }))
    }))
    if (off.length || add.length) r = await builds!.montar('buff_set', { off, add })
    const molds = (Array.isArray(o.molds) ? o.molds : []).filter((x) => x && typeof x.slot === 'string' && Array.isArray(x.mods)).map((x) => ({
      slot: x.slot as string,
      mods: (x.mods as unknown[]).filter((y): y is { list: 'prefixes' | 'suffixes'; modId: string; range?: number } => !!y && typeof (y as { modId?: unknown }).modId === 'string' && ['prefixes', 'suffixes'].includes((y as { list?: string }).list ?? ''))
        .map((y) => ({ list: y.list, modId: y.modId, ...(typeof y.range === 'number' ? { range: y.range } : {}) }))
    }))
    // 15f: únicos antes dos moldes (a parte com único não é moldada)
    const unis = (Array.isArray(o.uniques) ? o.uniques : []).filter((x) => x && typeof x.slot === 'string' && typeof x.raw === 'string') as { slot: string; raw: string }[]
    for (const u of unis) r = await builds!.montar('equip', { slot: u.slot, raw: u.raw })
    if (molds.length) r = await builds!.montar('item_mold_apply', { molds })
    if (!r) throw new Error('nada para aplicar')
    log(`suportes e itens automáticos aplicados: ${sups.length} suporte(s), ${add.length} skill(s) de apoio, ${unis.length} único(s), ${molds.length} molde(s)`)
    return montarFeito(r)
  }))
  ipcMain.handle('montar:atributo', (_e, id: unknown, attr: unknown) => tenta(async () => {
    if (typeof id !== 'number' || typeof attr !== 'number') throw new Error('nó ou atributo inválido')
    return montarFeito(await builds!.montar('tree_attr', { id, attr }))
  }))
  // ---- Fase 8: histórico de builds
  const hist = async <T>(fn: () => T | Promise<T>): Promise<Result<T>> => {
    try { return { ok: true, value: await fn() } } catch (err) { return { ok: false, error: (err as Error).message } }
  }
  const idFoto = (v: unknown): number => { if (typeof v !== 'number') throw new Error('foto inválida'); return v }
  ipcMain.handle('historico:lista', () => hist(() => historico.lista()))
  ipcMain.handle('historico:comparar', (_e, a: unknown, b: unknown) => hist(() => historico.comparar(idFoto(a), idFoto(b))))
  ipcMain.handle('historico:guardar', (_e, tipo: unknown, de: unknown, personagem: unknown) => hist(() => historico.guardar({
    tipo: tipo === 'alvo' ? 'alvo' : 'manual', de: de === 'referencia' ? 'referencia' : 'agora', personagem: typeof personagem === 'string' ? personagem : undefined
  })))
  ipcMain.handle('historico:anotar', (_e, id: unknown, nota: unknown) => hist(() => historico.anotar(idFoto(id), typeof nota === 'string' ? nota : '')))
  ipcMain.handle('historico:apagar', (_e, id: unknown) => hist(() => historico.apagar(idFoto(id))))
  ipcMain.handle('historico:copiar', (_e, id: unknown) => hist(() => clipboard.writeText(historico.codigo(idFoto(id)))))
  ipcMain.handle('historico:medir', (_e, chave: unknown) => hist(() => historico.medirDeNovo(String(chave))))
  ipcMain.handle('historico:voltarMedidas', (_e, chave: unknown) => hist(() => historico.voltarMedidas(String(chave))))
  // ---- Fase 14: alerta de patch
  ipcMain.handle('patch:ver', () => hist(() => patch.ver()))
  ipcMain.handle('patch:visto', () => hist(() => patch.marcarVisto()))
  ipcMain.handle('patch:motor', () => hist(() => historico.impactoMotor()))
  ipcMain.handle('build:importPobCode', async (_e, code: unknown): Promise<Result<ImportResult>> => {
    if (!builds) return { ok: false, error: engineStatus.message ?? 'motor não está pronto' }
    if (typeof code !== 'string') return { ok: false, error: 'código inválido' }
    try {
      const r = await builds.importPobCode(code)
      log('build importada (código do PoB)')
      const novo = await afterImport(r)
      await historico.importou(novo)
      return { ok: true, value: novo }
    } catch (err) {
      return { ok: false, error: (err as Error).message }
    }
  })
  ipcMain.handle('build:choosePobFile', async (): Promise<Result<ImportResult> | undefined> => {
    const docs = app.getPath('documents')
    const guess = join(docs, 'Path of Building (PoE2)', 'Builds')
    const pick = await dialog.showOpenDialog(mainWindow!, {
      title: 'Arquivo da build salvo pelo Path of Building (PoE2)',
      defaultPath: existsSync(guess) ? guess : docs,
      filters: [{ name: 'Build do Path of Building', extensions: ['xml'] }],
      properties: ['openFile']
    })
    const file = pick.filePaths[0]
    if (pick.canceled || !file) return undefined
    try { return { ok: true, value: await abrirPobFile(file) } } catch (err) { return { ok: false, error: (err as Error).message } }
  })
  ipcMain.handle('build:reabrir', async (): Promise<Result<ImportResult | undefined>> => {
    reabrindo ??= reabrirBuild().finally(() => { reabrindo = undefined })
    try { return { ok: true, value: await reabrindo } } catch (err) {
      log(`ERRO reabrir a última build: ${(err as Error).message}`)
      return { ok: false, error: `não deu para reabrir a última build: ${(err as Error).message}` }
    } finally { retomarGuia() }
  })
  ipcMain.handle('build:refreshPobFile', () => refreshPobFile())
  // U3 (assistente da primeira vez): os arquivos de build mais novos da pasta padrão do PoB (PoE2), para escolher sem procurar
  const pastaPob = () => join(app.getPath('documents'), 'Path of Building (PoE2)', 'Builds')
  ipcMain.handle('build:pobRecentes', () => {
    const pasta = pastaPob()
    if (!existsSync(pasta)) return { pasta, existe: false, arquivos: [] }
    const arquivos: { nome: string; caminho: string; quando: string }[] = []
    const andar = (dir: string, fundo: number) => {
      for (const n of readdirSync(dir, { withFileTypes: true })) {
        const c = join(dir, n.name)
        if (n.isDirectory() && fundo < 2) andar(c, fundo + 1)
        else if (n.isFile() && n.name.toLowerCase().endsWith('.xml')) arquivos.push({ nome: c.slice(pasta.length + 1), caminho: c, quando: statSync(c).mtime.toISOString() })
      }
    }
    try { andar(pasta, 0) } catch { /* pasta sem permissão: lista vazia */ }
    arquivos.sort((a, b) => b.quando.localeCompare(a.quando))
    return { pasta, existe: true, arquivos: arquivos.slice(0, 5) }
  })
  ipcMain.handle('build:usarPobRecente', async (_e, caminho: unknown): Promise<Result<ImportResult>> => {
    const pasta = pastaPob()
    if (typeof caminho !== 'string' || !resolve(caminho).startsWith(pasta + sep) || !caminho.toLowerCase().endsWith('.xml')) return { ok: false, error: 'arquivo fora da pasta do PoB' }
    try { return { ok: true, value: await abrirPobFile(caminho) } } catch (err) { return { ok: false, error: (err as Error).message } }
  })
  ipcMain.handle('app:abrirPaginaPob', () => shell.openExternal('https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/releases'))
  Menu.setApplicationMenu(menuPt())
  mainWindow = createMainWindow()
  // A janela do overlay continua existindo depois que a principal fecha; sem isto o app ficava rodando escondido.
  mainWindow.on('closed', () => { log('janela principal fechada: encerrando o app'); app.quit() })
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
  log('app encerrando')
  // se algo prender o fechamento (ex.: escuta do teclado), encerra de vez em 3 s em vez de ficar escondido
  setTimeout(() => { log('fechamento demorou: encerrando à força'); app.exit(0) }, 3000).unref()
  // saiu direito: sem sinal de vida, a próxima cópia não procura sobras
  if (firstInstance) try { unlinkSync(aliveFile) } catch { /* já não existe */ }
  paralelo.fechar()
  compra.fechar()
  historico.fechar()
  void engine?.stop()
})

/** Menu da janela em português (o padrão do Electron vem em inglês: File, Edit, View, Window). */
function menuPt(): Menu {
  return Menu.buildFromTemplate([
    { label: 'Arquivo', submenu: [{ label: 'Abrir pasta do registro (log)', click: () => void shell.openPath(join(app.getPath('userData'), 'logs')) }, { type: 'separator' }, { role: 'quit', label: 'Sair' }] },
    { label: 'Editar', submenu: [
      { role: 'undo', label: 'Desfazer' }, { role: 'redo', label: 'Refazer' }, { type: 'separator' },
      { role: 'cut', label: 'Recortar' }, { role: 'copy', label: 'Copiar' }, { role: 'paste', label: 'Colar' }, { role: 'selectAll', label: 'Selecionar tudo' }
    ] },
    { label: 'Exibir', submenu: [
      { role: 'reload', label: 'Recarregar a tela' }, { type: 'separator' },
      { role: 'resetZoom', label: 'Tamanho normal' }, { role: 'zoomIn', label: 'Aumentar' }, { role: 'zoomOut', label: 'Diminuir' }, { type: 'separator' },
      { role: 'togglefullscreen', label: 'Tela cheia' }, { role: 'toggleDevTools', label: 'Ferramentas de diagnóstico' }
    ] },
    { label: 'Janela', submenu: [{ role: 'minimize', label: 'Minimizar' }, { role: 'close', label: 'Fechar' }] }
  ])
}
