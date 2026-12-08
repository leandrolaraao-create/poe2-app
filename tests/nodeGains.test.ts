import { describe, expect, it } from 'vitest'
import { nodeGainRows } from '../src/shared/nodeGains'

describe('lista de ganho por nó', () => {
  it('junta nós iguais e ordena por DPS por ponto', () => {
    const rows = nodeGainRows({
      before: { CombinedDPS: 1000, Life: 100, EnergyShield: 0 },
      nodes: [
        { id: 1, name: 'A', dist: 1, stats: ['x'], after: { CombinedDPS: 1100, Life: 100, EnergyShield: 0 } },
        { id: 2, name: 'A', dist: 1, stats: ['x'], after: { CombinedDPS: 1100, Life: 100, EnergyShield: 0 } },
        { id: 3, name: 'B', dist: 3, stats: ['y'], after: { CombinedDPS: 1240, Life: 100, EnergyShield: 0 } },
        { id: 4, name: 'C', dist: 1, stats: ['z'], after: { Life: 150 } }
      ]
    })
    expect(rows.map((r) => [r.name, r.count, r.dpsPerPoint])).toEqual([['A', 2, 100], ['B', 1, 80], ['C', 1, undefined]])
    expect(rows[0]!.dpsPct).toBe(10)
  })
})
