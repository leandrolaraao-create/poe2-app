import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { EngineProcess } from '../src/main/engine/EngineProcess'
import { hasTestEngine, testEnginePaths } from './enginePaths'
import type { BuildSummary, DanoParte } from '../src/shared/engine'

// 0.1.85 (Leandro 18/12, "faça de uma vez"): dano no alvo = soma as partes da habilidade que acertam o mesmo alvo,
// pela tabela revisada engine/partes-skills.json (regras globais: soma, condição, repetição). Desligado = o número do PoB.
// Build: guia Plant Oracle (Mobalytics), etapa ACT 1, nível 22. Grupo 2 = Entangle, grupo 5 = Bonestorm (principal), grupo 1 = Volcano.
describe.skipIf(!hasTestEngine())('dano no alvo: partes da habilidade', () => {
  const e = new EngineProcess(testEnginePaths(), 120000)
  const xml = readFileSync(join(__dirname, 'fixtures', 'dano-alvo', 'guia-ato1-nivel22.xml'), 'utf8')
  beforeAll(async () => { await e.start() }, 120000)
  afterAll(() => e.stop())

  const partes = (s: BuildSummary | undefined): DanoParte[] => (Array.isArray(s?.danoPartes) ? s.danoPartes : [])

  it('Bonestorm: projétil + explosão somados; desligar volta ao número do PoB', async () => {
    await e.request('set_dano_alvo', { on: true })
    await e.request('load_xml', { xml })
    const s = await e.request('summary', {})
    const ps = partes(s)
    expect(ps.map((p) => p.tipo)).toEqual(['principal', 'soma'])
    const soma = ps.filter((p) => p.conta).reduce((a, p) => a + (p.dps ?? 0), 0)
    expect(s.stats.CombinedDPS).toBeCloseTo(soma, 6)
    expect(s.stats.CombinedDPS).toBeGreaterThan(ps[0]!.dps! * 1.5)

    const off = (await e.request('set_dano_alvo', { on: false })).summary
    expect(off?.stats.CombinedDPS).toBeCloseTo(ps[0]!.dps!, 6)
    expect(partes(off).length).toBe(0)
    await e.request('set_dano_alvo', { on: true })
  }, 120000)

  it('Entangle: vinhas pelo ritmo dos dados do jogo (até 3 por inimigo, 1 s), marcadas como hipótese', async () => {
    await e.request('load_xml', { xml })
    const s = await e.request('set_main_skill', { group: 2 })
    const ps = partes(s)
    const vinhas = ps.find((p) => p.tipo === 'repeticao')
    expect(vinhas?.conta).toBe(true)
    expect(vinhas?.hipotese).toBeTruthy()
    expect(s.stats.CombinedDPS).toBeCloseTo(ps[0]!.dps! + vinhas!.dps!, 6)
  }, 120000)

  it('Volcano: segunda parte é teto (soma) e entra na conta', async () => {
    await e.request('load_xml', { xml })
    const s = await e.request('set_main_skill', { group: 1 })
    const ps = partes(s)
    expect(ps.length).toBeGreaterThanOrEqual(2)
    expect(s.stats.CombinedDPS).toBeGreaterThan(ps[0]!.dps!)
  }, 120000)

  // 0.1.91 (P4, regra 2): limite de instâncias. Earthquake: no máximo 2 chãos ativos (stat da gema no nível dela) e o
  // Aftershock vem no fim dos 4 s de detonação = 0,5 Aftershock por segundo, mesmo com 0,89 usos por segundo.
  it('Earthquake: Aftershock limitado pelo máximo de chãos ativos / tempo de detonação', async () => {
    await e.request('set_dano_alvo', { on: true })
    await e.request('load_xml', { xml: readFileSync(join(__dirname, 'fixtures', 'ritmo', 'terremoto-nivel22.xml'), 'utf8') })
    const s = await e.request('summary', {})
    const after = partes(s).find((p) => p.rotulo === 'Aftershock') as DanoParte
    expect(after?.limite?.maximo).toBe(2)
    expect(after?.limite?.vida).toBe(4)
    expect(after?.limite?.porSeg).toBeCloseTo(0.5, 6)
    expect(after!.limite!.usosPorSeg).toBeGreaterThan(0.5)
    expect(s.stats.CombinedDPS).toBeGreaterThan(750)
    expect(s.stats.CombinedDPS).toBeLessThan(950)
  }, 120000)
})
