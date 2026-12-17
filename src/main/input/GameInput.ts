// Liga o teclado (só escuta) e o foco da janela do jogo. Carregado só no Windows/Linux com as libs nativas.
import { clipboard, screen } from 'electron'
import { KeyGate, type Combo } from './KeyGate'
import { captureItem } from './ItemCapture'
import type { CopyKeyOutcome, CopyKeyTrace } from '@shared/ipc'
import type { HookLike } from './ChildHook'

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
  /** escuta a usar (padrão: uiohook neste processo; no app: processo separado) */
  hook?: HookLike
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
): Promise<{ stop(): void; restart(why: string): void; idleMs(): number; keyIdleMs(): number; takeEventCount(): number; gate: KeyGate; hotkeyGates: KeyGate[]; lastCopyKey(): CopyKeyTrace | undefined; keysSeen(): { total: number; withGameFocus: number } }> {
  const uIOhook: HookLike = deps.hook ?? (await import('uiohook-napi')).uIOhook as unknown as HookLike
  const gate = new KeyGate(combos)
  const hotkeyGates = hotkeys.map((h) => new KeyGate(h.combos))
  let busy = false
  // Diagnóstico: o que aconteceu com o último aperto da tecla de copiar (só registra; não muda o comportamento).
  let trace: CopyKeyTrace | undefined
  let ignoredNoFocus = 0
  const seen = { total: 0, withGameFocus: 0 }
  // última vez que a escuta recebeu qualquer tecla ou clique (só a hora; nada é guardado)
  let lastEvent = Date.now()
  // 0.1.83: só teclas. O Windows pode tirar a escuta do teclado e deixar a do mouse viva (log da 0.1.81: mouse com
  // eventos, atalhos chegando só pelo Windows e nenhum Ctrl+C); o mouse sozinho não prova que o teclado está vivo.
  let lastKey = Date.now()
  // quantos eventos (qualquer tecla, clique ou movimento do mouse) a escuta recebeu: 0 com o jogo em foco = escuta morta
  let events = 0
  let total = 0
  const note = (e: { ctrlKey: boolean; altKey: boolean }, outcome: CopyKeyOutcome): CopyKeyTrace => {
    trace = { at: new Date().toISOString(), key: e.altKey ? 'Ctrl+Alt+C' : 'Ctrl+C', outcome, ignoredNoFocus }
    if (outcome !== 'esperando o jogo copiar') deps.log?.(`tecla ${trace.key}: ${outcome}`)
    return trace
  }
  // Qualquer evento (tecla, clique ou movimento do mouse) prova que a escuta está viva.
  uIOhook.on('input', () => { events++; total++; lastEvent = Date.now() })
  uIOhook.on('mousedown', () => { lastEvent = Date.now() })
  uIOhook.on('keydown', (e) => {
    lastEvent = Date.now(); lastKey = lastEvent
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
  uIOhook.on('keyup', (e) => { lastEvent = Date.now(); lastKey = lastEvent; gate.up(e); hotkeyGates.forEach((g) => g.up(e)) })
  uIOhook.start()
  deps.log?.('escuta do teclado ligada')
  // O Windows remove em silêncio a escuta de teclado de um programa quando ela demora a responder
  // (ex.: PC carregado enquanto o jogo carrega). Daí nenhuma tecla chega e o stop dá "unknown hook error".
  // restart: desliga (ignorando esse erro) e liga de novo, sem enviar nada ao jogo.
  const stop = () => { try { uIOhook.stop() } catch (err) { deps.log?.(`escuta do teclado já estava desligada pelo Windows (${(err as Error).message})`) } }
  // O log da 0.1.27 mostrou religar logo depois de desligar deixando a escuta sem eventos por minutos:
  // agora espera a thread da escuta terminar antes de ligar de novo, e registra se os eventos voltaram.
  const RESTART_GAP_MS = 400
  let restarting = false
  const restart = (why: string) => {
    if (restarting) return
    restarting = true
    stop()
    gate.reset(); hotkeyGates.forEach((g) => g.reset())
    setTimeout(() => {
      restarting = false
      try {
        // lastEvent NÃO é zerado aqui: só um evento de verdade prova que a escuta voltou (o vigia conta as tentativas).
        uIOhook.start(); deps.log?.(`escuta do teclado religada (${why})`)
        const before = total
        setTimeout(() => deps.log?.(`depois de religar: ${total - before} eventos em 5 s`), 5000).unref?.()
      } catch (err) { deps.log?.(`ERRO ao religar a escuta do teclado: ${(err as Error).message}`) }
    }, RESTART_GAP_MS).unref?.()
  }
  return { stop, restart, idleMs: () => Date.now() - lastEvent, keyIdleMs: () => Date.now() - lastKey, takeEventCount: () => { const n = events; events = 0; return n }, gate, hotkeyGates, lastCopyKey: () => trace, keysSeen: () => ({ ...seen }) }
}
