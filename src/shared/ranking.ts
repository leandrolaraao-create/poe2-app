// Janela de análise: os itens avaliados na sessão, agrupados por slot, do 1 (melhor) ao pior.
// Ordem: primeiro quem não quebra nada; depois os critérios na ordem que o usuário escolheu (padrão DPS, EHP;
// rankCriteria.ts), um de cada vez. Variação sem dado fica abaixo das que têm número. Nenhum peso inventado.

import { describeBreak, formatExtra, useNote, type SkillDps, type SlotEvaluation } from './evaluate'
import { criterionValue, DEFAULT_RANK_ORDER, type CriterionId, slotOrder } from './rankCriteria'
import { notaConta, notaCurta, pctTxt } from './nota'

export interface RankInput {
  /** identifica o item (texto copiado); avaliar de novo o mesmo item substitui a entrada antiga */
  key: string
  name: string
  at: string
  slots: SlotEvaluation[]
}

export interface RankedItem {
  rank: number
  key: string
  name: string
  at: string
  verdict: SlotEvaluation['verdict']
  breaks: number
  seal: string[]
  /** DPS da skill principal com o equipado e com este item (do PoB); ausente = sem dado */
  dpsBefore?: number
  dpsAfter?: number
  /** a troca não muda nada que o app mostra (o selo diz "sem mudança") */
  unchanged: boolean
  /** grupo dentro do slot, cada um com a sua numeração:
   *  agora = pode usar e melhora; futuro = melhora, mas ainda não pode usar (falta nível/atributo), números "se pudesse usar";
   *  neutro = sem ganho claro (nota ±0%, ganha e perde, igual ou sem dado); pior = piora ou quebra algo da build */
  sub: Sub
  /** números a mais do PoB que mudam (▲/▼ prontos) */
  extras: string[]
  /** tudo que soma ou reduz contra o equipado */
  changes: string[]
  /** DPS da principal e das skills acompanhadas (fica logo abaixo do nome) */
  skills: SkillDps[]
  /** outros efeitos do item, fora das contas mostradas (com o motivo) */
  others: string[]
  /** o que falta para usar, curto ("Nv 34 (faltam 3) · +31 Int") */
  useNote?: string
  /** fase 4b: "nota +12%" e a conta */
  nota?: string
  notaConta?: string
  /** U5 (Leandro 17/12, "um leigo sabe qual item equipar?"): o veredito em palavras e 1 ou 2 motivos */
  veredito: string
  motivos: string[]
}

export interface SlotGroup {
  slot: string
  /** critérios próprios deste slot (antes dos gerais); ausente = só os gerais */
  slotCriteria?: CriterionId[]
  items: RankedItem[]
}

/** linha do selo quando a troca não muda nada (evaluate.ts) */
export const UNCHANGED = 'sem mudança'

const SLOT_ORDER = ['Weapon 1', 'Weapon 2', 'Helmet', 'Body Armour', 'Gloves', 'Boots', 'Amulet', 'Ring 1', 'Ring 2', 'Ring 3', 'Belt', 'Flask 1', 'Flask 2', 'Charm 1', 'Charm 2', 'Charm 3']

/** compara dois números possivelmente sem dado: maior primeiro, sem dado por último */
function desc(a: number | undefined, b: number | undefined): number {
  if (a === undefined && b === undefined) return 0
  if (a === undefined) return 1
  if (b === undefined) return -1
  return b - a
}

export type Sub = 'agora' | 'futuro' | 'neutro' | 'pior'
export const SUB_LABEL: Record<Sub, string> = { agora: 'Equipe: melhor que o seu', futuro: 'Melhor quando puder usar', neutro: 'Sem ganho claro: não precisa trocar', pior: 'Não equipe: pior ou quebra a build' }
const SUB_ORDER: Record<Sub, number> = { agora: 0, futuro: 1, neutro: 2, pior: 3 }

/** ESCOLHA DO APP (aprovada pelo Leandro em 08/12): quebra ou piora vai para "pior", mesmo que ainda não dê para usar.
 * REGRA GLOBAL (Leandro 17/12): só é "melhoria" (agora ou futura) o que melhora de fato, isto é, veredito "melhor"
 * (com a nota, nota acima de zero). Nota ±0% que ganha numa coisa e perde em outra ("misto"), "igual" e "sem dado" vão
 * para "sem ganho claro" e nunca aparecem como melhoria. */
export function subOf(e: SlotEvaluation): Sub {
  if (e.breaks.length > 0 || e.verdict === 'pior') return 'pior'
  if (e.verdict !== 'melhor') return 'neutro'
  if (e.usability.canUse === false) return 'futuro'
  return 'agora'
}

const VEREDITO: Record<Sub, string> = { agora: 'Equipe', futuro: 'Guarde: melhor quando puder usar', neutro: 'Não precisa trocar', pior: 'Não equipe' }

