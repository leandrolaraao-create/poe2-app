import { CODE_TO_UIOHOOK, type HotKey } from '@shared/hotkeys'
import type { Combo } from './KeyGate'

/** Atalho gravado pelo usuário -> combinação que o KeyGate reconhece. null = desligado. */
export function panelCombos(key: HotKey | null): Combo[] {
  const keycode = key ? CODE_TO_UIOHOOK[key.code] : undefined
  return key && keycode !== undefined ? [{ keycode, ctrl: key.ctrl, alt: key.alt, shift: key.shift }] : []
}
