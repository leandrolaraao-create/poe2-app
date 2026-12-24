import { contextBridge, ipcRenderer } from 'electron'
import type { BauPayload } from '../shared/bau'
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
  onBau: (cb) => {
    ipcRenderer.on('bau:update', (_e, p: BauPayload) => cb(p))
  },
  bauArea: (rects) => ipcRenderer.send('overlay:bauArea', rects),
  bauAba: (aba, sub) => ipcRenderer.send('overlay:bauAba', aba, sub),
  bauAcao: (acao) => ipcRenderer.send('overlay:bauAcao', acao),
  saveRect: (r) => ipcRenderer.send('overlay:rect', r),
  setSkill: (group, active) => ipcRenderer.send('overlay:skill', group, active),
  trackSkill: (name, on) => ipcRenderer.send('overlay:track', name, on),
  clear: () => ipcRenderer.send('overlay:clear'),
  removeItems: (keys) => ipcRenderer.send('overlay:remove', keys)
}

contextBridge.exposeInMainWorld('overlay', api)
