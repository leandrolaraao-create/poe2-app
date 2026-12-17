import { describe, expect, it } from 'vitest'
import { nodePt } from '../src/shared/nodeNames'
import { nodeGainRows } from '../src/shared/nodeGains'
import { setGameTermsLang } from '@shared/gameTerms'
// estes testes conferem os nomes no modo pt-BR (termos do jogo em português); o padrão do app é inglês
setGameTermsLang('pt')

describe('nome dos nós em pt (lista oficial do trade)', () => {
  it('notável com id e nome em inglês que conferem', () => {
    expect(nodePt(50562, 'Barbaric Strength')).toBe('Força Bárbara')
  })
  it('nome em inglês diferente (outra versão da árvore) ou nó pequeno = sem dado', () => {
    expect(nodePt(50562, 'Outro Nome')).toBeUndefined()
    expect(nodePt(1, 'Strength')).toBeUndefined()
  })
  it('linha do ganho por nó leva o nome em pt', () => {
    const rows = nodeGainRows({ before: { CombinedDPS: 100 }, nodes: [
      { id: 50562, name: 'Barbaric Strength', dist: 1, stats: ['x'], after: { CombinedDPS: 110 } },
      { id: 1, name: 'Strength', dist: 1, stats: ['+5 to Strength'], after: { CombinedDPS: 100 } }
    ] } as never)
    expect(rows.map((r) => r.namePt)).toEqual(['Força Bárbara', undefined])
  })
})
