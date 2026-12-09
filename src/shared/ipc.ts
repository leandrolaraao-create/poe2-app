// Contrato entre o processo principal e a interface.
import type { BuildSummary } from './engine'

export interface EngineStatus {
  state: 'parado' | 'iniciando' | 'pronto' | 'erro'
  /** versão do Path of Building carregado, mostrada junto de cada número (lição da fase 2) */
  pobVersion?: string
  message?: string
}

/** De onde veio a build atual. */
export type BuildSource =
  | { kind: 'codigo-pob'; importedAt: string }
  | { kind: 'api-ggg'; characterName: string; importedAt: string }

export type Result<T> = { ok: true; value: T } | { ok: false; error: string }

export interface ImportResult {
  summary: BuildSummary
  source: BuildSource
}

export interface AppApi {
  getEngineStatus(): Promise<EngineStatus>
  importPobCode(code: string): Promise<Result<ImportResult>>
}

/** Selo perto do cursor (Fase 1). */
export interface SealPayload {
  /** posição do cursor relativa à janela do jogo */
  x: number
  y: number
  verdict: 'melhor' | 'pior' | 'misto' | 'igual' | 'sem-dado' | 'erro'
  /** título curto (ex.: slot comparado) */
  title?: string
  lines: string[]
  /** some sozinho depois disso (ms) */
  ttlMs: number
}

export interface OverlayApi {
  onSeal(cb: (p: SealPayload) => void): void
}
