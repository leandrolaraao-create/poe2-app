import type { BrowserWindow } from 'electron'

export const DEFAULT_GAME_TITLE = 'Path of Exile 2'

export interface GameWindowState {
  hasFocus(): boolean
}

/** Prende a janela do overlay à do jogo (lib MIT electron-overlay-window, a mesma do Exiled Exchange 2). */
export async function attachToGame(
  overlayWin: BrowserWindow,
  onBounds: (b: { x: number; y: number; width: number; height: number }) => void,
  onBlur: () => void,
  title = DEFAULT_GAME_TITLE
): Promise<GameWindowState> {
  const { OverlayController } = await import('electron-overlay-window')
  OverlayController.events.on('attach', (e: { x: number; y: number; width: number; height: number }) => onBounds(e))
  OverlayController.events.on('moveresize', (e: { x: number; y: number; width: number; height: number }) => onBounds(e))
  OverlayController.events.on('blur', () => onBlur())
  OverlayController.attachByTitle(overlayWin, title)
  return { hasFocus: () => OverlayController.targetHasFocus }
}
