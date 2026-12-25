// Fase 15c: build de referência com etapas (árvores do PoB). A etapa escolhida no app = a mesma etapa ativa no PoB sozinho.
import { hasTestEngine, testEnginePaths } from './enginePaths'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { EngineProcess } from '../src/main/engine/EngineProcess'

const dir = resolve(__dirname, 'golden')
const same = (a: number, b: number) => a === b || Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b))
const diffs = (a: Record<string, number>, b: Record<string, number>) =>
  Object.keys(a).filter((k) => k !== 'MinMaximumHitTaken' && k !== 'Foco' && k !== 'Defesa' && !(typeof b[k] === 'number' && same(a[k]!, b[k]!))).map((k) => `${k}: ${a[k]} · ${b[k]}`)
function pobOficial(xml: string): Record<string, number> {
  const p = testEnginePaths()
  const f = join(mkdtempSync(join(tmpdir(), 'f15c-')), 'b.xml')
  writeFileSync(f, xml)
  const env = { ...process.env, LUA_CPATH: `${p.luaCPath};;` }
  const out = execFileSync(p.luajit, [join(dir, 'pob-oficial.lua'), f], { cwd: p.pobSrc, env, maxBuffer: 64 << 20, stdio: ['ignore', 'pipe', 'ignore'] })
  return JSON.parse(out.toString('utf8').trim().split('\n').pop()!).output
}

/** junta a árvore de `menor` (a mesma build com nós tirados) como 2ª etapa, título "Lvl 1-60" */
export function comEtapas(xml: string, menor: string): string {
  const m = xml.match(/<Spec [\s\S]*?<\/Spec>/)!
  const spec2 = menor.match(/<Spec [\s\S]*?<\/Spec>/)![0].replace(/<Spec( title="[^"]*")?/, '<Spec title="Lvl 1-60"')
  return xml.replace(m[0], m[0].replace(/<Spec( title="[^"]*")?/, '<Spec title="Lvl 60-96"') + spec2)
}

describe.skipIf(!hasTestEngine())('fase 15c (motor)', () => {
  const e = new EngineProcess(testEnginePaths(), 120000)
  beforeAll(async () => { await e.start() }, 120000)
  afterAll(async () => { await e.stop() })

  it('lista as etapas e a etapa escolhida = PoB sozinho com ela ativa', async () => {
    // 2ª etapa feita pelo próprio PoB: tira os nós que mais devolvem pontos (a árvore continua ligada)
    const orig = readFileSync(join(dir, 'builds', 'orbe-trovejante.xml'), 'utf8')
    await e.request('load_xml', { xml: orig })
    const st = await e.request('tree_state', {})
    const g = await e.request('tree_gains', { ids: st.nodes.filter((n) => n.alloc && !n.ascendancy).map((n) => n.id).slice(0, 60) })
    const big = (Array.isArray(g.nodes) ? g.nodes : []).sort((x, y) => (y.refund ?? 0) - (x.refund ?? 0) || x.id - y.id).slice(0, 3)
    for (const n of big) await e.request('tree_dealloc', { id: n.id }).catch(() => undefined)
    const xml = comEtapas(orig, (await e.request('export_xml', {})).xml)
    await e.request('load_xml', { xml })
    const sets = await e.request('ref_sets', {})
    const specs = Array.isArray(sets.specs) ? sets.specs : []
    expect(specs.map((s) => s.title)).toEqual(['Lvl 60-96', 'Lvl 1-60'])
    expect(specs[1]!.points!).toBeGreaterThan(0)
    expect(specs[1]!.points!).toBeLessThan(specs[0]!.points!)
    expect(sets.active.spec).toBe(1)
    const p = await e.request('ref_profile', { spec: 2 })
    const ref = pobOficial(xml.replace('<Tree activeSpec="1">', '<Tree activeSpec="2">'))
    expect(diffs(p.summary.stats as Record<string, number>, ref)).toEqual([])
    expect(Array.isArray(p.skills.groups) ? p.skills.groups.length : 0).toBeGreaterThan(0)
    expect(typeof p.missingResist.Fire).toBe('number')
    // volta para a 1ª etapa
    const p1 = await e.request('ref_profile', { spec: 1 })
    expect(diffs(p1.summary.stats as Record<string, number>, pobOficial(xml))).toEqual([])
  }, 300000)
})

describe('fase 15c (tela)', async () => {
  const { refRows, metasDaRef } = await import('../src/shared/refProfile')
  const prof = (stats: Record<string, number>, level: number, skills: [string, number][], missing: Record<string, number>) => ({
    summary: { stats, level } as never, missingResist: missing as never,
    skills: { groups: [{ index: 1, label: '', enabled: true, actives: skills.map(([name, CombinedDPS], i) => ({ index: i + 1, name, CombinedDPS })) }] }
  })
  const ref = prof({ Life: 1000, Mana: 500, EnergyShield: 0, FireResist: 75, ColdResist: 50, LightningResist: 75, ChaosResist: 0, TotalNumberOfHits: 4 }, 60, [['Spark', 10000], ['Frost Wall', 50]], { Fire: 0, Cold: 25, Lightning: 0, Chaos: 75 })
  const mine = prof({ Life: 1200, Mana: 400, EnergyShield: 0, FireResist: 75, ColdResist: 75, LightningResist: 40, ChaosResist: 0, TotalNumberOfHits: 3 }, 55, [['Spark', 8000]], { Fire: 0, Cold: 0, Lightning: 35, Chaos: 75 })
  it('lado a lado: alcança ou falta; habilidade pelo nome', () => {
    const rows = refRows(ref, mine)
    const by = Object.fromEntries(rows.map((r) => [r.key, r]))
    expect([by.Life!.ok, by.Mana!.ok, by.ColdResist!.ok, by.LightningResist!.ok, by['dps:Spark']!.ok, by['dps:Frost Wall']!.ok]).toEqual([true, false, true, false, false, undefined])
    expect(by.level!.kind).toBe('info')
  })
  it('metas: vida, mana, resistências no limite da referência e dano só da mesma habilidade', () => {
    expect(metasDaRef(ref, 'Spark', { dps: 100 }).metas).toEqual({ life: 1000, mana: 500, es: undefined, res: ['Fire', 'Lightning'], dps: 10000 })
    const o = metasDaRef(ref, 'Arc')
    expect([o.metas.dps, o.semDano]).toEqual([undefined, 'Arc'])
  })
  it('padrão 100% do dano e 100% do tempo de sobrevivência da referência (antes 80/90); 0 desliga', () => {
    const r2 = prof({ Life: 1000, Mana: 500, EnergyShield: 0, EHPSurvivalTime: 10 }, 60, [['Spark', 10000]], { Fire: 0 })
    expect([metasDaRef(r2, 'Spark').metas.dps, metasDaRef(r2, 'Spark').metas.tempo]).toEqual([10000, 10])
    expect([metasDaRef(r2, 'Spark', { dps: 0, tempo: 0 }).metas.dps, metasDaRef(r2, 'Spark', { dps: 0, tempo: 0 }).metas.tempo]).toEqual([undefined, undefined])
  })
})
