import { contextBridge, ipcRenderer } from 'electron'
import type { OverlayApi, PanelPayload, SealPayload } from '../shared/ipc'

const api: OverlayApi = {
  gameTerms: () => ipcRenderer.invoke('overlay:gameTerms'),
  onSeal: (cb) => {
    ipcRenderer.on('seal:show', (_e, p: SealPayload) => cb(p))
  },
  onPanel: (cb) => {
    ipcRenderer.on('panel:update', (_e, p: PanelPayload) => cb(p))
  },
  setHitAreas: (rects, dragging) => ipcRenderer.send('overlay:hit', rects, dragging),
  saveRect: (r) => ipcRenderer.send('overlay:rect', r),
  setSkill: (group, active) => ipcRenderer.send('overlay:skill', group, active),
  trackSkill: (name, on) => ipcRenderer.send('overlay:track', name, on),
  clear: () => ipcRenderer.send('overlay:clear'),
  removeItems: (keys) => ipcRenderer.send('overlay:remove', keys)
}

contextBridge.exposeInMainWorld('overlay', api)
