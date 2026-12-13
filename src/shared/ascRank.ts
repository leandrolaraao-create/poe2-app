// Fase 10 (escopo escolhido pelo Leandro em 10/12/2026: ascensão atual + skills X e Y).
// Nós da ascensão atual: ganho de pegar cada nó (com o caminho), perda de tirar cada nó pego (com o que depende dele)
// e trocas (tirar um, pegar outro, quando os pontos cabem). Tudo calculado pelo PoB; o dano sai para cada skill escolhida.
import type { Stats } from './engine'
import { notaDe, type Nota, type Pesos } from './nota'
import { pctDe } from './modRank'

/** skill escolhida (grupo e ativa do PoB) */
export interface SkillRef { group: number; active: number; name: string }

export interface AscNode {
  id: number
  name: string
  type: string
  stats?: string[]
  after: Stats
  /** dano por segundo de cada skill pedida; false = sem dado */
  dps: (number | false)[]
  /** pegar: pontos do caminho, nós do caminho e se cabe nos pontos livres */
  cost?: number
  path?: string[]
  fits?: boolean
  /** tirar: pontos devolvidos e nós que saem junto */
  refund?: number
  /** pontos da árvore normal devolvidos junto (nós que só se ligam por este) */
  refundTree?: number
  dependents?: string[]
}
export interface AscSwap { remove: number; add: number; after: Stats; dps: (number | false)[] }
export interface AscGains {
  ascendancy?: string
  before: Stats
  beforeDps: (number | false)[]
  add: AscNode[]
  remove: AscNode[]
  swaps: AscSwap[]
  pointsUsed?: number
  pointsMax?: number
}

export interface AscRow {
  kind: 'pegar' | 'tirar' | 'trocar'
  /** nó pego / tirado (na troca: o que entra) */
  name: string
  /** na troca: o que sai */
  out?: string
  stats: string[]
  outStats?: string[]
  /** pegar: pontos gastos; tirar: pontos devolvidos; trocar: saldo (gasta − devolve) */
  points: number
  /** tirar/trocar: pontos da árvore normal que saem junto */
  treePoints?: number
  fits?: boolean
  path?: string[]
  dependents?: string[]
  /** variação % do dano por segundo de cada skill escolhida */
  dps: (number | undefined)[]
  golpes?: number
  /** nota de cada skill escolhida (mesma fórmula da fase 4b) */
  nota: Nota[]
}

const arr = <T>(v: T[] | Record<string, never> | undefined): T[] => (Array.isArray(v) ? v : [])
const num = (v: number | false | undefined) => (typeof v === 'number' ? v : undefined)

function row(kind: AscRow['kind'], g: AscGains, after: Stats, dps: (number | false)[], pesos: Pesos, rest: Omit<AscRow, 'kind' | 'dps' | 'golpes' | 'nota'>): AscRow {
  const before = arr(g.beforeDps)
  const d = arr(dps).map((v, i) => pctDe(num(before[i]), num(v)))
  const golpes = pctDe(g.before.TotalNumberOfHits, after.TotalNumberOfHits)
  const defesa = typeof g.before.Defesa === 'number' ? pctDe(g.before.Defesa, after.Defesa) : golpes
  return { kind, ...rest, dps: d, golpes, nota: d.map((x) => notaDe({ key: 'CombinedDPS', pct: x }, { key: 'Defesa', pct: defesa }, pesos)) }
}

/** linhas das três listas, na ordem da nota da skill `by` (0 = X, 1 = Y); trocas só as que ganham */
export function ascRows(g: AscGains, pesos: Pesos, by = 0): { pegar: AscRow[]; tirar: AscRow[]; trocar: AscRow[] } {
  const add = arr(g.add), rem = arr(g.remove)
  const byId = new Map([...add, ...rem].map((n) => [n.id, n]))
  const st = (n?: AscNode) => arr(n?.stats)
  const pegar = add.map((n) => row('pegar', g, n.after, n.dps, pesos, { name: n.name, stats: st(n), points: n.cost ?? 0, fits: n.fits, path: arr(n.path) }))
  const tirar = rem.map((n) => row('tirar', g, n.after, n.dps, pesos, { name: n.name, stats: st(n), points: n.refund ?? 0, treePoints: n.refundTree || undefined, dependents: arr(n.dependents) }))
  const trocar = arr(g.swaps).map((s) => {
    const a = byId.get(s.add), r = byId.get(s.remove)
    return row('trocar', g, s.after, s.dps, pesos, { name: a?.name ?? '?', out: r?.name ?? '?', stats: st(a), outStats: st(r), points: (a?.cost ?? 0) - (r?.refund ?? 0), treePoints: r?.refundTree || undefined, path: arr(a?.path), dependents: arr(r?.dependents) })
  })
  const val = (r: AscRow) => r.nota[by]?.valor
  const ord = (list: AscRow[], asc = false) => [...list].sort((a, b) => {
    const va = val(a), vb = val(b)
    if (va === undefined && vb === undefined) return a.name.localeCompare(b.name)
    if (va === undefined) return 1
    if (vb === undefined) return -1
    return (asc ? va - vb : vb - va) || a.name.localeCompare(b.name)
  })
  return { pegar: ord(pegar), tirar: ord(tirar, true), trocar: ord(trocar).filter((r) => (val(r) ?? 0) > 0.05) }
}

/** X = a skill principal; Y = a de maior dano por segundo entre as outras (lista do PoB) */
export function skillsPadrao(groups: { index: number; enabled?: boolean; actives: { index: number; name?: string; CombinedDPS?: number }[] }[], mainGroup?: number, mainName?: string): SkillRef[] {
  const all = groups.filter((g) => g.enabled !== false).flatMap((g) => arr(g.actives).filter((a) => a.name).map((a) => ({ group: g.index, active: a.index, name: a.name!, dps: a.CombinedDPS ?? 0 })))
  let x = all.find((s) => s.group === mainGroup && s.name === mainName) ?? all.find((s) => s.group === mainGroup) ?? [...all].sort((a, b) => b.dps - a.dps)[0]
  // correção 1 (teste no Windows): a skill escolhida não dá dano (ex.: Balista de Cerco, o totem) e outra do mesmo
  // grupo dá (a Artilharia que ele dispara): a X é a que dá dano
  if (x && !(x.dps > 0)) { const outra = all.filter((s) => s.group === x!.group && s.dps > 0).sort((a, b) => b.dps - a.dps)[0]; if (outra) x = outra }
  if (!x) return []
  const y = all.filter((s) => s.name !== x.name && s.dps > 0).sort((a, b) => b.dps - a.dps)[0]
  return [x, y].filter((s): s is NonNullable<typeof s> => !!s).map(({ group, active, name }) => ({ group, active, name }))
}
