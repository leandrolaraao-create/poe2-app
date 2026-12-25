// Fase 7 (Leandro 24/12/2026): avaliação da bolsa item a item. Uma tecla por item; o app diz o destino:
//   upgrade (melhora a sua build agora, quando puder usar, ou a build de referência), guardar como base, vender ou
//   jogar fora. O app só indica: nada é enviado ao jogo.
// De onde sai cada resposta (nada inventado):
//   upgrade  = a nota do Ctrl+C na sua build e na build de referência (a regra única da fase 11);
//   base     = item normal ou mágico, não corrompido, cuja base limpa não perde, no PoB e na referência, para a base que
//              a referência usa ali, e cujo nível de item deixa nascer o melhor tier dos mods que mais rendem ali
//              (tiers e níveis do Data/ModItem.lua do PoB; ganho medido no PoB num item vazio dessa base);
//   vender   = pedidos no trade oficial para itens parecidos (a consulta da fase 6c) a partir do valor que a pessoa escolheu;
//   jogar fora = só quando TODAS as respostas acima existem e são "não". Faltou uma = "sem dado", com o motivo;
//   faltou só o preço = "não é upgrade": a comparação já respondeu, e o destino não pode desmentir o selo.
import type { SlotEvaluation } from './evaluate'
import { describeBreak, useNote } from './evaluate'
import { motivosDe, subOf, UNCHANGED } from './ranking'
import { pctTxt } from './nota'
import { REF, type CambioTabela, type RefMoeda } from './cambio'
import { textoAnuncios, type TradeResultado } from './tradeLink'

export type Destino = 'upgrade' | 'base' | 'vender' | 'sem-preco' | 'sem-dado' | 'lixo' | 'pendente'

export const DESTINO_LABEL: Record<Destino, string> = {
  upgrade: 'Upgrade', base: 'Guardar como base', vender: 'Vender', 'sem-preco': 'Não é upgrade, falta o preço', 'sem-dado': 'Sem dado: confira', lixo: 'Jogar fora', pendente: 'Vendo…'
}
export const DESTINO_ICONE: Record<Destino, string> = { upgrade: '▲', base: '⚒', vender: '$', 'sem-preco': '–', 'sem-dado': '?', lixo: '✕', pendente: '…' }
const ORDEM: Destino[] = ['upgrade', 'base', 'vender', 'sem-preco', 'sem-dado', 'lixo', 'pendente']

/** ESCOLHA DO APP: variação de nota na referência abaixo disso não é melhoria (o mesmo limiar do guia em paralelo) */
export const LIMIAR_ALVO = 0.5
/** diferença entre bases limpas que conta como empate (o mesmo limiar da nota do Ctrl+C) */
export const LIMIAR_BASE = 0.05
/** ESCOLHA DO APP: um item tem até 3 prefixos e 3 sufixos; a base é julgada pelos 3 + 3 que mais rendem */
export const MODS_POR_TIPO = 3

export interface MinimoVenda { valor: number; moeda: RefMoeda }

export type RespostaAlvo =
  | { estado: 'pendente' }
  | { estado: 'sem-referencia' }
  | { estado: 'sem-dado'; motivo: string }
  | { estado: 'ok'; nome: string; slot?: string; nota?: number; quebra?: string }

export type RespostaBase =
  | { estado: 'pendente' }
  | { estado: 'sem-dado'; motivo: string }
  | { estado: 'ok'; boa: boolean; motivo: string; detalhe?: string }

export type RespostaPreco =
  | { estado: 'pendente' }
  /** a consulta ao trade está desligada */
  | { estado: 'desligado' }
  | { estado: 'sem-dado'; motivo: string }
  | { estado: 'ok'; resultado: TradeResultado }

export interface EntradaBolsa {
  key: string
  nome: string
  identificado: boolean
  /** comparação com a sua build; ausente = o PoB não comparou (erroAvaliacao diz por quê) */
  slots?: SlotEvaluation[]
  erroAvaliacao?: string
  /** linhas do item fora das contas (sem tradução ou que o PoB não lê) */
  linhasSemDado: number
  /** o item não é normal e a cópia não trouxe nenhum mod explícito: não dá para avaliar */
  semMods?: boolean
  /** mods explícitos que a busca do trade não levou: o preço achado pode ser menor que o do item */
  modsForaDaBusca?: number
  alvo: RespostaAlvo
  base: RespostaBase
  preco: RespostaPreco
}

export interface ItemBolsa {
  key: string
  nome: string
  destino: Destino
  motivos: string[]
  /** preço típico pedido (mediana dos mais baratos), na moeda do valor mínimo */
  preco?: number
  moeda?: RefMoeda
  /** upgrade de agora: o lugar e a nota (para achar o melhor da lista em cada lugar) */
  equipar?: { slot: string; nota: number }
}

