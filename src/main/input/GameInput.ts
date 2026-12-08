// Liga o teclado (só escuta) e o foco da janela do jogo. Carregado só no Windows/Linux com as libs nativas.
import { clipboard, screen } from 'electron'
import { KeyGate, type Combo } from './KeyGate'
import { captureItem } from './ItemCapture'

const KEY_C = 46 // código da tecla C no uiohook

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
}

/** Atalho do app (janela de análise, limpar números, modo de ajuste): só mostra/esconde coisas no overlay. */
export interface AppHotkey {
  combos: Combo[]
  onPress(): void
}

export async function startGameInput(
  deps: GameInputDeps,
  combos: Combo[] = DEFAULT_COMBOS,
  hotkeys: AppHotkey[] = []
): Promise<{ stop(): void; gate: KeyGate; hotkeyGates: KeyGate[] }> {
  const { uIOhook } = await import('uiohook-napi')
  const gate = new KeyGate(combos)
  const hotkeyGates = hotkeys.map((h) => new KeyGate(h.combos))
  let busy = false
  uIOhook.on('keydown', (e) => {
    if (!deps.gameHasFocus()) return
    for (let i = 0; i < hotkeys.length; i++) {
      if (hotkeyGates[i]!.down(e)) { hotkeys[i]!.onPress(); return }
    }
    if (!gate.down(e)) return
    if (busy) return
    busy = true
    const cursor = screen.getCursorScreenPoint()
    void Promise.resolve(clipboard.readText())
      .then((before) => captureItem(clipboard, before))
      .then((c) => { if (c) deps.onItemText(c.text, c.fresh, cursor) })
      .finally(() => { busy = false })
  })
  uIOhook.on('keyup', (e) => { gate.up(e); hotkeyGates.forEach((g) => g.up(e)) })
  uIOhook.start()
  return { stop: () => uIOhook.stop(), gate, hotkeyGates }
}
