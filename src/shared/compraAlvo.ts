// Fase 11 (Leandro 20/12/2026, "implemente"): uma regra só para analisar e comprar itens.
// 1) Pesos por mod medidos na BUILD DE REFERÊNCIA (o alvo): cada mod da lista do trade entra sozinho num item raro vazio
//    da base no lugar da peça, e o PoB calcula. Peso = ganho na nota ÷ valor do mod. Método do PoB2 (busca por peso,
//    Classes/TradeQueryGenerator.lua), com a nota do app no lugar da razão do PoB.
// 2) Busca no trade oficial com o filtro de soma ponderada ("weight"); soma mínima = 50% da soma da peça atual (como o PoB).
// 3) Cada anúncio é calculado no PoB trocando a peça: "no alvo" (referência) e "agora" (a sua build), com a mesma nota
//    do Ctrl+C (notaEntre). Quem ordena é o alvo; o preço vai ao lado, em divine pelo câmbio oficial.
// Nada inventado: mod que o PoB não lê fica fora da busca e aparece como "sem dado"; moeda sem par direto com divine
// no câmbio oficial fica "sem dado" em divine (o pedido do vendedor aparece como veio).
import type { Stats } from './engine'
import { notaEntre } from './evaluate'
import { pctTxt, type Nota, type Pesos } from './nota'
import { REF, type CambioTabela } from './cambio'

/** resposta do motor (peso_mods) */
export interface PesoModsResult {
  slot: string
  /** categoria do trade (ex.: accessory.ring) e a do PoB (ex.: Ring) */
  categoria: string
  categoriaPob: string
  /** base do item vazio do teste e de onde ela veio */
  base: string
  baseDe: 'referência' | 'sua peça'
  antes: Stats
  vazio: Stats
  atual?: Stats
  atualDe?: string
  atualNome?: string
  mods: { id: string; texto: string; tipo: string; linha: string; valor: number; faixa: [number, number]; depois: Stats; naoLeu?: boolean }[] | Record<string, never>
  segundos?: number
}

export interface PesoMod {
  id: string
  /** texto do mod no trade (inglês) */
  texto: string
  /** linha testada no PoB, com o valor de teste */
  linha: string
  valor: number
  /** ganho na nota (pontos %) com o mod sozinho no item vazio, sobre o item vazio */
  ganho: number
  /** ganho por ponto do mod: vai para a busca */
  peso: number
}

export interface PesosDaPeca {
  slot: string
  categoria: string
  base: string
  baseDe: string
  /** mods que rendem, do maior ganho para o menor */
  mods: PesoMod[]
  /** mods que o PoB não lê (fora da busca: "sem dado") */
  naoLidos: string[]
  /** soma ponderada da peça de hoje (mesma escala dos pesos); ausente = sem dado */
  somaAtual?: number
  atualDe?: string
  atualNome?: string
}

/** variação abaixo disso (pontos de nota) não conta: ruído de arredondamento do PoB */
const GANHO_MIN = 0.001

/** Pesos por mod a partir dos números do PoB, com a nota do app (mesmos pesos dano/defesa do Ctrl+C). */
export function pesosDosMods(r: PesoModsResult, pesos: Pesos): PesosDaPeca {
  const vazio = notaEntre(r.antes, r.vazio, pesos).valor
  const mods: PesoMod[] = []
  const naoLidos: string[] = []
  for (const m of Array.isArray(r.mods) ? r.mods : []) {
    if (m.naoLeu) { naoLidos.push(m.linha); continue }
    const n = notaEntre(r.antes, m.depois, pesos).valor
    if (typeof n !== 'number' || typeof vazio !== 'number' || !m.valor) continue
    const ganho = n - vazio
    if (ganho > GANHO_MIN) mods.push({ id: m.id, texto: m.texto, linha: m.linha, valor: m.valor, ganho, peso: ganho / m.valor })
  }
  mods.sort((a, b) => b.ganho - a.ganho || Math.abs(b.peso) - Math.abs(a.peso))
  const atual = r.atual ? notaEntre(r.antes, r.atual, pesos).valor : undefined
  return {
    slot: r.slot, categoria: r.categoria, base: r.base, baseDe: r.baseDe, mods, naoLidos,
    somaAtual: typeof atual === 'number' && typeof vazio === 'number' ? atual - vazio : undefined,
    atualDe: r.atualDe, atualNome: r.atualNome
  }
}

