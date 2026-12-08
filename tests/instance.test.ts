import { describe, expect, it } from 'vitest'
import { mkdtempSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { STALE_MS, isStale, killIfNamed, readAlive, writeAlive } from '../src/main/instance'

describe('cópia única que não prende', () => {
  it('sinal de vida: lê, grava e percebe quando ficou velho', () => {
    const f = join(mkdtempSync(join(tmpdir(), 'alive-')), 'alive.json')
    expect(readAlive(f)).toBeUndefined()
    writeAlive(f, { pid: 123, enginePid: 456, at: 1000 })
    expect(readAlive(f)).toEqual({ pid: 123, enginePid: 456, at: 1000 })
    expect(isStale(readAlive(f), 1000 + STALE_MS - 1)).toBe(false)
    expect(isStale(readAlive(f), 1000 + STALE_MS + 1)).toBe(true)
    expect(isStale(undefined)).toBe(true)
  })
  it('nunca encerra a si mesmo nem processo sem nome conferido', async () => {
    expect(await killIfNamed(process.pid, /.*/, () => {})).toBe(false)
    expect(await killIfNamed(undefined, /.*/, () => {})).toBe(false)
    // fora do Windows não dá para conferir o nome: não encerra nada
    if (process.platform !== 'win32') expect(await killIfNamed(1, /.*/, () => {})).toBe(false)
  })
})
