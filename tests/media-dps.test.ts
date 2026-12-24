import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { EngineProcess } from '../src/main/engine/EngineProcess'
import { hasTestEngine, testEnginePaths } from './enginePaths'

// 0.1.91 (P7): skill marcada no dado do jogo para mostrar golpe médio (Sunder, Viper Strike...). Usada à mão sem
// recarga = dano por segundo (golpe × usos por segundo, como o PoB faz sem a marca).
describe.skipIf(!hasTestEngine())('golpe médio vira dano por segundo', () => {
  const e = new EngineProcess(testEnginePaths(), 300000)
  const req = ((c: string, p: object) => e.request(c as never, p as never)) as any
  beforeAll(async () => { await e.start() }, 300000)
  afterAll(() => e.stop())

  it('Titan Sunder: CombinedDPS = TotalDPS × abate × reserva + Aftershock, não o golpe médio', async () => {
    await req('load_xml', { xml: readFileSync(resolve(__dirname, '../bench/builds/aftershock-titan-carnarius.xml'), 'utf8') })
    const s = await req('summary', {})
    expect(s.mainSkill.name).toBe('Sunder')
    expect(s.mediaPorSegundo.comoMedia).toBeFalsy()
    expect(s.mediaPorSegundo.usosPorSeg).toBeGreaterThan(0)
    expect(s.stats.CombinedDPS).toBeGreaterThan(s.stats.AverageDamage)
  }, 300000)
})
