import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { EngineProcess } from '../src/main/engine/EngineProcess'
import { hasTestEngine, testEnginePaths } from './enginePaths'

// 0.1.91 (P7): medidas erradas. Lacaio = dano do lacaio (PoB) × lacaios ativos; inimigo andando (chave fora do padrão).
describe.skipIf(!hasTestEngine())('P7: lacaios e inimigo andando', () => {
  const e = new EngineProcess(testEnginePaths(), 300000)
  const req = ((c: string, p: object) => e.request(c as never, p as never)) as any
  beforeAll(async () => { await e.start() }, 300000)
  afterAll(() => e.stop())

  it('Infernalist: Infernal Hound deixa de valer 0 (dano do lacaio × lacaios ativos)', async () => {
    await req('load_xml', { xml: readFileSync(resolve(__dirname, '../bench/builds/infernalist-lacaios-minionliger-poeninja.xml'), 'utf8') })
    const s = await req('summary', {})
    expect(s.mainSkill.name).toBe('Summon Infernal Hound')
    expect(s.lacaio.lacaios).toBeGreaterThanOrEqual(1)
    expect(s.stats.CombinedDPS).toBeCloseTo(s.lacaio.porLacaio * s.lacaio.lacaios, 6)
    expect(s.stats.CombinedDPS).toBeGreaterThan(1000)
  }, 300000)

  it('inimigo andando: sangramento do Terremoto sobe; desligado volta', async () => {
    await req('set_dano_alvo', { on: false })
    await req('load_xml', { xml: readFileSync(resolve(__dirname, 'fixtures/ritmo/terremoto-nivel22.xml'), 'utf8') })
    const parado = (await req('summary', {})).stats
    const andando = (await req('set_inimigo_andando', { on: true })).summary
    expect(andando.inimigoAndando).toBe(true)
    const bleed = (st: any) => st.TotalBleedDPS ?? st.BleedDPS ?? 0
    expect(bleed(parado)).toBeGreaterThan(0)
    expect(bleed(andando.stats)).toBeGreaterThan(bleed(parado) * 1.5)
    const volta = (await req('set_inimigo_andando', { on: false })).summary
    expect(bleed(volta.stats)).toBeCloseTo(bleed(parado), 6)
  }, 300000)
})

// 0.1.91 (P6): Loyal Pack, "Summon 2 additional Infernal Hounds" (texto do nó; o PoB não lê). Lacaio persistente que
// revive: invocados = ativos, então o limite de lacaios ativos da skill sobe 2.
describe.skipIf(!hasTestEngine())('C2: Loyal Pack', () => {
  const e = new EngineProcess(testEnginePaths(), 300000)
  const req = ((c: string, p: object) => e.request(c as never, p as never)) as any
  beforeAll(async () => { await e.start() }, 300000)
  afterAll(() => e.stop())

  it('pegar Loyal Pack: Infernal Hound passa de N para N + 2 lacaios e o dano sobe na mesma proporção', async () => {
    await req('load_xml', { xml: readFileSync(resolve(__dirname, '../bench/builds/infernalist-lacaios-minionliger-poeninja.xml'), 'utf8') })
    const s = await req('summary', {})
    const r = await req('tree_alloc', { id: 10694 })
    const d = r.summary ?? await req('summary', {})
    expect(d.lacaio.lacaios).toBe(s.lacaio.lacaios + 2)
    expect(d.lacaio.porLacaio).toBeCloseTo(s.lacaio.porLacaio, 6)
    expect(d.stats.CombinedDPS).toBeCloseTo(s.stats.CombinedDPS * (s.lacaio.lacaios + 2) / s.lacaio.lacaios, 3)
  }, 300000)
})
