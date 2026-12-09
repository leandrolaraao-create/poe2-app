import { describe, expect, it } from 'vitest'
import { gameNum } from '../src/shared/numFormat'

describe('número arredondado com o decimal entre colchetes', () => {
  it('mostra o inteiro e o decimal', () => {
    expect(gameNum(1234.47)).toBe('1.234 [1.234,47]')
    expect(gameNum(2.5)).toBe('3 [2,50]')
  })
  it('inteiro fica sem colchetes; ausente = sem dado', () => {
    expect(gameNum(781)).toBe('781')
    expect(gameNum(781.001)).toBe('781')
    expect(gameNum(undefined)).toBe('sem dado')
  })
  it('com sinal', () => {
    expect(gameNum(10.4, true)).toBe('+10 [+10,40]')
    expect(gameNum(-3.25, true)).toBe('−3 [−3,25]')
  })
})
