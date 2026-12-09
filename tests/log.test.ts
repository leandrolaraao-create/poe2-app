import { describe, expect, it } from 'vitest'
import { mkdtempSync, readFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { FileLog } from '../src/main/log'

describe('registro em arquivo', () => {
  it('escreve linhas com hora e troca de arquivo quando enche', () => {
    const dir = mkdtempSync(join(tmpdir(), 'log-'))
    const f = join(dir, 'logs', 'app.log')
    const l = new FileLog(f, 200)
    l.write('app iniciou')
    expect(readFileSync(f, 'utf8')).toMatch(/^\d{4}-\d\d-\d\dT.* app iniciou\n$/)
    for (let i = 0; i < 10; i++) l.write('linha ' + i)
    expect(existsSync(join(dir, 'logs', 'app.old.log'))).toBe(true)
    expect(readFileSync(f, 'utf8').length).toBeLessThanOrEqual(200)
  })
})
