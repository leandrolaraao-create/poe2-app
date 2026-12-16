// Fase 9: ranking de atributos pelo tier do mod.
// 1) o motor: o item do slot com a linha a mais (ponte) = o PoB sozinho com o mesmo item editado e equipado;
// 2) a lista de mods e os ganhos ficam travados em tests/golden/fase9-*.json (GOLDEN_UPDATE=1 regrava);
// 3) a conta da tela (nota, juntar slots, faixa, sem efeito).
import { hasTestEngine, testEnginePaths } from './enginePaths'
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { EngineProcess } from '../src/main/engine/EngineProcess'
import { rankMods } from '../src/main/build/ModRanker'
import { faixas, juntarSlots, modRows, pctDe, semEfeito, sortRows, type ModCatalogMod } from '../src/shared/modRank'
import { pesosDe } from '../src/shared/nota'

const dir = resolve(__dirname, 'golden')
const UPDATE = process.env['GOLDEN_UPDATE'] === '1'
const same = (a: number, b: number) => a === b || Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b))

function pobOficial(xmlFile: string, slot: string, lines: string[]): Record<string, number> {
  const p = testEnginePaths()
  const env = { ...process.env, LUA_CPATH: `${p.luaCPath};;` }
  const out = execFileSync(p.luajit, [join(dir, 'pob-oficial.lua'), xmlFile, '', '', slot, lines.join('\n')], { cwd: p.pobSrc, env, maxBuffer: 64 << 20, stdio: ['ignore', 'pipe', 'ignore'] })
  return JSON.parse(out.toString('utf8').trim().split('\n').pop()!).output
}

const mod = (id: string, test: string[], extra: Partial<ModCatalogMod> = {}): ModCatalogMod => ({ id, group: id, type: 'Prefix', level: 1, lines: test, test, ...extra })

describe('fase 9 (tela)', () => {
  it('nota pelo objetivo, outras mudanças e linha que o PoB não entende', () => {
    const before = { CombinedDPS: 100, TotalNumberOfHits: 4, Life: 1000, FireResist: 70 }
    const rows = modRows('Ring 1', [mod('A', ['+10 to maximum Life']), mod('B', ['x']), mod('C', ['y'])], {
      slot: 'Ring 1', mods: [
        { id: 'A', after: { CombinedDPS: 110, TotalNumberOfHits: 5, Life: 1050, FireResist: 75 } },
        { id: 'B', after: { CombinedDPS: 200, TotalNumberOfHits: 4 }, unsupported: ['x'] },
        { id: 'C', after: { CombinedDPS: 100, TotalNumberOfHits: 4, Life: 1000, FireResist: 70 } }
      ]
    }, before, pesosDe('equilibrio', 50))
    expect(rows[0]).toMatchObject({ dps: 10, golpes: 25, extras: ['+50 vida', '+5 pts res. fogo'] })
    expect(rows[0]!.nota.valor).toBeCloseTo(17.5)
    expect(rows[1]!.nota.valor).toBeUndefined()
    expect(semEfeito(rows[2]!)).toBe(true)
    expect(semEfeito(rows[1]!)).toBe(false)
    expect(sortRows(rows).map((r) => r.id)).toEqual(['A', 'C', 'B'])
    expect(pctDe(0, 5)).toBeUndefined()
  })

  it('o mesmo mod em dois anéis vira uma linha só', () => {
    const p = pesosDe('dano', 50)
    const r1 = modRows('Ring 1', [mod('A', ['a'])], { slot: 'Ring 1', mods: [{ id: 'A', after: { CombinedDPS: 120 } }] }, { CombinedDPS: 100 }, p)
    const r2 = modRows('Ring 2', [mod('A', ['a'])], { slot: 'Ring 2', mods: [{ id: 'A', after: { CombinedDPS: 110 } }] }, { CombinedDPS: 100 }, p)
    const j = juntarSlots(sortRows([...r2, ...r1]))
    expect(j).toHaveLength(1)
    expect(j[0]!.onde).toEqual(['Ring 1', 'Ring 2'])
    expect(j[0]!.nota.valor).toBeCloseTo(20)
  })

  it('faixa do tier', () => {
    expect(faixas(['+(13-16) to Strength'])).toEqual(['13 a 16'])
    expect(faixas(['Adds (2-3) to (4-5) Fire Damage', '+(0.5-1.5)% x'])).toEqual(['2 a 3', '4 a 5', '0,5 a 1,5'])
  })
})

