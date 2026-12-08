import type { BrowserWindow } from 'electron'

export const DEFAULT_GAME_TITLE = 'Path of Exile 2'

export interface GameWindowState {
  hasFocus(): boolean
  attached(): boolean
  /** a lib informa se o jogo está em tela cheia exclusiva (o overlay pode não aparecer por cima) */
  fullscreen(): boolean | undefined
}

/** Prende a janela do overlay à do jogo (lib MIT electron-overlay-window, a mesma do Exiled Exchange 2). */
export async function attachToGame(
  overlayWin: BrowserWindow,
  onBounds: (b: { x: number; y: number; width: number; height: number }) => void,
  onBlur: () => void,
  title = DEFAULT_GAME_TITLE
): Promise<GameWindowState> {
  const { OverlayController } = await import('electron-overlay-window')
  let attached = false
  let fullscreen: boolean | undefined
  OverlayController.events.on('attach', (e: { x: number; y: number; width: number; height: number; isFullscreen?: boolean }) => {
    attached = true
    fullscreen = e.isFullscreen
    onBounds(e)
  })
  OverlayController.events.on('detach', () => { attached = false })
  OverlayController.events.on('fullscreen', (e: { isFullscreen: boolean }) => { fullscreen = e.isFullscreen })
  OverlayController.events.on('moveresize', (e: { x: number; y: number; width: number; height: number }) => onBounds(e))
  OverlayController.events.on('blur', () => onBlur())
  OverlayController.attachByTitle(overlayWin, title)
  return { hasFocus: () => OverlayController.targetHasFocus, attached: () => attached, fullscreen: () => fullscreen }
}