/** Texto do Ctrl+C de item não identificado: os mods não aparecem, então nada pode ser dito dele. */
export function naoIdentificado(texto: string): boolean {
  return /^(?:Unidentified|Sem Identificação)\s*$/im.test(texto)
}

/** Valor em outra moeda pelo par direto do câmbio oficial (média da hora). Sem par direto = sem dado. */
export function converter(valor: number, de: string, para: RefMoeda, tabela?: CambioTabela): number | undefined {
  if (de === para) return valor
  if (!(de in REF)) return undefined
  const t = tabela?.itens.find((p) => p.id === REF[de as RefMoeda])?.taxas[para]
  return t ? valor * t.media : undefined
}

/** Mediana dos pedidos mais baratos que o app consegue converter: um pedido isolado (isca) não decide sozinho. */
export function precoTipico(r: TradeResultado, moeda: RefMoeda, tabela?: CambioTabela): number | undefined {
  const v = r.anuncios
    .map((a) => (typeof a.valor === 'number' && a.moeda ? converter(a.valor, a.moeda, moeda, tabela) : undefined))
    .filter((x): x is number => typeof x === 'number')
    .sort((a, b) => a - b)
  if (!v.length) return undefined
  const m = Math.floor(v.length / 2)
  return v.length % 2 ? v[m] : (v[m - 1]! + v[m]!) / 2
}

const nf = new Intl.NumberFormat('pt-BR', { maximumSignificantDigits: 3 })
export const MOEDA_TXT: Record<RefMoeda, string> = { divine: 'div', exalted: 'ex', chaos: 'chaos' }
export const valorTxt = (v: number, m: RefMoeda): string => `${nf.format(v)} ${MOEDA_TXT[m]}`

/** o PoB guarda "Nome, Base"; o jogo mostra só o nome */
const nomeIgual = (doPob: string, nome: string): boolean => doPob === nome || doPob.startsWith(`${nome}, `)

