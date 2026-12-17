// Fase 6a: preço de moedas e itens de câmbio pelo Currency Exchange oficial da GGG.
// Fonte: GET https://web.poecdn.com/api/currency-exchange/poe2/<hora> (doc oficial, "Public API", sem login).
// A doc diz: resumos por hora, só histórico (a hora corrente não sai). Cada mercado é um par de itens com, na hora,
// a quantidade negociada de cada lado (volume_traded) e a menor e a maior taxa vistas (lowest/highest_ratio).
// Conta do app (sem suposição): taxa média da hora = quantidade negociada de um lado ÷ do outro. A menor e a maior
// taxa aparecem como faixa, porque uma oferta isolada pode ficar longe da média.

export interface CambioMercado {
  league: string
  market_id: string
  market_pair: [string, string]
  volume_traded: Record<string, number>
  lowest_stock?: Record<string, number>
  highest_stock?: Record<string, number>
  lowest_ratio: Record<string, number>
  highest_ratio: Record<string, number>
}

export interface CambioResumo {
  next_change_id: number
  markets: CambioMercado[]
}

/** código interno -> [nome en, nome pt] (data/cambio/nomes.json, gerado da tabela BaseItemTypes do jogo) */
export type CambioNomes = Record<string, [string, string | null]>

/** moedas de referência: códigos conferidos com a tabela do jogo (teste) */
export const REF = {
  divine: 'Metadata/Items/Currency/CurrencyModValues',
  exalted: 'Metadata/Items/Currency/CurrencyAddModToRare',
  chaos: 'Metadata/Items/Currency/CurrencyRerollRare'
} as const
export type RefMoeda = keyof typeof REF

export interface Taxa {
  /** quanto 1 unidade do item vale na moeda de referência (média da hora pela quantidade negociada) */
  media: number
  /** faixa de taxas vistas na hora, na mesma unidade (menor e maior) */
  faixa: [number, number]
  /** unidades do item negociadas no par, na hora */
  volumeItem: number
  /** unidades da moeda de referência negociadas no par, na hora */
  volumeRef: number
}

export interface PrecoCambio {
  id: string
  nomeEn: string
  nomePt?: string
  /** só as moedas de referência com par direto e negócio na hora */
  taxas: Partial<Record<RefMoeda, Taxa>>
}

export interface CambioTabela {
  liga: string
  /** início da hora do resumo (unix, segundos); a hora vai de horaIni até horaIni + 3600 */
  horaIni: number
  itens: PrecoCambio[]
}

/** Ligas do resumo, da que tem mais mercados para a que tem menos. */
export function ligasDoResumo(r: CambioResumo): { liga: string; mercados: number }[] {
  const c = new Map<string, number>()
  for (const m of r.markets) c.set(m.league, (c.get(m.league) ?? 0) + 1)
  return [...c].map(([liga, mercados]) => ({ liga, mercados })).sort((a, b) => b.mercados - a.mercados)
}

/** Liga padrão: a de mais mercados que não é hardcore (HC) nem privada (nome com "(PL"); a pessoa pode trocar. */
export function ligaPadrao(r: CambioResumo): string | undefined {
  return ligasDoResumo(r).find((l) => !/^HC\b|Hardcore|\(PL\d+\)/i.test(l.liga))?.liga
}

/** Taxa do item X em R pelo par direto X|R (em qualquer ordem). Sem negócio na hora = undefined. */
function taxaDireta(m: CambioMercado, x: string, r: string): Taxa | undefined {
  const vx = m.volume_traded[x] ?? 0, vr = m.volume_traded[r] ?? 0
  if (!(vx > 0 && vr > 0)) return undefined
  // ratio {X: a, R: b} = a de X por b de R -> 1 X = b/a R
  const t = (rt: Record<string, number>) => (rt[x] && rt[r] !== undefined ? rt[r]! / rt[x]! : NaN)
  const lo = t(m.lowest_ratio), hi = t(m.highest_ratio)
  const faixa: [number, number] = [Math.min(lo, hi), Math.max(lo, hi)]
  return { media: vr / vx, faixa, volumeItem: vx, volumeRef: vr }
}

