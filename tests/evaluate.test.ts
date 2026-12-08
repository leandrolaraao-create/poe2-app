import { readFileSync, existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { CompareResult } from '../src/shared/engine'
import { evaluate } from '../src/shared/evaluate'
import { EngineProcess } from '../src/main/engine/EngineProcess'

const base = (over: Partial<CompareResult> = {}): CompareResult => ({
  item: { requirements: {}, unsupportedLines: [] },
  before: {
    CombinedDPS: 1000, Life: 1000, EnergyShield: 0,
    FireResist: 75, ColdResist: 75, LightningResist: 75, ChaosResist: 20,
    MissingFireResist: 0, MissingColdResist: 0, MissingLightningResist: 0, MissingChaosResist: 55,
    Str: 100, Dex: 50, Int: 50, ReqStr: 90, ReqDex: 10, ReqInt: 10,
    ManaCost: 50, ManaUnreserved: 200
  },
  mainSkillBefore: { name: 'Spark' },
  level: 60,
  slots: [],
  ...over
})

describe('avaliação do item (sem motor)', () => {
  it('tudo melhora = verde, com DPS em % e vida', () => {
    const r = base()
    r.slots = [{ slot: 'Helmet', after: { ...r.before, CombinedDPS: 1120, Life: 1150 } }]
    const e = evaluate(r).slots[0]!
    expect(e.verdict).toBe('melhor')
    expect(e.seal).toEqual(['+12% DPS', '+150 vida'])
  })

  it('resistência que sai do cap vira alerta antes do DPS, e o veredito não é verde', () => {
    const r = base()
    r.slots = [{ slot: 'Ring 1', after: { ...r.before, CombinedDPS: 1200, FireResist: 68, MissingFireResist: 7 } }]
    const e = evaluate(r).slots[0]!
    expect(e.breaks).toEqual([{ kind: 'resist-saiu-do-cap', element: 'Fire', before: 75, after: 68, missing: 7 }])
    expect(e.seal[0]).toBe('⚠ fogo sai do cap: 75%→68%')
    expect(e.seal[1]).toBe('+20% DPS')
    expect(e.verdict).toBe('misto')
  })

  it('troca que tira Força necessária para outra peça', () => {
    const r = base()
    r.slots = [{ slot: 'Belt', after: { ...r.before, Str: 70 }, reqSourcesAfter: { Str: { source: 'Item', name: 'Elmo X' } } }]
    const e = evaluate(r).slots[0]!
    expect(e.breaks[0]).toEqual({ kind: 'requisito', attr: 'Str', need: 90, have: 70, source: 'Elmo X' })
    expect(e.seal[0]).toBe('⚠ falta 20 de Força para Elmo X')
    expect(e.verdict).toBe('pior')
  })

  it('skill principal desligada pelo PoB', () => {
    const r = base()
    r.slots = [{ slot: 'Weapon 2', after: { ...r.before, CombinedDPS: 0 }, mainSkillAfter: { name: 'Spark', disableReason: 'This skill requires a Shield' } }]
    const e = evaluate(r).slots[0]!
    expect(e.seal[0]).toBe('⚠ desliga Spark (This skill requires a Shield)')
  })

  it('mana que deixa de cobrir o custo', () => {
    const r = base()
    r.slots = [{ slot: 'Amulet', after: { ...r.before, ManaUnreserved: 40 } }]
    expect(evaluate(r).slots[0]!.breaks[0]).toEqual({ kind: 'custo-mana', cost: 50, available: 40 })
  })

  it('problema que já existia antes não é culpa da troca', () => {
    const r = base()
    r.before.ManaUnreserved = 10
    r.slots = [{ slot: 'Amulet', after: { ...r.before } }]
    expect(evaluate(r).slots[0]!.breaks).toEqual([])
    expect(evaluate(r).slots[0]!.verdict).toBe('igual')
  })

  it('"pode usar agora?": nível e atributo, com o item já no lugar', () => {
    const r = base({ item: { requirements: { level: 65, int: 80 }, unsupportedLines: [] } })
    r.slots = [{ slot: 'Gloves', after: { ...r.before, Int: 60 } }]
    const u = evaluate(r).slots[0]!.usability
    expect(u.canUse).toBe(false)
    expect(u.levelsToGo).toBe(5)
    expect(u.missingAttrs).toEqual([{ attr: 'Int', need: 80, have: 60 }])
  })

  it('número que o PoB não deu vira "sem dado", não zero', () => {
    const r = base()
    delete r.before.CombinedDPS
    r.slots = [{ slot: 'Boots', after: { Life: 1000 } }]
    const e = evaluate(r).slots[0]!
    expect(e.dps.diff).toBeUndefined()
    expect(e.seal[0]).toBe('DPS: sem dado')
  })
})

const root = resolve(__dirname, '..')
const paths = {
  luajit: resolve(root, 'vendor/luajit/src/luajit'),
  pobSrc: resolve(root, 'vendor/pob/src'),
  bridge: resolve(root, 'engine/bridge.lua'),
  luaCPath: resolve(root, 'vendor/luamods/?.so')
}

describe.skipIf(!existsSync(paths.luajit))('avaliação com o motor real', () => {
  const engine = new EngineProcess(paths)
  beforeAll(async () => {
    await engine.request('load_xml', { xml: readFileSync(resolve(__dirname, 'fixtures/build-a.xml'), 'utf8') })
  })
  afterAll(() => engine.stop())

  it('anel 2 no slot do anel 1: raio sai do cap (75%→42%) e isso é o primeiro alerta', async () => {
    const eq = await engine.request('equipped')
    const r = await engine.request('compare', { raw: eq.find((e) => e.slot === 'Ring 2')!.raw! })
    const ev = evaluate(r)
    const s1 = ev.slots.find((s) => s.slot === 'Ring 1')!
    expect(s1.breaks.some((b) => b.kind === 'resist-saiu-do-cap' && b.element === 'Lightning')).toBe(true)
    expect(s1.seal[0]).toBe('⚠ raio sai do cap: 75%→42%')
    expect(s1.verdict).not.toBe('melhor')
    const s2 = ev.slots.find((s) => s.slot === 'Ring 2')!
    expect(s2.verdict).toBe('igual')
    expect(s2.seal).toEqual(['sem mudança'])
  })
})
