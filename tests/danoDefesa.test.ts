// Fase 3: aba Dano e defesa e alvo escolhível
import { hasTestEngine, testEnginePaths } from './enginePaths'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { EngineProcess } from '../src/main/engine/EngineProcess'
import { alvoView, danoDefesaView, fmtUn, SECOES_DD } from '../src/shared/danoDefesa'
import { contaLinePt, EXPLAIN_LABEL } from '../src/shared/explain'
import type { ExplainStat } from '../src/shared/engine'

const xml = readFileSync(resolve(__dirname, 'golden/builds/orbe-trovejante.xml'), 'utf8')
const lista = <T>(x: T[] | Record<string, never>): T[] => (Array.isArray(x) ? x : [])

describe('aba Dano e defesa (tela)', () => {
  it('só mostra o que o PoB calculou; zero some onde a linha pede', () => {
    const v = danoDefesaView({ CombinedDPS: 1000.4, BleedDPS: 0, CritChance: 12.5, Life: 2000 })
    const linhas = v.flatMap((s) => s.linhas.map((l) => l.stat))
    expect(linhas).toEqual(['CombinedDPS', 'CritChance', 'Life'])
    expect(v[0]!.linhas[1]!.valor).toBe('13 [12,50]%')
  })

  it('unidades', () => {
    expect(fmtUn(3.11, 'mult')).toBe('×3,11')
    expect(fmtUn(2, 'mult')).toBe('×2')
    expect(fmtUn(3.4625, 'porSeg')).toBe('3 [3,46]/s')
    expect(fmtUn(undefined, 'pct')).toBe('sem dado')
  })

  it('todo número clicável tem rótulo no "por que esse número?"', () => {
    for (const s of SECOES_DD) for (const l of s.linhas) if (l.explica) expect(EXPLAIN_LABEL[l.stat as ExplainStat], l.stat).toBeTruthy()
  })

  it('cartão do alvo: valor da Configuração x padrão do PoB', () => {
    const a = alvoView({ tipo: 'Pinnacle', nivel: 82, valores: { resistFogo: 50, armadura: 0 }, daConfig: { armadura: true } }, { FireEnemyDamage: 1234.5 })
    expect(a.nome).toBe('Chefe guardião ou pináculo')
    expect(a.pob).toBe('Guardian/Pinnacle Boss')
    expect(a.valores.find((v) => v.rotulo === 'Resistência a fogo')).toMatchObject({ valor: '50%', origem: 'padrão do PoB para este alvo' })
    expect(a.valores.find((v) => v.rotulo === 'Armadura')).toMatchObject({ valor: '0', origem: 'da Configuração do PoB' })
    expect(a.dano).toEqual([{ rotulo: 'Fogo', valor: '1.235 [1.234,50]' }])
    expect(alvoView(undefined, {}).nome).toBe('sem dado')
  })

  it('texto do PoB fora do rótulo fica em inglês, marcado', () => {
    expect(contaLinePt('Enemy level: 82 (can be overridden in the Configuration tab)')).toBe('Enemy level: 82 (can be overridden in the Configuration tab) (en)')
    expect(contaLinePt('1736 (base from Life)')).toBe('1.736 (base pela vida)')
    expect(contaLinePt('x 3.46 (cast rate)')).toBe('× 3,46 (usos por segundo)')
  })
})

describe.skipIf(!hasTestEngine())('alvo do PoB (motor real)', () => {
  const engine = new EngineProcess(testEnginePaths())
  beforeAll(async () => { await engine.start(); await engine.request('load_xml', { xml }) })
  afterAll(async () => { await engine.stop() })

  it('o código traz o alvo padrão do PoB e o cartão tem os valores do inimigo', async () => {
    const s = await engine.request('summary', {})
    expect(s.alvo?.tipo).toBe('Pinnacle')
    expect(s.alvo?.nivel).toBeGreaterThan(0)
    expect(typeof s.alvo?.valores?.['resistFogo']).toBe('number')
    expect(s.stats.FireEnemyDamage).toBeGreaterThan(0)
  })

  it('trocar o alvo muda o dano; voltar ao do código desfaz', async () => {
    const antes = await engine.request('summary', {})
    const comum = await engine.request('set_config', { name: 'enemyIsBoss', value: 'None' })
    expect(comum.alvo?.tipo).toBe('None')
    expect(comum.stats.CombinedDPS!).toBeGreaterThan(antes.stats.CombinedDPS!)
    const uber = await engine.request('set_config', { name: 'enemyIsBoss', value: 'Uber' })
    expect(uber.stats.CombinedDPS!).toBeLessThan(antes.stats.CombinedDPS!)
    const volta = await engine.request('set_config', { name: 'enemyIsBoss', value: null })
    expect(volta.alvo?.tipo).toBe('Pinnacle')
    expect(volta.stats.CombinedDPS).toBe(antes.stats.CombinedDPS)
  })

  it('alvo fora das 4 opções do PoB é recusado', async () => {
    await expect(engine.request('set_config', { name: 'enemyIsBoss', value: 'Rare' as never })).rejects.toThrow()
  })

  it('cada número clicável da aba tem conta ou origem no PoB', async () => {
    const s = await engine.request('summary', {})
    const v = danoDefesaView(s.stats)
    for (const l of v.flatMap((x) => x.linhas).filter((x) => x.explica)) {
      const e = await engine.request('explain', { stat: l.stat as ExplainStat })
      expect(e.value, l.stat).toBe(s.stats[l.stat])
      // número 0 (ex.: sem bloqueio) pode não ter conta no PoB; a janela diz "sem dado"
      if (s.stats[l.stat] !== 0) expect(lista(e.conta).length + lista(e.fontes).length, `${l.stat} sem conta nem origem`).toBeGreaterThan(0)
    }
  }, 120000)
})
