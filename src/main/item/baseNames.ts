import type { BaseResolver } from './ctrlc'

// Lista de itens do trade oficial (api/trade2/data/items), pt-BR e inglês, baixada em 08/12/2026.
// As listas NÃO têm id e NÃO têm o mesmo tamanho (o inglês tem bases a mais), então parear pela posição erra.
// Como pareamos sem chutar:
//  1. Âncoras: cada único aparece nos dois idiomas, na mesma ordem e com o mesmo total; o par (único pt, único en)
//     dá com certeza o par da base dele (675 bases, nenhuma contradição em 08/12/2026).
//  2. Entre duas âncoras seguidas, se o trecho pt e o trecho en têm o mesmo tamanho, pareamos na ordem.
//     Se os tamanhos diferem (falta base num idioma), o trecho fica SEM tradução.
//  3. Conferência extra no uso: o PoB recalcula armadura/ES/dano do item e o app compara com o texto do jogo.

export interface TradeItemsFile {
  result: { id: string; label: string; entries: { type: string; text?: string; name?: string; flags?: { unique?: boolean } }[] }[]
}

export interface BaseMapStats {
  anchors: number
  pairedBetweenAnchors: number
  unresolved: number
}

export interface BaseMap {
  map: Map<string, string>
  stats: BaseMapStats
  unresolved: string[]
  /** base pt sem par -> bases en do mesmo trecho entre âncoras (uma delas é a certa) */
  candidates: Map<string, string[]>
}

export function buildBaseMap(pt: TradeItemsFile, en: TradeItemsFile): BaseMap {
  const isU = (e: { flags?: { unique?: boolean } }) => !!e.flags?.unique
  const known = new Map<string, string>()
  for (const gp of pt.result) {
    const ge = en.result.find((g) => g.id === gp.id)
    if (!ge) continue
    const up = gp.entries.filter(isU), ue = ge.entries.filter(isU)
    if (up.length !== ue.length) continue
    up.forEach((e, i) => known.set(e.type, ue[i]!.type))
  }
  const map = new Map<string, string>()
  const unresolved: string[] = []
  const candidates = new Map<string, string[]>()
  const stats: BaseMapStats = { anchors: 0, pairedBetweenAnchors: 0, unresolved: 0 }
  for (const gp of pt.result) {
    const ge = en.result.find((g) => g.id === gp.id)
    if (!ge) continue
    const bp = gp.entries.filter((e) => !isU(e)).map((e) => e.type)
    const be = ge.entries.filter((e) => !isU(e)).map((e) => e.type)
    const anchors: [number, number][] = [[-1, -1]]
    bp.forEach((t, i) => {
      const k = known.get(t)
      if (!k) return
      const j = be.indexOf(k, anchors[anchors.length - 1]![1] + 1)
      if (j >= 0) anchors.push([i, j])
    })
    anchors.push([bp.length, be.length])
    for (let a = 1; a < anchors.length; a++) {
      const [i0, j0] = anchors[a - 1]!, [i1, j1] = anchors[a]!
      if (i1 < bp.length) { map.set(bp[i1]!, be[j1]!); stats.anchors++ }
      const sp = bp.slice(i0 + 1, i1), se = be.slice(j0 + 1, j1)
      if (sp.length === se.length) {
        sp.forEach((t, k) => map.set(t, se[k]!))
        stats.pairedBetweenAnchors += sp.length
      } else {
        unresolved.push(...sp)
        for (const t of sp) candidates.set(t, se)
        stats.unresolved += sp.length
      }
    }
  }
  return { map, stats, unresolved, candidates }
}

export function loadBaseResolver(pt: TradeItemsFile, en: TradeItemsFile): BaseResolver {
  const { map, candidates } = buildBaseMap(pt, en)
  const byLength = [...map.keys(), ...candidates.keys()].sort((a, b) => b.length - a.length)
  return {
    exact: (n) => map.get(n),
    candidates: (n) => candidates.get(n) ?? [],
    findIn: (full) => {
      // Item mágico: o nome junta prefixo + base + sufixo. A base é o maior nome de base contido no texto
      // (com ou sem par em inglês; sem par, `en` fica vazio e quem chama tenta pelas propriedades).
      const pt = byLength.find((b) => full.includes(b))
      return pt ? { pt, en: map.get(pt) } : undefined
    }
  }
}

/**
 * Cliente em inglês: o nome da base já é o do PoB. A lista de itens do trade (en) só confirma que é uma base e acha a
 * base dentro do nome de item mágico ("Ultimate Life Flask of the Doctor").
 */
export function loadBaseResolverEn(en: TradeItemsFile): BaseResolver {
  const names = new Set<string>()
  for (const g of en.result) for (const e of g.entries) if (!e.flags?.unique && e.type) names.add(e.type)
  const byLength = [...names].sort((a, b) => b.length - a.length)
  return {
    exact: (n) => (names.has(n) ? n : undefined),
    candidates: () => [],
    findIn: (full) => {
      const b = byLength.find((x) => full.includes(x))
      return b ? { pt: b, en: b } : undefined
    }
  }
}
