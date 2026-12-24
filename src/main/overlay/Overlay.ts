import { BrowserWindow, ipcMain, screen } from 'electron'
import { join } from 'node:path'
import type { OverlaySkill, PanelError, PanelPayload, PanelRect, RankMarker, SealPayload } from '@shared/ipc'
import type { SlotEvaluation } from '@shared/evaluate'
import type { BauPayload } from '@shared/bau'
import { rankBySlot, type RankInput } from '@shared/ranking'
import { DESTINO_ICONE } from '@shared/bolsa'
import type { BolsaSessao } from '../item/BolsaSessao'
import { CRITERIA, DEFAULT_RANK_ORDER, type CriterionId } from '@shared/rankCriteria'

/**
 * Janela transparente por cima do jogo. Nunca recebe foco nem clique (o clique passa para o jogo)
 * e nunca envia nada ao jogo: só desenha o selo perto do mouse.
 */
/** área da janela (px CSS = DIP) que pega o clique */
interface HitRect { x: number; y: number; w: number; h: number }

const SHORT: Partial<Record<CriterionId, string>> = { dps: 'dano/s', ehp: 'vida efetiva', movimento: 'velocidade', vida: 'vida', es: 'escudo', resist: 'resist.', regen: 'regen.', golpe: 'maior golpe', atordoamento: 'atordoamento' }
const short = (id: CriterionId): string => SHORT[id] ?? CRITERIA.find((c) => c.id === id)?.label ?? id

export class Overlay {
  private win?: BrowserWindow
  /** idioma dos termos do jogo (vem das configurações) */
  gameTerms?: () => string
  private gameBounds = { x: 0, y: 0, width: 0, height: 0 }

  /** termos do jogo mudaram de idioma: a tela do overlay recarrega e recebe a janela de análise de novo */
  reload(): void {
    const win = this.win
    if (!win || win.isDestroyed()) return
    win.webContents.once('did-finish-load', () => { this.sendPanel(); this.onReloaded?.() })
    win.webContents.reload()
  }

  create(rendererUrl: string | undefined, rendererDir: string): BrowserWindow {
    const win = new BrowserWindow({
      show: false,
      frame: false,
      transparent: true,
      resizable: false,
      focusable: false,
      skipTaskbar: true,
      alwaysOnTop: true,
      webPreferences: { preload: join(__dirname, '../preload/overlay.js'), contextIsolation: true, sandbox: true }
    })
    win.setIgnoreMouseEvents(true, { forward: true })
    win.setAlwaysOnTop(true, 'screen-saver')
    if (rendererUrl) void win.loadURL(rendererUrl + '/overlay.html')
    else void win.loadFile(join(rendererDir, 'overlay.html'))
    this.win = win
    // Modo de ajuste: o overlay pede para receber clique só enquanto o mouse está sobre a janela de análise
    // (o resto da tela continua passando o clique para o jogo). A janela nunca recebe foco (focusable: false).
    // Fora do modo de ajuste, só os botões da janela pegam o clique (enquanto o mouse está em cima deles);
    // o resto da tela continua passando o clique para o jogo. A janela nunca recebe foco (focusable: false).
    // Onde a janela pega o clique: o renderer diz onde estão os botões (ou a janela inteira no modo de ajuste);
    // o app olha a posição do mouse (GetCursorPos, sem escuta nenhuma) e liga o clique só com o mouse em cima.
    // Antes isso dependia do repasse de movimento do mouse do Windows, que morre junto com a escuta.
    ipcMain.handle('overlay:gameTerms', () => this.gameTerms?.())
    const areas = (rects: unknown): HitRect[] => (Array.isArray(rects) ? rects.filter((r): r is HitRect => !!r && typeof r.x === 'number' && typeof r.y === 'number' && typeof r.w === 'number' && typeof r.h === 'number') : [])
    // fase 18a: a barra do baú tem a área de clique dela, à parte da janela de análise
    ipcMain.on('overlay:bauArea', (_e, rects: unknown) => { this.bauRects = areas(rects); this.hitTest() })
    ipcMain.on('overlay:bauAba', (_e, aba: unknown, sub: unknown) => { if (typeof aba === 'string') this.onBauAba?.(aba, typeof sub === 'string' ? sub : undefined) })
    ipcMain.on('overlay:bauAcao', (_e, acao: unknown) => { if (acao === 'fechar' || acao === 'ajustar') this.onBauAcao?.(acao) })
    ipcMain.on('overlay:hit', (_e, rects: unknown, dragging: unknown) => {
      this.hitRects = areas(rects)
      this.dragging = dragging === true
      this.hitTest()
    })
    setInterval(() => this.hitTest(), 40).unref()
    ipcMain.on('overlay:rect', (_e, r: PanelRect) => this.onRectChanged?.(r))
    // trocar a skill só vale no modo interativo (o clique só chega à janela nesse modo)
    // botão "limpar" da janela (só no modo interativo)
    ipcMain.on('overlay:clear', () => this.clearSession())
    ipcMain.on('overlay:remove', (_e, keys: unknown) => {
      if (Array.isArray(keys)) this.removeItems(keys.filter((k): k is string => typeof k === 'string'))
    })
    // números de rank que somem sozinhos (se a pessoa escolheu assim)
    setInterval(() => this.expireMarkers(), 1000).unref()
    ipcMain.on('overlay:skill', (_e, group: unknown, active: unknown) => {
      if (typeof group === 'number' && typeof active === 'number') this.onSkillChosen?.(group, active)
    })
    ipcMain.on('overlay:track', (_e, name: unknown, on: unknown) => {
      if (typeof name === 'string' && typeof on === 'boolean') this.onSkillTracked?.(name, on)
    })
    return win
  }

