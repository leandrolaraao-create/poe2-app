// Ordem de critérios do ranking da janela de análise, escolhida pelo usuário (09/12, pedido do Leandro).
// Sem peso inventado: o ranking compara um critério de cada vez, na ordem da lista; só passa ao próximo
// quando empata. Quebrar algo da build vem sempre antes de tudo. Pesos numéricos ficam para a nota da fase 4.
import type { SlotEvaluation } from './evaluate'
import type { StatKey } from './engine'

export type CriterionId =
  // fase 4b
  | 'nota'
  | 'dps' | 'ehp' | 'movimento' | 'vida' | 'es' | 'resist' | 'regen' | 'golpe'
  | 'armadura' | 'evasao' | 'bloqueio' | 'atordoamento' | 'mana' | 'spirit'
  // 09/12 (pedido do Leandro: todos os critérios possíveis)
  | 'dano-total' | 'dano-tempo' | 'dano-total-tempo' | 'sangramento' | 'ignicao' | 'veneno' | 'golpe-medio' | 'velocidade'
  | 'critico' | 'multi-critico' | 'acerto' | 'area' | 'projeteis'
  | 'res-fogo' | 'res-frio' | 'res-raio' | 'res-caos'
  | 'golpe-fisico' | 'golpe-fogo' | 'golpe-frio' | 'golpe-raio' | 'golpe-caos'
  // fase 4a
  | 'golpes'
  | 'bloqueio-magia' | 'deflexao' | 'evasao-corpo' | 'evasao-projetil'
  | 'regen-es' | 'recarga-es' | 'atraso-recarga-es' | 'regen-mana' | 'roubo-vida' | 'roubo-mana'
  | 'vida-livre' | 'mana-livre' | 'espirito-total' | 'custo-mana'
  | 'forca' | 'destreza' | 'inteligencia'

export type CriterionGroup = 'Ataque' | 'Defesa' | 'Resistências' | 'Maior golpe aguentado' | 'Recuperação' | 'Recursos' | 'Atributos' | 'Movimento'

export interface Criterion {
  id: CriterionId
  label: string
  /** o que o número é, no PoB */
  help: string
  group: CriterionGroup
  /** campo do PoB comparado (antes x depois da troca) */
  stat?: StatKey
  /** menor é melhor (ex.: custo de mana) */
  lower?: boolean
  /** multiplica a variação para mostrar (ex.: 100 = em pontos percentuais) */
  scale?: number
}