/** 1 ou 2 motivos curtos, só com números que o app já calcula (nota, quebras, o que falta para usar) */
export function motivosDe(e: SlotEvaluation, sub: Sub = subOf(e)): string[] {
  const out: string[] = []
  if (e.breaks.length) out.push(describeBreak(e.breaks[0]!).replace(/^⚠\s*/, ''))
  const n = e.nota
  const parte = (v: number | undefined, mais: string, menos: string) =>
    typeof v === 'number' && Math.abs(v) >= 0.05 ? `${pctTxt(v)} ${v > 0 ? mais : menos}` : undefined
  const dano = parte(n?.dano, 'de dano', 'de dano')
  const defesa = parte(n?.defesa, 'de golpes que você aguenta', 'de golpes que você aguenta')
  if (sub === 'neutro') {
    if (n && typeof n.valor === 'number') out.push(dano || defesa ? `o que ganha compensa o que perde (${[dano, defesa].filter(Boolean).join(', ')})` : 'não muda o seu dano nem os golpes que você aguenta')
    else out.push(n?.aviso ?? 'o PoB não deu como comparar: sem dado')
  } else {
    // o motivo que pesa mais primeiro
    const ps = [{ t: dano, v: Math.abs(n?.dano ?? 0) }, { t: defesa, v: Math.abs(n?.defesa ?? 0) }].filter((x) => x.t).sort((a, b) => b.v - a.v)
    for (const p of ps) if (out.length < 2) out.push(p.t!)
  }
  if (sub === 'futuro') { const u = useNote(e.usability); if (u) out.push('falta ' + u) }
  return out.slice(0, 2)
}
const later = (e: SlotEvaluation) => SUB_ORDER[subOf(e)]

export function compareSlot(a: SlotEvaluation, b: SlotEvaluation, order: CriterionId[] = DEFAULT_RANK_ORDER): number {
  if (later(a) !== later(b)) return later(a) - later(b)
  const ba = a.breaks.length > 0 ? 1 : 0
  const bb = b.breaks.length > 0 ? 1 : 0
  if (ba !== bb) return ba - bb
  for (const id of order) {
    const c = desc(round(criterionValue(a, id)), round(criterionValue(b, id)))
    if (c) return c
  }
  return 0
}

/** diferenças de ponto flutuante (ex.: 1e-12) não decidem a ordem */
const round = (v: number | undefined) => (v === undefined ? undefined : Math.round(v * 1000) / 1000)

export function rankBySlot(items: RankInput[], order: CriterionId[] = DEFAULT_RANK_ORDER, bySlotOrder: Record<string, CriterionId[]> = {}): SlotGroup[] {
  const bySlot = new Map<string, { item: RankInput; ev: SlotEvaluation }[]>()
  for (const item of items) {
    for (const ev of item.slots) {
      const list = bySlot.get(ev.slot) ?? []
      list.push({ item, ev })
      bySlot.set(ev.slot, list)
    }
  }
  const pos = (s: string) => { const i = SLOT_ORDER.indexOf(s); return i < 0 ? SLOT_ORDER.length : i }
  return [...bySlot.entries()]
    .sort(([a], [b]) => pos(a) - pos(b) || a.localeCompare(b))
    .map(([slot, list]) => ({
      slot,
      slotCriteria: bySlotOrder[slot]?.length ? bySlotOrder[slot] : undefined,
      items: list
        .sort((x, y) => compareSlot(x.ev, y.ev, slotOrder(order, bySlotOrder[slot])))
        .map(({ item, ev }, i, all) => {
          const sub = subOf(ev)
          const rank = i + 1 - all.filter((x) => later(x.ev) < SUB_ORDER[sub]).length
          return {
            rank, key: item.key, name: item.name, at: item.at, verdict: ev.verdict, breaks: ev.breaks.length, seal: ev.seal,
            dpsBefore: ev.dps.before, dpsAfter: ev.dps.after, unchanged: ev.seal.length === 1 && ev.seal[0] === UNCHANGED,
            sub, veredito: VEREDITO[sub], motivos: motivosDe(ev, sub), useNote: useNote(ev.usability) || undefined, nota: ev.nota ? notaCurta(ev.nota) : undefined, notaConta: ev.nota ? notaConta(ev.nota) : undefined, extras: (ev.extras ?? []).map(formatExtra), changes: ev.changes ?? ev.seal, skills: ev.skills ?? [], others: ev.others ?? []
          }
        })
    }))
}

/** Pedaço da lista do slot para a janela: item normal, ou vários "sem mudança" seguidos juntos numa linha. */
export type PanelRow =
  | { kind: 'sub'; sub: Sub; label: string }
  | { kind: 'item'; item: RankedItem }
  | { kind: 'unchanged'; from: number; to: number; names: string[]; keys: string[] }

export function panelRows(items: RankedItem[]): PanelRow[] {
  const out: PanelRow[] = []
  let sub: Sub | undefined
  for (const it of items) {
    if (it.sub !== sub) {
      sub = it.sub
      out.push({ kind: 'sub', sub, label: SUB_LABEL[sub] })
    }
    const last = out[out.length - 1]
    if (it.unchanged && last?.kind === 'unchanged') { last.to = it.rank; last.names.push(it.name); last.keys.push(it.key); continue }
    out.push(it.unchanged ? { kind: 'unchanged', from: it.rank, to: it.rank, names: [it.name], keys: [it.key] } : { kind: 'item', item: it })
  }
  return out
}

/** Fase 4a ("Acabei de equipar"): o slot em que o item fica melhor, pela mesma ordem de critérios da janela de análise.
 * Com dois slots possíveis (anéis, armas), cada um é comparado com a ordem do seu próprio slot. */
export function bestSlot(slots: SlotEvaluation[], order: CriterionId[] = DEFAULT_RANK_ORDER, bySlot: Record<string, CriterionId[]> = {}): SlotEvaluation | undefined {
  return [...slots].sort((a, b) => compareSlot(a, b, slotOrder(order, bySlot[a.slot])))[0]
}
