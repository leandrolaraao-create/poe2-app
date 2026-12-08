import { contextBridge, ipcRenderer } from 'electron'
import type { AppApi, EvaluationRecord } from '../shared/ipc'

const api: AppApi = {
  getEngineStatus: () => ipcRenderer.invoke('engine:status'),
  getDiagnostics: () => ipcRenderer.invoke('diagnostics'),
  importPobCode: (code) => ipcRenderer.invoke('build:importPobCode', code),
  listPublicCharacters: (account) => ipcRenderer.invoke('profile:characters', account),
  importPublicCharacter: (account, character) => ipcRenderer.invoke('profile:import', account, character),
  getSkills: () => ipcRenderer.invoke('build:skills'),
  setMainSkill: (group, active) => ipcRenderer.invoke('build:setMainSkill', group, active),
  setResistPenalty: (value) => ipcRenderer.invoke('build:setResistPenalty', value),
  nodeGains: (maxDist) => ipcRenderer.invoke('build:nodeGains', maxDist),
  toggleOverlayEdit: () => ipcRenderer.invoke('overlay:toggleEdit'),
  clearOverlay: () => ipcRenderer.invoke('overlay:clear'),
  evaluateText: (text) => ipcRenderer.invoke('item:evaluateText', text),
  getSettings: () => ipcRenderer.invoke('settings:get'),
  openLogs: () => ipcRenderer.invoke('app:openLogs'),
  setSettings: (s) => ipcRenderer.invoke('settings:set', s),
  onSummary: (cb) => {
    ipcRenderer.on('build:summary', (_e, s) => cb(s))
  },
  onEvaluation: (cb) => {
    ipcRenderer.on('evaluation', (_e, r: EvaluationRecord) => cb(r))
  }
}

contextBridge.exposeInMainWorld('app', api)
