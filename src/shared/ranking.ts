// Janela de análise: os itens avaliados na sessão, agrupados por slot, do 1 (melhor) ao pior.
// ESCOLHA DO APP (provisória até a nota da fase 4): primeiro quem não quebra nada, depois maior variação
// de DPS, depois vida, depois ES. Variação sem dado fica abaixo das que têm número. Nenhum peso inventado.

import type { SlotEvaluation } from './evaluate'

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

export function compareSlot(a: SlotEvaluation, b: SlotEvaluation): number {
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
        .map(({ item, ev }, i) => ({
          rank: i + 1, key: item.key, name: item.name, at: item.at, verdict: ev.verdict, breaks: ev.breaks.length, seal: ev.seal,
          dpsBefore: ev.dps.before, dpsAfter: ev.dps.after, unchanged: ev.seal.length === 1 && ev.seal[0] === UNCHANGED
        }))
    }))
}

/** Pedaço da lista do slot para a janela: item normal, ou vários "sem mudança" seguidos juntos numa linha. */
export type PanelRow =
  | { kind: 'item'; item: RankedItem }
  | { kind: 'unchanged'; from: number; to: number; names: string[] }

export function panelRows(items: RankedItem[]): PanelRow[] {
  const out: PanelRow[] = []
  for (const it of items) {
    const last = out[out.length - 1]
    if (it.unchanged && last?.kind === 'unchanged') { last.to = it.rank; last.names.push(it.name); continue }
    out.push(it.unchanged ? { kind: 'unchanged', from: it.rank, to: it.rank, names: [it.name] } : { kind: 'item', item: it })
  }
  return out
}
