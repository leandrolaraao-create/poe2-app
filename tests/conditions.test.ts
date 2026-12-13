import { hasTestEngine, testEnginePaths } from './enginePaths'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { EngineProcess } from '../src/main/engine/EngineProcess'
import type { ConditionLine } from '../src/shared/engine'

// Grafo de condições com o motor real. Precisa de `npm run engine:setup`; sem ele, fica pulado.
const dataPath = resolve(__dirname, '../src/shared/data/condicoes.json')
const fixture = (n: string) => readFileSync(resolve(__dirname, 'fixtures', n), 'utf8')
const lista = <T>(x: T[] | Record<string, never>): T[] => (Array.isArray(x) ? x : [])

describe.skipIf(!hasTestEngine())('grafo de condições (motor real)', () => {
  const engine = new EngineProcess(testEnginePaths())
  beforeAll(async () => {
    await engine.start()
  })
  afterAll(async () => {
    await engine.stop()
  })

  it('maça física: linha de "inflamado" e de "congelado" sem fonte ficam inativas; caixa ligada sem fonte é avisada', async () => {
    // Boneshatter + maça só física, com duas linhas condicionais e "Is the enemy Shocked?" ligada na config
    await engine.request('load_xml', { xml: fixture('build-condicoes.xml') })
    const r = await engine.request('conditions', { dataPath })
    const linhas = lista(r.linhas)
    const ign = linhas.find((l) => l.estado === 'ignite')!
    expect(ign.status).toBe('inativo')
    expect(ign.origem.linha).toBe('30% increased Damage with Hits against Ignited Enemies')
    expect(linhas.find((l) => l.estado === 'freeze')!.status).toBe('inativo')
    expect(lista(r.caixasSemFonte).map((c) => c.var)).toEqual(['conditionEnemyShocked'])
  })

  it('com dano de fogo na arma o PoB calcula chance de inflamar: a caixa é ligada e o dano sobe', async () => {
    const xml = fixture('build-condicoes.xml').replace(
      '100% increased Melee Damage against Frozen Enemies\n',
      '100% increased Melee Damage against Frozen Enemies\nAdds 15 to 25 Fire Damage\n'
    )
    const s0 = await engine.request('load_xml', { xml })
    const r = await engine.request('conditions', { dataPath })
    const ign = lista(r.linhas).find((l) => l.estado === 'ignite') as ConditionLine
    expect(ign.status).toBe('pode-ligar')
    expect(ign.aplicadores!.some((a) => a.pob === 'IgniteChanceOnHit')).toBe(true)
    // congelar continua sem fonte (não há dano de frio)
    expect(lista(r.linhas).find((l) => l.estado === 'freeze')!.status).toBe('inativo')

    const ap = await engine.request('conditions_apply', { dataPath })
    expect(lista(ap.ligadas).map((l) => l.var)).toEqual(['conditionEnemyIgnited'])
    expect(ap.summary.stats.CombinedDPS!).toBeGreaterThan(s0.stats.CombinedDPS!)
    const depois = await engine.request('conditions', { dataPath })
    expect(lista(depois.linhas).find((l) => l.estado === 'ignite')!.status).toBe('ativo')

    // desfazer volta ao número de antes
    const back = await engine.request('set_config', { name: 'conditionEnemyIgnited', value: null })
    expect(back.stats.CombinedDPS).toBeCloseTo(s0.stats.CombinedDPS!, 6)
  })

  it('build A (Orb of Storms): só liga caixas do próprio estado, nunca a de chão eletrificado', async () => {
    await engine.request('load_xml', { xml: fixture('build-a.xml') })
    const r = await engine.request('conditions', { dataPath })
    const linhas = lista(r.linhas)
    const st = (t: string) => linhas.find((l) => l.texto.startsWith(t))?.status
    // dados da 1.0 (PoB 868135a): a linha de cegueira ("30% increased Critical Hit Chance against Blinded Enemies") saiu da build A
    expect(st('Supported Skills Consume Freeze on enemies to deal 40% more Damage')).toBe('pode-ligar')
    // Spell Totem consome cargas: o PoB não calcula -> sem dado (1.0: 20%, como na nota oficial; era 10%)
    expect(st('Socketed Skills deal 20% more damage per Power Charge Consumed')).toBe('sem-dado')
    const ap = await engine.request('conditions_apply', { dataPath })
    const vars = lista(ap.ligadas).map((l) => l.var).sort()
    expect(vars).toEqual(['conditionEnemyFrozen', 'conditionEnemyShocked'])
  })

  it('build A: ganho de cada caixa (100% do tempo), duração do PoB nos aplicadores e condições de nós não pegos', async () => {
    await engine.request('load_xml', { xml: fixture('build-a.xml') })
    const g = await engine.request('conditions_gain', { dataPath })
    const ganhos = lista(g.ganhos)
    const shock = ganhos.find((x) => x.var === 'conditionEnemyShocked')!
    expect(shock.after!).toBeGreaterThan(shock.before!)
    const apl = lista(g.linhas).find((l) => l.estado === 'shock')!.aplicadores!.find((a) => a.pob === 'ShockChanceOnHit')!
    expect(apl.duracao).toBeGreaterThan(0)
    expect(apl.usosPorSeg).toBeGreaterThan(0)
    // medir não muda a build
    const s = await engine.request('summary', {})
    expect(s.stats.CombinedDPS).toBeCloseTo(shock.before!, 6)
    const ng = await engine.request('node_gains', { maxDist: 3 })
    const k = await engine.request('conditions_keys', { dataPath, nodes: ng.nodes.map((n) => n.id) })
    expect(lista(k.nodes).length).toBeGreaterThan(0)
    // item novo: linha condicional classificada contra a build (inflamado tem fonte nesta build? só confere que vem classificada)
    const raw = 'Rarity: Rare\nTeste\nIron Ring\n--------\n30% increased Damage with Hits against Ignited Enemies'
    const ki = await engine.request('conditions_keys', { dataPath, raw })
    expect(lista(ki.item).map((l) => l.estado)).toEqual(['ignite'])
  })
})
