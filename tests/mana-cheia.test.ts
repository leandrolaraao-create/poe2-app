import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { EngineProcess } from '../src/main/engine/EngineProcess'
import { hasTestEngine, testEnginePaths } from './enginePaths'

// 0.1.88 (Leandro 19/12): o painel de habilidade do jogo mostra o dano com a mana cheia (Entangle com Zenith I:
// PoB 106/s sem a condição, 137,6/s com ela, jogo 138). A chave "Como no painel do jogo" liga a mana cheia.
describe.skipIf(!hasTestEngine())('mana cheia na chave "Como no painel do jogo"', () => {
  const e = new EngineProcess(testEnginePaths(), 120000)
  beforeAll(async () => { await e.start() }, 120000)
  afterAll(() => e.stop())

  const xml = readFileSync(join(__dirname, 'fixtures', 'build-b.xml'), 'utf8')
  async function sparkDps(): Promise<number> {
    const sk = await e.request('skills', {})
    const a = sk.groups.flatMap((g) => g.actives).find((x) => x.name === 'Spark')
    return a?.CombinedDPS ?? 0
  }

  it('Spark com Zênite II: +30% com a chave; desligar volta ao PoB; caixa do PoB é respeitada', async () => {
    await e.request('load_xml', { xml })
    await e.request('set_como_jogo', { on: false })
    const s0 = await e.request('summary', {})
    expect(s0.manaCheia).toBe(false)
    const d0 = await sparkDps()
    expect(d0).toBeGreaterThan(0)

    const r = await e.request('set_como_jogo', { on: true })
    expect(r.summary?.manaCheia).toBe(true)
    const d1 = await sparkDps()
    expect(d1 / d0).toBeCloseTo(1.3, 2)

    // caixa desmarcada no PoB: o app não liga
    const semCaixa = xml.replace('<ConfigSet id="1">', '<ConfigSet id="1">\n\t\t\t<Input boolean="false" name="conditionFullMana"/>')
    expect(semCaixa).not.toBe(xml)
    await e.request('load_xml', { xml: semCaixa })
    const s2 = await e.request('summary', {})
    expect(s2.manaCheia).toBe(false)
    expect(await sparkDps()).toBeCloseTo(d0, 6)

    await e.request('load_xml', { xml })
    const r3 = await e.request('set_como_jogo', { on: false })
    expect(r3.summary?.manaCheia).toBe(false)
    expect(await sparkDps()).toBeCloseTo(d0, 6)
  }, 120000)

  it('aviso de código sem arma na mão principal', async () => {
    await e.request('load_xml', { xml })
    expect((await e.request('summary', {})).semArma).toBe(false)
    const sem = xml.replace(/<Slot name="Weapon 1" itemId="\d+"/, '<Slot name="Weapon 1" itemId="0"')
    expect(sem).not.toBe(xml)
    await e.request('load_xml', { xml: sem })
    expect((await e.request('summary', {})).semArma).toBe(true)
  }, 120000)
})

// 0.1.88 (Leandro 19/12, Bonestorm nível 7): o painel do jogo não mostra o elemento aleatório ("Dano total 67 - 103"
// = só físico) e o crítico sai do golpe sem o inimigo × multiplicador (Entangle: 138 no jogo)
describe.skipIf(!hasTestEngine())('número do painel do jogo', () => {
  const e = new EngineProcess(testEnginePaths(), 120000)
  beforeAll(async () => { await e.start() }, 120000)
  afterAll(() => e.stop())

  const xml = readFileSync(join(__dirname, 'fixtures', 'build-b.xml'), 'utf8')
  async function spark(): Promise<{ CombinedDPS?: number; painel?: { golpe: number } }> {
    const sk = await e.request('skills', {})
    return sk.groups.flatMap((g) => g.actives).find((x) => x.name === 'Spark') ?? {}
  }

  it('ganho de elemento aleatório entra no dano, mas não no painel', async () => {
    await e.request('load_xml', { xml })
    const a0 = await spark()
    const comGanho = xml.replace('</ConfigSet>', '\t<CustomModifierBlock enabled="true" title="Default">Gain 20% of Damage as Extra Damage of a random Element</CustomModifierBlock>\n\t\t</ConfigSet>')
    expect(comGanho).not.toBe(xml)
    await e.request('load_xml', { xml: comGanho })
    const a1 = await spark()
    expect(a1.CombinedDPS ?? 0).toBeGreaterThan((a0.CombinedDPS ?? 0) * 1.01)
    expect(a1.painel?.golpe).toBeCloseTo(a0.painel?.golpe ?? 0, 6)
  }, 120000)
})
