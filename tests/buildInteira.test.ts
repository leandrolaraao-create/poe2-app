import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { EngineProcess } from '../src/main/engine/EngineProcess'
import { hasTestEngine, testEnginePaths } from './enginePaths'

// 0.1.91 (P2): build inteira (soma das skills que não dividem o tempo com a principal) e papel "habilitadora".
describe.skipIf(!hasTestEngine())('Build inteira e habilitadora', () => {
  const e = new EngineProcess(testEnginePaths(), 300000)
  const req = ((c: string, p: object) => e.request(c as never, p as never)) as any
  const xml = (f: string) => readFileSync(resolve(__dirname, '../bench/builds/' + f), 'utf8')
  const data = readFileSync(resolve(__dirname, '../src/shared/data/condicoes.json'), 'utf8')
  beforeAll(async () => { await e.start() }, 300000)
  afterAll(() => e.stop())

  it('Stormweaver: soma o Comet e o Snap disparados; Orb e Firestorm de uso à mão ficam fora da soma', async () => {
    await req('load_xml', { xml: xml('spark-comet-stormweaver-animeprincess.xml') })
    const so = (await req('summary', {})).stats.CombinedDPS
    const s = (await req('set_build_inteira', { on: true })).summary
    const bi = s.buildInteira
    const parte = (n: string) => bi.partes.find((p: any) => p.nome === n)
    expect(parte('Comet').soma).toBe(true)
    expect(parte('Comet').dps).toBeGreaterThan(20000)
    expect(parte('Snap').soma).toBe(true)
    expect(parte('Orb of Storms').soma).toBe(false)
    expect(parte('Firestorm').soma).toBe(false)
    // Heart of Ice: o PoB 0.28 mostra o golpe médio (sem dano por segundo); golpe não entra em soma de dano por segundo
    expect(parte('Heart of Ice')).toBeUndefined()
    // o motivo "fora da soma" só aparece em quem ficou fora
    expect(parte('Comet').motivo).toBeUndefined()
    expect(parte('Firestorm').motivo).toContain('fora da soma')
    const somados = bi.partes.filter((p: any) => p.principal || p.soma).reduce((a: number, p: any) => a + p.dps, 0)
    expect(s.stats.CombinedDPS).toBeCloseTo(somados, 0)
    expect(s.stats.CombinedDPS).toBeGreaterThan(so * 1.5)
    // desligar volta ao número só da principal
    const s2 = (await req('set_build_inteira', { on: false })).summary
    expect(s2.stats.CombinedDPS).toBeCloseTo(so, 0)
  }, 300000)

  it('skill disparada sem ritmo calculado pelo PoB aparece, mas fica fora da soma', async () => {
    // Monge: Implosion (Armour Implosion) entrava como se saísse a cada ataque; Bone Shrapnel só dispara ao matar
    await req('load_xml', { xml: xml('monge-veneno.xml') })
    const s0 = (await req('set_build_inteira', { on: true })).summary
    const g = (await req('gem_groups', {})).groups.find((x: any) => x.gems[0]?.name === 'Poisonburst Arrow')
    const sup = ['ArmourImplosion', 'BoneShrapnel'].map((n) => ({ id: `Metadata/Items/Gems/SkillGem${n}Support`, level: 1 }))
    await req('support_set', { group: g.index, supports: sup })
    const s = await req('summary', {})
    const imp = s.buildInteira.partes.find((p: any) => p.nome === 'Implosion')
    expect(imp.dps).toBeGreaterThan(0)
    expect(imp.soma).toBe(false)
    expect(imp.motivo).toContain('o PoB não calcula')
    expect(s.buildInteira.partes.find((p: any) => p.nome === 'Bone Shrapnel Explosion')).toBeUndefined()
    expect(s.stats.CombinedDPS).toBeLessThan(s0.stats.CombinedDPS * 1.5)
    await req('set_build_inteira', { on: false })
  }, 300000)

  it('acompanhar uma skill mede só ela, mesmo com a chave ligada', async () => {
    await req('load_xml', { xml: xml('spark-comet-stormweaver-animeprincess.xml') })
    await req('set_build_inteira', { on: true })
    const tot = (await req('summary', {})).stats.CombinedDPS
    const bi = (await req('summary', {})).buildInteira
    expect(tot).toBeGreaterThan(bi.principal)
    await req('set_build_inteira', { on: false })
  }, 300000)

  it('Raxx: peça que produz um estado consumido por outra é marcada como habilitadora', async () => {
    await req('load_xml', { xml: xml('raxx-plant-oracle-endgame.xml') })
    await req('set_potencial', { on: true })
    const r = await req('pecas_chave', { tracks: [{ group: 2, active: 1 }], pesos: { dano: 0.5, defesa: 0.5 }, maxPares: 0, condData: data })
    const ent = r.pecas.find((p: any) => p.tipo === 'habilidade' && p.nome.startsWith('Entangle'))
    expect(ent.habilita?.length).toBeGreaterThan(0)
    expect(ent.habilita.flatMap((h: any) => h.consumidores)).toContain('Power of the Storm')
    await req('set_potencial', { on: false })
  }, 300000)
})
