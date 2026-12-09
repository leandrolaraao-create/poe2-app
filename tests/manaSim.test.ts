import { describe, expect, it } from 'vitest'
import { manaSim } from '../src/shared/manaSim'

describe('simulação de mana', () => {
  it('uma habilidade: usos até esgotar com regeneração', () => {
    // 100 de mana, 10/s, custo 20, 1 uso/s: perde 10 por uso; 1º uso com 100, ..., para quando sobra < 20
    const r = manaSim(100, 10, [{ cost: 20, speed: 1 }])
    expect(r.uses).toBe(9)
    expect(r.seconds).toBe(9)
    expect(r.regenOneUse).toBe(2)
    expect(r.regenFull).toBe(10)
  })
  it('regeneração sustenta = infinito', () => {
    expect(manaSim(100, 30, [{ cost: 20, speed: 1 }]).uses).toBe(Infinity)
  })
  it('conjunto alterna uma de cada', () => {
    // rodada: custo 30, tempo 1 + 0,5 = 1,5 s, regen 10/s -> perde 15 por rodada
    const r = manaSim(90, 10, [{ cost: 20, speed: 1 }, { cost: 10, speed: 2 }])
    expect(r.uses).toBe(5)
    expect(r.regenOneUse).toBe(3)
  })
  it('sem velocidade = sem dado nos usos, mas mostra tempo de regenerar', () => {
    const r = manaSim(100, 10, [{ cost: 20 }])
    expect(r.uses).toBeUndefined()
    expect(r.regenFull).toBe(10)
  })
})
