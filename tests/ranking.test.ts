import { describe, expect, it } from 'vitest'
import { rankBySlot } from '../src/shared/ranking'
import type { SlotEvaluation } from '../src/shared/evaluate'

function ev(slot: string, dps?: number, life = 0, breaks = 0): SlotEvaluation {
  return {
    slot, dps: { key: 'CombinedDPS', diff: dps }, life: { key: 'Life', diff: life }, es: { key: 'EnergyShield', diff: 0 }, resists: [],
    breaks: Array.from({ length: breaks }, () => ({ kind: 'custo-mana', cost: 1, available: 0 }) as const), usability: { missingAttrs: [] },
    verdict: 'igual', seal: [`dps ${dps}`]
  } as SlotEvaluation
}
const item = (key: string, ...slots: SlotEvaluation[]) => ({ key, name: key, at: key, slots })

describe('ranking da janela de análise (quebra, DPS, vida, ES)', () => {
  it('quem quebra algo fica abaixo, mesmo com mais DPS', () => {
    const g = rankBySlot([item('a', ev('Helmet', 900, 0, 1)), item('b', ev('Helmet', 100)), item('c', ev('Helmet', 300))])
    expect(g[0]!.items.map((i) => [i.rank, i.key])).toEqual([[1, 'c'], [2, 'b'], [3, 'a']])
  })
  it('empate de DPS decide pela vida; DPS sem dado vai por último', () => {
    const g = rankBySlot([item('a', ev('Boots', 50, 10)), item('b', ev('Boots', undefined, 999)), item('c', ev('Boots', 50, 40))])
    expect(g[0]!.items.map((i) => i.key)).toEqual(['c', 'a', 'b'])
  })
  it('item de dois slots aparece nos dois grupos, na ordem dos slots', () => {
    const g = rankBySlot([item('anel', ev('Ring 2', 5), ev('Ring 1', 7)), item('elmo', ev('Helmet', 1))])
    expect(g.map((x) => x.slot)).toEqual(['Helmet', 'Ring 1', 'Ring 2'])
  })
})

import { panelRows, type RankedItem } from '../src/shared/ranking'

describe('linhas da janela de análise', () => {
  const it0 = (rank: number, unchanged: boolean): RankedItem =>
    ({ rank, key: 'k' + rank, name: 'item ' + rank, at: '', verdict: unchanged ? 'neutro' : 'melhor', breaks: 0, seal: unchanged ? ['sem mudança'] : ['+1% DPS'], unchanged, sub: 'agora' }) as RankedItem
  it('junta os "sem mudança" seguidos numa linha e mantém os outros', () => {
    const rows = panelRows([it0(1, false), it0(2, true), it0(3, true), it0(4, true), it0(5, false), it0(6, true)])
    expect(rows.map((r) => (r.kind === 'item' ? r.item.rank : r.kind === 'unchanged' ? `${r.from}-${r.to}:${r.names.length}` : r.label))).toEqual([1, '2-4:3', 5, '6-6:1'])
  })
})

describe('pode usar agora x ainda não pode usar', () => {
  it('quem não pode usar vai para o subgrupo de baixo, com numeração própria, mesmo com mais DPS', () => {
    const ev = (dps: number, canUse: boolean) => ({
      slot: 'Weapon 1', dps: { key: 'CombinedDPS', before: 100, after: 100 + dps, diff: dps }, life: { key: 'Life', diff: 0 }, es: { key: 'EnergyShield', diff: 0 },
      resists: [], breaks: [], verdict: dps > 0 ? 'melhor' : 'pior', seal: [`${dps}`],
      usability: canUse ? { canUse: true, missingAttrs: [] } : { canUse: false, levelReq: 34, levelsToGo: 3, missingAttrs: [{ attr: 'Int', need: 50, have: 19 }] }
    }) as never
    const g = rankBySlot([
      { key: 'a', name: 'A', at: '', slots: [ev(10, true)] },
      { key: 'b', name: 'B', at: '', slots: [ev(500, false)] },
      { key: 'c', name: 'C', at: '', slots: [ev(-5, true)] },
      { key: 'd', name: 'D', at: '', slots: [ev(30, false)] }
    ])[0]!
    expect(g.items.map((i) => `${i.sub}:${i.rank}:${i.name}`)).toEqual(['agora:1:A', 'agora:2:C', 'depois:1:B', 'depois:2:D'])
    expect(g.items[2]!.useNote).toBe('Nv 34 (faltam 3) · +31 Int')
    expect(panelRows(g.items).filter((r) => r.kind === 'sub').map((r) => (r as { label: string }).label)).toEqual(['Pode usar agora', 'Ainda não pode usar'])
  })
})
