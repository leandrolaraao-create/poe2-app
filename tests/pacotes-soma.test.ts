import { readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { EngineProcess } from '../src/main/engine/EngineProcess'
import { hasTestEngine, testEnginePaths } from './enginePaths'

// 0.1.111: cartão "segunda skill que soma" (Build inteira). O otimizador não acrescenta sozinho uma segunda skill de
// dano; o cartão mede as que a build não tem (lacaio, totem, persistente) e só aplica no clique (desenho-pacotes).
describe.skipIf(!hasTestEngine())('Cartão da segunda skill que soma', () => {
  const e = new EngineProcess(testEnginePaths(), 600000)
  const req = ((c: string, p: object) => e.request(c as never, p as never)) as any
  // Infernalist do criador sem o grupo do Raise Zombie (o que mais soma na build inteira dele)
  const xml = readFileSync(resolve(__dirname, '../bench/builds/infernalist-lacaios-minionliger-poeninja.xml'), 'utf8')
    .replace(/<Skill [^>]*>(?:(?!<\/Skill>)[\s\S])*?nameSpec="Raise Zombie"[\s\S]*?<\/Skill>/, '')
  beforeAll(async () => { await e.start() }, 300000)
  afterAll(() => e.stop())

  it('sem a Build inteira não há cartão', async () => {
    await req('load_xml', { xml })
    await req('set_build_inteira', { on: false })
    const r = await req('pacotes_soma', {})
    expect(r.pacotes).toEqual([])
    expect(r.motivo).toMatch(/Build inteira/)
  }, 300000)

  it('Infernalist sem Raise Zombie: sugere uma skill que soma, mede contra a build e não muda a build', async () => {
    await req('load_xml', { xml })
    await req('set_build_inteira', { on: true })
    const antes = (await req('summary', {})).stats.CombinedDPS
    const r = await req('pacotes_soma', { minDano: 0, minDefesa: 0, maxMedidas: 200 })
    if (process.env.MOSTRAR) writeFileSync('/tmp/pacotes-soma.json', JSON.stringify(r, null, 1))
    expect(r.pacotes.length).toBeGreaterThan(0)
    const c = r.pacotes[0]
    expect(c.pecas.length).toBeLessThanOrEqual(3)
    expect(c.pecas[0].tipo).toBe('gema')
    expect(c.real.dps).toBeGreaterThan(0)
    expect(c.real.spiritLivre ?? 0).toBeGreaterThanOrEqual(0)
    const depois = (await req('summary', {})).stats.CombinedDPS
    expect(depois).toBe(antes)
  }, 600000)
})