  /** chamado quando a pessoa termina de arrastar ou redimensionar */
  onRectChanged?: (r: PanelRect) => void
  /** chamado quando a pessoa escolhe outra skill na janela (modo interativo) */
  onSkillChosen?: (group: number, active: number) => void
  /** chamado quando a pessoa marca/desmarca uma skill para acompanhar */
  onSkillTracked?: (name: string, on: boolean) => void

  private interactive = false
  private hitRects: HitRect[] = []
  private bauRects: HitRect[] = []
  private dragging = false
  private lastCursor = { x: -1, y: -1 }
  private cursorMovedAt = 0
  /** última vez que o mouse se mexeu (pela posição do cursor, sem escuta): serve para saber se a escuta morreu */
  msSinceCursorMoved(): number { return Date.now() - this.cursorMovedAt }

  private hitTest(): void {
    const win = this.win
    if (!win || win.isDestroyed()) return
    const p = screen.getCursorScreenPoint()
    if (p.x !== this.lastCursor.x || p.y !== this.lastCursor.y) { this.lastCursor = p; this.cursorMovedAt = Date.now() }
    let inside = false
    if (win.isVisible()) {
      const b = win.getBounds()
      const x = p.x - b.x, y = p.y - b.y
      inside = this.dragging || [...this.hitRects, ...this.bauRects].some((r) => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h)
    }
    if (inside !== this.interactive) {
      this.interactive = inside
      win.setIgnoreMouseEvents(!inside, { forward: true })
    }
  }
  /** fase 18a: escolhas na barra do baú */
  onBauAba?: (aba: string, sub?: string) => void
  onBauAcao?: (acao: 'fechar' | 'ajustar') => void
  /** a tela do overlay recarregou: a vista do baú precisa ser mandada de novo */
  onReloaded?: () => void
  sendBau(p: BauPayload): void {
    const win = this.win
    if (!win || win.isDestroyed()) return
    win.webContents.send('bau:update', p)
    if (p.visivel && !win.isVisible()) win.showInactive()
  }
  /** tamanho da janela do overlay (= a do jogo) e posição do mouse dentro dela, na unidade em que o overlay desenha */
  janela(): { larg: number; alt: number } {
    const b = this.win?.getBounds()
    return { larg: b?.width ?? 0, alt: b?.height ?? 0 }
  }
  mouse(): { x: number; y: number } {
    const b = this.win?.getBounds(), p = screen.getCursorScreenPoint()
    return { x: p.x - (b?.x ?? 0), y: p.y - (b?.y ?? 0) }
  }

