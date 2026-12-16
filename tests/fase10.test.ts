// Fase 10: ascensão atual para as skills X e Y.
// 1) motor: pegar e tirar um nó (ponte, addNodes/removeNodes) = o PoB sozinho clicando no nó da árvore;
// 2) lista de nós, pontos e trocas travados em tests/golden/fase10-*.json (GOLDEN_UPDATE=1 regrava);
// 3) a conta da tela (nota por skill, ordem, trocas só com ganho, skills padrão).
import { hasTestEngine, testEnginePaths } from './enginePaths'
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { EngineProcess } from '../src/main/engine/EngineProcess'
import { ascRows, skillsPadrao, type AscGains } from '../src/shared/ascRank'
import { pesosDe } from '../src/shared/nota'

const dir = resolve(__dirname, 'golden')
const UPDATE = process.env['GOLDEN_UPDATE'] === '1'
const same = (a: number, b: number) => a === b || Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b))
const arr = <T>(v: T[] | Record<string, never> | undefined): T[] => (Array.isArray(v) ? v : [])

function pobOficial(xmlFile: string, op: string): Record<string, number> {
  const p = testEnginePaths()
  const env = { ...process.env, LUA_CPATH: `${p.luaCPath};;` }
  const out = execFileSync(p.luajit, [join(dir, 'pob-oficial.lua'), xmlFile, '', '', op], { cwd: p.pobSrc, env, maxBuffer: 64 << 20, stdio: ['ignore', 'pipe', 'ignore'] })
  return JSON.parse(out.toString('utf8').trim().split('\n').pop()!).output
}

describe('fase 10 (tela)', () => {
  const g: AscGains = {
    ascendancy: 'Teste', before: { TotalNumberOfHits: 4 }, beforeDps: [100, 50], pointsUsed: 8, pointsMax: 8,
    add: [
      { id: 1, name: 'A', type: 'Notable', after: { TotalNumberOfHits: 4 }, dps: [120, 50], cost: 2, fits: false, path: ['p'] },
      { id: 2, name: 'B', type: 'Notable', after: { TotalNumberOfHits: 5 }, dps: [100, 60], cost: 1, fits: false }
    ],
    remove: [{ id: 3, name: 'C', type: 'Notable', after: { TotalNumberOfHits: 4 }, dps: [90, false], refund: 2 }],
    swaps: [{ remove: 3, add: 1, after: { TotalNumberOfHits: 4 }, dps: [110, 50] }, { remove: 3, add: 2, after: { TotalNumberOfHits: 3 }, dps: [80, 50] }]
  }
  it('nota por skill, ordem pela skill escolhida e trocas só com ganho', () => {
    const p = pesosDe('equilibrio', 50)
    const x = ascRows(g, p, 0)
    expect(x.pegar.map((r) => r.name)).toEqual(['B', 'A']) // B: 0 + 25 golpes -> 12,5; A: 20 -> 10
    expect(x.pegar[0]!.nota.map((n) => n.valor)).toEqual([12.5, 22.5])
    expect(x.tirar[0]).toMatchObject({ name: 'C', points: 2, dps: [-10, undefined] })
    expect(x.trocar.map((r) => [r.out, r.name, r.points])).toEqual([['C', 'A', 0]])
    expect(ascRows(g, p, 1).pegar.map((r) => r.name)).toEqual(['B', 'A'])
    expect(ascRows(g, pesosDe('dano', 50), 0).pegar.map((r) => r.name)).toEqual(['A', 'B'])
  })
  it('skills padrão: X = a principal, Y = a de mais dano entre as outras', () => {
    const groups = [{ index: 1, actives: [{ index: 1, name: 'Spark', CombinedDPS: 10 }] }, { index: 2, actives: [{ index: 1, name: 'Orb', CombinedDPS: 30 }, { index: 2, name: 'Aura', CombinedDPS: 0 }] }]
    expect(skillsPadrao(groups, 1, 'Spark').map((s) => s.name)).toEqual(['Spark', 'Orb'])
    expect(skillsPadrao(groups, 2, 'Orb').map((s) => s.name)).toEqual(['Orb', 'Spark'])
    expect(skillsPadrao([], 1, 'x')).toEqual([])
  })
})

describe.skipIf(!hasTestEngine())('fase 10 (motor)', () => {
  const engine = new EngineProcess(testEnginePaths(), 120000)
  beforeAll(async () => { await engine.start() }, 120000)
  afterAll(async () => { await engine.stop() })

  for (const b of ['orbe-trovejante', 'mercenario-96']) {
    it(`${b}: nós da ascensão = PoB sozinho e = guardado`, async () => {
      const file = join(dir, 'builds', b + '.xml')
      await engine.request('load_xml', { xml: readFileSync(file, 'utf8') })
      const before = (await engine.request('summary', {})).stats
      const sk = await engine.request('skills', {})
      const tracks = skillsPadrao(arr(sk.groups).map((g) => ({ ...g, actives: arr(g.actives) })), sk.mainGroup).map(({ group, active }) => ({ group, active }))
      expect(tracks.length).toBe(2)
      const r = await engine.request('ascend_gains', { tracks })
      expect(r.ascendancy).toBeTruthy()
      expect(r.pointsUsed).toBe(8)
      const add = arr(r.add), rem = arr(r.remove), swaps = arr(r.swaps)
      expect(add.length).toBeGreaterThan(3)
      expect(rem.length).toBeGreaterThan(3)
      // amostra: o 1º nó de cada lista (por id), contra o clique na árvore do PoB sozinho
      for (const [op, n] of [['+', add[0]!], ['-', rem[0]!]] as const) {
        const ref = pobOficial(file, `no:${op}${n.id}`)
        const keys = Object.keys(n.after).filter((k) => k !== 'MinMaximumHitTaken' && k !== 'Foco' && k !== 'Defesa').sort()
        const bad = keys.filter((k) => !(typeof ref[k] === 'number' && same(n.after[k as keyof typeof n.after]!, ref[k]!))).map((k) => `${k}: app ${n.after[k as keyof typeof n.after]} · PoB ${ref[k]}`)
        expect(bad, `${op}${n.name}`).toEqual([])
      }
      expect((await engine.request('summary', {})).stats).toEqual(before)
      const now = {
        ascendancy: r.ascendancy, pointsUsed: r.pointsUsed, beforeDps: r.beforeDps,
        add: add.map((n) => [n.id, n.cost, n.dps, n.after.TotalNumberOfHits]),
        remove: rem.map((n) => [n.id, n.refund, n.dps, n.after.TotalNumberOfHits]),
        swaps: swaps.map((s) => [s.remove, s.add, s.dps])
      }
      const gfile = join(dir, `fase10-${b}.json`)
      if (UPDATE || !existsSync(gfile)) { writeFileSync(gfile, JSON.stringify(now, null, 1) + '\n'); return }
      expect(now, 'nós da ascensão mudaram').toEqual(JSON.parse(readFileSync(gfile, 'utf8')))
    }, 300000)
  }

  it('sem ascensão: sem dado', async () => {
    await engine.request('load_xml', { xml: readFileSync(join(dir, 'builds', 'corpo-a-corpo.xml'), 'utf8') })
    const r = await engine.request('ascend_gains', {})
    expect(r.ascendancy).toBeFalsy()
  })
})
