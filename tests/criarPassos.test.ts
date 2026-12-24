import { describe, expect, it } from 'vitest'
import { conferir, requisitos } from '../src/shared/criarPassos'

describe('criar build: requisitos e conferir', () => {
  it('atributo que falta, resistência que falta, caos só se faltar, espírito negativo', () => {
    const r = requisitos({ Str: 20, ReqStr: 35, Dex: 50, ReqDex: 10, FireResist: 40, MissingFireResist: 35, ColdResist: 75, MissingColdResist: 0, ChaosResist: -20, MissingChaosResist: 0, SpiritUnreserved: -15 } as never)
    const por = Object.fromEntries(r.map((x) => [x.chave, x.falta]))
    expect(por).toEqual({ Str: 15, Dex: 0, FireResist: 35, ColdResist: 0, Spirit: 15 })
  })
  it('mana: custo maior que a livre', () => {
    expect(requisitos({ ManaCost: 30, ManaUnreserved: 20 } as never).find((x) => x.chave === 'Mana')?.falta).toBe(10)
  })
  it('conferir traz os números do app', () => {
    const l = conferir({ stats: { Life: 557, CombinedDPS: 59 }, mainSkill: { name: 'Spark' } } as never)
    expect(l.find((x) => x.chave === 'Life')?.app).toBe(557)
    expect(l.find((x) => x.chave === 'CombinedDPS')?.nome).toMatch(/Spark/)
  })
})