export const CRITERIA: Criterion[] = [
  { id: 'nota', label: 'Nota do item', help: 'peso do dano × variação % do dano por segundo + peso da defesa × variação % dos golpes do alvo aguentados (objetivo nas Configurações)', group: 'Ataque' },
  { id: 'dps', label: 'Dano por segundo da habilidade principal', help: 'CombinedDPS da habilidade principal no PoB', group: 'Ataque' },
  { id: 'dano-total', label: 'Dano por segundo de acerto', help: 'TotalDPS do PoB (acertos da habilidade principal)', group: 'Ataque', stat: 'TotalDPS' },
  { id: 'dano-tempo', label: 'Dano ao longo do tempo', help: 'TotalDot do PoB (dano contínuo da habilidade principal)', group: 'Ataque', stat: 'TotalDot' },
  { id: 'dano-total-tempo', label: 'Dano de efeitos (sangramento, ignição, veneno)', help: 'TotalDotDPS do PoB', group: 'Ataque', stat: 'TotalDotDPS' },
  { id: 'sangramento', label: 'Dano de sangramento', help: 'BleedDPS do PoB', group: 'Ataque', stat: 'BleedDPS' },
  { id: 'ignicao', label: 'Dano de ignição', help: 'IgniteDPS do PoB', group: 'Ataque', stat: 'IgniteDPS' },
  { id: 'veneno', label: 'Dano de veneno', help: 'PoisonDPS do PoB', group: 'Ataque', stat: 'PoisonDPS' },
  { id: 'golpe-medio', label: 'Dano médio por acerto', help: 'AverageHit do PoB', group: 'Ataque', stat: 'AverageHit' },
  { id: 'velocidade', label: 'Usos por segundo (ataque ou conjuração)', help: 'Speed do PoB', group: 'Ataque', stat: 'Speed' },
  { id: 'critico', label: 'Chance de acerto crítico', help: 'CritChance do PoB', group: 'Ataque', stat: 'CritChance' },
  { id: 'multi-critico', label: 'Bônus de dano crítico', help: 'CritMultiplier do PoB', group: 'Ataque', stat: 'CritMultiplier' },
  { id: 'acerto', label: 'Chance de acertar', help: 'HitChance do PoB', group: 'Ataque', stat: 'HitChance' },
  { id: 'area', label: 'Raio da área', help: 'AreaOfEffectRadius do PoB', group: 'Ataque', stat: 'AreaOfEffectRadius' },
  { id: 'projeteis', label: 'Número de projéteis', help: 'ProjectileCount do PoB', group: 'Ataque', stat: 'ProjectileCount' },
  { id: 'ehp', label: 'Vida efetiva', help: 'vida efetiva do PoB: junta vida, escudo de energia, resistências, armadura, evasão e bloqueio contra o inimigo da configuração', group: 'Defesa', stat: 'TotalEHP' },
  { id: 'vida', label: 'Vida máxima', help: 'Life do PoB', group: 'Defesa', stat: 'Life' },
  { id: 'es', label: 'Escudo de energia', help: 'EnergyShield do PoB', group: 'Defesa', stat: 'EnergyShield' },
  { id: 'armadura', label: 'Armadura', help: 'Armour do PoB', group: 'Defesa', stat: 'Armour' },
  { id: 'evasao', label: 'Evasão', help: 'Evasion do PoB', group: 'Defesa', stat: 'Evasion' },
  { id: 'evasao-corpo', label: 'Chance de evadir corpo a corpo', help: 'MeleeEvadeChance do PoB', group: 'Defesa', stat: 'MeleeEvadeChance' },
  { id: 'evasao-projetil', label: 'Chance de evadir projéteis', help: 'ProjectileEvadeChance do PoB', group: 'Defesa', stat: 'ProjectileEvadeChance' },
  { id: 'deflexao', label: 'Chance de deflexão', help: 'DeflectChance do PoB', group: 'Defesa', stat: 'DeflectChance' },
  { id: 'bloqueio', label: 'Bloqueio', help: 'chance efetiva de bloqueio do PoB', group: 'Defesa', stat: 'EffectiveBlockChance' },
  { id: 'bloqueio-magia', label: 'Bloqueio de feitiços', help: 'EffectiveSpellBlockChance do PoB', group: 'Defesa', stat: 'EffectiveSpellBlockChance' },
  { id: 'atordoamento', label: 'Limite de atordoamento', help: 'StunThreshold do PoB', group: 'Defesa', stat: 'StunThreshold' },
  { id: 'resist', label: 'Resistências (soma)', help: 'soma da variação das resistências de fogo, frio, raio e caos, já contando o limite de cada uma', group: 'Resistências' },
  { id: 'res-fogo', label: 'Resistência a fogo', help: 'FireResist do PoB (já com o limite)', group: 'Resistências' },
  { id: 'res-frio', label: 'Resistência a frio', help: 'ColdResist do PoB (já com o limite)', group: 'Resistências' },
  { id: 'res-raio', label: 'Resistência a raio', help: 'LightningResist do PoB (já com o limite)', group: 'Resistências' },
  { id: 'res-caos', label: 'Resistência a caos', help: 'ChaosResist do PoB (já com o limite)', group: 'Resistências' },
  { id: 'golpe', label: 'Maior golpe aguentado (o pior tipo)', help: 'menor "maior golpe aguentado" entre os tipos de dano, no PoB', group: 'Maior golpe aguentado', stat: 'MinMaximumHitTaken' },
  { id: 'golpes', label: 'Golpes do alvo aguentados', help: 'quantos golpes do alvo escolhido você aguenta, todos os tipos de dano juntos (TotalNumberOfHits do PoB, a base da vida efetiva)', group: 'Maior golpe aguentado', stat: 'TotalNumberOfHits' },
  { id: 'golpe-fisico', label: 'Maior golpe físico aguentado', help: 'PhysicalMaximumHitTaken do PoB', group: 'Maior golpe aguentado', stat: 'PhysicalMaximumHitTaken' },
  { id: 'golpe-fogo', label: 'Maior golpe de fogo aguentado', help: 'FireMaximumHitTaken do PoB', group: 'Maior golpe aguentado', stat: 'FireMaximumHitTaken' },
  { id: 'golpe-frio', label: 'Maior golpe de frio aguentado', help: 'ColdMaximumHitTaken do PoB', group: 'Maior golpe aguentado', stat: 'ColdMaximumHitTaken' },
  { id: 'golpe-raio', label: 'Maior golpe de raio aguentado', help: 'LightningMaximumHitTaken do PoB', group: 'Maior golpe aguentado', stat: 'LightningMaximumHitTaken' },
  { id: 'golpe-caos', label: 'Maior golpe de caos aguentado', help: 'ChaosMaximumHitTaken do PoB', group: 'Maior golpe aguentado', stat: 'ChaosMaximumHitTaken' },
  { id: 'regen', label: 'Regeneração de vida', help: 'vida regenerada por segundo no PoB', group: 'Recuperação', stat: 'LifeRegenRecovery' },
  { id: 'regen-es', label: 'Regeneração de escudo de energia', help: 'EnergyShieldRegenRecovery do PoB (por segundo)', group: 'Recuperação', stat: 'EnergyShieldRegenRecovery' },
  { id: 'recarga-es', label: 'Recarga de escudo de energia', help: 'EnergyShieldRecharge do PoB (por segundo)', group: 'Recuperação', stat: 'EnergyShieldRecharge' },
  { id: 'atraso-recarga-es', label: 'Atraso da recarga do escudo (menor é melhor)', help: 'EnergyShieldRechargeDelay do PoB (segundos)', group: 'Recuperação', stat: 'EnergyShieldRechargeDelay', lower: true },
  { id: 'regen-mana', label: 'Regeneração de mana', help: 'ManaRegenRecovery do PoB (por segundo)', group: 'Recuperação', stat: 'ManaRegenRecovery' },
  { id: 'roubo-vida', label: 'Roubo de vida', help: 'LifeLeechGainRate do PoB (por segundo)', group: 'Recuperação', stat: 'LifeLeechGainRate' },
  { id: 'roubo-mana', label: 'Roubo de mana', help: 'ManaLeechGainRate do PoB (por segundo)', group: 'Recuperação', stat: 'ManaLeechGainRate' },
  { id: 'mana', label: 'Mana máxima', help: 'Mana do PoB', group: 'Recursos', stat: 'Mana' },
  { id: 'mana-livre', label: 'Mana livre', help: 'ManaUnreserved do PoB', group: 'Recursos', stat: 'ManaUnreserved' },
  { id: 'vida-livre', label: 'Vida livre', help: 'LifeUnreserved do PoB', group: 'Recursos', stat: 'LifeUnreserved' },
  { id: 'spirit', label: 'Espírito livre', help: 'espírito não reservado no PoB (Spirit)', group: 'Recursos', stat: 'SpiritUnreserved' },
  { id: 'espirito-total', label: 'Espírito total', help: 'Spirit do PoB', group: 'Recursos', stat: 'Spirit' },
  { id: 'custo-mana', label: 'Custo de mana da habilidade principal (menor é melhor)', help: 'ManaCost do PoB', group: 'Recursos', stat: 'ManaCost', lower: true },
  { id: 'forca', label: 'Força', help: 'Str do PoB', group: 'Atributos', stat: 'Str' },
  { id: 'destreza', label: 'Destreza', help: 'Dex do PoB', group: 'Atributos', stat: 'Dex' },
  { id: 'inteligencia', label: 'Inteligência', help: 'Int do PoB', group: 'Atributos', stat: 'Int' },
  { id: 'movimento', label: 'Velocidade de movimento', help: 'modificador de velocidade de movimento do PoB (em pontos percentuais)', group: 'Movimento', stat: 'EffectiveMovementSpeedMod', scale: 100 }
]

