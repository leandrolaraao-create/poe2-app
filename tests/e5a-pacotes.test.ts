// E5a (plano de evolução, 13/12/2026): detector de pacotes, só leitura. Caso: a Gemling que o app montou na 0.1.72
// (banco de provas) não tem Archmage nem Eldritch Battery; na referência os dois juntos são a base do dano.
import { hasTestEngine, testEnginePaths } from './enginePaths'
import { readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { EngineProcess } from '../src/main/engine/EngineProcess'
import { buracos, ehSinergia, listaPacotes, listaPapeis } from '../src/shared/pacotes'

describe.skipIf(!hasTestEngine())('E5a: detector de pacotes', () => {
  const a = new EngineProcess(testEnginePaths(), 300000)
  beforeAll(async () => { await a.start() }, 120000)
  afterAll(async () => { await a.stop() })
  it('Gemling do app: acha Archmage (mana) e Eldritch Battery (escudo → mana); juntos rendem mais que sozinhos; build não muda', async () => {
    await a.request('load_xml', { xml: readFileSync(join(resolve(__dirname, 'fixtures', 'e5'), 'gemling-app-0.1.72.xml'), 'utf8') })
    const gg = await a.request('gem_groups', {})
    const tracks = [{ group: gg.mainGroup!, active: 2 }]
    const antes = (await a.request('summary', {})).stats
    const r = await a.request('pacotes', { tracks })
    expect(r.skill).toBe('Arc')
    const am = listaPapeis(r.escalonadores).find((e) => e.peca.nome === 'Archmage')!
    expect(am.recurso).toBe('Mana')
    expect(am.mod).toBe('DamageGainAsLightning')
    expect(am.sozinho.dps!).toBeGreaterThan(20)
    const eb = listaPapeis(r.conversores).find((c) => c.peca.nome === 'Eldritch Battery')!
    expect([eb.de, eb.para]).toEqual(['EnergyShield', 'Mana'])
    const p = listaPacotes(r).find((x) => x.escalonador.nome === 'Archmage' && x.conversor.nome === 'Eldritch Battery')!
    expect(p.junto.dps!).toBeGreaterThan(am.sozinho.dps!)
    expect(ehSinergia(p)).toBe(true)
    // o Archmage reserva spirit: o buraco aparece
    if ((p.junto.spiritLivre ?? 0) < 0) expect(buracos(p).join(' ')).toMatch(/spirit/)
    // só leitura
    expect((await a.request('summary', {})).stats).toEqual(antes)
    expect((await a.request('gem_groups', {})).groups.length).toBe(gg.groups.length)
  }, 300000)
})
