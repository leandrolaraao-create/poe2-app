import { hasTestEngine, testEnginePaths } from './enginePaths'
const paths = testEnginePaths()
import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { EngineProcess } from '../src/main/engine/EngineProcess'

// PoB 0.28: como no app, a build antiga ganha as recompensas de missão que o PoB 0.26 ligava (os números daqui são dessa época)
EngineProcess.missoes = true

// Testes com o motor real. Precisam de `npm run engine:setup`; sem ele, ficam pulados.
const hasEngine = hasTestEngine()

describe.skipIf(!hasEngine)('motor do PoB (real)', () => {
  const engine = new EngineProcess(paths)
  beforeAll(async () => {
    await engine.start()
  })
  afterAll(async () => {
    await engine.stop()
  })

  it('responde hello com a versão do PoB', async () => {
    const h = await engine.request('hello')
    expect(h.pobVersion).toMatch(/^\d+\.\d+\.\d+$/)
  })

  it('pede build antes de calcular', async () => {
    await expect(engine.request('summary')).rejects.toThrow(/nenhuma build/)
  })

  it('carrega a build A e bate com o valor medido na etapa 0', async () => {
    const xml = readFileSync(resolve(__dirname, 'fixtures/build-a.xml'), 'utf8')
    const s = await engine.request('load_xml', { xml })
    expect(s.className).toBe('Druid')
    expect(s.mainSkill?.name).toBe('Orb of Storms')
    expect(s.stats.CombinedDPS).toBeCloseTo(43443.2, 1) // PoB 868135a (dados da 1.0); era 75882.87 no 0.24.0 (dados 0.5)
    expect(s.stats.Life).toBe(1715) // 1.0; era 1736
    // números a mais vindos do PoB
    expect(s.stats.TotalEHP).toBeGreaterThan(0)
    expect(s.stats.MinMaximumHitTaken).toBeGreaterThan(0)
    expect(s.stats.MinMaximumHitTaken).toBeLessThanOrEqual(s.stats.PhysicalMaximumHitTaken!)
    expect(typeof s.stats.SpiritUnreserved).toBe('number')
  })

  it('trocar um item por ele mesmo não muda nada', async () => {
    const eq = await engine.request('equipped')
    const helmet = eq.find((e) => e.slot === 'Helmet')
    expect(helmet?.raw).toBeTruthy()
    const r = await engine.request('compare', { raw: helmet!.raw!, slots: { Helmet: true } })
    expect(r.slots).toHaveLength(1)
    expect(r.slots[0]!.after).toEqual(r.before)
  })

  it('anel compara com os dois slots', async () => {
    const eq = await engine.request('equipped')
    const ring2 = eq.find((e) => e.slot === 'Ring 2')!
    const r = await engine.request('compare', { raw: ring2.raw! })
    expect(r.slots.map((s) => s.slot).sort()).toEqual(['Ring 1', 'Ring 2'])
    const ring1 = r.slots.find((s) => s.slot === 'Ring 1')!
    // medido na etapa 0: anel 2 no slot 1 tira a resistência a raio de 75 para 42
    expect(ring1.after.LightningResist).toBe(42)
    expect(r.slots.find((s) => s.slot === 'Ring 2')!.after).toEqual(r.before)
  })

  it('lista as linhas que o PoB não entende', async () => {
    const eq = await engine.request('equipped')
    const wand = eq.find((e) => e.slot === 'Weapon 1')!
    expect(wand.item?.unsupportedLines).toContain('Bonded: Archon recovery period expires 30% faster')
  })

  it('texto que não é item vira erro, não número', async () => {
    await expect(engine.request('compare', { raw: 'isso não é um item' })).rejects.toThrow()
  })

  it('lista skills e troca a principal', async () => {
    const sk = await engine.request('skills')
    const g1 = sk.groups.find((g) => g.index === 1)!
    const spark = g1.actives.find((a) => a.name === 'Spark')!
    expect(spark.CombinedDPS).toBeGreaterThan(0)
    const s = await engine.request('set_main_skill', { group: 1, active: spark.index })
    expect(s.mainSkill?.name).toBe('Spark')
    expect(s.stats.CombinedDPS).toBeCloseTo(spark.CombinedDPS!, 3)
  })

  it('ranking de suportes: valor de cada suporte e trocas entre skills, sem mudar a build', async () => {
    const before = await engine.request('summary')
    const r = await engine.request('support_ranking', {})
    const skills = r.skills as import('../src/shared/engine').SkillSupports[]
    expect(skills.length).toBeGreaterThan(0)
    const dmg = skills.filter((k) => (k.dps ?? 0) > 0)
    expect(dmg.length).toBeGreaterThan(0)
    const withSup = dmg.find((k) => Array.isArray(k.supports) && k.supports.length > 0)
    if (withSup) {
      for (const s of withSup.supports as { dpsWithout?: number }[]) expect(typeof s.dpsWithout).toBe('number')
    }
    for (const k of dmg) for (const w of (Array.isArray(k.swaps) ? k.swaps : [])) {
      expect(w.out).not.toBe(w.in)
      expect(typeof w.after.Str).toBe('number')
    }
    const now = await engine.request('summary')
    expect(now.stats.CombinedDPS).toBe(before.stats.CombinedDPS)
    expect(now.mainSkill?.name).toBe(before.mainSkill?.name)
    // a build continua igual: rodar de novo dá o mesmo resultado
    const again = await engine.request('support_ranking', {})
    expect((again.skills as { dps?: number }[]).map((k) => k.dps)).toEqual(skills.map((k) => k.dps))
  })

  it('skills acompanhadas: DPS de cada uma antes e depois, sem mudar a principal', async () => {
    const sk = await engine.request('skills')
    const all = sk.groups.flatMap((g) => g.actives.filter((a) => typeof a.CombinedDPS === 'number' && a.CombinedDPS > 0).map((a) => ({ group: g.index, active: a.index, name: a.name, dps: a.CombinedDPS! })))
    const before = await engine.request('summary')
    const eq = await engine.request('equipped')
    const wand = eq.find((e) => e.slot === 'Weapon 1')!
    const r = await engine.request('compare', { raw: wand.raw!, slots: { 'Weapon 1': true }, track: all.map(({ group, active }) => ({ group, active })) })
    const tracked = r.tracked as { name?: string; before?: number }[]
    expect(tracked.map((t) => t.name)).toEqual(all.map((a) => a.name))
    tracked.forEach((t, i) => expect(t.before).toBeCloseTo(all[i]!.dps, 3))
    // o mesmo item no mesmo slot: depois = antes, para cada skill
    const after = r.slots[0]!.trackedAfter as { dps?: number }[]
    after.forEach((a, i) => expect(a.dps).toBeCloseTo(tracked[i]!.before!, 3))
    const now = await engine.request('summary')
    expect(now.mainSkill?.name).toBe(before.mainSkill?.name)
    expect(now.stats.CombinedDPS).toBe(before.stats.CombinedDPS)
  })
})

