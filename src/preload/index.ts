import { contextBridge, ipcRenderer } from 'electron'
import type { AppApi, EvaluationRecord } from '../shared/ipc'

const api: AppApi = {
  getEngineStatus: () => ipcRenderer.invoke('engine:status'),
  getDiagnostics: () => ipcRenderer.invoke('diagnostics'),
  importPobCode: (code) => ipcRenderer.invoke('build:importPobCode', code),
  getSkills: () => ipcRenderer.invoke('build:skills'),
  setMainSkill: (group, active) => ipcRenderer.invoke('build:setMainSkill', group, active),
  setResistPenalty: (value) => ipcRenderer.invoke('build:setResistPenalty', value),
  nodeGains: (maxDist) => ipcRenderer.invoke('build:nodeGains', maxDist),
  previewPanel: (rect) => ipcRenderer.invoke('overlay:previewPanel', rect),
  evaluateText: (text) => ipcRenderer.invoke('item:evaluateText', text),
  getSettings: () => ipcRenderer.invoke('settings:get'),
  setSettings: (s) => ipcRenderer.invoke('settings:set', s),
  onEvaluation: (cb) => {
    ipcRenderer.on('evaluation', (_e, r: EvaluationRecord) => cb(r))
  }
}

contextBridge.exposeInMainWorld('app', api)