export const CRITERION_GROUPS: CriterionGroup[] = ['Ataque', 'Defesa', 'Resistências', 'Maior golpe aguentado', 'Recuperação', 'Recursos', 'Atributos', 'Movimento']

/** padrão aprovado pelo Leandro em 09/12: (quebra) > DPS > EHP */
// fase 4b: a nota passa a ser o 1º critério padrão (o plano troca o critério provisório pela nota); quem já salvou a ordem fica com a dele
export const DEFAULT_RANK_ORDER: CriterionId[] = ['nota', 'dps', 'ehp']


export const isCriterion = (v: unknown): v is CriterionId => CRITERIA.some((c) => c.id === v)

/** só critérios conhecidos, sem repetir; vazia ou inválida = padrão */
export function sanitizeOrder(v: unknown): CriterionId[] {
  if (!Array.isArray(v)) return [...DEFAULT_RANK_ORDER]
  const out = [...new Set(v.filter(isCriterion))]
  return out.length ? out : [...DEFAULT_RANK_ORDER]
}

/** critérios de um slot: lista vazia vale (= só os gerais); inválida = vazia */
export function sanitizeSlotOrders(v: unknown): Record<string, CriterionId[]> {
  const out: Record<string, CriterionId[]> = {}
  if (!v || typeof v !== 'object') return out
  for (const [k, list] of Object.entries(v as Record<string, unknown>)) {
    if (typeof k !== 'string' || !Array.isArray(list)) continue
    const ids = [...new Set(list.filter(isCriterion))]
    if (ids.length) out[k] = ids
  }
  return out
}

