import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { PANEL_KEYS, RESIST_PENALTIES, type AppSettings, type PanelKey } from '@shared/ipc'

export const DEFAULT_SETTINGS: AppSettings = {
  copyKeys: { ctrlC: true, ctrlAltC: true },
  sealSeconds: 2,
  gameWindowTitle: 'Path of Exile 2',
  panelKey: 'F8',
  clearKey: 'F12',
  resistPenalty: null
}

/** Configurações do usuário num JSON local (pasta de dados do app). */
export class Settings {
  private value: AppSettings

  constructor(private readonly file: string) {
    this.value = structuredClone(DEFAULT_SETTINGS)
    if (existsSync(file)) {
      try {
        this.value = sanitize({ ...DEFAULT_SETTINGS, ...JSON.parse(readFileSync(file, 'utf8')) })
      } catch {
        // arquivo corrompido: volta ao padrão
      }
    }
  }

  get(): AppSettings {
    return structuredClone(this.value)
  }

  set(next: AppSettings): AppSettings {
    this.value = sanitize(next)
    mkdirSync(dirname(this.file), { recursive: true })
    writeFileSync(this.file, JSON.stringify(this.value, null, 2))
    return this.get()
  }
}

function fkey(v: unknown, fallback: PanelKey): PanelKey {
  return (PANEL_KEYS as readonly unknown[]).includes(v) ? (v as PanelKey) : fallback
}

export function sanitize(s: AppSettings): AppSettings {
  const secs = Number(s.sealSeconds)
  return {
    copyKeys: { ctrlC: !!s.copyKeys?.ctrlC, ctrlAltC: !!s.copyKeys?.ctrlAltC },
    sealSeconds: Number.isFinite(secs) ? Math.min(10, Math.max(1, secs)) : DEFAULT_SETTINGS.sealSeconds,
    gameWindowTitle: typeof s.gameWindowTitle === 'string' && s.gameWindowTitle.trim() ? s.gameWindowTitle.trim() : DEFAULT_SETTINGS.gameWindowTitle,
    panelKey: fkey(s.panelKey, DEFAULT_SETTINGS.panelKey),
    // a mesma tecla não pode fazer duas coisas: se repetir a da janela, a de limpar fica desligada
    clearKey: fkey(s.clearKey, DEFAULT_SETTINGS.clearKey) === fkey(s.panelKey, DEFAULT_SETTINGS.panelKey) ? '' : fkey(s.clearKey, DEFAULT_SETTINGS.clearKey),
    resistPenalty: RESIST_PENALTIES.some((p) => p.value === s.resistPenalty) ? s.resistPenalty : null
  }
}