/**
 * Sem login, o site recusa a soma ponderada (conferido em 20/12/2026 no domínio novo: "Query is too complex ... Logging
 * in will increase this limit." já com 4 mods). Sem login a busca é a contagem "pelo menos 3 destes 12" (como o Guia do
 * Exilado). Com login (opcional, Leandro 20/12), a soma ponderada completa, com o limite de complexidade do PoB2
 * (200 - 54 - 4 - 4 de base, 4 por mod: até 32); recusada por complexidade = 16, depois 12. A ordem final é sempre a
 * do PoB, então a lista continua certa nos dois casos; o que muda é quais anúncios o site devolve.
 */
export const MAX_FILTROS_PESO = 12
export const MAX_FILTROS_LOGIN = 32

export interface OpcoesBusca {
  liga: string
  /** fração da soma da peça atual que vira o mínimo (padrão do PoB: 0,5) */
  fracaoMinima: number
  /** nível exigido máximo (o do personagem); ausente = sem filtro */
  nivelMax?: number
  /** atributos exigidos máximos (os do personagem); ausente = sem filtro (opção, Leandro 20/12) */
  atributosMax?: { str?: number; dex?: number; int?: number }
  /** só únicos (Leandro 20/12, como o Guia do Exilado); padrão = só não únicos, como o PoB */
  unicos?: boolean
}

const arred = (v: number): number => Number(v.toPrecision(4))

export interface ConsultaPeso {
  /** com login: soma ponderada com 32, 16 e 12 mods (a primeira que o site aceitar) */
  comLogin: Record<string, unknown>[]
  /** sem login: "pelo menos 3 destes 12" */
  semLogin: Record<string, unknown>[]
  minimo?: number
  /** mods na soma completa e na contagem */
  filtros: number
  filtrosContagem: number
}

/** Corpo da busca do trade (POST /api/trade/search), no formato do PoB2 (TradeQuery: sort statgroup.0 desc). */
export function consultaPorPeso(p: PesosDaPeca, o: OpcoesBusca): ConsultaPeso {
  const minimo = typeof p.somaAtual === 'number' && p.somaAtual > 0 ? arred(p.somaAtual * o.fracaoMinima) : undefined
  const filters: Record<string, unknown> = {
    type_filters: { filters: { category: { option: p.categoria }, rarity: { option: o.unicos ? 'unique' : 'nonunique' } } }
  }
  const req: Record<string, { max: number }> = {}
  if (o.nivelMax && o.nivelMax > 0) req.lvl = { max: Math.floor(o.nivelMax) }
  for (const k of ['str', 'dex', 'int'] as const) {
    const v = o.atributosMax?.[k]
    if (typeof v === 'number' && Number.isFinite(v) && v >= 0) req[k] = { max: Math.floor(v) }
  }
  if (Object.keys(req).length) filters.req_filters = { disabled: false, filters: req }
  const soma = (n: number) => {
    const usados = p.mods.slice(0, n)
    // a soma mínima vale para a peça inteira; com menos mods na busca, cai na mesma proporção (Guia do Exilado)
    const min = minimo !== undefined ? arred(minimo * Math.min(1, n / Math.max(1, Math.min(MAX_FILTROS_LOGIN, p.mods.length)))) : undefined
    return {
      query: { status: { option: 'online' }, filters, stats: [{ type: 'weight', ...(min !== undefined ? { value: { min } } : {}), filters: usados.map((m) => ({ id: m.id, value: { weight: arred(m.peso) } })) }] },
      sort: { 'statgroup.0': 'desc' }
    }
  }
  const tamanhos = [...new Set([MAX_FILTROS_LOGIN, 16, MAX_FILTROS_PESO].map((n) => Math.min(n, p.mods.length)))]
  // sem login: pelo menos 3 dos mods de maior ganho, ordenado pelo 1º explícito (Guia do Exilado, trade-upgrade.cjs)
  const top = p.mods.slice(0, MAX_FILTROS_PESO)
  const primeiro = top.find((m) => m.id.startsWith('explicit.')) ?? top[0]
  const contagem = {
    query: { status: { option: 'online' }, filters, stats: [{ type: 'count', value: { min: Math.max(1, Math.min(3, top.length)) }, filters: top.map((m) => ({ id: m.id })) }] },
    sort: primeiro ? { [`stat.${primeiro.id}`]: 'desc' } : { price: 'asc' }
  }
  return { comLogin: tamanhos.map(soma), semLogin: [contagem], minimo, filtros: Math.min(MAX_FILTROS_LOGIN, p.mods.length), filtrosContagem: top.length }
}

/** mod do anúncio: texto (API antiga) ou objeto com o texto em description (domínio novo, 20/12/2026) */
export type ModAnuncio = string | { description?: string; flags?: Record<string, boolean> }

