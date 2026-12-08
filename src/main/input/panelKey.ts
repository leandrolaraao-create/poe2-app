import type { PanelKey } from '@shared/ipc'
import type { Combo } from './KeyGate'

// Códigos das teclas F no uiohook (libuiohook, VC_F1 = 0x3B).
const F_KEYS: Record<Exclude<PanelKey, ''>, number> = {
  F2: 60, F3: 61, F4: 62, F5: 63, F6: 64, F7: 65, F8: 66, F9: 67, F10: 68, F11: 87, F12: 88
}

/** Tecla da janela de análise, sem Ctrl/Alt/Shift. '' = desligada. */
export function panelCombos(key: PanelKey): Combo[] {
  return key ? [{ keycode: F_KEYS[key], ctrl: false, alt: false, shift: false }] : []
}