/** O destino do item com o que já se sabe. Chamada de novo a cada resposta que chega. */
export function decidirDestino(e: EntradaBolsa, minimo: MinimoVenda, tabela?: CambioTabela, slotPt: (s: string) => string = (s) => s): ItemBolsa {
  const r = e.preco.estado === 'ok' ? e.preco.resultado : undefined
  const tipico = r?.ok && r.anuncios.length ? precoTipico(r, minimo.moeda, tabela) : undefined
  const pedidos = r?.ok && r.anuncios.length ? `${r.total ?? r.anuncios.length} parecido(s) à venda, os mais baratos: ${textoAnuncios(r.anuncios, 3)}` : undefined
  const sai = (destino: Destino, ...motivos: (string | undefined)[]): ItemBolsa => ({
    key: e.key, nome: e.nome, destino, motivos: motivos.filter((m): m is string => !!m),
    ...(tipico !== undefined ? { preco: tipico, moeda: minimo.moeda } : {})
  })
  if (!e.identificado) return sai('sem-dado', 'não identificado: identifique e aperte a tecla de novo')

  if (e.semMods) return sai('sem-dado', 'a cópia não trouxe os mods do item: aperte Ctrl+Alt+C nele')

  // copiou a peça que já usa: nada a decidir (sem isto ela cairia em vender ou jogar fora)
  const usa = (e.slots ?? []).find((s) => s.current?.name && nomeIgual(s.current.name, e.nome) && s.seal.length === 1 && s.seal[0] === UNCHANGED)
  if (usa) return sai('sem-dado', `igual à peça que você usa em ${slotPt(usa.slot)}`)

  // 1) upgrade: na sua build (agora ou quando puder usar), depois na referência
  const subs = (e.slots ?? []).map((s) => ({ s, sub: subOf(s) }))
  const agora = subs.filter((x) => x.sub === 'agora').sort((a, b) => (b.s.nota?.valor ?? 0) - (a.s.nota?.valor ?? 0))[0]
  const futuro = subs.filter((x) => x.sub === 'futuro').sort((a, b) => (b.s.nota?.valor ?? 0) - (a.s.nota?.valor ?? 0))[0]
  const nota = (v?: number) => (typeof v === 'number' ? `nota ${pctTxt(v)}` : 'nota sem dado')
  if (agora) return { ...sai('upgrade', `equipe em ${slotPt(agora.s.slot)}: ${nota(agora.s.nota?.valor)}`, motivosDe(agora.s, 'agora')[0]), equipar: { slot: agora.s.slot, nota: agora.s.nota?.valor ?? 0 } }
  if (futuro) return sai('upgrade', `guarde para ${slotPt(futuro.s.slot)}: ${nota(futuro.s.nota?.valor)}`, `falta ${useNote(futuro.s.usability)}`)
  if (e.alvo.estado === 'ok' && !e.alvo.quebra && (e.alvo.nota ?? 0) >= LIMIAR_ALVO) {
    return sai('upgrade', `guarde: ${nota(e.alvo.nota)} em ${e.alvo.nome}${e.alvo.slot ? ` (${slotPt(e.alvo.slot)})` : ''}`, 'na sua build de agora não ganha')
  }

  // 2) base para craft
  if (e.base.estado === 'ok' && e.base.boa) return sai('base', e.base.motivo, e.base.detalhe, pedidos)
  if (e.alvo.estado === 'pendente' || e.base.estado === 'pendente') return sai('pendente', 'comparando com a build de referência')

  // 3) vender
  if (tipico !== undefined && tipico >= minimo.valor) return sai('vender', `perto de ${valorTxt(tipico, minimo.moeda)}`, pedidos)
  if (e.preco.estado === 'pendente') return sai('pendente', 'consultando o preço no trade')

  // 4) jogar fora: só com todas as respostas
  const faltaPreco = (() => {
    if (e.preco.estado === 'desligado') return 'ligue "preços do trade no selo" na aba Preços'
    if (e.preco.estado === 'sem-dado') return e.preco.motivo
    if (!r?.ok) return r?.erro ?? 'o trade não respondeu'
    if (!r.anuncios.length) return 'nenhum item parecido à venda para dar o preço: confira no trade'
    if (tipico === undefined) return `os pedidos estão em moeda sem par no câmbio oficial (${textoAnuncios(r.anuncios, 3)})`
    if (e.modsForaDaBusca) return `${e.modsForaDaBusca} mod(s) fora da busca do trade: o preço pode ser maior`
    return undefined
  })()
  const falta = (() => {
    if (!e.slots) return `não comparado com a sua build: ${e.erroAvaliacao ?? 'sem dado'}`
    if (e.linhasSemDado > 0) return `${e.linhasSemDado} linha(s) do item fora das contas: leia antes de jogar fora`
    if (subs.some((x) => x.s.verdict === 'sem-dado')) return 'o PoB não deu como comparar com a sua build'
    if (e.alvo.estado === 'sem-dado') return `build de referência: ${e.alvo.motivo}`
    if (e.base.estado === 'sem-dado') return `base: ${e.base.motivo}`
    return undefined
  })()
  // a quebra ou a perda na sua build ajuda a pessoa a entender por que não é upgrade
  const pior = subs[0] ? (subs[0].s.breaks[0] ? describeBreak(subs[0].s.breaks[0]).replace(/^⚠\s*/, '') : `${nota(subs[0].s.nota?.valor)} na sua build`) : undefined
  if (falta) return sai('sem-dado', falta, faltaPreco && `sem preço: ${faltaPreco}`, pior)
  if (faltaPreco) return sai('sem-preco', faltaPreco, pior)
  return sai('lixo', `perto de ${valorTxt(tipico!, minimo.moeda)}, abaixo de ${valorTxt(minimo.valor, minimo.moeda)}`, pior)
}

/** Vários upgrades para o mesmo lugar: só o melhor é "equipe"; os outros dizem qual é o melhor. */
export function marcarMelhores(itens: ItemBolsa[]): ItemBolsa[] {
  const melhor = new Map<string, ItemBolsa>()
  for (const i of itens) if (i.equipar && i.equipar.nota > (melhor.get(i.equipar.slot)?.equipar?.nota ?? -Infinity)) melhor.set(i.equipar.slot, i)
  return itens.map((i) => {
    const m = i.equipar && melhor.get(i.equipar.slot)
    return m && m !== i ? { ...i, motivos: [...i.motivos, `na lista, ${m.nome} é melhor nesse lugar`] } : i
  })
}

export interface GrupoBolsa { destino: Destino; label: string; itens: ItemBolsa[]; /** soma dos preços típicos (só em Vender) */ total?: string }

/** A lista da sessão por destino, na ordem do que a pessoa faz primeiro. Vender: do mais caro ao mais barato. */
export function agruparBolsa(itens: ItemBolsa[]): GrupoBolsa[] {
  return ORDEM.map((d): GrupoBolsa => {
    const l = marcarMelhores(itens).filter((i) => i.destino === d)
    if (d === 'upgrade') l.sort((a, b) => (b.equipar?.nota ?? -Infinity) - (a.equipar?.nota ?? -Infinity))
    if (d === 'vender') l.sort((a, b) => (b.preco ?? 0) - (a.preco ?? 0))
    const moeda = l[0]?.moeda
    const total = d === 'vender' && l.length > 1 && moeda && l.every((i) => i.moeda === moeda) ? `≈ ${valorTxt(l.reduce((s, i) => s + (i.preco ?? 0), 0), moeda)}` : undefined
    return { destino: d, label: DESTINO_LABEL[d], itens: l, total }
  }).filter((g) => g.itens.length > 0)
}

