// Liga o teclado (só escuta) e o foco da janela do jogo. Carregado só no Windows/Linux com as libs nativas.
import { clipboard, screen } from 'electron'
import { KeyGate, type Combo } from './KeyGate'
import { captureItem } from './ItemCapture'
import type { CopyKeyOutcome, CopyKeyTrace } from '@shared/ipc'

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
  /** registro: o que aconteceu com cada aperto de atalho (sem guardar outras teclas) */
  log?(msg: string): void
}

/** Atalho do app (janela de análise, limpar números, modo de ajuste): só mostra/esconde coisas no overlay. */
export interface AppHotkey {
  /** nome no registro */
  name: string
  combos: Combo[]
  onPress(): void
}

export async function startGameInput(
  deps: GameInputDeps,
  combos: Combo[] = DEFAULT_COMBOS,
  hotkeys: AppHotkey[] = []
): Promise<{ stop(): void; gate: KeyGate; hotkeyGates: KeyGate[]; lastCopyKey(): CopyKeyTrace | undefined; keysSeen(): { total: number; withGameFocus: number } }> {
  const { uIOhook } = await import('uiohook-napi')
  const gate = new KeyGate(combos)
  const hotkeyGates = hotkeys.map((h) => new KeyGate(h.combos))
  let busy = false
  // Diagnóstico: o que aconteceu com o último aperto da tecla de copiar (só registra; não muda o comportamento).
  let trace: CopyKeyTrace | undefined
  let ignoredNoFocus = 0
  const seen = { total: 0, withGameFocus: 0 }
  const note = (e: { ctrlKey: boolean; altKey: boolean }, outcome: CopyKeyOutcome): CopyKeyTrace => {
    trace = { at: new Date().toISOString(), key: e.altKey ? 'Ctrl+Alt+C' : 'Ctrl+C', outcome, ignoredNoFocus }
    if (outcome !== 'esperando o jogo copiar') deps.log?.(`tecla ${trace.key}: ${outcome}`)
    return trace
  }
  uIOhook.on('keydown', (e) => {
    const isCopy = gate.matches(e)
    seen.total++
    const focused = deps.gameHasFocus()
    if (focused) seen.withGameFocus++
    if (!focused) {
      if (isCopy) { ignoredNoFocus++; note(e, 'jogo sem foco') }
      return
    }
    for (let i = 0; i < hotkeys.length; i++) {
      if (hotkeyGates[i]!.down(e)) { deps.log?.(`atalho: ${hotkeys[i]!.name}`); hotkeys[i]!.onPress(); return }
    }
    if (!gate.down(e)) { if (isCopy) note(e, 'tecla segurada (ignorada)'); return }
    if (busy) { note(e, 'ainda lendo a anterior'); return }
    busy = true
    const t = note(e, 'esperando o jogo copiar')
    const cursor = screen.getCursorScreenPoint()
    void Promise.resolve(clipboard.readText())
      .then((before) => captureItem(clipboard, before))
      .then((c) => {
        t.outcome = !c ? 'o jogo não copiou item' : c.fresh ? 'item lido' : 'mesmo texto da cópia anterior'
        deps.log?.(`tecla ${t.key}: ${t.outcome}`)
        if (c) deps.onItemText(c.text, c.fresh, cursor)
      })
      .finally(() => { busy = false })
  })
  uIOhook.on('keyup', (e) => { gate.up(e); hotkeyGates.forEach((g) => g.up(e)) })
  uIOhook.start()
  deps.log?.('escuta do teclado ligada')
  return { stop: () => uIOhook.stop(), gate, hotkeyGates, lastCopyKey: () => trace, keysSeen: () => ({ ...seen }) }
}
