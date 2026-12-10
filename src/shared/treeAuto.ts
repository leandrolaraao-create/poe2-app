// Fase 15a: árvore automática. Repete o passo do motor (tree_auto_step) enquanto houver pontos: cada passo pega o nó
// (com o caminho) que mais ajuda nas metas e, com as metas batidas, o de maior nota por ponto. Estimativa gulosa:
// as interações não são lineares, então não é prova de que é a melhor árvore (o app diz isso na tela).
import type { TreeAutoStep, TreeMetas } from './montar'

export interface TreeAutoParams {
  budget: number
  maxDist?: number
  tracks: { group: number; active: number }[]
  pesos: { dano: number; defesa: number }
  metas: TreeMetas
}
export interface TreeAutoPasso { id: number; attr?: number; cost: number; path: number[]; modo: 'meta' | 'nota'; nota?: number; longe?: boolean; semMetaPerto?: boolean; after: Record<string, number>; dps: (number | false)[] }
export interface TreeAutoResult {
  passos: TreeAutoPasso[]
  gastos: number
  budget: number
  /** por que parou: sem pontos, nenhum nó melhora, cancelado */
  motivo: string
  /** alguma meta ainda falta no fim */
  metaFalta: boolean
  cancelled?: boolean
}
type Req = (cmd: 'tree_auto_step', p: TreeAutoParams & { budget: number }) => Promise<TreeAutoStep>
const arr = <T>(v: T[] | Record<string, never> | undefined): T[] => (Array.isArray(v) ? v : [])

export async function runTreeAuto(req: Req, p: TreeAutoParams, onProgress?: (r: { gastos: number; budget: number; passos: number }) => void, cancelled?: () => boolean): Promise<TreeAutoResult> {
  const res: TreeAutoResult = { passos: [], gastos: 0, budget: p.budget, motivo: 'sem pontos', metaFalta: false }
  while (res.gastos < p.budget) {
    if (cancelled?.()) { res.cancelled = true; res.motivo = 'cancelado'; break }
    onProgress?.({ gastos: res.gastos, budget: p.budget, passos: res.passos.length })
    const s = await req('tree_auto_step', { ...p, budget: p.budget - res.gastos })
    if (s.done || s.id === undefined || !s.cost) { res.motivo = s.reason ?? 'parou'; res.metaFalta = !!s.metaFalta; break }
    res.passos.push({ id: s.id, attr: s.attr ?? undefined, cost: s.cost, path: arr(s.path), modo: s.modo ?? 'nota', nota: s.nota, longe: s.longe || undefined, semMetaPerto: s.semMetaPerto || undefined, after: s.after ?? {}, dps: arr(s.dps) })
    res.gastos += s.cost
    res.metaFalta = !!s.metaFalta
  }
  return res
}
