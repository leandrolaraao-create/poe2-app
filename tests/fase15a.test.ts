// Fase 15a: árvore automática. Cada passo é calculado pelo PoB; repetir os passos (tree_alloc) noutro motor dá os
// mesmos números, e a build final aberta no PoB sozinho também.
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
  const f = join(mkdtempSync(join(tmpdir(), 'f15-')), 'b.xml')
  writeFileSync(f, xml)
  const env = { ...process.env, LUA_CPATH: `${p.luaCPath};;` }
  const out = execFileSync(p.luajit, [join(dir, 'pob-oficial.lua'), f], { cwd: p.pobSrc, env, maxBuffer: 64 << 20, stdio: ['ignore', 'pipe', 'ignore'] })
  return JSON.parse(out.toString('utf8').trim().split('\n').pop()!).output
}

describe.skipIf(!hasTestEngine())('fase 15a (motor)', () => {
  const a = new EngineProcess(testEnginePaths(), 300000)
  const b = new EngineProcess(testEnginePaths(), 300000)
  beforeAll(async () => { await Promise.all([a.start(), b.start()]) }, 120000)
  afterAll(async () => { await Promise.all([a.stop(), b.stop()]) })

  it('passos com meta de resistência e depois nota; repetir os passos = mesmos números = PoB sozinho', async () => {
    const xml = readFileSync(join(dir, 'builds', 'orbe-trovejante.xml'), 'utf8')
    await a.request('load_xml', { xml })
    await b.request('load_xml', { xml })
    // tira um notável que devolve vários pontos, para ter o que gastar
    const st = await a.request('tree_state', {})
    expect(st.points.levelMax).toBeGreaterThan(0)
    const ids = st.nodes.filter((n) => n.alloc && n.type !== 'Notable' && !n.ascendancy).map((n) => n.id).slice(0, 60)
    const g = await a.request('tree_gains', { ids })
    const rem = (Array.isArray(g.nodes) ? g.nodes : []).filter((n) => (n.refund ?? 0) >= 2 && (n.refund ?? 0) <= 12).sort((x, y) => (y.refund ?? 0) - (x.refund ?? 0) || x.id - y.id)[0]!
    const notable = { id: rem.id }
    await a.request('tree_dealloc', { id: notable.id })
    await b.request('tree_dealloc', { id: notable.id })
    let budget = st.points.used - (await a.request('tree_state', {})).points.used
    expect(budget).toBeGreaterThan(0)
    const steps: { id: number; attr?: number; after: Record<string, number> }[] = []
    const t0 = Date.now()
    while (budget > 0) {
      const s = await a.request('tree_auto_step', { budget, maxDist: 3, tracks: [{ group: 1, active: 1 }], pesos: { dano: 0.5, defesa: 0.5 }, metas: { res: ['Fire', 'Cold', 'Lightning'], mana: 1 } })
      if (s.done) break
      steps.push({ id: s.id!, attr: s.attr, after: s.after! })
      budget -= s.cost!
    }
    console.log(`15a: ${steps.length} passo(s) em ${((Date.now() - t0) / 1000).toFixed(1)} s`)
    expect(steps.length).toBeGreaterThan(1)
    let last: Record<string, number> = {}
    for (const s of steps) {
      last = (await b.request('tree_alloc', { id: s.id, ...(s.attr ? { attr: s.attr } : {}) })).stats as Record<string, number>
      expect(diffs(s.after, last)).toEqual([])
    }
    expect(diffs(last, pobOficial((await b.request('export_xml', {})).xml))).toEqual([])

    // 15b: trocas de nós fracos; repetir (tirar + pegar) noutro motor = mesmos números = PoB sozinho
    const t1 = Date.now()
    let trocas = 0
    for (let i = 0; i < 3; i++) {
      const sw = await a.request('tree_swap_step', { free: 0, maxDist: 3, tracks: [{ group: 1, active: 1 }], pesos: { dano: 0.5, defesa: 0.5 }, metas: { res: ['Fire', 'Cold', 'Lightning'] } })
      if (sw.done) { console.log('15b parou:', sw.reason); break }
      trocas++
      expect(sw.nota!).toBeGreaterThan(0.05)
      expect(sw.cost!).toBeGreaterThan(0)
      expect(sw.cost!).toBeLessThanOrEqual(sw.refund!)
      await b.request('tree_dealloc', { id: sw.remove! })
      last = (await b.request('tree_alloc', { id: sw.add!, ...(sw.attr ? { attr: sw.attr } : {}) })).stats as Record<string, number>
      expect(diffs(sw.after!, last)).toEqual([])
    }
    console.log(`15b: ${trocas} troca(s) em ${((Date.now() - t1) / 1000).toFixed(1)} s`)
    expect(trocas).toBeGreaterThan(0)
    expect(diffs(last, pobOficial((await b.request('export_xml', {})).xml))).toEqual([])
  }, 600000)

  it('build do zero: metas de resistência e vida primeiro; repetir os passos = PoB sozinho', async () => {
    const c = await a.request('classes', {})
    const sorc = (Array.isArray(c.classes) ? c.classes : []).find((x) => x.name === 'Sorceress')!
    const cat = await a.request('gem_catalog', {})
    const spark = (Array.isArray(cat.actives) ? cat.actives : []).find((g) => g.name === 'Spark')!
    for (const e of [a, b]) {
      await e.request('new_build', { classId: sorc.id, ascendClassId: (Array.isArray(sorc.ascendancies) ? sorc.ascendancies : [])[0]!.id, level: 30 })
      await e.request('gem_group_set', { gems: [{ id: spark.id, level: spark.level ?? 1, quality: 0 }] })
    }
    const st = await a.request('tree_state', {})
    let budget = st.points.levelMax - st.points.used
    expect(budget).toBeGreaterThan(10)
    const steps: { id: number; attr?: number; modo?: string; after: Record<string, number> }[] = []
    // 15b: 4 pontos de ascensão primeiro
    let asc = 4
    while (asc > 0) {
      const s = await a.request('tree_auto_step', { asc: true, budget: asc, maxDist: 3, tracks: [{ group: 1, active: 1 }], pesos: { dano: 0.5, defesa: 0.5 }, metas: { res: ['Fire', 'Cold', 'Lightning'], life: 600 } })
      if (s.done) break
      steps.push({ id: s.id!, attr: s.attr, modo: 'asc', after: s.after! })
      asc -= s.cost!
    }
    expect((await a.request('tree_state', {})).points.ascUsed).toBe(4)
    while (budget > 0 && steps.length < 12) {
      const s = await a.request('tree_auto_step', { budget, maxDist: 3, tracks: [{ group: 1, active: 1 }], pesos: { dano: 0.5, defesa: 0.5 }, metas: { res: ['Fire', 'Cold', 'Lightning'], life: 600 } })
      if (s.done) break
      steps.push({ id: s.id!, attr: s.attr, modo: s.modo, after: s.after! })
      budget -= s.cost!
    }
    expect(steps.some((s) => s.modo === 'meta')).toBe(true)
    let last: Record<string, number> = {}
    for (const s of steps) {
      last = (await b.request('tree_alloc', { id: s.id, ...(s.attr ? { attr: s.attr } : {}) })).stats as Record<string, number>
      expect(diffs(s.after, last)).toEqual([])
    }
    expect(diffs(last, pobOficial((await b.request('export_xml', {})).xml))).toEqual([])
  }, 600000)
})
