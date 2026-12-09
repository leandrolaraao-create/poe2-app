// Teclas de atalho gravadas pelo usuário (ele aperta a tecla; o app grava).
// `code` é o KeyboardEvent.code do navegador; o mapa abaixo dá o código da mesma tecla no uiohook
// (valores de UiohookKey em uiohook-napi 1.5.5, que são os scan codes do libuiohook).

export interface HotKey {
  code: string
  ctrl: boolean
  alt: boolean
  shift: boolean
}

const LETTERS: Record<string, number> = {
  Q: 16, W: 17, E: 18, R: 19, T: 20, Y: 21, U: 22, I: 23, O: 24, P: 25, A: 30, S: 31, D: 32, F: 33, G: 34, H: 35,
  J: 36, K: 37, L: 38, Z: 44, X: 45, C: 46, V: 47, B: 48, N: 49, M: 50
}

export const CODE_TO_UIOHOOK: Record<string, number> = {
  ...Object.fromEntries(Object.entries(LETTERS).map(([k, v]) => [`Key${k}`, v])),
  Digit1: 2, Digit2: 3, Digit3: 4, Digit4: 5, Digit5: 6, Digit6: 7, Digit7: 8, Digit8: 9, Digit9: 10, Digit0: 11,
  F1: 59, F2: 60, F3: 61, F4: 62, F5: 63, F6: 64, F7: 65, F8: 66, F9: 67, F10: 68, F11: 87, F12: 88,
  Numpad0: 82, Numpad1: 79, Numpad2: 80, Numpad3: 81, Numpad4: 75, Numpad5: 76, Numpad6: 77, Numpad7: 71, Numpad8: 72, Numpad9: 73,
  NumpadMultiply: 55, NumpadAdd: 78, NumpadSubtract: 74, NumpadDecimal: 83, NumpadDivide: 3637,
  Backquote: 41, Minus: 12, Equal: 13, BracketLeft: 26, BracketRight: 27, Backslash: 43, Semicolon: 39, Quote: 40,
  Comma: 51, Period: 52, Slash: 53, Tab: 15, Space: 57, Backspace: 14, Enter: 28,
  Insert: 3666, Delete: 3667, Home: 3655, End: 3663, PageUp: 3657, PageDown: 3665,
  ArrowUp: 57416, ArrowDown: 57424, ArrowLeft: 57419, ArrowRight: 57421
}

/** Teclas de copiar do jogo: não podem virar atalho do app. */
const COPY_KEYS: HotKey[] = [
  { code: 'KeyC', ctrl: true, alt: false, shift: false },
  { code: 'KeyC', ctrl: true, alt: true, shift: false }
]

export function sameKey(a: HotKey | null | undefined, b: HotKey | null | undefined): boolean {
  return !!a && !!b && a.code === b.code && a.ctrl === b.ctrl && a.alt === b.alt && a.shift === b.shift
}

export function hotKeyLabel(k: HotKey | null | undefined): string {
  if (!k) return 'desligada'
  const name = k.code.replace(/^Key/, '').replace(/^Digit/, '').replace(/^Numpad/, 'Num ')
  return [k.ctrl && 'Ctrl', k.alt && 'Alt', k.shift && 'Shift', name].filter(Boolean).join('+')
}

/** Por que esta tecla não pode ser usada (ou undefined se pode). `others` = os outros atalhos do app. */
export function hotKeyProblem(k: HotKey, others: (HotKey | null)[]): string | undefined {
  if (!(k.code in CODE_TO_UIOHOOK)) return `a tecla "${k.code}" ainda não é suportada`
  if (COPY_KEYS.some((c) => sameKey(c, k))) return 'Ctrl+C e Ctrl+Alt+C são as teclas de copiar item do jogo'
  if (k.code === 'Escape') return 'Esc é do jogo'
  if (others.some((o) => sameKey(o, k))) return 'essa tecla já está em outro atalho do app'
  return undefined
}

export function isHotKey(v: unknown): v is HotKey {
  const k = v as HotKey
  return !!k && typeof k.code === 'string' && typeof k.ctrl === 'boolean' && typeof k.alt === 'boolean' && typeof k.shift === 'boolean'
}

/** HotKey do app -> atalho do Electron (globalShortcut). undefined = tecla sem equivalente. */
export function electronAccelerator(k: HotKey | null): string | undefined {
  if (!k) return undefined
  let key: string | undefined
  if (/^F([1-9]|1\d|2[0-4])$/.test(k.code)) key = k.code
  else if (/^Key[A-Z]$/.test(k.code)) key = k.code.slice(3)
  else if (/^Digit\d$/.test(k.code)) key = k.code.slice(5)
  else if (/^Numpad\d$/.test(k.code)) key = 'num' + k.code.slice(6)
  else key = ({ Backquote: '`', Minus: '-', Equal: '=', BracketLeft: '[', BracketRight: ']', Backslash: '\\', Semicolon: ';', Quote: "'", Comma: ',', Period: '.', Slash: '/', Insert: 'Insert', Delete: 'Delete', Home: 'Home', End: 'End', PageUp: 'PageUp', PageDown: 'PageDown', Space: 'Space', Tab: 'Tab' } as Record<string, string>)[k.code]
  if (!key) return undefined
  return [k.ctrl && 'Control', k.alt && 'Alt', k.shift && 'Shift', key].filter(Boolean).join('+')
}