  /** o mouse está sobre os botões da janela (ela pega o clique agora) */
  isInteractive(): boolean { return this.interactive }

  private skills: OverlaySkill[] = []
  private busy?: string

  setSkills(list: OverlaySkill[]): void {
    this.skills = list
    this.sendPanel()
  }

  setBusy(msg: string | undefined): void {
    this.busy = msg
    this.sendPanel()
  }

  /** textos dos itens da sessão (do mais novo ao mais antigo), para recalcular com outra skill/config */
  rankedKeys(): string[] {
    return this.ranked.map((r) => r.key)
  }

  /** resultado novo de um item já no ranking; undefined = não deu para recalcular (sai do ranking) */
  replaceSlots(key: string, slots: SlotEvaluation[] | undefined): void {
    if (slots) this.ranked = this.ranked.map((r) => (r.key === key ? { ...r, slots } : r))
    else { this.ranked = this.ranked.filter((r) => r.key !== key); this.markers.delete(key) }
  }

  /** fase 7: destino de cada item da sessão (o index liga) */
  bolsa?: BolsaSessao
  /** o item não entrou no ranking (o PoB não comparou), mas tem destino: o ícone fica em cima dele */
  marcar(key: string, at: { x: number; y: number }): void {
    this.markers.set(key, { ...at, t: Date.now() })
    this.sendPanel()
  }

  /** depois de recalcular tudo, manda de uma vez */
  refresh(): void {
    this.sendPanel()
  }
  private editing = false

  /** Liga/desliga o modo de mover e redimensionar a janela de análise com o mouse. */
  toggleEdit(): void {
    const win = this.win
    if (!win) return
    this.editing = !this.editing
    // forward: o overlay continua recebendo o movimento do mouse para saber quando ele entra na janela
    // forward sempre: o overlay precisa saber quando o mouse passa por cima de um botão
    win.setIgnoreMouseEvents(true, { forward: true })
    this.sendPanel()
  }

  setGameBounds(b: { x: number; y: number; width: number; height: number }): void {
    this.gameBounds = b
  }

  private panelVisible = false
  private rect: PanelRect = { x: 76, y: 12, w: 22, h: 76 }

  setPanelRect(r: PanelRect): void {
    this.rect = r
    this.sendPanel()
  }

  private ranked: RankInput[] = []
  private errors: PanelError[] = []
  static readonly MAX_ITEMS = 60 // uma bolsa inteira (12 × 5 casas)
  static readonly MAX_ERRORS = 3

  /** onde o mouse estava quando cada item foi avaliado (posição na tela) */
  private markers = new Map<string, { x: number; y: number; t: number }>()
  /** undefined = os números ficam até a tecla de limpar; senão somem depois desse tempo (ms) */
  private markerTtl?: number
  private order: CriterionId[] = [...DEFAULT_RANK_ORDER]
  private bySlot: Record<string, CriterionId[]> = {}

  private alvo?: string
  /** U5: faixa de teclas da janela de análise (lida das Configurações a cada envio) */
  teclasDe?: () => { nome: string; tecla: string }[]
  /** fase 3: o alvo das contas aparece no topo da janela de análise */
  setAlvo(nome: string | undefined): void {
    if (nome === this.alvo) return
    this.alvo = nome
    this.sendPanel()
  }

  /** ordem dos critérios escolhida nas Configurações; a lista é reordenada na hora */
  setRankOrder(order: CriterionId[], bySlot: Record<string, CriterionId[]> = {}): void {
    this.order = order
    this.bySlot = bySlot
    this.sendPanel()
  }

  setMarkerTimeout(ms: number | undefined): void {
    this.markerTtl = ms
    this.expireMarkers()
  }

  private expireMarkers(): void {
    if (this.markerTtl === undefined || this.markers.size === 0) return
    const now = Date.now()
    let changed = false
    for (const [k, m] of this.markers) if (now - m.t >= this.markerTtl) { this.markers.delete(k); changed = true }
    if (changed) this.sendPanel()
  }