// ---------------------------------------------------------------------------------------------------------------
// Guardar como base

export interface DadosBase { raridade: string; base: string; nivelItem?: number; corrompido: boolean; /** espelhado ou santificado */ travado?: boolean; implicitos: string[] }

/** Lê do texto no formato do PoB (toPobRaw do app ou BuildRaw do PoB) só o que a base precisa. */
export function dadosDaBase(raw: string): DadosBase | undefined {
  const l = raw.replace(/\r/g, '').split('\n').map((x) => x.trim())
  const raridade = /^Rarity: (\w+)/i.exec(l[0] ?? '')?.[1]?.toUpperCase()
  if (!raridade) return undefined
  const base = raridade === 'RARE' || raridade === 'UNIQUE' ? l[2] : l[1]
  if (!base) return undefined
  const i = l.findIndex((x) => /^Implicits: \d+$/.test(x))
  const n = i >= 0 ? Number(l[i]!.slice(11)) : 0
  return {
    raridade, base,
    nivelItem: Number(/^Item Level: (\d+)/m.exec(raw)?.[1]) || undefined,
    corrompido: l.includes('Corrupted'),
    ...(l.includes('Mirrored') || l.includes('Sanctified') ? { travado: true } : {}),
    // runa e corrupção não são da base
    implicitos: l.slice(i + 1, i + 1 + n).filter((x) => !/\{(?:rune|enchant)\}/.test(x))
  }
}

/** A base limpa: sem mods, sem runas, qualidade 0. As duas bases são comparadas assim, em pé de igualdade. */
export function baseLimpa(base: string, implicitos: string[], linhas: string[] = []): string {
  return ['Rarity: RARE', 'Base limpa', base, 'Quality: 0', `Implicits: ${implicitos.length}`, ...implicitos, ...linhas].join('\n')
}

/** Por que o item nem entra na conta de base; undefined = entra */
export function foraDeBase(d: DadosBase | undefined): string | undefined {
  if (!d) return 'o app não leu a base do item'
  if (d.raridade !== 'NORMAL' && d.raridade !== 'MAGIC') return 'raro ou único já tem os mods: não é base para começar'
  if (d.corrompido) return 'corrompido: não dá mais para mudar os mods'
  if (d.travado) return 'espelhado ou santificado: não dá mais para mudar os mods'
  return undefined
}

export interface ModAlvo { linha: string; tipo: 'Prefix' | 'Suffix'; nivel: number; ganho: number }

/** Os mods que mais rendem na base (até 3 prefixos e 3 sufixos) */
export function melhoresMods(mods: ModAlvo[]): ModAlvo[] {
  const top = (t: ModAlvo['tipo']) => mods.filter((m) => m.tipo === t && m.ganho > LIMIAR_BASE).sort((a, b) => b.ganho - a.ganho || a.nivel - b.nivel).slice(0, MODS_POR_TIPO)
  return [...top('Prefix'), ...top('Suffix')]
}

/** O veredito da base: a base serve e o nível do item deixa nascer o melhor tier dos mods que mais rendem. */
export function julgarBase(o: { base: string; nivelItem?: number; baseRef: string; /** de quem é a base comparada */ refNome: string; difBase?: number; mods: ModAlvo[]; teto: number }): RespostaBase {
  if (o.base !== o.baseRef) {
    if (o.difBase === undefined) return { estado: 'sem-dado', motivo: `o PoB não comparou ${o.base} com ${o.baseRef}` }
    if (o.difBase < -LIMIAR_BASE) return { estado: 'ok', boa: false, motivo: `base mais fraca que ${o.baseRef} (${pctTxt(o.difBase)})` }
  }
  if (o.nivelItem === undefined) return { estado: 'sem-dado', motivo: 'o texto não tem o nível do item' }
  const top = melhoresMods(o.mods)
  if (!top.length) return { estado: 'sem-dado', motivo: 'nenhum mod medido rende nesse lugar' }
  const precisa = Math.max(...top.map((m) => m.nivel))
  const cabem = top.filter((m) => m.nivel <= o.nivelItem!).length
  if (cabem < top.length) return { estado: 'ok', boa: false, motivo: `nível de item ${o.nivelItem}: precisa de ${precisa} para o melhor tier dos ${top.length} mods que mais rendem (cabem ${cabem})` }
  const compara = o.base === o.baseRef ? `mesma base (${o.refNome})` : `${pctTxt(o.difBase!)} sobre ${o.baseRef} (${o.refNome})`
  return {
    estado: 'ok', boa: true, motivo: `${compara}, nível de item ${o.nivelItem} (precisa de ${precisa})`,
    detalhe: `com esse nível pode nascer o melhor tier, até o nível ${o.teto}, dos ${top.length} mods que mais rendem nela`
  }
}
