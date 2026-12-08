// Tipos do protocolo com a ponte Lua (engine/bridge.lua).
// Todo campo numérico é opcional: ausente = o PoB não calculou = "sem dado" na tela.

export type StatKey =
  | 'CombinedDPS' | 'TotalDPS' | 'TotalDot' | 'AverageHit' | 'Speed' | 'CritChance' | 'HitChance'
  | 'Life' | 'LifeUnreserved' | 'EnergyShield' | 'Mana' | 'ManaUnreserved' | 'ManaCost' | 'LifeCost' | 'ESCost'
  | 'FireResist' | 'ColdResist' | 'LightningResist' | 'ChaosResist'
  | 'MissingFireResist' | 'MissingColdResist' | 'MissingLightningResist' | 'MissingChaosResist'
  | 'FireResistOverCap' | 'ColdResistOverCap' | 'LightningResistOverCap' | 'ChaosResistOverCap'
  | 'Str' | 'Dex' | 'Int' | 'ReqStr' | 'ReqDex' | 'ReqInt'
  | 'Armour' | 'Evasion' | 'TotalEHP'
  | 'Spirit' | 'SpiritUnreserved' | 'EffectiveBlockChance' | 'EffectiveSpellBlockChance'
  | 'PhysicalMaximumHitTaken' | 'FireMaximumHitTaken' | 'ColdMaximumHitTaken' | 'LightningMaximumHitTaken' | 'ChaosMaximumHitTaken'
  | 'MinMaximumHitTaken'

export type Stats = Partial<Record<StatKey, number>>

export interface MainSkill {
  name?: string
  /** motivo dado pelo PoB quando a skill fica desligada (ex.: "This skill requires a Shield") */
  disableReason?: string
}

export interface ItemInfo {
  name?: string
  baseName?: string
  type?: string
  rarity?: string
  requirements: { level?: number; str?: number; dex?: number; int?: number }
  /** linhas que o PoB não entendeu */
  unsupportedLines: string[]
  /** propriedades calculadas pelo PoB, para conferir com o texto do jogo */
  props?: ItemProps
}

export interface ItemProps {
  armour?: number
  evasion?: number
  energyShield?: number
  physMin?: number
  physMax?: number
  attackRate?: number
  critChance?: number
  spirit?: number
  quality?: number
}

export interface BuildSummary {
  className?: string
  ascendancy?: string
  level?: number
  mainSkill?: MainSkill
  stats: Stats
  /** itens equipados nos slots de equipamento */
  equippedItems?: number
  /** grupos de gema */
  skillGroups?: number
  /** penalidade de resistência elemental da config do PoB; ausente = padrão do PoB (-60, fim de jogo) */
  resistPenalty?: number
}

export interface SkillGroup {
  index: number
  label: string
  enabled: boolean
  slot?: string
  mainActive?: number
  actives: { index: number; name?: string; disableReason?: string; CombinedDPS?: number }[]
}

export interface SkillList {
  mainGroup?: number
  groups: SkillGroup[]
}

export interface EquippedSlot {
  slot: string
  item?: ItemInfo
  raw?: string
}

/** Quem exige o maior requisito de cada atributo, segundo o PoB. */
export type ReqSources = Partial<Record<'Str' | 'Dex' | 'Int', { source: string; name?: string; slot?: string }>>

export interface SlotComparison {
  slot: string
  current?: ItemInfo
  after: Stats
  reqSourcesAfter?: ReqSources
  mainSkillAfter?: MainSkill
  /** DPS de cada skill acompanhada com este item (mesma ordem de CompareResult.tracked); ausente = sem dado */
  trackedAfter?: { dps?: number }[] | Record<string, never>
}

export interface TrackedSkillDps {
  group: number
  active: number
  name?: string
  /** DPS com o equipado; ausente = sem dado */
  before?: number
}

export interface CompareResult {
  item: ItemInfo
  before: Stats
  reqSourcesBefore?: ReqSources
  mainSkillBefore?: MainSkill
  /** nível do personagem na build */
  level?: number
  /** skills que a pessoa marcou para acompanhar */
  tracked?: TrackedSkillDps[] | Record<string, never>
  slots: SlotComparison[]
}

export interface Hello {
  pobVersion?: string
  bootSeconds?: number
  luaVersion?: string
}

export interface EngineCommands {
  hello: { params: Record<string, never>; result: Hello }
  load_xml: { params: { xml: string; name?: string }; result: BuildSummary }
  load_character_json: { params: { json: string }; result: BuildSummary }
  summary: { params: Record<string, never>; result: BuildSummary }
  skills: { params: Record<string, never>; result: SkillList }
  set_main_skill: { params: { group: number; active?: number }; result: BuildSummary }
  equipped: { params: Record<string, never>; result: EquippedSlot[] }
  compare: { params: { raw: string; slots?: Record<string, true>; track?: { group: number; active: number }[] }; result: CompareResult }
  set_config: { params: { name: 'resistancePenalty'; value: number | null }; result: BuildSummary }
  node_gains: { params: { maxDist: number }; result: NodeGains }
  base_info: { params: { names: string[] }; result: BaseInfo[] | Record<string, never> }
}

/** Ganho de cada nó da árvore ainda não pego (com o caminho até ele). Textos em inglês, dos dados da árvore do PoB. */
export interface NodeGains {
  before: Stats
  nodes: { id: number; name: string; type?: string; dist: number; stats: string[]; after: Stats }[]
}

/** Valores de base do PoB (sem mods nem qualidade). */
export interface BaseInfo {
  name: string
  type: string
  physMin?: number
  physMax?: number
  attackRate?: number
  critChance?: number
  reloadTime?: number
  armour?: number
  evasion?: number
  energyShield?: number
  spirit?: number
}