  /** Botão ✕ de um item (ou de uma linha "sem mudança"): sai da lista e o número dele some. */
  removeItems(keys: string[]): void {
    if (!keys.length) return
    const drop = new Set(keys)
    this.ranked = this.ranked.filter((r) => !drop.has(r.key))
    this.bolsa?.tirar(keys)
    for (const k of keys) this.markers.delete(k)
    this.sendPanel()
  }

  /** Item avaliado entra no ranking da sessão; o mesmo item de novo substitui o antigo.
   *  `at` = posição do mouse na tecla: ali aparece o número do rank. */
  addRanked(item: RankInput, at?: { x: number; y: number }): void {
    this.ranked = [item, ...this.ranked.filter((r) => r.key !== item.key)].slice(0, Overlay.MAX_ITEMS)
    if (at) this.markers.set(item.key, { ...at, t: Date.now() })
    this.sendPanel()
  }

  /** Tecla de limpar: os números somem (o ranking da janela de análise continua). */
  clearMarkers(): void {
    if (this.markers.size === 0) return
    this.markers.clear()
    this.sendPanel()
  }

  addPanelError(e: PanelError): void {
    this.errors = [e, ...this.errors].slice(0, Overlay.MAX_ERRORS)
    this.sendPanel()
  }

  /** Botão limpar: apaga os itens analisados, os erros e os números (a build e a skill continuam). */
  clearSession(): void {
    this.ranked = []
    this.bolsa?.limpar()
    this.errors = []
    this.markers.clear()
    this.onCleared?.()
    this.sendPanel()
  }

  /** avisa o app que a sessão foi limpa (para o selo repetido não voltar) */
  onCleared?: () => void

  /** Build nova: o ranking antigo não vale mais. */
  clearPanel(): void {
    this.skills = []
    this.bolsa?.limpar()
    this.ranked = []
    this.errors = []
    this.markers.clear()
    this.sendPanel()
  }

  /** Tecla da janela de análise: mostra ou esconde. Só desenha; não recebe clique nem foco. */
  togglePanel(): void {
    this.panelVisible = !this.panelVisible
    this.sendPanel()
  }

  private sendPanel(): void {
    const win = this.win
    if (!win) return
    const groups = rankBySlot(this.ranked, this.order, this.bySlot).map((g) => ({ ...g, slotLabels: g.slotCriteria?.map(short) }))
    const payload: PanelPayload = {
      visible: this.panelVisible || this.editing, editing: this.editing, groups, errors: this.errors, markers: this.rankMarkers(groups), rect: this.rect,
      skills: this.skills, busy: this.busy, order: this.order.map(short), alvo: this.alvo, teclas: this.teclasDe?.(), bolsa: this.bolsa?.grupos() ?? []
    }
    win.webContents.send('panel:update', payload)
    if ((payload.visible || payload.markers.length > 0) && !win.isVisible()) win.showInactive()
  }

  private rankMarkers(groups: ReturnType<typeof rankBySlot>): RankMarker[] {
    const out: RankMarker[] = []
    for (const [key, p] of this.markers) {
      const hits = groups.flatMap((g) => g.items.filter((i) => i.key === key))
      const destino = this.bolsa?.item(key)?.destino
      if (hits.length === 0 && !destino) continue
      // fase 7: upgrade continua com a posição no ranking; os outros destinos mostram o ícone do que fazer
      const rank = hits.map((h) => (h.sub === 'futuro' ? '🔒' : '') + h.rank).join('/')
      const label = !destino || destino === 'upgrade' ? rank || DESTINO_ICONE.upgrade : DESTINO_ICONE[destino]
      out.push({ x: p.x - this.gameBounds.x, y: p.y - this.gameBounds.y, label, verdict: hits[0]?.verdict ?? 'sem-dado', destino })
    }
    return out
  }

  /** Mostra o selo perto do cursor, sem tirar o foco do jogo. */
  showSeal(payload: Omit<SealPayload, 'x' | 'y'>, em?: { x: number; y: number }): void {
    const win = this.win
    if (!win) return
    const p = em ?? screen.getCursorScreenPoint()
    const x = p.x - this.gameBounds.x
    const y = p.y - this.gameBounds.y
    win.webContents.send('seal:show', { ...payload, x, y } satisfies SealPayload)
    if (!win.isVisible()) win.showInactive()
  }
}
