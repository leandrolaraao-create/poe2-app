import { describe, expect, it } from 'vitest'
import { rankBySlot } from '../src/shared/ranking'
import type { SlotEvaluation } from '../src/shared/evaluate'

function ev(slot: string, dps?: number, life = 0, breaks = 0): SlotEvaluation {
  return {
    slot, dps: { key: 'CombinedDPS', diff: dps }, life: { key: 'Life', diff: life }, es: { key: 'EnergyShield', diff: 0 }, resists: [], extras: [],
    breaks: Array.from({ length: breaks }, () => ({ kind: 'custo-mana', cost: 1, available: 0 }) as const), usability: { missingAttrs: [] },
    verdict: 'igual', seal: [`dps ${dps}`], changes: [], skills: [], others: []
  } as SlotEvaluation
}
const item = (key: string, ...slots: SlotEvaluation[]) => ({ key, name: key, at: key, slots })

describe('ranking da janela de análise (quebra, dano/s, vida, ES)', () => {
  it('quem quebra algo fica abaixo, mesmo com mais dano/s', () => {
    const g = rankBySlot([item('a', ev('Helmet', 900, 0, 1)), item('b', ev('Helmet', 100)), item('c', ev('Helmet', 300))])
    expect(g[0]!.items.map((i) => [i.rank, i.key])).toEqual([[1, 'c'], [2, 'b'], [1, 'a']])
    expect(g[0]!.items[2]!.sub).toBe('pior')
  })
  it('empate de dano/s decide pela vida; DPS sem dado vai por último', () => {
    const g = rankBySlot([item('a', ev('Boots', 50, 10)), item('b', ev('Boots', undefined, 999)), item('c', ev('Boots', 50, 40))], ['dps', 'vida'])
    expect(g[0]!.items.map((i) => i.key)).toEqual(['c', 'a', 'b'])
  })
  it('as duas botas do Leandro: a ordem escolhida decide (vida, EHP ou velocidade)', () => {
    // azul: +16 vida; amarela: +15 vida, +9% frio, +10% velocidade (PoB: 1,10 -> 1,20 de modificador)
    const azul = { ...ev('Boots', 0, 16), diffs: { Life: 16, TotalEHP: 40, EffectiveMovementSpeedMod: 0 } } as SlotEvaluation
    const amarela = { ...ev('Boots', 0, 15), resists: [{ key: 'ColdResist', element: 'Cold', diff: 9 }], diffs: { Life: 15, TotalEHP: 61, EffectiveMovementSpeedMod: 0.1 } } as SlotEvaluation
    const ordem = (o?: import('../src/shared/rankCriteria').CriterionId[]) => rankBySlot([item('azul', azul), item('amarela', amarela)], o)[0]!.items.map((i) => i.key)
    expect(ordem(['dps', 'vida'])).toEqual(['azul', 'amarela'])
    expect(ordem()).toEqual(['amarela', 'azul']) // padrão DPS, EHP
    expect(ordem(['movimento', 'vida'])).toEqual(['amarela', 'azul'])
    expect(ordem(['resist'])).toEqual(['amarela', 'azul'])
  })
  it('item de dois slots aparece nos dois grupos, na ordem dos slots', () => {
    const g = rankBySlot([item('anel', ev('Ring 2', 5), ev('Ring 1', 7)), item('elmo', ev('Helmet', 1))])
    expect(g.map((x) => x.slot)).toEqual(['Helmet', 'Ring 1', 'Ring 2'])
  })
})

import { panelRows, type RankedItem } from '../src/shared/ranking'

describe('linhas da janela de análise', () => {
  const it0 = (rank: number, unchanged: boolean): RankedItem =>
    ({ rank, key: 'k' + rank, name: 'item ' + rank, at: '', verdict: unchanged ? 'neutro' : 'melhor', breaks: 0, seal: unchanged ? ['sem mudança'] : ['+1% dano/s'], unchanged, sub: 'agora', extras: [], changes: [], skills: [], others: [], veredito: 'Equipe', motivos: [] }) as RankedItem
  it('junta os "sem mudança" seguidos numa linha e mantém os outros', () => {
    const rows = panelRows([it0(1, false), it0(2, true), it0(3, true), it0(4, true), it0(5, false), it0(6, true)])
    expect(rows.filter((r) => r.kind !== 'sub').map((r) => (r.kind === 'item' ? r.item.rank : r.kind === 'unchanged' ? `${r.from}-${r.to}:${r.names.length}` : ''))).toEqual([1, '2-4:3', 5, '6-6:1'])
    // o ✕ da linha "sem mudança" fecha todos os itens dela
    expect(rows.filter((r) => r.kind === 'unchanged').map((r) => (r as { keys: string[] }).keys)).toEqual([['k2', 'k3', 'k4'], ['k6']])
  })
})

