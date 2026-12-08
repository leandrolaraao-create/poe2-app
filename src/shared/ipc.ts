// Contrato entre o processo principal e a interface.
export interface EngineStatus {
  state: 'parado' | 'iniciando' | 'pronto' | 'erro'
  /** commit do Path of Building carregado, mostrado junto de cada número (lição da fase 2) */
  pobVersion?: string
  message?: string
}

export interface AppApi {
  getEngineStatus(): Promise<EngineStatus>
}
