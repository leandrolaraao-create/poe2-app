import { contextBridge, ipcRenderer } from 'electron'
import type { OverlayApi, SealPayload } from '../shared/ipc'

const api: OverlayApi = {
  onSeal: (cb) => {
    ipcRenderer.on('seal:show', (_e, p: SealPayload) => cb(p))
  }
}

contextBridge.exposeInMainWorld('overlay', api)
