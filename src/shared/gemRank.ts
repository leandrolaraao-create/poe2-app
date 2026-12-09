// Tipos do ranking de gemas pelo nível do personagem (fase 10 adiantada), compartilhados entre o app e a tela.

export type GemRankMode = 'rapido' | 'completo'

export interface GemRankProgress {
  phase: string
  done: number
  total: number
  /** segundos que faltam (estimativa pelo tempo médio de cada conta até agora) */
  etaSec?: number
}

export interface GemRankRow {
  name: string
  /** nível da gema usado na conta (o maior que o personagem pode usar) */
  level?: number
  /** DPS da skill sozinha, sem suporte */
  baseDps?: number
  /** melhor combinação achada */
  supports: string[]
  dps?: number
  /** DPS da mesma skill como está hoje na build (se ela estiver na build) */
  currentDps?: number
  /** o que falta para usar (só no grupo "Upgrade futuro") */
  missing?: string
  /** avisos de quebra: mana, spirit, skill desligada */
  breaks: string[]
}

export interface GemRankResult {
  mode: GemRankMode
  slots: number
  level?: number
  /** maior nível de gema de skill que o personagem usa */
  skillGemLevel?: number
  /** nível de gema de suporte bruta considerado */
  supportLevel?: number
  autoSupportLevel?: number
  usable: GemRankRow[]
  future: GemRankRow[]
  /** gemas de suporte testadas (as que o personagem pode usar, um tier de cada família) */
  supportsTested: number
  /** modo completo: quantos suportes (os melhores sozinhos de cada skill) entraram nas combinações */
  pool?: number
  cancelled: boolean
  seconds: number
}
