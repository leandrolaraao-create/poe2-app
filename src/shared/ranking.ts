// Janela de análise: os itens avaliados na sessão, agrupados por slot, do 1 (melhor) ao pior.
// ESCOLHA DO APP (provisória até a nota da fase 4): primeiro quem não quebra nada, depois maior variação
// de DPS, depois vida, depois ES. Variação sem dado fica abaixo das que têm número. Nenhum peso inventado.

import { useNote, type SlotEvaluation } from './evaluate'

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
  /** subgrupo: pode usar agora, ou ainda não (falta nível/atributo); cada subgrupo tem a sua numeração */
  sub: 'agora' | 'depois'
  /** o que falta para usar, curto ("Nv 34 (faltam 3) · +31 Int") */
  useNote?: string
}

export interface SlotGroup {
  slot: string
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

const later = (e: SlotEvaluation) => (e.usability.canUse === false ? 1 : 0)

export function compareSlot(a: SlotEvaluation, b: SlotEvaluation): number {
  if (later(a) !== later(b)) return later(a) - later(b)
  const ba = a.breaks.length > 0 ? 1 : 0
  const bb = b.breaks.length > 0 ? 1 : 0
  if (ba !== bb) return ba - bb
  return desc(a.dps.diff, b.dps.diff) || desc(a.life.diff, b.life.diff) || desc(a.es.diff, b.es.diff)
}

export function rankBySlot(items: RankInput[]): SlotGroup[] {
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
      items: list
        .sort((x, y) => compareSlot(x.ev, y.ev))
        .map(({ item, ev }, i, all) => {
          const sub: RankedItem['sub'] = later(ev) ? 'depois' : 'agora'
          const rank = sub === 'agora' ? i + 1 : i + 1 - all.filter((x) => !later(x.ev)).length
          return {
            rank, key: item.key, name: item.name, at: item.at, verdict: ev.verdict, breaks: ev.breaks.length, seal: ev.seal,
            dpsBefore: ev.dps.before, dpsAfter: ev.dps.after, unchanged: ev.seal.length === 1 && ev.seal[0] === UNCHANGED,
            sub, useNote: useNote(ev.usability) || undefined
          }
        })
    }))
}

/** Pedaço da lista do slot para a janela: item normal, ou vários "sem mudança" seguidos juntos numa linha. */
export type PanelRow =
  | { kind: 'sub'; label: string }
  | { kind: 'item'; item: RankedItem }
  | { kind: 'unchanged'; from: number; to: number; names: string[] }

export function panelRows(items: RankedItem[]): PanelRow[] {
  const out: PanelRow[] = []
  const hasLater = items.some((i) => i.sub === 'depois')
  let sub: RankedItem['sub'] | undefined
  for (const it of items) {
    if (hasLater && it.sub !== sub) {
      sub = it.sub
      out.push({ kind: 'sub', label: sub === 'agora' ? 'Pode usar agora' : 'Ainda não pode usar' })
    }
    const last = out[out.length - 1]
    if (it.unchanged && last?.kind === 'unchanged') { last.to = it.rank; last.names.push(it.name); continue }
    out.push(it.unchanged ? { kind: 'unchanged', from: it.rank, to: it.rank, names: [it.name] } : { kind: 'item', item: it })
  }
  return out
}
