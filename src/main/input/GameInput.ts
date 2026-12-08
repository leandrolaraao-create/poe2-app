// Liga o teclado (só escuta) e o foco da janela do jogo. Carregado só no Windows/Linux com as libs nativas.
import { clipboard, screen } from 'electron'
import { KeyGate, type Combo } from './KeyGate'
import { captureItem } from './ItemCapture'

const KEY_C = 46 // código da tecla C no uiohook
const KEY_ESC = 1

/** Teclas de copiar do jogo escolhidas nas configurações. */
export function combosFor(keys: { ctrlC: boolean; ctrlAltC: boolean }): Combo[] {
  const out: Combo[] = []
  if (keys.ctrlC) out.push({ keycode: KEY_C, ctrl: true, alt: false, shift: false })
  if (keys.ctrlAltC) out.push({ keycode: KEY_C, ctrl: true, alt: true, shift: false }) // modo avançado
  return out
}

export const DEFAULT_COMBOS: Combo[] = combosFor({ ctrlC: true, ctrlAltC: true })

export interface GameInputDeps {
  /** a janela do jogo está em foco? (vem do electron-overlay-window) */
  gameHasFocus(): boolean
  /** cursor = posição do mouse (tela) no instante da tecla */
  onItemText(text: string, fresh: boolean, cursor: { x: number; y: number }): void
  /** clique do mouse ou Esc com o jogo em foco (só escuta): o que estava na tela pode ter mudado de lugar */
  onSceneChange?(): void
  /** tecla da janela de análise (só mostra/esconde) */
  onPanelKey?(): void
}

export async function startGameInput(deps: GameInputDeps, combos: Combo[] = DEFAULT_COMBOS, panel: Combo[] = []): Promise<{ stop(): void; gate: KeyGate; panelGate: KeyGate }> {
  const { uIOhook } = await import('uiohook-napi')
  const gate = new KeyGate(combos)
  const panelGate = new KeyGate(panel)
  let busy = false
  uIOhook.on('keydown', (e) => {
    if (!deps.gameHasFocus()) return
    if (panelGate.down(e)) { deps.onPanelKey?.(); return }
    if (e.keycode === KEY_ESC) deps.onSceneChange?.()
    if (!gate.down(e)) return
    if (busy) return
    busy = true
    const cursor = screen.getCursorScreenPoint()
    void Promise.resolve(clipboard.readText())
      .then((before) => captureItem(clipboard, before))
      .then((c) => { if (c) deps.onItemText(c.text, c.fresh, cursor) })
      .finally(() => { busy = false })
  })
  uIOhook.on('keyup', (e) => { gate.up(e); panelGate.up(e) })
  uIOhook.on('mousedown', () => { if (deps.gameHasFocus()) deps.onSceneChange?.() })
  uIOhook.start()
  return { stop: () => uIOhook.stop(), gate, panelGate }
}