describe.skipIf(!hasEngine)('importar pelo código do PoB (motor real)', () => {
  it('código -> mesma build da etapa 0', async () => {
    const { BuildService } = await import('../src/main/build/BuildService')
    const { encodePobCode } = await import('../src/main/build/pobCode')
    const engine = new EngineProcess(paths)
    try {
      const svc = new BuildService(engine)
      const xml = readFileSync(resolve(__dirname, 'fixtures/build-b.xml'), 'utf8')
      const r = await svc.importPobCode(encodePobCode(xml))
      expect(r.source.kind).toBe('codigo-pob')
      expect(r.summary.stats.Life).toBe(1603)
      expect(r.summary.stats.EnergyShield).toBe(2644)
      // build B: a skill principal salva tem DPS 0 (achado da etapa 0) — o número vem como 0, não inventado
      expect(r.summary.stats.CombinedDPS).toBe(0)
    } finally {
      await engine.stop()
    }
  })
})

describe.skipIf(!hasEngine)('build vazia e penalidade de resistência (caso do teste no PC, 08/12/2026)', () => {
  const engine = new EngineProcess(testEnginePaths())
  afterAll(() => engine.stop())
  it('código exportado antes de importar o personagem: sem itens e sem skills', async () => {
    const s = await engine.request('load_xml', { xml: readFileSync(resolve(__dirname, 'fixtures/build-vazia-ranger.xml'), 'utf8') })
    expect(s.className).toBe('Ranger')
    expect(s.equippedItems).toBe(0)
    expect(s.skillGroups).toBe(0)
    expect(s.resistPenalty).toBe(-60)
  })
  it('penalidade do ato 1 tira os −60% e null volta à do código', async () => {
    const a = await engine.request('set_config', { name: 'resistancePenalty', value: 0 })
    const b = await engine.request('set_config', { name: 'resistancePenalty', value: null })
    expect(a.stats.FireResist! - b.stats.FireResist!).toBe(60)
    expect(b.resistPenalty).toBe(-60)
  })
  it('valor fora da lista é recusado', async () => {
    await expect(engine.request('set_config', { name: 'resistancePenalty', value: -35 })).rejects.toThrow(/não permitido/)
  })
})

describe.skipIf(!hasEngine)('ganho por nó da árvore (motor real)', () => {
  const engine = new EngineProcess(testEnginePaths())
  afterAll(() => engine.stop())
  it('vizinhos da árvore da build-a: cada um com distância 1 e números do PoB', async () => {
    await engine.request('load_xml', { xml: readFileSync(resolve(__dirname, 'fixtures/build-a.xml'), 'utf8') })
    const g = await engine.request('node_gains', { maxDist: 1 })
    expect(g.nodes.length).toBeGreaterThan(10)
    for (const n of g.nodes) expect(n.dist).toBe(1)
    expect(g.nodes.some((n) => (n.after.CombinedDPS ?? 0) > (g.before.CombinedDPS ?? 0))).toBe(true)
  }, 30000)
  it('nó de atributo vira uma linha por opção (Força, Destreza, Inteligência)', async () => {
    const g = await engine.request('node_gains', { maxDist: 1 })
    const attr = g.nodes.filter((n) => n.type === 'Attribute')
    expect(attr.length).toBeGreaterThan(0)
    const first = attr.filter((n) => n.id === attr[0]!.id).map((n) => n.stats[0])
    expect(first).toEqual(['+5 to Strength', '+5 to Dexterity', '+5 to Intelligence'])
    // +5 de Força dá vida no PoE2 (o PoB calcula; o teste só confere que mudou)
    const str = attr.find((n) => n.stats[0] === '+5 to Strength')!
    expect((str.after.Life ?? 0) - (g.before.Life ?? 0)).toBeGreaterThan(0)
  }, 30000)
})
