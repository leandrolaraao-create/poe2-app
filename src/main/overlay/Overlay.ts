import { BrowserWindow, screen } from 'electron'
import { join } from 'node:path'
import type { SealPayload } from '@shared/ipc'

/**
 * Janela transparente por cima do jogo. Nunca recebe foco nem clique (o clique passa para o jogo)
 * e nunca envia nada ao jogo: só desenha o selo perto do mouse.
 */
export class Overlay {
  private win?: BrowserWindow
  private gameBounds = { x: 0, y: 0, width: 0, height: 0 }

  create(rendererUrl: string | undefined, rendererDir: string): BrowserWindow {
    const win = new BrowserWindow({
      show: false,
      frame: false,
      transparent: true,
      resizable: false,
      focusable: false,
      skipTaskbar: true,
      alwaysOnTop: true,
      webPreferences: { preload: join(__dirname, '../preload/overlay.js'), contextIsolation: true, sandbox: true }
    })
    win.setIgnoreMouseEvents(true)
    win.setAlwaysOnTop(true, 'screen-saver')
    if (rendererUrl) void win.loadURL(rendererUrl + '/overlay.html')
    else void win.loadFile(join(rendererDir, 'overlay.html'))
    this.win = win
    return win
  }

  setGameBounds(b: { x: number; y: number; width: number; height: number }): void {
    this.gameBounds = b
  }

  /** Mostra o selo perto do cursor, sem tirar o foco do jogo. */
  showSeal(payload: Omit<SealPayload, 'x' | 'y'>): void {
    const win = this.win
    if (!win) return
    const p = screen.getCursorScreenPoint()
    const x = p.x - this.gameBounds.x
    const y = p.y - this.gameBounds.y
    win.webContents.send('seal:show', { ...payload, x, y } satisfies SealPayload)
    if (!win.isVisible()) win.showInactive()
  }
}
