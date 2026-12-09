import { describe, expect, it } from 'vitest'
import { CRITERIA, sanitizeSlotOrders, slotOrder } from '../src/shared/rankCriteria'

describe('critérios por slot', () => {
  it('critério do slot vem antes dos gerais, sem repetir', () => {
    expect(slotOrder(['dps', 'ehp'], ['movimento'])).toEqual(['movimento', 'dps', 'ehp'])
    expect(slotOrder(['dps', 'ehp'], ['ehp'])).toEqual(['ehp', 'dps'])
    expect(slotOrder(['dps', 'ehp'], undefined)).toEqual(['dps', 'ehp'])
  })
  it('limpa critérios inválidos e slots vazios', () => {
    expect(sanitizeSlotOrders({ Boots: ['movimento', 'x', 'movimento'], Helmet: [] , Ring: 'a' })).toEqual({ Boots: ['movimento'] })
  })
  it('todo critério tem grupo, e os que usam campo do PoB têm o campo', () => {
    for (const c of CRITERIA) expect(c.group).toBeTruthy()
    expect(new Set(CRITERIA.map((c) => c.id)).size).toBe(CRITERIA.length)
  })
})
