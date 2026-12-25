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
  | 'EffectiveMovementSpeedMod' | 'LifeRegenRecovery' | 'StunThreshold'
  | 'CritMultiplier' | 'TotalDotDPS' | 'BleedDPS' | 'IgniteDPS' | 'PoisonDPS' | 'AreaOfEffectRadius' | 'ProjectileCount' | 'MeleeEvadeChance' | 'ProjectileEvadeChance' | 'DeflectChance' | 'EnergyShieldRegenRecovery' | 'EnergyShieldRecharge' | 'EnergyShieldRechargeDelay' | 'ManaRegenRecovery' | 'LifeLeechGainRate' | 'ManaLeechGainRate'
  // fase 3: aba Dano e defesa
  | 'ImpaleDPS' | 'CullMultiplier' | 'AverageDamage' | 'PhysicalHitAverage' | 'FireHitAverage' | 'ColdHitAverage' | 'LightningHitAverage' | 'ChaosHitAverage'
  | 'SpellEvadeChance' | 'SpellProjectileEvadeChance' | 'EffectiveProjectileBlockChance' | 'EffectiveSpellProjectileBlockChance'
  | 'AilmentThreshold' | 'StunAvoidChance' | 'EHPSurvivalTime' | 'LifeRecharge'
  | 'PhysicalEnemyDamage' | 'FireEnemyDamage' | 'ColdEnemyDamage' | 'LightningEnemyDamage' | 'ChaosEnemyDamage' | 'EnemyCritChance'
  // fase 4a
  | 'TotalNumberOfHits' | 'NumberOfDamagingHits'
  // E2: a medida da defesa da nota (golpes, tempo de sobrevivência ou a média dos dois; escolha na aba Critérios)
  | 'Defesa'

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
  /** slots de equipamento que o personagem tem (nomes do PoB: "Weapon 1", "Ring 2"…) */
  slots?: string[]
  /** grupos de gema */
  skillGroups?: number
  /** penalidade de resistência elemental da config do PoB; ausente = padrão do PoB (-60, fim de jogo) */
  resistPenalty?: number
  /** fase 3: o inimigo que o PoB usa na conta */
  alvo?: AlvoInfo
  /** 0.1.79: habilidades contadas com os estágios no máximo (canalizar e soltar), como o painel do jogo */
  estagios?: { nome: string; estagios: number }[] | Record<string, never>
  /** 0.1.85: partes da skill principal no dano no alvo (só skills da tabela engine/partes-skills.json) */
  danoPartes?: DanoParte[] | Record<string, never>
  /** 0.1.85: chave global "Dano no alvo" ligada no motor */
  danoNoAlvo?: boolean
  /** 0.1.91 (P1): chave Potencial ligada no motor e as caixas que o app ligou nesta conta */
  potencial?: boolean
  potencialLigadas?: { var: string; rotulo: string }[] | Record<string, never>
  /** 0.1.91 (P1b): empalamento extraído (regra do glossário oficial; o PoB não calcula). Já somado em CombinedDPS. */
  empalamento?: Empalamento
  /** 0.1.91 (P2): build inteira (já em CombinedDPS quando a chave está ligada) */
  /** 0.1.91 (P7): dano da skill de lacaio = por lacaio × lacaios ativos */
  lacaio?: { porLacaio: number; lacaios: number; total: number; nome?: string }
  inimigoAndando?: boolean
  /** 0.1.91 (P4 regra 3): segurar e soltar */
  rajada?: { porRajada: number; maximo: number; bonusPorAnterior: number; fator: number; dps: number; escolhido?: boolean }
  /** PoB 0.28: recompensas de missão da build antiga convertidas (nós da árvore 1_0, ou linhas na conta em árvore antiga).
   * linhas = escolhas sem nó equivalente, postas na Configuração. 'nenhuma' = build salva no PoB 0.28 sem recompensa marcada. */
  missoesConvertidas?: { modo: 'nos' | 'linhas' | 'nenhuma'; entradas?: { chave: string; linha: string }[]; nos?: { id: number; nome?: string; linha?: string }[]; semNo?: string[]; linhas?: string[]; motivo?: string }
  /** 0.1.91 (P7): skill que o PoB mostra como golpe médio. Usada à mão sem recarga = dano por segundo (golpe × usos/s);
   * com recarga, disparada ou canalizada segue como golpe (comoMedia + motivo). */
  mediaPorSegundo?: { golpe?: number; usosPorSeg?: number; dps?: number; nome?: string; comoMedia?: boolean; motivo?: string }
  /** 0.1.91 (P8): segundos de mana lançando sem parar */
  mana?: { segundos?: number; custoPorSeg: number; sustenta?: boolean }
  buildInteira?: { total: number; principal: number; soMarcados?: boolean; partes: { grupo: number; nome: string; dps: number; principal?: boolean; soma?: boolean; motivo?: string }[] }
  /** 0.1.88: o app ligou a mana cheia (chave "Como no painel do jogo"; caixa do PoB não marcada nem desmarcada) */
  manaCheia?: boolean
  /** 0.1.88: nada equipado na mão principal (Weapon 1) */
  semArma?: boolean
  /** E1: versão da árvore da build (ex. "0_5") e a mais nova que o motor tem (ex. "1_0") */
  arvore?: { atual?: string; ultima?: string }
  /** E1: resultado de tree_convert */
  conversao?: { de: string; para: string; perdidos: { id: number; name: string }[] | Record<string, never> }
}

