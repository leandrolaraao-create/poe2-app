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
  /** custo de mana por uso desta habilidade com os suportes acima (PoB) */
  manaCost?: number
  /** usos por segundo, mana livre e regeneração de mana por segundo com esta combinação (PoB) */
  speed?: number
  manaFree?: number
  manaRegen?: number
  /** DPS da mesma skill como está hoje na build (se ela estiver na build) */
  currentDps?: number
  /** o que falta para usar (só no grupo "Upgrade futuro") */
  missing?: string
  /** avisos de quebra: mana, spirit, skill desligada */
  breaks: string[]
  /** skills parceiras que aumentam o DPS desta (com os suportes acima), da que mais ajuda à que menos */
  pairs?: GemPair[]
}

export interface GemPair {
  partner: string
  /** nível da gema parceira usado na conta */
  level?: number
  dps?: number
  /** ganho sobre a skill com os suportes, sem a parceira (%) */
  pct?: number
  /** caixas da Configuração do PoB ligadas para a parceira (o PoB supõe que valem sempre) */
  checks: string[]
  /** custo de mana da parceira (por uso) e spirit livre com as duas */
  partnerManaCost?: number
  /** usos por segundo da parceira (sozinha) */
  partnerSpeed?: number
  /** mana livre e regeneração por segundo com as duas na build */
  manaFree?: number
  manaRegen?: number
  spiritFree?: number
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
  /** pares de skills testados (skill x parceira) */
  pairsTested?: number
  /** modo completo: quantos suportes (os melhores sozinhos de cada skill) entraram nas combinações */
  pool?: number
  cancelled: boolean
  seconds: number
}