/** Anúncio do trade (resposta do fetch), só o que o app usa */
export interface AnuncioTrade {
  id: string
  listing?: { indexed?: string; account?: { name?: string }; price?: { amount?: number; currency?: string; type?: string } }
  item?: {
    rarity?: string; name?: string; typeLine?: string; baseType?: string; ilvl?: number; corrupted?: boolean; doubleCorrupted?: boolean; mirrored?: boolean; sanctified?: boolean
    properties?: { name: string; values: [string, number][] }[]
    requirements?: { name: string; values: [string, number][] }[]
    sockets?: unknown[]
    enchantMods?: ModAnuncio[] | null; runeMods?: ModAnuncio[] | null; implicitMods?: ModAnuncio[] | null; explicitMods?: ModAnuncio[] | null
    fracturedMods?: ModAnuncio[] | null; desecratedMods?: ModAnuncio[] | null; craftedMods?: ModAnuncio[] | null
    pseudoMods?: ModAnuncio[] | null
  }
}

/** "[Spell|Spell] Damage" -> "Spell Damage"; "<x>{texto}" -> "texto" (escapeGGGString do PoB) */
export function limparTextoGgg(t: string): string {
  return t.replace(/<[^>]+>\{([^}]+)\}/g, '$1').replace(/\[([^|\]]+)\]/g, '$1').replace(/\[[^|]+\|([^|\]]+)\]/g, '$1')
}

/**
 * Texto do item no formato do PoB a partir do anúncio (porta de TradeQueryRequests:FetchResultBlock do PoB2).
 * O anúncio tem que vir do site em inglês (o PoB só lê inglês).
 */
export function itemDoAnuncio(a: AnuncioTrade): string | undefined {
  const it = a.item
  if (!it || !it.typeLine || !it.rarity) return undefined
  const prop = (n: string) => it.properties?.find((p) => limparTextoGgg(p.name) === n)?.values?.[0]?.[0]
  const l: string[] = [`Rarity: ${it.rarity.toUpperCase()}`]
  if (it.name) l.push(it.name)
  l.push(it.typeLine)
  const charm = prop('Charm Slots'), spirit = prop('Spirit'), ar = prop('Armour'), ev = prop('Evasion Rating'), es = prop('Energy Shield')
  if (charm) l.push(`Charm Slots: ${charm}`)
  if (spirit) l.push(`Spirit: ${spirit}`)
  if (ar) l.push(`Armour: ${ar}`)
  if (ev) l.push(`Evasion: ${ev}`)
  if (es) l.push(`Energy Shield: ${es}`)
  if (it.ilvl) l.push(`Item Level: ${it.ilvl}`)
  const q = prop('Quality')
  if (q) l.push(`Quality: ${q.replace(/^\+/, '').replace(/%$/, '')}`)
  if (it.sockets?.length) l.push(`Sockets: ${it.sockets.map(() => 'S').join(' ')}`)
  const nivel = it.requirements?.find((r) => r.name === 'Level')?.values?.[0]?.[0]
  if (nivel) l.push(`LevelReq: ${nivel}`)
  const rad = prop('Radius'), lim = prop('Limited to')
  if (rad) l.push(`Radius: ${rad}`)
  if (lim) l.push(`Limited to: ${lim}`)
  // texto do mod com as marcas {flag} como o PoB2 (processLine); linha sem texto fica de fora
  const linha = (m: ModAnuncio): string | undefined => {
    if (typeof m === 'string') return limparTextoGgg(m)
    if (!m || typeof m.description !== 'string') return undefined
    const flags = Object.entries(m.flags ?? {}).filter(([, v]) => v).map(([k]) => `{${k}}`).join('')
    return flags + limparTextoGgg(m.description)
  }
  const lista = (x: ModAnuncio[] | null | undefined) => (x ?? []).map(linha).filter((v): v is string => !!v)
  const ench = lista(it.enchantMods), runa = lista(it.runeMods), impl = lista(it.implicitMods), expl = lista(it.explicitMods)
  l.push(`Implicits: ${ench.length + runa.length + impl.length}`)
  for (const m of ench) l.push(`{enchant}${m}`)
  for (const m of runa) l.push(`{enchant}{rune}${m}`)
  for (const m of impl) l.push(m)
  for (const m of expl) l.push(m)
  if (it.mirrored) l.push('Mirrored')
  if (it.doubleCorrupted) l.push('Twice Corrupted')
  else if (it.corrupted) l.push('Corrupted')
  if (it.sanctified) l.push('Sanctified')
  return l.join('\n')
}

