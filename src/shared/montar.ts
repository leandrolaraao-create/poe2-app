// Fase 12a: montagem manual da build (tipos compartilhados entre o app e a tela).
export interface ClassInfo { id: number; name: string; /** nome oficial em pt (trade do jogo); ausente = sem fonte */ pt?: string; ascendancies: { id: number; name: string }[] }
export interface ClassList { classes: ClassInfo[]; current: { classId?: number; ascendClassId?: number; level?: number } }
export interface GemInGroup { id?: string; name?: string; level?: number; quality?: number; enabled: boolean; support: boolean; known: boolean }
export interface GemGroup { index: number; label?: string; enabled: boolean; slot?: string; /** grupo que vem de item (não editável aqui) */ source?: string; gems: GemInGroup[] }
export interface GemGroups { groups: GemGroup[]; mainGroup?: number }
export interface GemEdit { id: string; level: number; quality: number }

/** "Pode atribuir habilidades passivas do ponto inicial da Feiticeira" -> "Feiticeira" */
export function classPtFrom(ptLine: string | undefined): string | undefined {
  return ptLine?.match(/ponto inicial d[oa] (.+)$/)?.[1]?.trim()
}

// Fase 12b: árvore passiva.
export interface TreePoints {
  used: number; usedMax: number; weaponSet1: number; weaponSet2: number; weaponSetMax: number; ascUsed: number; ascMax: number
  /** pontos pelo nível do personagem (conta inversa do PoB: nível − 1 + missões até o ato `act` + extras) */
  levelMax: number; act: number; maxActs: number; questPoints: number
}
export interface TreeNode {
  id: number; name: string; type: string; stats: string[]; alloc: boolean
  /** pontos para pegar (o próprio nó incluído); ausente = pego ou sem caminho */
  dist?: number
  attribute?: boolean; /** escolha de um nó de atributo pego (1 Força, 2 Destreza, 3 Inteligência, a ordem do PoB) */ attr?: number
  ascendancy?: boolean; weaponSet?: number
  /** preenchidos pelo app: nome oficial em pt (só notáveis) e efeitos em pt */
  namePt?: string; statsPt?: string[]
  /** simplificação 24/12: posição no desenho da árvore e ligações (ids maiores, sem repetir) */
  x?: number; y?: number; links?: number[]
}
export interface TreeState { points: TreePoints; nodes: TreeNode[]; attributes: { name: string; stats: string[]; /** o PoB deixa escolher agora (Dano/Defesas/Eficiência de custo da 1.0.1 pedem o nó que libera) */ liberada?: boolean }[] }
export interface TreeGain {
  id: number; op: 'add' | 'remove'; attr?: number; cost?: number; /** ids dos nós do caminho antes do nó */ path?: number[]; /** escolha dos nós de atributo do caminho */ pathAttr?: number
  refund?: number; refundAsc?: number; /** ids dos nós que saem junto */ dependents?: number[]
  after: Record<string, number>; dps: (number | false)[]
  /** 0.1.91 (P1): estados de que o nó depende (chave Potencial) e a fonte que a build já tem */
  depende?: import('./engine').Depende[] | Record<string, never>
}
export interface TreeGains { before: Record<string, number>; beforeDps: (number | false)[]; nodes: TreeGain[] | Record<string, never> }