describe.skipIf(!hasTestEngine())('fase 9 (motor)', () => {
  const engine = new EngineProcess(testEnginePaths(), 120000)
  beforeAll(async () => { await engine.start() }, 120000)
  afterAll(async () => { await engine.stop() })

  for (const b of ['orbe-trovejante', 'mercenario-96']) {
    it(`${b}: mods do PoB, ganho = PoB sozinho e = guardado`, async () => {
      const file = join(dir, 'builds', b + '.xml')
      await engine.request('load_xml', { xml: readFileSync(file, 'utf8') })
      const before = (await engine.request('summary', {})).stats
      const cat = await engine.request('mod_catalog', {})
      const slots = (Array.isArray(cat.slots) ? cat.slots : []).filter((s) => Array.isArray(s.mods) && s.mods.length)
      expect(slots.length).toBeGreaterThan(5)
      // nada de mod de nível acima do teto, e um mod por grupo em cada slot
      for (const s of slots) {
        expect(s.mods.every((m) => m.level <= cat.level)).toBe(true)
        expect(new Set(s.mods.map((m) => m.group)).size).toBe(s.mods.length)
      }
      // amostra fixa: o 1º e o último mod (por id) de 3 slots, contra o PoB sozinho
      const amostra = slots.slice(0, 3).flatMap((s) => [s.mods[0]!, s.mods[s.mods.length - 1]!].map((m) => ({ slot: s.slot, m })))
      const ganhos: Record<string, Record<string, number>> = {}
      for (const { slot, m } of amostra) {
        const g = await engine.request('mod_gains', { slot, mods: [{ id: m.id, lines: m.test }] })
        const app = (Array.isArray(g.mods) ? g.mods : [])[0]!.after as Record<string, number>
        const ref = pobOficial(file, slot, m.test)
        const keys = Object.keys(app).filter((k) => k !== 'MinMaximumHitTaken' && k !== 'Foco' && k !== 'Defesa').sort()
        const bad = keys.filter((k) => !(typeof ref[k] === 'number' && same(app[k]!, ref[k]!))).map((k) => `${k}: app ${app[k]} · PoB ${ref[k]}`)
        expect(bad, `${slot} ${m.id} (${m.test.join(' / ')})`).toEqual([])
        ganhos[`${slot}|${m.id}`] = { CombinedDPS: app['CombinedDPS']!, TotalNumberOfHits: app['TotalNumberOfHits']! }
      }
      // a build volta igual depois dos testes
      expect((await engine.request('summary', {})).stats).toEqual(before)

      const now = { level: cat.level, mods: Object.fromEntries(slots.map((s) => [s.slot, s.mods.map((m) => m.id)])), ganhos }
      const gfile = join(dir, `fase9-${b}.json`)
      if (UPDATE || !existsSync(gfile)) { writeFileSync(gfile, JSON.stringify(now, null, 1) + '\n'); return }
      expect(now, 'lista de mods ou ganhos mudaram').toEqual(JSON.parse(readFileSync(gfile, 'utf8')))
    }, 300000)
  }

  it('ranking inteiro: progresso, cancelar e a build intacta', async () => {
    await engine.request('load_xml', { xml: readFileSync(join(dir, 'builds', 'orbe-trovejante.xml'), 'utf8') })
    const before = (await engine.request('summary', {})).stats
    const prog: number[] = []
    const r = await rankMods((c, p) => engine.request(c, p), { pesos: pesosDe('equilibrio', 50), onProgress: (p) => prog.push(p.done) })
    expect(r.slots.length).toBeGreaterThan(5)
    expect(r.base?.dps).toBe(before.CombinedDPS)
    expect(prog.at(-1)).toBe(r.slots.reduce((n, s) => n + s.rows.length, 0))
    const top = sortRows(r.slots.flatMap((s) => s.rows))[0]!
    expect(top.nota.valor).toBeGreaterThan(0)
    let calls = 0
    const c = await rankMods((c, p) => engine.request(c, p), { pesos: pesosDe('dano', 50), cancelled: () => ++calls > 2 })
    expect(c.cancelled).toBe(true)
    expect((await engine.request('summary', {})).stats).toEqual(before)
  }, 300000)
})
