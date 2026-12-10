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
export interface TreePoints { used: number; usedMax: number; weaponSet1: number; weaponSet2: number; weaponSetMax: number; ascUsed: number; ascMax: number }
export interface TreeNode {
  id: number; name: string; type: string; stats: string[]; alloc: boolean
  /** pontos para pegar (o próprio nó incluído); ausente = pego ou sem caminho */
  dist?: number
  attribute?: boolean; /** escolha de um nó de atributo pego (1 Força, 2 Destreza, 3 Inteligência, a ordem do PoB) */ attr?: number
  ascendancy?: boolean; weaponSet?: number
  /** preenchidos pelo app: nome oficial em pt (só notáveis) e efeitos em pt */
  namePt?: string; statsPt?: string[]
}
export interface TreeState { points: TreePoints; nodes: TreeNode[]; attributes: { name: string; stats: string[] }[] }
export interface TreeGain {
  id: number; op: 'add' | 'remove'; attr?: number; cost?: number; /** ids dos nós do caminho antes do nó */ path?: number[]; /** escolha dos nós de atributo do caminho */ pathAttr?: number
  refund?: number; refundAsc?: number; /** ids dos nós que saem junto */ dependents?: number[]
  after: Record<string, number>; dps: (number | false)[]
}
export interface TreeGains { before: Record<string, number>; beforeDps: (number | false)[]; nodes: TreeGain[] | Record<string, never> }
