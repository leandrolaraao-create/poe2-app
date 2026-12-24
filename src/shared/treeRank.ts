// Fase 12b: busca na árvore passiva e o ganho de cada nó (pegar com o caminho, tirar com o que depende).
// O texto e os números vêm do PoB e do dicionário oficial do trade; aqui só se filtra, junta e ordena.
import type { TreeGains, TreeNode, TreeState } from './montar'
import { notaDe, type Nota, type Pesos } from './nota'
import { MOD_EXTRAS, SEM_EFEITO, extraTxt, pctDe } from './modRank'

const arr = <T>(v: T[] | Record<string, never> | undefined): T[] => (Array.isArray(v) ? v : [])
const num = (v: number | false | undefined) => (typeof v === 'number' ? v : undefined)
/** minúsculas e sem acento, para a busca achar "forca" em "Força" */
export const norm = (s: string): string => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

/** nó pequeno: o jogo não tem nome em pt em fonte aprovada, então a tela mostra o efeito no lugar do nome (como a aba Árvore) */
export const pequeno = (n: TreeNode): boolean => !n.namePt && !n.attribute && n.type !== 'Notable' && n.type !== 'Keystone' && n.type !== 'Socket'
const efeitos = (n: TreeNode) => (n.statsPt?.length ? n.statsPt : n.stats)

/** nome que a tela mostra: pt oficial (notável), senão o nome do PoB marcado (en); nó pequeno = o efeito; atributo pego = a escolha */
export function nodeLabel(n: TreeNode, st?: TreeState): string {
  if (n.attribute) return n.attr && st?.attributes[n.attr - 1] ? `Atributo: ${st.attributes[n.attr - 1]!.stats.join(' · ')}` : 'Nó de atributo'
  if (pequeno(n)) return efeitos(n).join(' · ') || `${n.name} (en)`
  return n.namePt ?? `${n.name} (en)`
}

/** o nó passa do limite de pontos do PoB (árvore ou ascensão) se for pego agora */
export function passaLimite(n: TreeNode, st: TreeState): boolean {
  if (n.alloc || n.dist === undefined) return false
  return n.ascendancy ? st.points.ascUsed + n.dist > st.points.ascMax : st.points.used + n.dist > st.points.usedMax
}

/** nós que batem com todas as palavras da busca (nome em pt e en, efeitos em pt e en); vazio = nada */
export function searchNodes(st: TreeState, q: string, filtro: 'pegar' | 'pegos' | 'todos' = 'todos'): TreeNode[] {
  const words = norm(q).split(/\s+/).filter(Boolean)
  if (!words.length) return []
  const attrTxt = norm(['atributo', 'attribute', ...st.attributes.flatMap((a) => [a.name, ...a.stats])].join(' '))
  return st.nodes
    .filter((n) => (filtro === 'pegar' ? !n.alloc && n.dist !== undefined : filtro === 'pegos' ? n.alloc : true))
    .filter((n) => {
      const txt = norm([n.namePt ?? '', n.name, ...n.stats, ...(n.statsPt ?? [])].join(' ')) + (n.attribute ? ' ' + attrTxt : '')
      return words.every((w) => txt.includes(w))
    })
    .sort((a, b) => Number(a.alloc) - Number(b.alloc) || (a.dist ?? 999) - (b.dist ?? 999) || a.id - b.id)
}

export interface TreeRow {
  id: number
  /** 0.1.91 (P1): "depende de X" (estado que o nó usa) e a fonte que a build tem */
  depende?: import('./engine').Depende[]
  op: 'pegar' | 'tirar'
  /** nó de atributo: a escolha (1, 2, 3) */
  attr?: number
  /** pegar: pontos gastos (caminho inteiro); tirar: pontos da árvore devolvidos */
  points: number
  /** tirar: pontos da ascensão devolvidos */
  ascPoints?: number
  /** ids dos nós do caminho e dos que saem junto */
  path: number[]
  /** escolha dos nós de atributo do caminho (a mesma do PoB ao pegar) */
  pathAttr?: number
  dependents: number[]
  /** variação % do dano por segundo de cada skill escolhida */
  dps: (number | undefined)[]
  golpes?: number
  /** vida, mana, resistências… que mudam (mesma lista da fase 9) e quantos outros números do PoB mudam */
  extras: string[]
  nota: Nota[]
}

export function treeRows(g: TreeGains, pesos: Pesos): TreeRow[] {
  const before = arr(g.beforeDps)
  return arr(g.nodes).map((n) => {
    const d = arr(n.dps).map((v, i) => pctDe(num(before[i]), num(v)))
    const golpes = pctDe(g.before.TotalNumberOfHits, n.after.TotalNumberOfHits)
    const defesa = typeof g.before.Defesa === 'number' ? pctDe(g.before.Defesa, n.after.Defesa) : golpes
    const extras: string[] = []
    for (const e of MOD_EXTRAS) {
      const a = n.after[e.key], b = g.before[e.key]
      if (typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) > 1e-6) extras.push(extraTxt(e, a - b))
    }
    const vistos = new Set<string>([...MOD_EXTRAS.map((e) => e.key), 'CombinedDPS', 'TotalNumberOfHits', 'MinMaximumHitTaken'])
    const outros = Object.keys({ ...g.before, ...n.after }).filter((k) => !vistos.has(k) && g.before[k] !== n.after[k]).length
    const parado = d.every((x) => Math.abs(x ?? 0) < SEM_EFEITO) && Math.abs(golpes ?? 0) < SEM_EFEITO && !extras.length
    if (outros && parado) extras.push(`muda ${outros} outro(s) número(s) do PoB`)
    return {
      id: n.id, op: n.op === 'add' ? 'pegar' : 'tirar', attr: n.attr ?? undefined,
      points: n.op === 'add' ? n.cost ?? 0 : n.refund ?? 0, ascPoints: n.op === 'remove' ? n.refundAsc || undefined : undefined,
      path: arr(n.path), pathAttr: n.pathAttr, dependents: arr(n.dependents), dps: d, golpes, extras, depende: arr(n.depende),
      nota: d.map((x) => notaDe({ key: 'CombinedDPS', pct: x }, { key: 'Defesa', pct: defesa }, pesos))
    }
  })
}
