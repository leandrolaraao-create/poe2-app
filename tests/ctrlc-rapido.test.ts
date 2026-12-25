import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { EngineProcess } from '../src/main/engine/EngineProcess'
import { ItemEvaluator } from '../src/main/item/ItemEvaluator'
import { MOSTRADOS } from '../src/shared/evaluate'
import type { Stats } from '../src/shared/engine'
import { hasTestEngine, testEnginePaths } from './enginePaths'

// 25/12: o Ctrl+C guarda a build equipada entre pedidos e não repete conta. O número tem de ser o mesmo da conta feita do zero.
const ler = (f: string) => readFileSync(resolve(__dirname, f), 'utf8')
const XML = ler('../bench/builds/raxx-plant-oracle-endgame.xml')
const COND = ler('../src/shared/data/condicoes.json')
const ANEL = 'Rarity: Rare\nAnel de Teste\nSapphire Ring\nImplicits: 0\n+80 to maximum Life\n10% increased Rarity of Items found\n25% increased Lightning Damage'
const semLinha = (n: number) => ANEL.split('\n').filter((_, i) => i !== 3 + n).join('\n')

describe.skipIf(!hasTestEngine())('Ctrl+C rápido = conta do zero', () => {
  let e: EngineProcess
  const chaves = { p: EngineProcess.potencial, b: EngineProcess.buildInteira }
  const novo = async () => {
    const x = new EngineProcess(testEnginePaths(), 300000)
    await x.request('load_xml', { xml: XML })
    await x.request('conditions_keys', { data: COND })
    return x
  }
  beforeAll(async () => {
    EngineProcess.potencial = true
    EngineProcess.buildInteira = true
    e = await novo()
  }, 120000)
  afterAll(async () => {
    EngineProcess.potencial = chaves.p
    EngineProcess.buildInteira = chaves.b
    await e?.stop()
  })

  it('a build guardada é esquecida quando a build muda (equipar, Configuração, trocar a chave)', async () => {
    const antes = await e.request('compare', { raw: ANEL })
    expect((await e.request('compare', { raw: ANEL })).before).toEqual(antes.before) // o guardado é o mesmo número
    await e.request('equip', { raw: ANEL, slot: 'Ring 1' })
    const equipado = await e.request('compare', { raw: ANEL })
    expect(equipado.before.Life).toBeCloseTo(antes.slots.find((s) => s.slot === 'Ring 1')!.after.Life!, 6)
    await e.request('set_config', { name: 'enemyIsBoss', value: 'Uber' })
    const chefe = await e.request('compare', { raw: ANEL })
    expect(chefe.before.TotalEHP).not.toBe(equipado.before.TotalEHP)
    await e.request('set_build_inteira', { on: false } as never)
    // um motor novo, sem nada guardado, no mesmo estado
    const z = await novo()
    try {
      await z.request('equip', { raw: ANEL, slot: 'Ring 1' })
      await z.request('set_config', { name: 'enemyIsBoss', value: 'Uber' })
      await z.request('set_build_inteira', { on: false } as never)
      const doZero = await z.request('compare', { raw: ANEL })
      const usado = await e.request('compare', { raw: ANEL })
      for (const k of MOSTRADOS) expect(usado.before[k] ?? 0, k).toBeCloseTo(doZero.before[k] ?? 0, 6)
      usado.slots.forEach((s, i) => { for (const k of MOSTRADOS) expect(s.after[k] ?? 0, `${s.slot} ${k}`).toBeCloseTo(doZero.slots[i]!.after[k] ?? 0, 6) })
    } finally { await z.stop() }
  }, 120000)

  it('compare_linhas acha as mesmas linhas que comparar o item inteiro sem cada linha', async () => {
    await e.request('load_xml', { xml: XML })
    await e.request('set_build_inteira', { on: true } as never)
    const sem = [1, 2, 3].map(semLinha)
    const cheio = await e.request('compare', { raw: ANEL })
    const igual = (a: Stats, b: Stats) => MOSTRADOS.every((k) => a[k] === b[k] || Math.abs((a[k] ?? NaN) - (b[k] ?? NaN)) <= 1e-6)
    const esperado: { linha: number; slot: string }[] = []
    for (const [i, raw] of sem.entries()) {
      const r = await e.request('compare', { raw })
      for (const s of cheio.slots) if (igual(s.after, r.slots.find((x) => x.slot === s.slot)!.after)) esperado.push({ linha: i + 1, slot: s.slot })
    }
    const r = await e.request('compare_linhas', { raw: ANEL, sem, mostrados: MOSTRADOS })
    expect(r.iguais).toEqual(esperado)
    expect(esperado.some((x) => x.linha === 2)).toBe(true) // raridade de item não mexe em número
    expect(esperado.some((x) => x.linha === 1)).toBe(false) // vida mexe
  }, 120000)

  it('com outrosDepois os números chegam antes e a lista "outros efeitos" fecha igual', async () => {
    const ev = new ItemEvaluator(e, resolve(__dirname, '../data/trade2'))
    const texto = ler('fixtures/ctrlc-ptbr/02-raro-elmo.txt')
    const inteiro = await ev.evaluateText(texto)
    const rapido = await ev.evaluateText(texto, { outrosDepois: true })
    expect(rapido.evaluation!.slots[0]!.others).toBeUndefined()
    expect(rapido.evaluation!.slots[0]!.seal).toEqual(inteiro.evaluation!.slots[0]!.seal)
    await rapido.completarOutros!()
    expect(rapido.evaluation).toEqual(inteiro.evaluation)
    expect(inteiro.completarOutros).toBeUndefined()
  }, 120000)
})
