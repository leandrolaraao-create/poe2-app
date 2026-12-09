import { describe, expect, it } from 'vitest'
import { supportView } from '../src/shared/supportRanking'
import type { SupportRanking } from '../src/shared/engine'

const before = { Str: 50, ReqStr: 40, Dex: 30, ReqDex: 30, Int: 100, ReqInt: 90, SpiritUnreserved: 10, ManaUnreserved: 200, ManaCost: 20 }
const r: SupportRanking = {
  partial: false, before,
  skills: [
    { group: 1, name: 'Blasphemy', supports: [{ index: 2, name: 'Clarity' }], swaps: {} },
    {
      group: 2, name: 'Spark', dps: 1000,
      supports: [{ index: 2, name: 'Pierce', dpsWithout: 1000 }, { index: 3, name: 'Pinpoint', dpsWithout: 1100 }, { index: 4, name: 'Mastery', dpsWithout: 800 }],
      swaps: [
        { out: 'Pierce', in: 'Rapid', fromGroup: 3, fromSkill: 'Ember', dps: 1200, otherBefore: 5000, otherDps: 4000, after: before },
        { out: 'Pierce', in: 'Rapid', fromGroup: 1, fromSkill: 'Blasphemy', dps: 1200, after: before },
        { out: 'Mastery', in: 'Heavy', fromGroup: 3, fromSkill: 'Ember', dps: 1500, otherBefore: 5000, otherDps: 5000, after: { ...before, ReqStr: 70 } },
        { out: 'Pinpoint', in: 'Worse', fromGroup: 3, dps: 900, after: before }
      ]
    },
    { group: 3, name: 'Ember', dps: 5000, supports: {}, swaps: {} }
  ]
}

describe('ranking de suportes', () => {
  const v = supportView(r)
  it('skills com dano do maior para o menor; sem DPS à parte', () => {
    expect(v.skills.map((k) => k.name)).toEqual(['Ember', 'Spark'])
    expect(v.noDps).toEqual(['Blasphemy'])
  })
  it('valor de cada suporte: quanto a skill perde sem ele (negativo = melhor sem ele)', () => {
    const s = v.skills[1]!.supports
    expect(s.map((x) => x.name)).toEqual(['Mastery', 'Pierce', 'Pinpoint'])
    expect(s[0]!.pct).toBeCloseTo(25)
    expect(s[2]!.pct).toBeCloseTo(-9.09, 1)
  })
  it('trocas: só as que ganham; mesma troca fica com a origem que menos prejudica; quebra vai para o fim', () => {
    const w = v.skills[1]!.swaps
    expect(w.map((x) => [x.out, x.in, x.fromSkill])).toEqual([['Pierce', 'Rapid', 'Blasphemy'], ['Mastery', 'Heavy', 'Ember']])
    expect(w[0]!.otherHasDps).toBe(false)
    expect(w[1]!.breaks).toEqual(['falta 20 de Força'])
  })
})
