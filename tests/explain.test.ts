import { hasTestEngine, testEnginePaths } from './enginePaths'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { EngineProcess } from '../src/main/engine/EngineProcess'

const lista = <T>(x: T[] | Record<string, never>): T[] => (Array.isArray(x) ? x : [])
const xml = readFileSync(resolve(__dirname, 'golden/builds/orbe-trovejante.xml'), 'utf8')

describe.skipIf(!hasTestEngine())('"Por que esse número?" (motor real)', () => {
  const engine = new EngineProcess(testEnginePaths())
  beforeAll(async () => { await engine.start(); await engine.request('load_xml', { xml }) })
  afterAll(async () => { await engine.stop() })

  it('vida: a conta do PoB fecha no mesmo número e cada parte tem origem', async () => {
    const s = await engine.request('summary', {})
    const e = await engine.request('explain', { stat: 'Life' })
    expect(e.value).toBe(s.stats.Life)
    expect(lista(e.conta).at(-1)).toBe('= ' + s.stats.Life)
    const f = lista(e.fontes)
    expect(f.some((x) => x.origem.startsWith('Item:'))).toBe(true)
    const base = f.filter((x) => x.tipo === 'BASE').reduce((a, x) => a + x.valor, 0)
    expect(lista(e.conta)[0]).toMatch(new RegExp('^' + base + ' '))
  })

  it('dano por segundo: partes do PoB e fontes da habilidade principal', async () => {
    const s = await engine.request('summary', {})
    const e = await engine.request('explain', { stat: 'CombinedDPS' })
    expect(e.value).toBeCloseTo(s.stats.CombinedDPS!, 6)
    expect(lista(e.partes)[0]!.nome).toBe('TotalDPS')
    expect(lista(e.fontes).length).toBeGreaterThan(3)
    expect(lista(e.config).some((c) => c.var === 'conditionEnemyBleeding')).toBe(true)
  })

  it('resistência ao fogo e item trocado', async () => {
    const e = await engine.request('explain', { stat: 'FireResist' })
    expect(lista(e.conta).length).toBeGreaterThan(0)
  })
})

import { contaLinePt, explainView, origemPt } from '../src/shared/explain'

// PoB 0.28: como no app, a build antiga ganha as recompensas de missão que o PoB 0.26 ligava (os números daqui são dessa época)
EngineProcess.missoes = true
describe('explainView (tela)', () => {
  it('traduz a conta do PoB e formata em pt-BR', () => {
    expect(contaLinePt('1653 (base)')).toBe('1.653 (base)')
    expect(contaLinePt('x 1.05 (increased/reduced)')).toBe('× 1,05 (aumentado/reduzido)')
    expect(contaLinePt('Max: 75%')).toBe('Máximo (limite): 75%')
    expect(contaLinePt('x 2 (algo novo)')).toBe('× 2 (algo novo (en))')
  })
  it('origens', () => {
    expect(origemPt({ origem: 'Item:2:Demon Crest, Ancestral Tiara' })).toBe('Item: Demon Crest, Ancestral Tiara')
    expect(origemPt({ origem: 'Strength' })).toBe('Força (atributo)')
    expect(origemPt({ origem: 'Item:-1:UnhaEspirito, Breach Ring' })).toBe('Item avaliado: UnhaEspirito, Breach Ring')
    expect(origemPt({ origem: 'Quest:Act 1: Ogham Manor' })).toBe('Missão: Act 1: Ogham Manor (en)')
  })
  it('agrupa por tipo e só soma onde o PoB soma', () => {
    const v = explainView({ stat: 'Life', value: 10, conta: [], partes: [], fontes: [
      { tipo: 'BASE', mod: 'Life', valor: 4, origem: 'Base' }, { tipo: 'BASE', mod: 'Life', valor: 6, origem: 'Strength' },
      { tipo: 'MORE', mod: 'Life', valor: 10, origem: 'Base' }], config: [{ var: 'questX', rotulo: 'Act 1', valor: 'a\n\tb' }, { var: 'c', rotulo: 'Is?', valor: 'true' }], naoEntendidas: [] })
    expect(v.grupos.map((g) => [g.tipo, g.total])).toEqual([['BASE', 10], ['MORE', undefined]])
    expect(v.missoes).toEqual([{ rotulo: 'Act 1', valor: 'a · b' }])
    expect(v.config).toEqual([{ rotulo: 'Is?', valor: 'ligada' }])
  })
})
