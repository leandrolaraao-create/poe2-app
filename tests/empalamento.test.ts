import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { EngineProcess } from '../src/main/engine/EngineProcess'
import { hasTestEngine, testEnginePaths } from './enginePaths'

// 0.1.91 (P1b): empalamento extraído pela regra do glossário oficial (o PoB PoE2 zera o empalamento).
// Build: guia Endgame do Raxx (bench/builds). Dreadfist ("Critical Hits Impale") empala, Ravenous Swarm (lacaios que
// atacam) extrai. Sem quem empala, ou sem ataque que extraia, o empalamento vale 0 e o app diz por quê.
describe.skipIf(!hasTestEngine())('Empalamento extraído (regra do glossário)', () => {
  const e = new EngineProcess(testEnginePaths(), 300000)
  const req = ((c: string, p: object) => e.request(c as never, p as never)) as any
  const xml = readFileSync(resolve(__dirname, '../bench/builds/raxx-plant-oracle-endgame.xml'), 'utf8')
  const semSwarm = xml.replace(
    /<Skill enabled="true"([^>]*)>(\s*<Gem[^>]*SkillGemRavenousSwarm)/,
    '<Skill enabled="false"$1>$2'
  )
  const semDreadfist = xml.replace('Critical Hits Impale\n', '')
  beforeAll(async () => { await e.start() }, 300000)
  afterAll(() => e.stop())

  const medir = async (x: string) => {
    await req('load_xml', { xml: x })
    return (await req('set_dano_alvo', { on: true })).summary ?? (await req('summary', {}))
  }

  it('Dreadfist empala e o enxame extrai: dano > 0 e somado ao total', async () => {
    const s = await medir(xml)
    const imp = s.empalamento
    expect(imp.dps).toBeGreaterThan(0)
    expect(imp.produtores.map((p: any) => p.motivo).join(' ')).toContain('Dreadfist')
    expect(imp.extratores.map((x: any) => x.nome).join(' ')).toContain('Ravenous Swarm')
    // regra do jogo: só extrai o que foi criado
    expect(imp.extracoesPorSeg).toBeLessThanOrEqual(imp.criadosPorSeg + 1e-9)
    expect(s.stats.CombinedDPS).toBeGreaterThan(imp.dps)
  }, 300000)

  it('sem o enxame (nenhum ataque extrai): 0 e diz por quê', async () => {
    const imp = (await medir(semSwarm)).empalamento
    expect(imp.dps).toBe(0)
    expect(imp.motivo).toMatch(/nenhum ataque extrai/)
  }, 300000)

  it('sem a linha que empala: nada é calculado', async () => {
    const imp = (await medir(semDreadfist)).empalamento
    expect(imp?.dps ?? 0).toBe(0)
  }, 300000)
})
