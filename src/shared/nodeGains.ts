// Lista de ganho por nó da árvore (versão simples adiantada da fase 15).
// Nós iguais (mesmo nome, textos e distância) viram uma linha só com a contagem.
// Ordem: ganho de DPS por ponto gasto, depois vida, depois ES. Sem dado fica por último.

import type { NodeGains, StatKey } from './engine'
import { nodePt } from './nodeNames'

export interface NodeGainRow {
  name: string
  /** nome oficial em pt (só notáveis); ausente = o jogo não lista (sem dado), a tela mostra os efeitos */
  namePt?: string
  stats: string[]
  /** pontos para chegar (o próprio nó incluído) */
  dist: number
  /** quantos nós iguais existem a essa distância */
  count: number
  dps?: number
  dpsPct?: number
  dpsPerPoint?: number
  life?: number
  es?: number
}

function diff(g: NodeGains, after: NodeGains['nodes'][number]['after'], k: StatKey): number | undefined {
  const a = after[k], b = g.before[k]
  return typeof a === 'number' && typeof b === 'number' ? a - b : undefined
}

export function nodeGainRows(g: NodeGains): NodeGainRow[] {
  const rows = new Map<string, NodeGainRow>()
  for (const n of g.nodes) {
    const key = `${n.dist}|${n.name}|${n.stats.join('|')}`
    const old = rows.get(key)
    if (old) { old.count++; continue }
    const dps = diff(g, n.after, 'CombinedDPS')
    const b = g.before.CombinedDPS
    rows.set(key, {
      name: n.name, namePt: nodePt(n.id, n.name), stats: n.stats, dist: n.dist, count: 1, dps,
      dpsPct: dps !== undefined && typeof b === 'number' && b !== 0 ? (dps / Math.abs(b)) * 100 : undefined,
      dpsPerPoint: dps !== undefined ? dps / n.dist : undefined,
      life: diff(g, n.after, 'Life'), es: diff(g, n.after, 'EnergyShield')
    })
  }
  const desc = (a?: number, b?: number) => (a === undefined ? (b === undefined ? 0 : 1) : b === undefined ? -1 : b - a)
  return [...rows.values()].sort((x, y) => desc(x.dpsPerPoint, y.dpsPerPoint) || desc(x.life, y.life) || desc(x.es, y.es))
}
