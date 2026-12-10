// Fase 4b: nota do item
import { describe, expect, it } from 'vitest'
import { notaConta, notaCurta, notaDe, pesosDe } from '../src/shared/nota'
import type { Delta } from '../src/shared/evaluate'

const d = (pct?: number): Delta => ({ key: 'CombinedDPS', pct })

describe('nota do item', () => {
  it('pesos por objetivo', () => {
    expect(pesosDe('equilibrio', 0)).toEqual({ dano: 0.5, defesa: 0.5 })
    expect(pesosDe('dano', 0)).toEqual({ dano: 1, defesa: 0 })
    expect(pesosDe('defesa', 0)).toEqual({ dano: 0, defesa: 1 })
    expect(pesosDe('personalizado', 70)).toEqual({ dano: 0.7, defesa: expect.closeTo(0.3, 9) })
    expect(pesosDe('personalizado', 140)).toEqual({ dano: 1, defesa: 0 })
  })

  it('conta: peso × variação % de cada parte', () => {
    const n = notaDe(d(20), d(4), pesosDe('equilibrio', 50))
    expect(n.valor).toBeCloseTo(12, 9)
    expect(notaCurta(n)).toBe('nota +12%')
    expect(notaConta(n)).toBe('+12% = 50% × +20% (dano por segundo) + 50% × +4% (golpes do alvo aguentados)')
  })

  it('dano sem dado: nota só com a defesa, avisando', () => {
    const n = notaDe(d(undefined), d(-10), pesosDe('equilibrio', 50))
    expect(n.valor).toBe(-10)
    expect(n.usados).toEqual({ dano: 0, defesa: 1 })
    expect(notaConta(n)).toContain('nota só com a defesa')
  })

  it('objetivo dano ignora a defesa; nada com dado = sem dado', () => {
    expect(notaDe(d(8), d(-50), pesosDe('dano', 0)).valor).toBe(8)
    expect(notaDe(d(undefined), d(undefined), pesosDe('equilibrio', 50)).valor).toBeUndefined()
    expect(notaCurta(notaDe(d(undefined), d(undefined), pesosDe('equilibrio', 50)))).toBe('nota sem dado')
  })
})