/** códigos de moeda do trade -> código do jogo das moedas de referência do câmbio */
const MOEDA_REF: Record<string, keyof typeof REF> = { divine: 'divine', exalted: 'exalted', chaos: 'chaos' }

/**
 * Preço em divine: divine = o próprio valor; exalted e chaos = pela taxa do par direto com divine no câmbio oficial
 * (média da hora). Outra moeda ou sem negócio na hora = sem dado (o app não converte por terceira moeda).
 */
export function precoEmDivine(valor: number | undefined, moeda: string | undefined, tabela?: CambioTabela): number | undefined {
  if (typeof valor !== 'number' || !moeda) return undefined
  if (moeda === 'divine') return valor
  const ref = MOEDA_REF[moeda]
  if (!ref || !tabela) return undefined
  const t = tabela.itens.find((p) => p.id === REF[ref])?.taxas.divine
  return t ? valor * t.media : undefined
}

export interface LinhaCompra {
  id: string
  nome: string
  raw: string
  /** pedido do vendedor, como veio */
  valor?: number
  moeda?: string
  divine?: number
  conta?: string
  publicado?: string
  /** nota com a peça trocada na build de referência */
  alvo?: Nota
  /** nota com a peça trocada na sua build */
  agora?: Nota
  /** ganho no alvo por divine */
  porDivine?: number
  /** linhas que o PoB não entendeu no item */
  naoLidas: string[]
  erro?: string
}

/** números do PoB de compare_lista -> notas (mesma conta do Ctrl+C) */
export function notasDaLista(r: { before: Stats; itens: ({ after?: Stats; error?: string; unsupported?: string[] | Record<string, never> } | null)[] }, pesos: Pesos): { nota?: Nota; erro?: string; naoLidas: string[] }[] {
  return r.itens.map((x) => {
    if (!x || !x.after) return { erro: x?.error ?? 'sem dado', naoLidas: [] }
    return { nota: notaEntre(r.before, x.after, pesos), naoLidas: Array.isArray(x.unsupported) ? x.unsupported : [] }
  })
}

export type OrdemCompra = 'alvo' | 'porDivine' | 'agora' | 'preco'

export function ordenarCompra(l: LinhaCompra[], ordem: OrdemCompra): LinhaCompra[] {
  const v = (x: number | undefined, nada = -Infinity) => (typeof x === 'number' ? x : nada)
  return [...l].sort((a, b) =>
    ordem === 'preco' ? v(a.divine, Infinity) - v(b.divine, Infinity) || v(b.alvo?.valor) - v(a.alvo?.valor)
      : ordem === 'agora' ? v(b.agora?.valor) - v(a.agora?.valor) || v(b.alvo?.valor) - v(a.alvo?.valor)
        : ordem === 'porDivine' ? v(b.porDivine) - v(a.porDivine) || v(b.alvo?.valor) - v(a.alvo?.valor)
          : v(b.alvo?.valor) - v(a.alvo?.valor) || v(a.divine, Infinity) - v(b.divine, Infinity))
}

/** ganho por divine só para ganho positivo e preço > 0 (preço 0 ou sem dado = sem dado) */
export function ganhoPorDivine(alvo: Nota | undefined, divine: number | undefined): number | undefined {
  return typeof alvo?.valor === 'number' && alvo.valor > 0 && typeof divine === 'number' && divine > 0 ? alvo.valor / divine : undefined
}

export interface CompraResultado {
  slot: string
  /** de onde vieram os pesos e o "no alvo" */
  alvoNome: string
  /** sem referência: os pesos e o "no alvo" saem da sua build (aviso na tela) */
  semReferencia: boolean
  pesos: PesosDaPeca
  minimo?: number
  filtros: number
  /** a busca foi "pelo menos 3 destes mods" (sem login o site recusa a soma ponderada) */
  contagem?: boolean
  /** a busca foi com o login da pessoa no site (soma ponderada completa) */
  autenticado?: boolean
  /** só únicos */
  unicos?: boolean
  total?: number
  /** endereço da mesma busca no site, para abrir */
  url?: string
  linhas: LinhaCompra[]
  avisos: string[]
  ms: number
}

/** progresso para a tela */
export interface CompraProgresso { etapa: string; feito?: number; total?: number }

/** Ctrl+C: "no alvo (etapa): nota +12% (Anel 1)" */
export function linhaAlvo(a: { nome: string; slot?: string; nota?: number }, slotPt: (s: string) => string = (s) => s): string {
  return a.nota === undefined ? `no alvo (${a.nome}): sem dado` : `no alvo (${a.nome}): nota ${pctTxt(a.nota)}${a.slot ? ` (${slotPt(a.slot)})` : ''}`
}
