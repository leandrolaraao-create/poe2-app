import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { EngineProcess } from '../src/main/engine/EngineProcess'
import { gemasDaPeca, juntarPacotesGrafo } from '../src/shared/pacotes'
import { hasTestEngine, testEnginePaths } from './enginePaths'

// 0.1.109: cartão "quem extrai o empalamento". Guia Raxx (Dreadfist: crítico empala) sem o Ravenous Swarm: a build empala e
// nada extrai. O cartão traz uma gema que ataca (num grupo novo), com até 2 suportes que extraem mais; só aplica no clique.
describe.skipIf(!hasTestEngine())('Pacote do empalamento (quem extrai)', () => {
  const e = new EngineProcess(testEnginePaths(), 600000)
  const req = ((c: string, p: object) => e.request(c as never, p as never)) as any
  const xml = readFileSync(resolve(__dirname, '../bench/builds/raxx-endgame-screamcatcher.xml'), 'utf8')
  const semSwarm = xml.replace(/<Skill enabled="true"([^>]*)>(\s*<Gem[^>]*SkillGemRavenousSwarm)/, '<Skill enabled="false"$1>$2')
  beforeAll(async () => { await e.start() }, 300000)
  afterAll(() => e.stop())

  it('sem quem extraia: cartão com gema que ataca, até 3 peças, medido e dentro da trava; aplicar sobe o dano', async () => {
    await req('load_xml', { xml: semSwarm })
    await req('set_dano_alvo', { on: true })
    const antes = (await req('summary', {})).stats.CombinedDPS
    const r = await req('pacotes_empalamento', {})
    expect(r.pacotes.length).toBeGreaterThan(0)
    for (const c of r.pacotes) {
      expect(c.estado).toBe('empalamento')
      expect(c.pecas[0].tipo).toBe('gema')
      expect(c.pecas.length).toBeLessThanOrEqual(3)
      expect(c.real.dps).toBeGreaterThan(0)
      expect(c.real.spiritLivre ?? 0).toBeGreaterThanOrEqual(0)
      for (const p of c.pecas.slice(1)) expect(p.noGrupoNovo).toBe(true)
    }
    const nomes = r.pacotes.map((c: any) => c.pecas[0].nome)
    expect(nomes).toContain('Ravenous Swarm')
    // o clique: um grupo novo com as gemas do cartão (o que a tela faz)
    const c = r.pacotes[0]
    await req('gem_group_set', { gems: gemasDaPeca(c.pecas[0]) })
    const s = await req('summary', {})
    expect(s.empalamento.dps).toBeGreaterThan(0)
    expect(s.stats.CombinedDPS).toBeGreaterThan(antes * (1 + c.real.dps / 100) * 0.95)
  }, 300000)

  it('com quem extraia (guia inteiro): nenhum cartão', async () => {
    await req('load_xml', { xml })
    await req('set_dano_alvo', { on: true })
    const r = await req('pacotes_empalamento', {})
    expect(r.pacotes.length).toBe(0)
  }, 300000)

  it('junta com os cartões do grafo pela ordem de ganho por custo', () => {
    const g = { pacotes: [{ porCusto: 5, real: { dps: 5 } }], cortados: { dano: 1, defesa: 0 }, minDano: 100, minDefesa: 100, medidas: 10, estadosOlhados: 2 } as any
    const i = { pacotes: [{ porCusto: 50, real: { dps: 88 } }], cortados: { dano: 0, defesa: 1 }, minDano: 100, minDefesa: 100, medidas: 3, estadosOlhados: 1 } as any
    const r = juntarPacotesGrafo(g, i)
    expect((r.pacotes as any[])[0].porCusto).toBe(50)
    expect(r.medidas).toBe(13)
    expect(r.cortados).toEqual({ dano: 1, defesa: 1 })
  })
})
