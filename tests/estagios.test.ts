import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { EngineProcess } from '../src/main/engine/EngineProcess'
import { hasTestEngine, testEnginePaths } from './enginePaths'

// 0.1.79 (Leandro 17/12, regra global): habilidade com estágios conta com o máximo, como o painel do jogo
// (Bonestorm do personagem dele: PoB com 1 estágio 241/s, jogo 540/s; com o máximo o PoB dá 8 golpes/s como o jogo)
describe.skipIf(!hasTestEngine())('estágios no máximo e número do painel do jogo', () => {
  const e = new EngineProcess(testEnginePaths(), 120000)
  beforeAll(async () => { await e.start() }, 120000)
  afterAll(() => e.stop())

  // 0.1.80 (Leandro 17/12): o padrão volta a ser o mínimo do PoB; a chave "Como no painel do jogo" liga o máximo
  it('padrão = o mínimo do PoB: nenhuma habilidade com estágios mexida', async () => {
    const xml = readFileSync(join(__dirname, 'golden', 'builds', 'mercenario-96.xml'), 'utf8')
    await e.request('load_xml', { xml })
    const s = await e.request('summary', {})
    expect(((s.estagios ?? []) as unknown[]).length).toBe(0)
  }, 120000)

  it('com a chave: Flameblast sem número no código entra com o máximo e o app avisa; número do código é respeitado; desligar volta ao PoB', async () => {
    const xml = readFileSync(join(__dirname, 'golden', 'builds', 'mercenario-96.xml'), 'utf8')
    await e.request('load_xml', { xml })
    const d0 = (await e.request('summary', {})).stats.CombinedDPS
    await e.request('set_como_jogo', { on: true })
    const s = await e.request('summary', {})
    const est = (s.estagios ?? []) as { nome: string; estagios: number }[]
    const fb = est.find((x) => x.nome === 'Flameblast')
    expect(fb?.estagios).toBeGreaterThan(1)
    const sk = await e.request('skills', {})
    const a = sk.groups.flatMap((g) => g.actives).find((x) => x.name === 'Flameblast')
    expect(a?.painel?.golpe).toBeGreaterThan(0)
    // número escolhido no PoB: o app não mexe
    await e.request('load_xml', { xml: xml.replace(/(nameSpec="Flameblast")/, '$1 skillStageCount="1"') })
    const s1 = await e.request('summary', {})
    expect(((s1.estagios ?? []) as { nome: string }[]).some((x) => x.nome === 'Flameblast')).toBe(false)
    // desligar: volta ao número do PoB
    await e.request('load_xml', { xml })
    await e.request('set_como_jogo', { on: true })
    const r = await e.request('set_como_jogo', { on: false })
    expect(((r.summary?.estagios ?? []) as unknown[]).length).toBe(0)
    expect(r.summary?.stats.CombinedDPS).toBeCloseTo(d0 ?? 0, 6)
  }, 120000)
})