// Fase 15a: árvore automática.
export type ResKey = 'Fire' | 'Cold' | 'Lightning' | 'Chaos'
/** E5b: cada meta pode ter peso (padrão 1): quanto a falta dela pesa na escolha das funções automáticas */
export type MetaKey = 'res' | 'life' | 'mana' | 'es' | 'dps' | 'tempo' | 'spirit' | 'manaSeg'
export interface TreeMetas {
  res?: ResKey[]; life?: number; mana?: number; es?: number; /** dano por segundo mínimo da skill X */ dps?: number
  /** E5b: tempo de sobrevivência mínimo em segundos (EHPSurvivalTime do PoB) */ tempo?: number
  /** E5b: spirit livre mínimo (0 = nunca negativo) */ spirit?: number
  /** 0.1.91 (P8): segundos de mana lançando sem parar, mínimo (SegundosDeMana: mana / (custo por segundo − regeneração)) */ manaSeg?: number
  pesos?: Partial<Record<MetaKey, number>>
  /** requisito de atributo das gemas e itens conta como meta (no jogo a gema cai de nível quando falta) */
  req?: boolean
}
const RES_KEYS: ResKey[] = ['Fire', 'Cold', 'Lightning', 'Chaos']
export const META_KEYS: MetaKey[] = ['res', 'life', 'mana', 'es', 'dps', 'tempo', 'spirit', 'manaSeg']
/** metas vindas da tela (IPC): só números válidos; sem `dps` quando a função não usa */
export function metasValidas(v: unknown, comDps = true): TreeMetas {
  const m = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>
  const pos = (x: unknown) => (typeof x === 'number' && Number.isFinite(x) && x > 0 ? x : undefined)
  const out: TreeMetas = {
    res: (Array.isArray(m.res) ? m.res : []).filter((x): x is ResKey => RES_KEYS.includes(x as ResKey)),
    life: pos(m.life), mana: pos(m.mana), es: pos(m.es), tempo: pos(m.tempo),
    spirit: typeof m.spirit === 'number' && Number.isFinite(m.spirit) && m.spirit >= 0 ? Math.floor(m.spirit) : undefined
  }
  if (comDps) out.dps = pos(m.dps)
  const pw = (m.pesos && typeof m.pesos === 'object' ? m.pesos : {}) as Record<string, unknown>
  const pesos: Partial<Record<MetaKey, number>> = {}
  for (const k of META_KEYS) { const x = pw[k]; if (typeof x === 'number' && Number.isFinite(x) && x >= 0 && x !== 1) pesos[k] = Math.min(10, x) }
  if (Object.keys(pesos).length) out.pesos = pesos
  return out
}
export interface MetaLinha { key: MetaKey | `res${ResKey}`; alvo: number; atual?: number; ok?: boolean; /** fração que falta (0 = chegou) */ falta?: number }
/** E5b: quanto a build chega de cada meta (os números são do PoB) */
export function relatorioMetas(m: TreeMetas, s: Record<string, number | undefined>): MetaLinha[] {
  const n = (x: unknown) => (typeof x === 'number' && Number.isFinite(x) ? x : undefined)
  const out: MetaLinha[] = []
  for (const e of m.res ?? []) {
    const atual = n(s[`${e}Resist`]), miss = n(s[`Missing${e}Resist`])
    const alvo = atual !== undefined && miss !== undefined ? atual + miss : NaN
    out.push({ key: `res${e}`, alvo, atual, ok: miss === undefined ? undefined : miss <= 0, falta: miss === undefined || !(alvo > 0) ? undefined : Math.max(0, miss) / alvo })
  }
  for (const [k, key] of [['life', 'Life'], ['mana', 'Mana'], ['es', 'EnergyShield'], ['dps', 'CombinedDPS'], ['tempo', 'EHPSurvivalTime'], ['spirit', 'SpiritUnreserved'], ['manaSeg', 'SegundosDeMana']] as const) {
    const alvo = m[k]
    if (alvo === undefined || (k !== 'spirit' && !(alvo > 0))) continue
    const atual = n(s[key])
    out.push({ key: k, alvo, atual, ok: atual === undefined ? undefined : atual >= alvo, falta: atual === undefined ? undefined : Math.max(0, alvo - atual) / Math.max(k === 'spirit' ? 100 : 1e-9, alvo) })
  }
  return out
}
export interface TreeAutoStep {
  done: boolean; reason?: string; id?: number; name?: string; attr?: number; cost?: number; path?: number[] | Record<string, never>
  modo?: 'meta' | 'nota'; nota?: number; candidates?: number; metaFalta?: boolean
  /** a meta pediu olhar além da distância escolhida */ longe?: boolean; /** notável achado pela varredura por mecânica, além do alcance */ varredura?: boolean; /** pela nota porque nenhum nó até 6 pontos ajuda na meta */ semMetaPerto?: boolean
  after?: Record<string, number>; dps?: (number | false)[] | Record<string, never>
}
/** troca a escolha de um nó de atributo já pego (não gasta ponto) */
export interface TreeAttrStep {
  done: boolean; reason?: string; id?: number; name?: string; attr?: number; /** escolha de antes */ de?: number
  nota?: number; modo?: 'meta' | 'nota'; candidates?: number; metaFalta?: boolean
  after?: Record<string, number>; dps?: (number | false)[] | Record<string, never>
}
export interface TreeSwapStep {
  done: boolean; reason?: string; remove?: number; removed?: number[] | Record<string, never>; refund?: number
  add?: number; attr?: number; cost?: number; path?: number[] | Record<string, never>; nota?: number; metaFalta?: boolean
  after?: Record<string, number>; dps?: (number | false)[] | Record<string, never>; used?: number
}

// Fase 15c: build de referência (etapas do PoB).
export interface RefSet { id: number | string; title: string; points?: number; ascPoints?: number }
export interface RefSets { specs: RefSet[]; itemSets: RefSet[]; skillSets: RefSet[]; configSets: RefSet[]; active: { spec?: number; itemSet?: number | string; skillSet?: number | string; configSet?: number | string } }
export interface RefProfile { summary: import('./engine').BuildSummary; missingResist: Record<'Fire' | 'Cold' | 'Lightning' | 'Chaos', number | undefined>; skills: import('./engine').SkillList }
