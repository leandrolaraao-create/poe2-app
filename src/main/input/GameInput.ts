// Liga o teclado (só escuta) e o foco da janela do jogo. Carregado só no Windows/Linux com as libs nativas.
import { clipboard } from 'electron'
import { KeyGate, type Combo } from './KeyGate'
import { captureItem } from './ItemCapture'

export const DEFAULT_COMBOS: Combo[] = [
  { keycode: 46, ctrl: true, alt: false, shift: false }, // Ctrl+C
  { keycode: 46, ctrl: true, alt: true, shift: false } // Ctrl+Alt+C (modo avançado, usado nas amostras)
]

export interface GameInputDeps {
  /** a janela do jogo está em foco? (vem do electron-overlay-window) */
  gameHasFocus(): boolean
  onItemText(text: string): void
}

export async function startGameInput(deps: GameInputDeps, combos: Combo[] = DEFAULT_COMBOS): Promise<{ stop(): void; gate: KeyGate }> {
  const { uIOhook } = await import('uiohook-napi')
  const gate = new KeyGate(combos)
  let busy = false
  uIOhook.on('keydown', (e) => {
    if (!deps.gameHasFocus()) return
    if (!gate.down(e)) return
    if (busy) return
    busy = true
    void Promise.resolve(clipboard.readText())
      .then((before) => captureItem(clipboard, before))
      .then((text) => { if (text) deps.onItemText(text) })
      .finally(() => { busy = false })
  })
  uIOhook.on('keyup', (e) => gate.up(e))
  uIOhook.start()
  return { stop: () => uIOhook.stop(), gate }
}
