import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { EngineProcess } from '../src/main/engine/EngineProcess'
import { hasTestEngine, testEnginePaths } from './enginePaths'

// 0.1.91 (P8): segundos de mana lançando sem parar = mana / (custo por segundo − regeneração), números do PoB.
describe.skipIf(!hasTestEngine())('P8: segundos de mana', () => {
  const e = new EngineProcess(testEnginePaths(), 300000)
  const req = ((c: string, p: object) => e.request(c as never, p as never)) as any
  beforeAll(async () => { await e.start() }, 300000)
  afterAll(() => e.stop())

  it('Stormweaver (Spark): a conta fecha com os números do PoB', async () => {
    await req('load_xml', { xml: readFileSync(resolve(__dirname, '../bench/builds/spark-comet-stormweaver-animeprincess.xml'), 'utf8') })
    const sm = await req('summary', {})
    const st = { ...sm.stats, ManaCustoPorSeg: sm.mana.custoPorSeg, SegundosDeMana: sm.mana.segundos }
    expect(st.ManaCustoPorSeg).toBeGreaterThan(0)
    const liquido = st.ManaCustoPorSeg - (st.ManaRegenRecovery ?? 0)
    if (liquido > 0) expect(st.SegundosDeMana).toBeCloseTo((st.ManaUnreserved ?? st.Mana) / liquido, 6)
    else expect(st.SegundosDeMana).toBe(9999)
  }, 300000)
})
