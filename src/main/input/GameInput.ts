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
): Promise<{ stop(): void; restart(why: string): void; idleMs(): number; takeEventCount(): number; gate: KeyGate; hotkeyGates: KeyGate[]; lastCopyKey(): CopyKeyTrace | undefined; keysSeen(): { total: number; withGameFocus: number } }> {
  const { uIOhook } = await import('uiohook-napi')
  const gate = new KeyGate(combos)
  const hotkeyGates = hotkeys.map((h) => new KeyGate(h.combos))
  let busy = false
  // Diagnóstico: o que aconteceu com o último aperto da tecla de copiar (só registra; não muda o comportamento).
  let trace: CopyKeyTrace | undefined
  let ignoredNoFocus = 0
  const seen = { total: 0, withGameFocus: 0 }
  // última vez que a escuta recebeu qualquer tecla ou clique (só a hora; nada é guardado)
  let lastEvent = Date.now()
  // quantos eventos (qualquer tecla, clique ou movimento do mouse) a escuta recebeu: 0 com o jogo em foco = escuta morta
  let events = 0
  const note = (e: { ctrlKey: boolean; altKey: boolean }, outcome: CopyKeyOutcome): CopyKeyTrace => {
    trace = { at: new Date().toISOString(), key: e.altKey ? 'Ctrl+Alt+C' : 'Ctrl+C', outcome, ignoredNoFocus }
    if (outcome !== 'esperando o jogo copiar') deps.log?.(`tecla ${trace.key}: ${outcome}`)
    return trace
  }
  uIOhook.on('input', () => { events++ })
  uIOhook.on('mousedown', () => { lastEvent = Date.now() })
  uIOhook.on('keydown', (e) => {
    lastEvent = Date.now()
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
  uIOhook.on('keyup', (e) => { lastEvent = Date.now(); gate.up(e); hotkeyGates.forEach((g) => g.up(e)) })
  uIOhook.start()
  deps.log?.('escuta do teclado ligada')
  // O Windows remove em silêncio a escuta de teclado de um programa quando ela demora a responder
  // (ex.: PC carregado enquanto o jogo carrega). Daí nenhuma tecla chega e o stop dá "unknown hook error".
  // restart: desliga (ignorando esse erro) e liga de novo, sem enviar nada ao jogo.
  const stop = () => { try { uIOhook.stop() } catch (err) { deps.log?.(`escuta do teclado já estava desligada pelo Windows (${(err as Error).message})`) } }
  const restart = (why: string) => {
    stop()
    gate.reset(); hotkeyGates.forEach((g) => g.reset())
    try { uIOhook.start(); lastEvent = Date.now(); deps.log?.(`escuta do teclado religada (${why})`) } catch (err) { deps.log?.(`ERRO ao religar a escuta do teclado: ${(err as Error).message}`) }
  }
  return { stop, restart, idleMs: () => Date.now() - lastEvent, takeEventCount: () => { const n = events; events = 0; return n }, gate, hotkeyGates, lastCopyKey: () => trace, keysSeen: () => ({ ...seen }) }
}
