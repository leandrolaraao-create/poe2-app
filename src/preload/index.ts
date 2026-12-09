import { contextBridge, ipcRenderer } from 'electron'
import type { AppApi } from '../shared/ipc'

const api: AppApi = {
  getEngineStatus: () => ipcRenderer.invoke('engine:status'),
  importPobCode: (code) => ipcRenderer.invoke('build:importPobCode', code)
}

contextBridge.exposeInMainWorld('app', api)
