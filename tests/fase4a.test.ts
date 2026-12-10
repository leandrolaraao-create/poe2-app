// Fase 4a: golpes aguentados e "Acabei de equipar"
import { hasTestEngine, testEnginePaths } from './enginePaths'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { EngineProcess } from '../src/main/engine/EngineProcess'
import { bestSlot } from '../src/shared/ranking'
import { golpesView } from '../src/shared/danoDefesa'
import { formatExtra, type SlotEvaluation } from '../src/shared/evaluate'
import { DEFAULT_SETTINGS, sanitize } from '../src/main/settings/Settings'

function ev(slot: string, dps: number, breaks = 0): SlotEvaluation {
  return {
    slot, dps: { key: 'CombinedDPS', diff: dps }, life: { key: 'Life', diff: 0 }, es: { key: 'EnergyShield', diff: 0 }, resists: [], extras: [],
    breaks: Array.from({ length: breaks }, () => ({ kind: 'custo-mana', cost: 1, available: 0 }) as const), usability: { missingAttrs: [] },
    verdict: 'igual', seal: [], changes: [], skills: [], others: [], diffs: { CombinedDPS: dps }
  } as SlotEvaluation
}

describe('fase 4a (tela)', () => {
  it('melhor slot pela ordem de critérios; quem quebra fica atrás', () => {
    expect(bestSlot([ev('Ring 1', 5), ev('Ring 2', 9)])!.slot).toBe('Ring 2')
    expect(bestSlot([ev('Ring 1', 5), ev('Ring 2', 9, 1)])!.slot).toBe('Ring 1')
    expect(bestSlot([])).toBeUndefined()
  })

  it('golpes: tipo que o alvo não tem e alerta de um golpe', () => {
    const v = golpesView({ misto: { golpes: 3.04, semEvitar: 3.04, tempo: 7.9 }, tipos: [
      { tipo: 'Fire', golpes: 0.81, semEvitar: 0.81, danoPorGolpe: 979, tomadoPorGolpe: 1469 },
      { tipo: 'Chaos', danoPorGolpe: 0, tomadoPorGolpe: 0 }
    ] })
    expect(v.misto).toMatchObject({ golpes: '3 [3,04]', umGolpe: false, tempo: '8 [7,90] s' })
    expect(v.tipos[0]).toMatchObject({ tipo: 'Fogo', golpes: '1 [0,81]', umGolpe: true })
    expect(v.tipos[1]).toMatchObject({ tipo: 'Caos', golpes: 'o alvo não tem esse dano' })
  })

  it('comparação: golpes aguentados com uma casa', () => {
    expect(formatExtra({ key: 'TotalNumberOfHits', diff: 0.34, label: 'golpes do alvo aguentados', dec: true })).toBe('+0,3 golpes do alvo aguentados')
  })

  it('tecla "Acabei de equipar": padrão Shift+F9 e não repete outra tecla', () => {
    expect(sanitize({ ...DEFAULT_SETTINGS }).equipKey).toEqual({ code: 'F9', ctrl: false, alt: false, shift: true })
    expect(sanitize({ ...DEFAULT_SETTINGS, equipKey: DEFAULT_SETTINGS.refreshKey }).equipKey).toBeNull()
  })
})

describe.skipIf(!hasTestEngine())('"Acabei de equipar" (motor real)', () => {
  const engine = new EngineProcess(testEnginePaths())
  beforeAll(async () => {
    await engine.start()
    await engine.request('load_xml', { xml: readFileSync(resolve(__dirname, 'golden/builds/mercenario-96.xml'), 'utf8') })
  }, 120000)
  afterAll(async () => { await engine.stop() })

  it('o item avaliado vira o equipado e a próxima comparação usa ele', async () => {
    const { ItemEvaluator } = await import('../src/main/item/ItemEvaluator')
    const evaluator = new ItemEvaluator(engine, resolve(__dirname, '../data/trade2'))
    const out = await evaluator.evaluateText(readFileSync(resolve(__dirname, 'fixtures/ctrlc-ptbr/02-raro-elmo.txt'), 'utf8'))
    expect(out.ok).toBe(true)
    const slot = bestSlot(out.evaluation!.slots)!
    const antes = await engine.request('summary', {})
    const depois = await engine.request('equip', { raw: out.pobRaw!, slot: slot.slot })
    const life = slot.diffs?.Life ?? 0
    expect(depois.stats.Life).toBeCloseTo((antes.stats.Life ?? 0) + life, 6)
    // avaliar o mesmo item de novo: agora é igual ao equipado
    const de2 = await evaluator.evaluateText(readFileSync(resolve(__dirname, 'fixtures/ctrlc-ptbr/02-raro-elmo.txt'), 'utf8'))
    const s2 = de2.evaluation!.slots.find((s) => s.slot === slot.slot)!
    expect(s2.diffs?.CombinedDPS ?? 0).toBeCloseTo(0, 6)
    expect(s2.diffs?.Life ?? 0).toBeCloseTo(0, 6)
  }, 120000)

  it('golpes por tipo não mexem na build', async () => {
    const a = await engine.request('summary', {})
    const g = await engine.request('golpes', {})
    expect(g.misto.golpes).toBe(a.stats.TotalNumberOfHits)
    const b = await engine.request('summary', {})
    expect(b.stats).toEqual(a.stats)
  })
})