/** As 4 opções da caixa "Is the enemy a Boss?" do PoB */
export type EnemyType = 'None' | 'Boss' | 'Pinnacle' | 'Uber'
export const ENEMY_TYPES: EnemyType[] = ['None', 'Boss', 'Pinnacle', 'Uber']

export interface AlvoInfo {
  tipo?: EnemyType
  nivel?: number
  /** o nível veio da Configuração (senão é o padrão do PoB) */
  nivelDaConfig?: boolean
  /** resistFogo, resistFrio, resistRaio, resistCaos, armadura, evasao */
  valores?: Record<string, number>
  /** quais valores a pessoa digitou na Configuração (o resto é o padrão do PoB para o tipo) */
  daConfig?: Record<string, boolean>
}

export interface SkillGroup {
  index: number
  label: string
  enabled: boolean
  slot?: string
  mainActive?: number
  actives: {
    index: number
    name?: string
    disableReason?: string
    CombinedDPS?: number
    /** 0.1.79: dano de golpe por segundo, golpe médio e dano contínuo do PoB (contra o alvo escolhido) */
    TotalDPS?: number
    AverageHit?: number
    TotalDotDPS?: number
    /** o PoB mostra como golpe médio: o CombinedDPS é o de um golpe, não por segundo */
    golpe?: boolean
    Speed?: number
    /** 0.1.79: o que o painel de habilidade do jogo mostra: sem o inimigo e sem dano contínuo */
    painel?: { golpe: number; dps?: number }
  }[]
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
  load_xml: { params: { xml: string; name?: string; doZero?: boolean }; result: BuildSummary }
  load_character_json: { params: { json: string }; result: BuildSummary }
  summary: { params: Record<string, never>; result: BuildSummary }
  skills: { params: Record<string, never>; result: SkillList }
  set_main_skill: { params: { group: number; active?: number }; result: BuildSummary }
  /** troca = inclui o segundo conjunto de armas */
  equipped: { params: { troca?: boolean }; result: EquippedSlot[] }
  joias_na_arvore: { params: Record<string, never>; result: EquippedSlot[] }
  gem_catalog: { params: { supportLevel?: number }; result: GemCatalog }
  base_arma: { params: { type: string; level: number }; result: { name?: string } }
  from_planner: { params: Record<string, unknown> & { level?: number }; result: PlannerConv }
  gem_actives: { params: { ids: string[] }; result: ComboResult[] | Record<string, never> }
  gem_singles: { params: { active: string; candidates: string[] }; result: { base: ComboResult; singles: ComboResult[] | Record<string, never> } }
  gem_combos: { params: { active: string; combos: string[][] }; result: ComboResult[] | Record<string, never> }
  gem_pairs: { params: { active: string; supports: string[]; partners: string[] }; result: { base: ComboResult; pairs: ComboResult[] | Record<string, never> } }
  support_ranking: { params: { seconds?: number }; result: SupportRanking }
  /** fase 9: mods de item que nascem na base de cada slot, o de maior nível de cada grupo até `level` (padrão: nível do personagem) */
  mod_catalog: { params: { level?: number }; result: import('./modRank').ModCatalog }
  /** fase 9: o item do slot com cada mod a mais, calculado no lugar; base = devolve também os números de antes */
  mod_gains: { params: { slot: string; base?: boolean; mods: { id: string; lines: string[] }[]; tracks?: { group: number; active: number }[] }; result: import('./modRank').ModGainsResult }
  /** fase 12a: montagem manual */
  classes: { params: Record<string, never>; result: import('./montar').ClassList }
  new_build: { params: { classId: number; ascendClassId: number; level: number }; result: BuildSummary }
  set_level: { params: { level: number }; result: BuildSummary }
  asc_set: { params: { ascendClassId: number }; result: BuildSummary }
  asc_list: { params: Record<string, never>; result: { current?: number; ascendancies: { id: number; name: string }[] | Record<string, never> } }
  gem_groups: { params: Record<string, never>; result: import('./montar').GemGroups }
  gem_group_set: { params: { group?: number; gems: import('./montar').GemEdit[] }; result: BuildSummary }
  /** 0.1.107: guarda o grafo de condições no motor (não precisa de build aberta) */
  grafo_condicoes: { params: { data: string }; result: { ok: boolean } }
  gem_group_remove: { params: { group: number }; result: BuildSummary }
  unequip: { params: { slot: string }; result: BuildSummary }
  export_xml: { params: Record<string, never>; result: { xml: string } }
  /** fase 12b: árvore passiva */
  tree_state: { params: Record<string, never>; result: import('./montar').TreeState }
  tree_gains: { params: { ids: number[]; tracks?: { group: number; active: number }[] }; result: import('./montar').TreeGains }
  tree_alloc: { params: { id: number; attr?: number }; result: BuildSummary }
  tree_dealloc: { params: { id: number }; result: BuildSummary }
  tree_attr: { params: { id: number; attr: number }; result: BuildSummary }
  /** fase 15a: um passo da árvore automática (aplica o melhor nó no motor) */
  /** fase 15b: uma troca (tira um nó fraco e pega outro), feita no motor se melhorar de fato */
  tree_swap_step: { params: { free: number; maxDist?: number; maxRemove?: number; skip?: string[]; lock?: number[]; tracks?: { group: number; active: number }[]; pesos: { dano: number; defesa: number }; metas: import('./montar').TreeMetas }; result: import('./montar').TreeSwapStep }
  tree_attr_step: { params: { lock?: number[]; tracks?: { group: number; active: number }[]; pesos: { dano: number; defesa: number }; metas: import('./montar').TreeMetas }; result: import('./montar').TreeAttrStep }
  /** fase 15c: etapas da build de referência e o perfil de uma etapa */
  ref_sets: { params: Record<string, never>; result: import('./montar').RefSets }
  ref_profile: { params: { spec?: number; itemSet?: number | string; skillSet?: number | string; configSet?: number | string }; result: import('./montar').RefProfile }
  tree_auto_step: { params: { budget: number; asc?: boolean; maxDist?: number; varredura?: boolean; tracks?: { group: number; active: number }[]; pesos: { dano: number; defesa: number }; metas: import('./montar').TreeMetas }; result: import('./montar').TreeAutoStep }
  /** fase 15d: suportes e mods de item automáticos (um passo por vez, aplicado no motor) */
  support_auto_prepare: { params: { tracks?: { group: number; active: number }[]; keep?: boolean; keepIds?: string[] }; result: import('./itemAuto').SupportPrepare }
  support_auto_step: { params: { tracks?: { group: number; active: number }[]; metas: import('./itemAuto').AutoMetas; pesos: { dano: number; defesa: number }; slots: number; supportLevel?: number; linhagem?: boolean; proibidos?: string[] }; result: import('./itemAuto').SupportStep }
  support_upgrade: { params: { tracks?: { group: number; active: number }[]; metas: import('./itemAuto').AutoMetas; pesos: { dano: number; defesa: number }; supportLevel?: number; keepIds?: string[] }; result: { trocas: import('./itemAuto').SupportTroca[] | Record<string, never>; after?: Record<string, number>; dps?: (number | false)[] | Record<string, never> } }
  support_zero: { params: { tracks?: { group: number; active: number }[] }; result: { zero: { id: string; name: string }[] | Record<string, never> } }
  support_snapshot: { params: { tracks?: { group: number; active: number }[] }; result: { id: number } }
  support_restore: { params: { tracks?: { group: number; active: number }[]; id: number }; result: { ok: boolean } }
  item_auto_prepare: { params: { tracks?: { group: number; active: number }[]; slots: string[] }; result: import('./itemAuto').ItemPrepare }
  item_auto_step: { params: { tracks?: { group: number; active: number }[]; metas: import('./itemAuto').AutoMetas; pesos: { dano: number; defesa: number }; level?: number; range?: number; maxEval?: number }; result: import('./itemAuto').ItemStep }
  item_molds: { params: { slots?: string[] }; result: { molds: import('./itemAuto').Mold[] | Record<string, never> } }
  unique_auto_prepare: { params: { slots: string[]; jewels?: boolean; range?: number; keepUniques?: boolean; modo?: import('./itemAuto').ModoUnicos; proibidos?: string[] }; result: import('./itemAuto').UniquePrepare }
  unique_custo: { params: { tracks?: { group: number; active: number }[]; metas: import('./itemAuto').AutoMetas; pesos: { dano: number; defesa: number }; level?: number; maxEval?: number }; result: import('./itemAuto').UniqueCusto }
  unique_names: { params: Record<string, never>; result: { uniques: { name: string; type?: string }[] | Record<string, never> } }
  /** 0.1.91 (P0b): auditoria de cobertura (trade e dados do jogo x PoB deste motor); só lê */
  cobertura_dados: {
    params: { unicos?: { name: string; type?: string }[]; gemas?: { id: string; name?: string; ge?: string[] }[]; nos?: string[]; mods?: string[] }
    result: {
      unicosSemPoB: { name: string; type?: string }[] | Record<string, never>
      unicosSoNoPoB: string[] | Record<string, never>
      gemasSemPoB: { id: string; name?: string; efeitos: { id: string; temEfeito: boolean }[] | Record<string, never> }[] | Record<string, never>
      nosSemPoB: string[] | Record<string, never>
      nosSoNoPoB: number
      modsSoNoPoB: number
      modsSoNoPoBExemplos: string[] | Record<string, never>
    }
  }
  unique_auto_step: { params: { tracks?: { group: number; active: number }[]; metas: import('./itemAuto').AutoMetas; pesos: { dano: number; defesa: number }; level?: number; maxEval?: number }; result: import('./itemAuto').UniqueStep }
  unique_list: { params: Record<string, never>; result: { uniques: import('./itemAuto').UniquePosto[] | Record<string, never> } }
  buff_auto_prepare: { params: { tracks?: { group: number; active: number }[]; keep?: boolean; keepIds?: string[] }; result: import('./itemAuto').BuffPrepare }
  buff_auto_step: { params: { tracks?: { group: number; active: number }[]; metas: import('./itemAuto').AutoMetas; pesos: { dano: number; defesa: number }; maxSkills?: number; supportLevel?: number }; result: import('./itemAuto').BuffStep }
  buff_list: { params: Record<string, never>; result: { grupos: import('./itemAuto').BuffGrupo[] | Record<string, never>; spiritLivre?: number } }
  buff_set: { params: { off?: number[]; add?: { id: string; level?: number; supports?: { id: string; level?: number }[] }[] }; result: BuildSummary }
  item_mold_apply: { params: { molds: { slot: string; mods: { list: 'prefixes' | 'suffixes'; modId: string; range?: number }[] }[] }; result: BuildSummary }
  support_set: { params: { group: number; supports: { id: string; level?: number }[] }; result: BuildSummary }
  /** fase 15e: peças-chave (teste de remoção de cada peça e de pares candidatos) */
  set_focus: { params: { key: string }; result: { key: string } }
  set_como_jogo: { params: { on: boolean }; result: { on: boolean; summary?: BuildSummary } }
  /** fase 5: números dos painéis do jogo e o teste de cada suspeita (só leitura) */
  calibracao: { params: { group?: number; active?: number; seconds?: number }; result: import('./calibracao').CalibracaoRaw }
  set_dano_alvo: { params: { on: boolean }; result: { on: boolean; summary?: BuildSummary } }
  /** simplificação 24/12: dano, área e propagação da skill X e os suportes que cabem nela, medidos nessas saídas (só leitura) */
  propagacao: { params: { tracks: { group: number; active: number }[]; pesoDano?: number; slots?: number; travados?: boolean; supportLevel?: number; seconds?: number }; result: import('./propagacao').DapResult }
  set_rajada: { params: { n: number | null }; result: { n?: number; summary?: BuildSummary } }
  /** 0.1.91 (P0b parte 3): complemento de únicos que o PoB não tem, só com texto de item real (Ctrl+C ou anúncio do trade) */
  unicos_complemento: { params: { itens: { fonte: 'ctrlc' | 'trade'; texto: string }[] }; result: { aceitos: { nome: string; base?: string; fonte: string }[]; recusados: { nome?: string; motivo: string }[]; total: { nome: string; base?: string; fonte: string }[] } }
  set_inimigo_andando: { params: { on: boolean }; result: { on: boolean; summary?: BuildSummary } }
  set_build_inteira: { params: { on: boolean }; result: { on: boolean; summary?: BuildSummary } }
  set_potencial: { params: { on: boolean }; result: { on: boolean; summary?: BuildSummary } }
  potencial_info: { params: { data?: string; dataPath?: string }; result: PotencialInfo }
  /** E5a: detector de pacotes (só leitura) */
  pacotes_empalamento: { params: { tracks?: { group: number; active: number }[]; minDano?: number; minDefesa?: number; maxMedidas?: number; maxCards?: number }; result: import('./pacotes').PacotesGrafoResult & { motivo?: string } }
  pacotes_soma: { params: { tracks?: { group: number; active: number }[]; minDano?: number; minDefesa?: number; maxMedidas?: number; maxCards?: number; porGema?: number }; result: import('./pacotes').PacotesGrafoResult & { motivo?: string } }
  pacotes_grafo: { params: { tracks?: { group: number; active: number }[]; condData?: string; minDano?: number; minDefesa?: number; maxMedidas?: number; maxCards?: number }; result: import('./pacotes').PacotesGrafoResult }
  pacotes: { params: { tracks: { group: number; active: number }[]; maxPecas?: number }; result: import('./pacotes').PacotesResult }
  /** varredura por mecânica (únicos até o nível e nós que tocam as mecânicas da skill X), só leitura */
  varredura: { params: { tracks: { group: number; active: number }[]; level?: number; maxCusto?: number; maxEval?: number; pesos?: { dano: number; defesa: number } }; result: import('./varredura').VarreduraResult }
  /** E3: regras do app (stats dos dados do jogo que o PoB não lê) e o estado de cada uma */
  regras: { params: Record<string, never>; result: { regras: { id: string; stat: string; fonte: string; texto: string; valor?: number; ativa?: boolean; aposentada?: string }[] | Record<string, never> } }
  /** E2: medida da defesa na nota (golpes, tempo de sobrevivência ou média) */
  set_defense: { params: { modo: 'golpes' | 'tempo' | 'media' }; result: { modo: string } }
  tree_model: { params: { tracks?: { group: number; active: number }[]; pesos: { dano: number; defesa: number }; maxDist?: number; fixos?: number[]; fixosPegos?: boolean }; result: import('./treeSolver').TreeModel }
  tree_set: { params: { nodes: { id: number; attr?: number }[]; soltosOk?: number[] }; result: BuildSummary }
  /** E1: versão da árvore da build e a mais nova */
  tree_version: { params: Record<string, never>; result: { atual: string; ultima: string } }
  /** E1: passa a build para a árvore mais nova (nós que não existem mais saem) */
  tree_convert: { params: Record<string, never>; result: BuildSummary }
  /** E1: skills das tracks que exigem cargas (o PoB não confere) e os nós que tiram a exigência (pegos e não pegos) */
  exige_cargas: { params: { tracks?: { group: number; active: number }[] }; result: import('./cargas').ExigeCargas }
  tree_measure: { params: { tracks?: { group: number; active: number }[]; pesos: { dano: number; defesa: number }; metas: import('./treeSolver').SolverOpts['metas']; ref?: Record<string, number | undefined> }; result: import('./treeSolver').Medida }
  pecas_chave: { params: { tracks?: { group: number; active: number }[]; pesos: { dano: number; defesa: number }; condData?: string; dataPath?: string; maxPares?: number }; result: import('./pecas').PecasResult }
  /** fase 10: nós da ascensão atual (pegar, tirar, trocar), com o dano de cada skill pedida */
  ascend_gains: { params: { tracks?: { group: number; active: number }[] }; result: import('./ascRank').AscGains }
  compare: { params: { raw: string; slots?: Record<string, true>; track?: { group: number; active: number }[] }; result: CompareResult }
  /** fase 11: pesos por mod (busca por peso do PoB2) num lugar; raw = a peça da pessoa (base de reserva e soma atual) */
  peso_mods: { params: { slot: string; raw?: string; corrompidos?: boolean }; result: import('./compraAlvo').PesoModsResult }
  /** fase 11: vários itens no mesmo lugar, números do PoB antes e com cada um */
  /** linhas do item que não mudam nenhum número mostrado: sem[i] = o item sem aquela linha (linha conta a partir de 1) */
  compare_linhas: { params: { raw: string; track?: { group: number; active: number }[]; sem: string[]; mostrados: StatKey[] }; result: { iguais: { linha: number; slot: string }[] | Record<string, never> } }
  compare_lista: { params: { slot: string; raws: string[] }; result: { slot: string; before: Stats; itens: ({ name?: string; baseName?: string; after?: Stats; unsupported?: string[] | Record<string, never>; error?: string } | null)[] | Record<string, never> } }
  /** caixas liga/desliga do grafo de condições só ficam liberadas depois de um `conditions` */
  set_config: { params: { name: 'resistancePenalty'; value: number | null } | { name: 'enemyIsBoss'; value: EnemyType | null } | { name: string; value: boolean | null }; result: BuildSummary }
  /** dataPath = caminho do condicoes.json, ou data = o texto dele; depois de carregado, pode vir vazio */
  conditions: { params: { dataPath?: string; data?: string }; result: ConditionsReport }
  roteiro_ref: { params: { tracks?: { group: number; active: number }[]; pesos: { dano: number; defesa: number } }; result: import('./roteiro').RoteiroRef }
  conditions_honest: { params: { dataPath?: string; data?: string; ligar?: boolean }; result: { desligadas: ConditionBoxOff[] | Record<string, never>; ligadas: ConditionBoxOn[] | Record<string, never>; summary: BuildSummary } }
  conditions_supported: { params: { dataPath?: string; data?: string; todas?: boolean }; result: { caixas: ConditionSupported[] | Record<string, never> } }
  conditions_apply: { params: { dataPath?: string; data?: string }; result: { ligadas: ConditionBoxOn[] | Record<string, never>; summary: BuildSummary } }
  /** linhas condicionais de nós não pegos (ids) e de um item novo (texto em inglês), contra a build atual */
  conditions_keys: { params: { dataPath?: string; data?: string; nodes?: number[]; raw?: string }; result: { nodes: { id: number; linhas: ConditionLine[] }[] | Record<string, never>; item: ConditionLine[] | Record<string, never> } }
  /** dano por segundo com cada caixa "pode-ligar" ligada sozinha (o PoB supõe 100% do tempo) */
  conditions_gain: { params: { dataPath?: string; data?: string }; result: ConditionsReport & { ganhos: ConditionGain[] | Record<string, never> } }
  /** "Por que esse número?": a conta do PoB e a origem de cada parte; raw + slot = com o item trocado */
  explain: { params: { stat: ExplainStat; raw?: string; slot?: string }; result: Explanation }
  /** fase 4a: golpes do alvo que você aguenta, todos os tipos juntos e um tipo de cada vez */
  golpes: { params: Record<string, never>; result: Golpes }
  equip: { params: { raw: string; slot: string }; result: BuildSummary }
  node_gains: { params: { maxDist: number }; result: NodeGains }
  base_info: { params: { names: string[] }; result: BaseInfo[] | Record<string, never> }
}

