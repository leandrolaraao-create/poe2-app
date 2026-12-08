import { describe, expect, it } from 'vitest'
import type { EngineStatus } from '@shared/ipc'

describe('esqueleto', () => {
  it('estado inicial do motor é "parado"', () => {
    const s: EngineStatus = { state: 'parado' }
    expect(s.state).toBe('parado')
  })
})