/** ordem final de um slot: os critérios do slot primeiro, depois os gerais que faltam (pedido do Leandro, 09/12) */
export function slotOrder(general: CriterionId[], slot: CriterionId[] | undefined): CriterionId[] {
  if (!slot?.length) return general
  return [...slot, ...general.filter((id) => !slot.includes(id))]
}

/** variação do critério nesta troca; undefined = sem dado */
const RES_EL: Partial<Record<CriterionId, string>> = { 'res-fogo': 'Fire', 'res-frio': 'Cold', 'res-raio': 'Lightning', 'res-caos': 'Chaos' }

/** variação do critério nesta troca, já com o sinal de "maior é melhor"; undefined = sem dado */
export function criterionValue(e: SlotEvaluation, id: CriterionId): number | undefined {
  if (id === 'dps') return e.dps.diff
  if (id === 'nota') return e.nota?.valor
  if (id === 'resist') {
    const ds = e.resists.map((r) => r.diff).filter((d): d is number => typeof d === 'number')
    return ds.length ? ds.reduce((a, b) => a + b, 0) : undefined
  }
  const el = RES_EL[id]
  if (el) return e.resists.find((r) => r.element === el)?.diff
  if (id === 'vida') return e.life.diff ?? e.diffs?.Life
  if (id === 'es') return e.es.diff ?? e.diffs?.EnergyShield
  const c = CRITERIA.find((x) => x.id === id)
  if (!c?.stat) return undefined
  const d = e.diffs?.[c.stat]
  if (d === undefined) return undefined
  return d * (c.scale ?? 1) * (c.lower ? -1 : 1)
}
