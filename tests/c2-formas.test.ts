import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { EngineProcess } from '../src/main/engine/EngineProcess'
import { hasTestEngine, testEnginePaths } from './enginePaths'

// 0.1.91 (P6): camada C2 por forma de linha. Aftershock (Surpassing chance) pelo glossário oficial: 1 golpe igual ao
// impacto a cada 100% de chance. Titan Aftershock do banco (Carnarius, Sunder).
describe.skipIf(!hasTestEngine())('C2: formas de linha que o PoB não lê', () => {
  const e = new EngineProcess(testEnginePaths(), 300000)
  const req = ((c: string, p: object) => e.request(c as never, p as never)) as any
  beforeAll(async () => { await e.start() }, 300000)
  afterAll(() => e.stop())

  it('Titan: chance de Aftershock vira golpes a mais (1 + chance/100) no dano do acerto', async () => {
    await req('load_xml', { xml: readFileSync(resolve(__dirname, '../bench/builds/aftershock-titan-carnarius.xml'), 'utf8') })
    const s = await req('summary', {})
    expect(s.mainSkill.name).toBe('Sunder')
    expect(s.aftershock.chance).toBeGreaterThan(100)
    expect(s.aftershock.golpesPorUso).toBeCloseTo(1 + s.aftershock.chance / 100, 9)
    expect(s.aftershock.dps).toBeCloseTo(s.stats.TotalDPS * s.aftershock.chance / 100 * s.aftershock.multiplicador, 6)
    expect(s.stats.CombinedDPS).toBeGreaterThan(s.aftershock.dps)
  }, 300000)
})
