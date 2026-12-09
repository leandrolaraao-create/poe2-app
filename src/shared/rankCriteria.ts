// Ordem de critérios do ranking da janela de análise, escolhida pelo usuário (09/12, pedido do Leandro).
// Sem peso inventado: o ranking compara um critério de cada vez, na ordem da lista; só passa ao próximo
// quando empata. Quebrar algo da build vem sempre antes de tudo. Pesos numéricos ficam para a nota da fase 4.
import type { SlotEvaluation } from './evaluate'
import type { StatKey } from './engine'

export type CriterionId =
  | 'dps' | 'ehp' | 'movimento' | 'vida' | 'es' | 'resist' | 'regen' | 'golpe'
  | 'armadura' | 'evasao' | 'bloqueio' | 'atordoamento' | 'mana' | 'spirit'

export interface Criterion {
  id: CriterionId
  label: string
  /** o que o número é, no PoB */
  help: string
}

export const CRITERIA: Criterion[] = [
  { id: 'dps', label: 'Dano por segundo da habilidade principal', help: 'CombinedDPS da habilidade principal no PoB' },
  { id: 'ehp', label: 'Vida efetiva', help: 'vida efetiva do PoB: junta vida, escudo de energia, resistências, armadura, evasão e bloqueio contra o inimigo da configuração' },
  { id: 'movimento', label: 'Velocidade de movimento', help: 'modificador de velocidade de movimento do PoB (em pontos percentuais)' },
  { id: 'vida', label: 'Vida máxima', help: 'Life do PoB' },
  { id: 'es', label: 'Escudo de energia', help: 'EnergyShield do PoB' },
  { id: 'resist', label: 'Resistências (soma)', help: 'soma da variação das resistências de fogo, frio, raio e caos, já contando o limite de cada uma' },
  { id: 'regen', label: 'Regeneração de vida', help: 'vida regenerada por segundo no PoB' },
  { id: 'golpe', label: 'Maior golpe aguentado', help: 'menor "maior golpe aguentado" entre os tipos de dano, no PoB' },
  { id: 'armadura', label: 'Armadura', help: 'Armour do PoB' },
  { id: 'evasao', label: 'Evasão', help: 'Evasion do PoB' },
  { id: 'bloqueio', label: 'Bloqueio', help: 'chance efetiva de bloqueio do PoB' },
  { id: 'atordoamento', label: 'Limite de atordoamento', help: 'StunThreshold do PoB' },
  { id: 'mana', label: 'Mana máxima', help: 'Mana do PoB' },
  { id: 'spirit', label: 'Espírito livre', help: 'espírito não reservado no PoB (Spirit)' }
]

/** padrão aprovado pelo Leandro em 09/12: (quebra) > DPS > EHP */
export const DEFAULT_RANK_ORDER: CriterionId[] = ['dps', 'ehp']

const STAT: Partial<Record<CriterionId, StatKey>> = {
  ehp: 'TotalEHP', vida: 'Life', es: 'EnergyShield', regen: 'LifeRegenRecovery', golpe: 'MinMaximumHitTaken', armadura: 'Armour',
  evasao: 'Evasion', bloqueio: 'EffectiveBlockChance', atordoamento: 'StunThreshold', mana: 'Mana', spirit: 'SpiritUnreserved'
}

export const isCriterion = (v: unknown): v is CriterionId => CRITERIA.some((c) => c.id === v)

/** só critérios conhecidos, sem repetir; vazia ou inválida = padrão */
export function sanitizeOrder(v: unknown): CriterionId[] {
  if (!Array.isArray(v)) return [...DEFAULT_RANK_ORDER]
  const out = [...new Set(v.filter(isCriterion))]
  return out.length ? out : [...DEFAULT_RANK_ORDER]
}

/** variação do critério nesta troca; undefined = sem dado */
export function criterionValue(e: SlotEvaluation, id: CriterionId): number | undefined {
  if (id === 'dps') return e.dps.diff
  if (id === 'movimento') { const d = e.diffs?.EffectiveMovementSpeedMod; return d === undefined ? undefined : d * 100 }
  if (id === 'resist') {
    const ds = e.resists.map((r) => r.diff).filter((d): d is number => typeof d === 'number')
    return ds.length ? ds.reduce((a, b) => a + b, 0) : undefined
  }
  const k = STAT[id]
  if (!k) return undefined
  if (id === 'vida') return e.life.diff ?? e.diffs?.Life
  if (id === 'es') return e.es.diff ?? e.diffs?.EnergyShield
  return e.diffs?.[k]
}
