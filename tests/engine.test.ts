import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { EngineProcess } from '../src/main/engine/EngineProcess'

// Testes com o motor real. Precisam de `npm run engine:setup`; sem ele, ficam pulados.
const root = resolve(__dirname, '..')
const paths = {
  luajit: resolve(root, 'vendor/luajit/src/luajit'),
  pobSrc: resolve(root, 'vendor/pob/src'),
  bridge: resolve(root, 'engine/bridge.lua'),
  luaCPath: resolve(root, 'vendor/luamods/?.so')
}
const hasEngine = existsSync(paths.luajit) && existsSync(paths.pobSrc)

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
    expect(s.stats.CombinedDPS).toBeCloseTo(75882.87, 1)
    expect(s.stats.Life).toBe(1736)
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
