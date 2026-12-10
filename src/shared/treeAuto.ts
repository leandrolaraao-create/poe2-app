// Fase 15a/15b: árvore automática. Ordem: (1) nós da ascensão com os pontos de ascensão que a pessoa diz ter,
// (2) nós da árvore com os pontos livres, (3) trocas de nós fracos. Cada passo do motor pega o nó que mais ajuda nas
// metas e, com as metas batidas, o de maior nota por ponto. Estimativa gulosa: não é prova de que é a melhor árvore.
import type { TreeAutoStep, TreeMetas, TreeSwapStep } from './montar'

export interface TreeAutoParams {
  budget: number
  /** pontos de ascensão livres (os que a pessoa diz ter menos os já usados); 0 = não mexe na ascensão */
  ascBudget?: number
  /** quantas trocas de nós fracos tentar depois (0 = nenhuma) */
  maxSwaps?: number
  /** 15e: nós travados (peças-chave) que as trocas não tiram */
  lock?: number[]
  maxDist?: number
  tracks: { group: number; active: number }[]
  pesos: { dano: number; defesa: number }
  metas: TreeMetas
}
export interface TreeAutoPasso {
  tipo: 'ascensao' | 'arvore' | 'troca'
  id: number; attr?: number; cost: number; path: number[]; modo: 'meta' | 'nota'; nota?: number; longe?: boolean; semMetaPerto?: boolean
  /** troca: o nó tirado e o que saiu junto, com os pontos devolvidos */
  remove?: number; removed?: number[]; refund?: number
  after: Record<string, number>; dps: (number | false)[]
}
export interface TreeAutoResult {
  passos: TreeAutoPasso[]
  gastos: number
  budget: number
  ascGastos: number
  ascBudget: number
  /** por que parou cada parte */
  motivo: string
  motivoAsc?: string
  motivoTrocas?: string
  metaFalta: boolean
  /** pontos que as trocas devolveram a mais e quantos deles voltaram para a árvore */
  devolvidos?: number
  devolvidosGastos?: number
  cancelled?: boolean
}
type StepParams = Omit<TreeAutoParams, 'ascBudget' | 'maxSwaps' | 'lock'> & { asc?: boolean }
type SwapParams = { free: number; maxDist?: number; skip?: string[]; lock?: number[]; tracks: TreeAutoParams['tracks']; pesos: TreeAutoParams['pesos']; metas: TreeMetas }
export interface Req {
  (cmd: 'tree_auto_step', p: StepParams): Promise<TreeAutoStep>
  (cmd: 'tree_swap_step', p: SwapParams): Promise<TreeSwapStep>
}
const arr = <T>(v: T[] | Record<string, never> | undefined): T[] => (Array.isArray(v) ? v : [])
const MAX_PASSOS = 80

export async function runTreeAuto(req: Req, p: TreeAutoParams, onProgress?: (r: { gastos: number; budget: number; passos: number; fase: string }) => void, cancelled?: () => boolean): Promise<TreeAutoResult> {
  const ascBudget = Math.max(0, Math.floor(p.ascBudget ?? 0))
  const res: TreeAutoResult = { passos: [], gastos: 0, budget: p.budget, ascGastos: 0, ascBudget, motivo: 'sem pontos', metaFalta: false }
  const base = { maxDist: p.maxDist, tracks: p.tracks, pesos: p.pesos, metas: p.metas }
  const parar = () => { if (cancelled?.()) { res.cancelled = true; return true } return false }
  // 1) ascensão
  if (ascBudget > 0) res.motivoAsc = 'sem pontos'
  while (res.ascGastos < ascBudget && res.passos.length < MAX_PASSOS) {
    if (parar()) break
    onProgress?.({ gastos: res.ascGastos, budget: ascBudget, passos: res.passos.length, fase: 'ascensão' })
    const s = await req('tree_auto_step', { ...base, asc: true, budget: ascBudget - res.ascGastos })
    if (s.done || s.id === undefined) { res.motivoAsc = s.reason ?? 'parou'; res.metaFalta = !!s.metaFalta; break }
    res.passos.push(passo('ascensao', s))
    res.ascGastos += s.cost ?? 0
    res.metaFalta = !!s.metaFalta
  }
  // 2) árvore
  while (!res.cancelled && res.gastos < p.budget && res.passos.length < MAX_PASSOS) {
    if (parar()) break
    onProgress?.({ gastos: res.gastos, budget: p.budget, passos: res.passos.length, fase: 'árvore' })
    const s = await req('tree_auto_step', { ...base, budget: p.budget - res.gastos })
    if (s.done || s.id === undefined) { res.motivo = s.reason ?? 'parou'; res.metaFalta = !!s.metaFalta; break }
    res.passos.push(passo('arvore', s))
    res.gastos += s.cost ?? 0
    res.metaFalta = !!s.metaFalta
  }
  // 3) trocas (os pontos que uma troca devolve a mais voltam para a árvore no fim)
  let sobra = 0
  const maxSwaps = Math.max(0, Math.floor(p.maxSwaps ?? 0))
  if (maxSwaps > 0 && !res.cancelled) res.motivoTrocas = `fez o máximo pedido (${maxSwaps})`
  for (let i = 0; i < maxSwaps && !res.cancelled && res.passos.length < MAX_PASSOS; i++) {
    if (parar()) break
    onProgress?.({ gastos: i, budget: maxSwaps, passos: res.passos.length, fase: 'trocas' })
    const s = await req('tree_swap_step', { ...base, free: Math.max(0, p.budget - res.gastos), ...(p.lock?.length ? { lock: p.lock } : {}) })
    if (s.done || s.add === undefined || s.remove === undefined) { res.motivoTrocas = s.reason ?? 'parou'; break }
    const cost = s.cost ?? 0
    res.passos.push({ tipo: 'troca', id: s.add, attr: s.attr ?? undefined, cost, path: arr(s.path), modo: 'nota', nota: s.nota,
      remove: s.remove, removed: arr(s.removed), refund: s.refund, after: s.after ?? {}, dps: arr(s.dps) })
    // a troca gasta os pontos devolvidos e, se precisar, os livres
    res.gastos += Math.max(0, cost - (s.refund ?? 0))
    sobra += Math.max(0, (s.refund ?? 0) - cost)
    res.metaFalta = !!s.metaFalta
  }
  // 4) pontos devolvidos a mais pelas trocas: mais nós da árvore
  res.devolvidos = sobra
  let gastoSobra = 0
  while (!res.cancelled && gastoSobra < sobra && res.passos.length < MAX_PASSOS) {
    if (parar()) break
    onProgress?.({ gastos: gastoSobra, budget: sobra, passos: res.passos.length, fase: 'pontos devolvidos' })
    const s = await req('tree_auto_step', { ...base, budget: sobra - gastoSobra })
    if (s.done || s.id === undefined) break
    res.passos.push(passo('arvore', s))
    gastoSobra += s.cost ?? 0
    res.metaFalta = !!s.metaFalta
  }
  res.devolvidosGastos = gastoSobra
  if (res.cancelled) res.motivo = 'cancelado'
  return res
}

function passo(tipo: 'ascensao' | 'arvore', s: TreeAutoStep): TreeAutoPasso {
  return { tipo, id: s.id!, attr: s.attr ?? undefined, cost: s.cost ?? 0, path: arr(s.path), modo: s.modo ?? 'nota', nota: s.nota,
    longe: s.longe || undefined, semMetaPerto: s.semMetaPerto || undefined, after: s.after ?? {}, dps: arr(s.dps) }
}
