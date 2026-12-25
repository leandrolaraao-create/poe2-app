import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { EngineProcess } from '../src/main/engine/EngineProcess'
import { COND_TEXT } from '../src/main/build/condData'
import { hasTestEngine, testEnginePaths } from './enginePaths'

// 0.1.106: correções por mecânica achadas no guia Endgame do Raxx (25/12).
// 1) skill que o item dá + o mesmo grupo no guia = um grupo só (suportes do guia vão para a skill do item);
// 2) extração de empalamento lê "extract_up_to_X_additional_impale_stacks_on_hit" das gemas (Excision);
// 3) empalamento só entra no dano do grupo que produz ou extrai;
// 4) explosão de cadáver (explodeCorpse) não entra na soma da build inteira nem empala.
describe.skipIf(!hasTestEngine())('Mecânicas do guia Raxx Endgame', () => {
  const flags = { p: EngineProcess.potencial, b: EngineProcess.buildInteira, d: EngineProcess.danoNoAlvo, m: EngineProcess.missoes }
  let e: EngineProcess
  const req = ((c: string, p: object) => e.request(c as never, p as never)) as any
  let plano: any
  let s: any
  let sk: any
  beforeAll(async () => {
    EngineProcess.potencial = true; EngineProcess.buildInteira = true; EngineProcess.danoNoAlvo = true; EngineProcess.missoes = true
    e = new EngineProcess(testEnginePaths(), 600000)
    await e.start()
    const raxx = JSON.parse(readFileSync(resolve(__dirname, 'fixtures/planner-raxx-endgame.build'), 'utf8'))
    plano = await req('from_planner', { ...raxx, level: 97 })
    await req('load_xml', { xml: plano.xml })
    await req('conditions', { data: COND_TEXT })
    s = await req('summary', {})
    sk = await req('skills', {})
  }, 600000)
  afterAll(() => {
    e?.stop()
    EngineProcess.potencial = flags.p; EngineProcess.buildInteira = flags.b; EngineProcess.danoNoAlvo = flags.d; EngineProcess.missoes = flags.m
  })

  it('Eternal Screams da arma e do guia viram um grupo só, com aviso', () => {
    const nomes = (sk.groups as any[]).flatMap((g) => (g.actives as any[]).map((a) => a.name))
    expect(nomes.filter((n) => n === 'Eternal Screams').length).toBe(1)
    expect(((plano.avisos ?? []) as string[]).some((a) => a.includes('Skill que o item já dá'))).toBe(true)
  })

  it('Excision: cada acerto do enxame extrai 2', () => {
    const swarm = (s.empalamento.extratores as any[]).find((x) => x.nome.includes('Ravenous Swarm'))
    expect(swarm.porAcerto).toBe(2)
    expect(s.empalamento.participa).toBe(true)
    expect(s.empalamento.extracoesPorSeg).toBeLessThanOrEqual(s.empalamento.criadosPorSeg + 1e-9)
  })

  it('empalamento não soma em grupo que não produz nem extrai (Thorns)', () => {
    const thorns = (sk.groups as any[]).flatMap((g) => g.actives as any[]).find((a) => a.name === 'Thorns')
    expect(thorns.CombinedDPS).toBeLessThan(s.empalamento.dps)
  })

  // 0.1.109: skill de uso à mão que não é a principal (Thrashing Vines) divide o tempo com ela: fora do ritmo do empalamento
  it('uso à mão fora da principal não empala nem extrai', () => {
    expect(s.empalamento.deMao).toContain('Thrashing Vines')
    expect((s.empalamento.produtores as any[]).map((p) => p.nome)).not.toContain('Thrashing Vines')
  })

  it('explosão de cadáver fora da build inteira e fora dos produtores', () => {
    const partes = (s.buildInteira.partes as any[]).map((p) => p.nome)
    expect(partes).not.toContain('Bone Shrapnel Explosion')
    expect((s.empalamento.produtores as any[]).map((p) => p.nome)).not.toContain('Bone Shrapnel Explosion')
  })
})