/** Tabela de preços de uma liga, a partir de um resumo de hora. Hora = next_change_id - 3600. */
export function tabelaCambio(r: CambioResumo, liga: string, nomes: CambioNomes): CambioTabela {
  const porItem = new Map<string, PrecoCambio>()
  const item = (id: string): PrecoCambio => {
    let p = porItem.get(id)
    if (!p) {
      const n = nomes[id]
      p = { id, nomeEn: n?.[0] ?? id, nomePt: n?.[1] ?? undefined, taxas: {} }
      porItem.set(id, p)
    }
    return p
  }
  for (const m of r.markets) {
    if (m.league !== liga) continue
    const [a, b] = m.market_pair
    for (const [ref, rid] of Object.entries(REF) as [RefMoeda, string][]) {
      for (const [x, y] of [[a, b], [b, a]] as const) {
        if (y !== rid || x === rid) continue
        const t = taxaDireta(m, x, y)
        if (!t) continue
        const p = item(x)
        const old = p.taxas[ref]
        // mesmo par em duas linhas (ordem trocada): soma as quantidades, junta as faixas
        p.taxas[ref] = old
          ? { media: (old.volumeRef + t.volumeRef) / (old.volumeItem + t.volumeItem), faixa: [Math.min(old.faixa[0], t.faixa[0]), Math.max(old.faixa[1], t.faixa[1])], volumeItem: old.volumeItem + t.volumeItem, volumeRef: old.volumeRef + t.volumeRef }
          : t
      }
    }
  }
  // as moedas de referência entre si: 1 divine em exalted e chaos etc. já saem pelos pares diretos acima
  return { liga, horaIni: r.next_change_id - 3600, itens: [...porItem.values()].filter((p) => Object.keys(p.taxas).length > 0) }
}

/** Acha o item da tabela pelo nome como o jogo escreve (pt ou en). Nome de dois códigos com preço = sem dado. */
export function acharPorNome(t: CambioTabela, nome: string): PrecoCambio | 'ambiguo' | undefined {
  const k = nome.trim().toLowerCase()
  const achados = t.itens.filter((p) => p.nomeEn.toLowerCase() === k || p.nomePt?.toLowerCase() === k)
  if (achados.length > 1) return 'ambiguo'
  return achados[0]
}

/**
 * Nome do item no texto do Ctrl+C: a linha logo depois de "Rarity:"/"Raridade:" no cabeçalho.
 * Pilha: "Stack Size: 3/20" (en) ou "Tamanho da Pilha: 3/20" (pt). O rótulo pt ainda não foi visto numa
 * amostra real; se não bater, o app mostra só o preço da unidade.
 */
export function nomeEPilha(text: string): { nome?: string; pilha?: number } {
  const linhas = text.replace(/\r\n?/g, '\n').split('\n').map((l) => l.trim())
  const i = linhas.findIndex((l) => /^(?:Rarity|Raridade): /.test(l))
  if (i < 0) return {}
  const nome = linhas[i + 1] && !/^-{8}/.test(linhas[i + 1]!) ? linhas[i + 1] : undefined
  const ps = linhas.map((l) => /^(?:Stack Size|Tamanho da Pilha): ([\d.,\s]+)\//.exec(l)).find(Boolean)
  const pilha = ps ? Number(ps[1]!.replace(/[.,\s]/g, '')) : undefined
  return { nome, pilha: pilha && pilha > 0 ? pilha : undefined }
}

const NOME_REF: Record<RefMoeda, string> = { divine: 'div', exalted: 'ex', chaos: 'chaos' }

/** número curto em pt-BR: 3 algarismos significativos abaixo de 100, inteiro acima */
export function numCurto(v: number): string {
  if (!isFinite(v)) return 'sem dado'
  const casas = v >= 100 ? 0 : v >= 10 ? 1 : v >= 1 ? 2 : Math.min(6, 2 - Math.floor(Math.log10(v)))
  return v.toLocaleString('pt-BR', { maximumFractionDigits: casas, minimumFractionDigits: 0 })
}

/** "0,0376 div · 7,71 ex" (as moedas de referência com par direto) */
export function textoTaxas(p: PrecoCambio, mult = 1): string {
  const partes = (['divine', 'exalted', 'chaos'] as RefMoeda[]).filter((r) => p.taxas[r]).map((r) => `${numCurto(p.taxas[r]!.media * mult)} ${NOME_REF[r]}`)
  return partes.length ? partes.join(' · ') : 'sem negócio na hora'
}

/** hora local do PC: "09h–10h" */
export function textoHora(horaIni: number): string {
  const h = (s: number) => `${String(new Date(s * 1000).getHours()).padStart(2, '0')}h`
  return `${h(horaIni)}–${h(horaIni + 3600)}`
}