/**
 * Grafo de condições (src/shared/data/condicoes.json). Para cada linha da build que depende de um estado:
 * - ativo: o PoB já conta a condição;
 * - pode-ligar: a build aplica o estado e o PoB tem caixa liga/desliga (conditions_apply liga);
 * - fonte-sem-caixa: a build aplica o estado, mas o PoB não tem caixa simples;
 * - inativo: nada na build aplica o estado (a linha não rende nada);
 * - sem-dado: o PoB não calcula esta linha.
 * Textos em inglês (dados do PoB); estadoPt vem do trade oficial.
 */
export type ConditionStatus = 'ativo' | 'pode-ligar' | 'fonte-sem-caixa' | 'inativo' | 'sem-dado'
export interface ConditionSource {
  tipo: 'arvore' | 'item' | 'habilidade' | 'suporte'
  nome?: string
  id?: number
  slot?: string
  /** linha do item como está na build */
  linha?: string
}
export interface ConditionApplier {
  /** linha do jogo que aplica o estado (catálogo) */
  texto?: string
  /** ou o número do PoB que prova (ex.: IgniteChanceOnHit) */
  pob?: string
  valor?: number
  /** duração do estado que o PoB calcula para a habilidade (s), quando existe */
  duracao?: number
  duracaoPob?: string
  /** acertos (ou usos) por segundo da habilidade no PoB */
  usosPorSeg?: number
  origem: ConditionSource
}
export interface ConditionLine {
  estado: string
  estadoPt?: string
  texto: string
  origem: ConditionSource
  status: ConditionStatus
  caixas?: { var: string; rotulo: string; ligada: boolean }[] | Record<string, never>
  aplicadores?: ConditionApplier[]
}
export interface ConditionsReport {
  linhas: ConditionLine[] | Record<string, never>
  /** caixas da Configuração ligadas sem nada na build que aplique o estado */
  caixasSemFonte: { var: string; rotulo: string; estados: string[] }[] | Record<string, never>
}
export interface ConditionGain {
  var: string
  rotulo: string
  estado: string
  before?: number
  after?: number
}
/** caixa que a Configuração honesta desligou: ligada na build, sem nada que aplique o estado */
export interface ConditionBoxOff { var: string; rotulo: string; estados: string[] | Record<string, never> }
/** caixa ligada que a build sustenta (ou não: aplicadores vazio), com quem aplica cada estado */
export interface ConditionSupported { var: string; rotulo: string; estados: string[] | Record<string, never>; aplicadores: ConditionApplier[] | Record<string, never>; ligada?: boolean }
export interface ConditionBoxOn {
  var: string
  rotulo: string
  estado: string
  linha: string
  aplicadores?: ConditionApplier[]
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

/** Números de requisito/recurso depois de uma troca (do PoB). */
export type ReqStats = Partial<Record<'Str' | 'Dex' | 'Int' | 'ReqStr' | 'ReqDex' | 'ReqInt' | 'SpiritUnreserved' | 'ManaUnreserved' | 'ManaCost' | 'LifeUnreserved' | 'LifeCost', number>>

export interface SupportSwap {
  /** suporte que sai desta skill (vai para a outra) */
  out: string
  /** suporte que entra (vem da outra skill) */
  in: string
  fromGroup: number
  fromSkill?: string
  /** DPS desta skill com a troca */
  dps?: number
  /** DPS da outra skill antes e depois (ela recebe o suporte que saiu) */
  otherBefore?: number
  otherDps?: number
  disableReason?: string
  after: ReqStats
}

export interface SkillSupports {
  group: number
  name?: string
  dps?: number
  disableReason?: string
  /** suportes ligados nesta skill e o DPS dela sem cada um */
  supports: { index: number; name: string; dpsWithout?: number }[] | Record<string, never>
  swaps: SupportSwap[] | Record<string, never>
}

export interface SupportRanking {
  skills: SkillSupports[] | Record<string, never>
  /** true = o tempo acabou antes de testar tudo */
  partial: boolean
  seconds?: number
  before: ReqStats
}

/** Gema do banco do PoB, no maior nível que o personagem pode usar (cenário declarado). */
export interface GemInfo {
  id: string
  name: string
  support: boolean
  /** nível da gema que o personagem pode usar; ausente = nível do personagem ainda não libera */
  level?: number
  /** nível de personagem que libera a gema (quando ainda não libera) */
  needLevel?: number
  /** suporte: nível da gema de suporte bruta que ele pede (tier) quando passa do escolhido */
  needSupportGem?: number
  req: { str: number; dex: number; int: number }
  missing?: { str?: number; dex?: number; int?: number }
  usable: boolean
  tags?: string
  /** tier da gema no jogo (0 = não cai como gema comum: linhagem, skill de item, antiga) */
  tier?: number
  /** correção 11: tipos de arma que a skill aceita (weaponTypes do PoB) */
  weaponTypes?: string[]
}

export interface GemCatalog {
  level?: number
  /** maior nível de gema de skill que o personagem usa */
  skillGemLevel?: number
  /** nível de gema de suporte bruta considerado (tier máximo dos suportes) */
  supportLevel?: number
  /** o mesmo, calculado pelo nível do personagem (padrão) */
  autoSupportLevel?: number
  attrs: { Str?: number; Dex?: number; Int?: number }
  actives: GemInfo[] | Record<string, never>
  supports: GemInfo[] | Record<string, never>
  /** maior número de suportes numa skill da build hoje */
  maxSupports: number
  spiritFree?: number
  manaFree?: number
}

export interface ComboResult {
  id?: string
  dps?: number
  disableReason?: string
  manaCost?: number
  manaFree?: number
  spiritFree?: number
  /** usos por segundo da habilidade (Speed do PoB) */
  speed?: number
  /** mana regenerada por segundo (ManaRegenRecovery do PoB) */
  manaRegen?: number
  /** pares de skills: caixas da Configuração do PoB ligadas para a parceira (rótulo do PoB, em inglês) */
  checks?: string[]
  error?: string
}

export type ExplainStat = 'CombinedDPS' | 'Life' | 'EnergyShield' | 'Mana' | 'Spirit' | 'ManaRegenRecovery' | 'FireResist' | 'ColdResist' | 'LightningResist' | 'ChaosResist'
  // fase 3 (aba Dano e defesa)
  | 'TotalDPS' | 'AverageHit' | 'AverageDamage' | 'Speed' | 'CritChance' | 'CritMultiplier' | 'HitChance' | 'TotalDotDPS' | 'IgniteDPS' | 'BleedDPS' | 'PoisonDPS'
  | 'Armour' | 'Evasion' | 'MeleeEvadeChance' | 'ProjectileEvadeChance' | 'SpellEvadeChance' | 'EffectiveBlockChance' | 'EffectiveSpellBlockChance' | 'DeflectChance'
  | 'TotalEHP' | 'TotalNumberOfHits' | 'PhysicalMaximumHitTaken' | 'FireMaximumHitTaken' | 'ColdMaximumHitTaken' | 'LightningMaximumHitTaken' | 'ChaosMaximumHitTaken'
  | 'LifeRegenRecovery' | 'EnergyShieldRegenRecovery' | 'EnergyShieldRecharge' | 'StunThreshold' | 'EffectiveMovementSpeedMod'
/** 0.1.85: uma parte da skill (conjunto de stats do PoB) e o que o app fez com ela no dano no alvo */
export interface DanoParte {
  indice: number
  /** 0.1.91 (P4): limite de instâncias (máximo ao mesmo tempo / tempo de vida) */
  /** 0.1.91 (P4 regra 1): estado de acúmulo: fração dos golpes que gera o estado */
  taxa?: { acumuloPorGolpe: number; golpesPorEstado?: number; fracao: number; pob: string; teto?: string }
  limite?: { maximo: number; stat?: string; vida: number; usosPorSeg: number; porSeg: number }
  rotulo?: string
  /** principal | soma | condicao | repeticao | outros_alvos | alternativa | sem_dado */
  tipo: string
  dps?: number
  /** entrou na soma */
  conta?: boolean
  motivo?: string
  estado?: string
  estadoAtivo?: boolean
  modo?: 'adiciona' | 'substitui'
  hipotese?: boolean
  golpesPorSegundo?: number
  /** 0.1.113: golpe final de sequência: só o efeito que fica no alvo conta (o golpe continua sem dado) */
  efeitos?: { tipo: 'Bleed' | 'Ignite'; dps: number; duracao: number; volta: number }[]
}

/** Resposta do explain: tudo vem do PoB (breakdown da aba Calcs e a origem que o PoB guarda em cada mod). */
export interface Explanation {
  stat: ExplainStat
  value?: number
  pobVersion?: string
  skill?: MainSkill
  /** linhas da conta como o PoB escreve (inglês, sem cores) */
  conta: string[] | Record<string, never>
  /** só no dano por segundo: as partes que o PoB soma ou multiplica */
  partes: { nome: string; valor: number; op: '=' | '+' | 'x' }[] | Record<string, never>
  fontes: { tipo: 'BASE' | 'INC' | 'MORE'; mod: string; valor: number; origem: string; no?: number; nome?: string; /** E3: linha posta por uma regra do app */ regra?: string }[] | Record<string, never>
  config: { var: string; rotulo: string; valor: string }[] | Record<string, never>
  naoEntendidas: { slot: string; item: string; linha: string }[] | Record<string, never>
  /** 0.1.85: dano no alvo: as partes da skill (value passa a ser a soma) e o número do PoB só da parte 1 */
  danoPartes?: DanoParte[] | Record<string, never>
  valorPoB?: number
}

export type TipoDano = 'Physical' | 'Fire' | 'Cold' | 'Lightning' | 'Chaos'
/** Golpes aguentados (TotalNumberOfHits do PoB: com evasão, bloqueio etc.; semEvitar = NumberOfDamagingHits).
 * Ausente = o PoB deu infinito (o alvo não tem esse dano) ou não calculou. */
export interface Golpes {
  misto: { golpes?: number; semEvitar?: number; tempo?: number }
  tipos: { tipo: TipoDano; golpes?: number; semEvitar?: number; danoPorGolpe?: number; tomadoPorGolpe?: number }[] | Record<string, never>
}

/** 0.1.77: resultado do from_planner (arquivo .build -> build do PoB) */
export interface PlannerConv {
  xml: string
  faltam: string[] | Record<string, never>
  avisos?: string[] | Record<string, never>
  nivelMinimo?: number
  nivel: number
  nivelAuto?: boolean
  planejados?: { id: number; nome: string }[] | Record<string, never>
  /** 0.1.91: nós depois do 1º repetido do arquivo (lista que o .build não diz o que é); fora da árvore */
  segundaLista?: { id: number; nome: string }[] | Record<string, never>
  papeis?: { nome: string; dps: number; area: boolean; principal: boolean }[] | Record<string, never>
  pontos: { used: number; levelMax: number; weaponSet1: number; weaponSet2: number }
}

/** 0.1.91 (P1): uma caixa de estado na cadeia da build: quem consome (depende do estado) e quem produz (fonte) */
export interface PotencialEstado {
  var: string
  rotulo: string
  estado?: string
  consumidores: { nome: string; tipo: string }[] | Record<string, never>
  fontes: { nome: string; motivo?: string }[] | Record<string, never>
  /** valor que a pessoa marcou no PoB (o app respeita); ausente = o app decide */
  caixaDaPessoa?: boolean
  ligadaPeloApp: boolean
}
/** 0.1.91 (P1): resposta do potencial_info: tudo ligado (teto) x piso (sem as caixas do Potencial) */
export interface PotencialInfo {
  on: boolean
  dpsTudoLigado?: number
  dpsPiso?: number
  contraChefe: boolean
  estados: PotencialEstado[] | Record<string, never>
}
/** 0.1.91 (P1): "depende de X" de uma peça (nó da árvore etc.), com a fonte que a build já tem (se tem) */
export interface Depende { var: string; rotulo: string; fonte?: string }

/** 0.1.91 (P1b): empalamento. Quem empala (crítico com "Critical Hits Impale" ou chance do PoB) e quem extrai (ataques). */
export interface Empalamento {
  dps: number
  motivo?: string
  extracoesPorSeg?: number
  criadosPorSeg?: number
  ataquesPorSeg?: number
  guardadoMedio?: number
  mitigacao?: number
  erupcao?: boolean
  produtores?: { nome: string; porSeg: number; guardado: number; motivo: string; grupo: number }[]
  extratores?: { nome: string; porSeg: number; lacaios?: number; grupo: number }[]
}