describe('três grupos: upgrade agora, upgrade futuro, pior', () => {
  it('quem não pode usar vai para o subgrupo de baixo, com numeração própria, mesmo com mais dano/s', () => {
    const ev = (dps: number, canUse: boolean) => ({
      slot: 'Weapon 1', dps: { key: 'CombinedDPS', before: 100, after: 100 + dps, diff: dps }, life: { key: 'Life', diff: 0 }, es: { key: 'EnergyShield', diff: 0 },
      resists: [], extras: [], breaks: [], verdict: dps > 0 ? 'melhor' : 'pior', seal: [`${dps}`], changes: [], skills: [], others: [],
      usability: canUse ? { canUse: true, missingAttrs: [] } : { canUse: false, levelReq: 34, levelsToGo: 3, missingAttrs: [{ attr: 'Int', need: 50, have: 19 }] }
    }) as never
    const g = rankBySlot([
      { key: 'a', name: 'A', at: '', slots: [ev(10, true)] },
      { key: 'b', name: 'B', at: '', slots: [ev(500, false)] },
      { key: 'c', name: 'C', at: '', slots: [ev(-5, true)] },
      { key: 'd', name: 'D', at: '', slots: [ev(30, false)] }
    ])[0]!
    expect(g.items.map((i) => `${i.sub}:${i.rank}:${i.name}`)).toEqual(['agora:1:A', 'futuro:1:B', 'futuro:2:D', 'pior:1:C'])
    expect(g.items[1]!.useNote).toBe('Nv 34 (faltam 3) · +31 Int')
    expect(panelRows(g.items).filter((r) => r.kind === 'sub').map((r) => (r as { label: string }).label)).toEqual(['Equipe: melhor que o seu', 'Melhor quando puder usar', 'Não equipe: pior ou quebra a build'])
  })
})

import { sanitizeOrder } from '../src/shared/rankCriteria'
describe('ordem de critérios', () => {
  it('só critérios conhecidos, sem repetir; vazia vira o padrão', () => {
    expect(sanitizeOrder(['movimento', 'x', 'movimento', 'dps'])).toEqual(['movimento', 'dps'])
    expect(sanitizeOrder([])).toEqual(['nota', 'dps', 'ehp'])
    expect(sanitizeOrder(undefined)).toEqual(['nota', 'dps', 'ehp'])
  })
})

import { motivosDe, subOf } from '../src/shared/ranking'
import { palavraSelo } from '../src/shared/sealFormat'

describe('U5: veredito em palavras e a regra global "melhoria só com ganho"', () => {
  const pesos = { dano: 0.5, defesa: 0.5 }
  const base = (verdict: string, dano: number, defesa: number, canUse = true) => ({
    slot: 'Helmet', dps: { key: 'CombinedDPS' }, life: { key: 'Life', diff: -27 }, es: { key: 'EnergyShield', diff: 16 }, resists: [], extras: [], breaks: [],
    verdict, seal: [], changes: [], skills: [], others: [], usability: canUse ? { canUse: true, missingAttrs: [] } : { canUse: false, levelReq: 34, levelsToGo: 3, missingAttrs: [] },
    nota: { valor: 0.5 * dano + 0.5 * defesa, dano, defesa, pesos, usados: pesos }
  }) as never
  it('nota ±0% que ganha e perde (o Beaded Circlet do Leandro) não é melhoria', () => {
    const e = base('misto', 0, -0.01)
    expect(subOf(e)).toBe('neutro')
    expect(motivosDe(e)[0]).toBe('não muda o seu dano nem os golpes que você aguenta')
    expect(palavraSelo({ item: {}, slots: [e] } as never)?.palavra).toBe('◆ SEM GANHO CLARO: não precisa trocar')
  })
  it('melhoria diz o motivo que mais pesa primeiro', () => {
    const e = base('melhor', 2, 12)
    expect(subOf(e)).toBe('agora')
    expect(motivosDe(e)).toEqual(['+12% de golpes que você aguenta', '+2% de dano'])
    expect(palavraSelo({ item: {}, slots: [e] } as never)?.palavra).toBe('▲ MELHOR: equipe (+12% de golpes que você aguenta)')
  })
  it('melhor, mas sem poder usar: guarde, e diz o que falta', () => {
    const e = base('melhor', 10, 0, false)
    expect(subOf(e)).toBe('futuro')
    expect(motivosDe(e)).toEqual(['+10% de dano', 'falta Nv 34 (faltam 3)'])
  })
  it('anel: melhor que um dos dois slots vale como melhor, dizendo qual', () => {
    const r1 = { ...(base('pior', -5, 0) as object), slot: 'Ring 1' }
    const r2 = { ...(base('melhor', 5, 0) as object), slot: 'Ring 2' }
    expect(palavraSelo({ item: {}, slots: [r1, r2] } as never)?.palavra).toBe('▲ MELHOR que o Anel 2: equipe (+5% de dano)')
  })
})
