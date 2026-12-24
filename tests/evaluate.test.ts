import { hasTestEngine, testEnginePaths } from './enginePaths'
const paths = testEnginePaths()
import { readFileSync, existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { CompareResult } from '../src/shared/engine'
import { evaluate } from '../src/shared/evaluate'
import { EngineProcess } from '../src/main/engine/EngineProcess'

/** o formato compacto usa espaço não separável antes de "mil" */
const nb = (t: string) => t.replace(/\u00a0/g, ' ')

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
  it('tudo melhora = verde, com dano/s em % e vida', () => {
    const r = base()
    r.slots = [{ slot: 'Helmet', after: { ...r.before, CombinedDPS: 1120, Life: 1150 } }]
    const e = evaluate(r).slots[0]!
    expect(e.verdict).toBe('melhor')
    expect(e.seal.map(nb)).toEqual(['+12% dano/s Centelha (1 mil→1,1 mil)', '+150 vida'])
  })

  it('resistência que sai do limite vira alerta antes do dano/s, e o veredito não é verde', () => {
    const r = base()
    r.slots = [{ slot: 'Ring 1', after: { ...r.before, CombinedDPS: 1200, FireResist: 68, MissingFireResist: 7 } }]
    const e = evaluate(r).slots[0]!
    expect(e.breaks).toEqual([{ kind: 'resist-saiu-do-cap', element: 'Fire', before: 75, after: 68, missing: 7 }])
    expect(e.seal[0]).toBe('⚠ fogo sai do limite: 75%→68%')
    expect(nb(e.seal[1]!)).toBe('+20% dano/s Centelha (1 mil→1,2 mil)')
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
    expect(e.seal[0]).toBe('⚠ desliga Centelha (This skill requires a Shield)')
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
    expect(e.seal[0]).toBe('dano/s Centelha: sem dado')
  })
})


describe.skipIf(!hasTestEngine())('avaliação com o motor real', () => {
  const engine = new EngineProcess(paths)
  beforeAll(async () => {
    await engine.request('load_xml', { xml: readFileSync(resolve(__dirname, 'fixtures/build-a.xml'), 'utf8') })
  })
  afterAll(() => engine.stop())

  it('anel 2 no slot do anel 1: raio sai do limite (75%→42%) e isso é o primeiro alerta', async () => {
    const eq = await engine.request('equipped')
    const r = await engine.request('compare', { raw: eq.find((e) => e.slot === 'Ring 2')!.raw! })
    const ev = evaluate(r)
    const s1 = ev.slots.find((s) => s.slot === 'Ring 1')!
    expect(s1.breaks.some((b) => b.kind === 'resist-saiu-do-cap' && b.element === 'Lightning')).toBe(true)
    expect(s1.seal[0]).toBe('⚠ raio sai do limite: 75%→42%')
    expect(s1.verdict).not.toBe('melhor')
    const s2 = ev.slots.find((s) => s.slot === 'Ring 2')!
    expect(s2.verdict).toBe('igual')
    expect(s2.seal).toEqual(['sem mudança'])
  })

  it('skills acompanhadas: uma linha de dano/s por skill que muda; a principal vem primeiro e não repete', () => {
    const r = base()
    r.tracked = [{ group: 1, active: 1, name: 'Spark', before: 1000 }, { group: 2, active: 1, name: 'Unearth', before: 2000 }, { group: 3, active: 1, name: 'Contagion', before: 300 }]
    r.slots = [{ slot: 'Helmet', after: { ...r.before, CombinedDPS: 1100 }, trackedAfter: [{ dps: 1100 }, { dps: 1500 }, { dps: 300 }] }]
    const e = evaluate(r).slots[0]!
    expect(e.changes.map(nb)).toEqual(['+10% dano/s Centelha (1 mil→1,1 mil)'])
    expect(e.skills.map((k) => [k.name, k.main, k.before, k.after, k.pct])).toEqual([
      ['Spark', true, 1000, 1100, 10], ['Unearth', false, 2000, 1500, -25], ['Contagion', false, 300, 300, 0]
    ])
  })
})

import { gemPt } from '../src/shared/gemNames'
import { setGameTermsLang } from '@shared/gameTerms'

// PoB 0.28: como no app, a build antiga ganha as recompensas de missão que o PoB 0.26 ligava (os números daqui são dessa época)
EngineProcess.missoes = true
// estes testes conferem os nomes no modo pt-BR (termos do jogo em português); o padrão do app é inglês
setGameTermsLang('pt')
describe('nomes das gemas em português (lista oficial do trade)', () => {
  it('traduz pela lista; sem par confiável fica em inglês marcado', () => {
    expect(gemPt('Contagion')).toBe('Contágio')
    expect(gemPt('Spark')).toBe('Centelha')
    expect(gemPt('Concentrated Area')).toBe('Área Concentrada')
    expect(gemPt('Stormfire')).toBe('Stormfire (en)')
    expect(gemPt('Freezing Shards')).toBe('Estilhaços Congelantes') // skill de item (mod "Concede Habilidade")
    expect(gemPt(undefined)).toBeUndefined()
  })
})
