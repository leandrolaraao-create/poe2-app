// Fase 12b: árvore passiva na montagem. Pegar/tirar pelo PoB; o ganho mostrado antes = o número depois de pegar;
// a build salva e aberta no PoB sozinho dá os mesmos números.
import { hasTestEngine, testEnginePaths } from './enginePaths'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { EngineProcess } from '../src/main/engine/EngineProcess'
import type { TreeGain, TreeState } from '../src/shared/montar'
import { nodeLabel, passaLimite, searchNodes, treeRows } from '../src/shared/treeRank'

const dir = resolve(__dirname, 'golden')
const same = (a: number, b: number) => a === b || Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b))
const arr = <T>(v: T[] | Record<string, never> | undefined): T[] => (Array.isArray(v) ? v : [])
const diffs = (a: Record<string, number>, b: Record<string, number>) =>
  Object.keys(a).filter((k) => k !== 'MinMaximumHitTaken' && k !== 'Foco' && k !== 'Defesa' && !(typeof b[k] === 'number' && same(a[k]!, b[k]!))).map((k) => `${k}: ${a[k]} · ${b[k]}`)

function pobOficial(xml: string): Record<string, number> {
  const p = testEnginePaths()
  const f = join(mkdtempSync(join(tmpdir(), 'f12b-')), 'b.xml')
  writeFileSync(f, xml)
  const env = { ...process.env, LUA_CPATH: `${p.luaCPath};;` }
  const out = execFileSync(p.luajit, [join(dir, 'pob-oficial.lua'), f], { cwd: p.pobSrc, env, maxBuffer: 64 << 20, stdio: ['ignore', 'pipe', 'ignore'] })
  return JSON.parse(out.toString('utf8').trim().split('\n').pop()!).output
}

describe('fase 12b (tela)', () => {
  const st: TreeState = {
    points: { used: 10, usedMax: 11, weaponSet1: 0, weaponSet2: 0, weaponSetMax: 24, ascUsed: 8, ascMax: 8, levelMax: 11, act: 7, maxActs: 7, questPoints: 24 },
    attributes: [{ name: 'Strength', stats: ['+5 à Força'] }, { name: 'Dexterity', stats: ['+5 à Destreza'] }, { name: 'Intelligence', stats: ['+5 à Inteligência'] }],
    nodes: [
      { id: 1, name: 'Mana Regeneration', type: 'Normal', stats: ['10% increased Mana Regeneration Rate'], statsPt: ['Velocidade de regeneração de mana aumentada em 10%'], alloc: false, dist: 2 },
      { id: 2, name: 'Arcane Focus', type: 'Notable', stats: ['+20 to maximum Mana'], statsPt: ['+20 de mana máxima'], namePt: 'Foco Arcano', alloc: false, dist: 1 },
      { id: 3, name: 'Strength', type: 'Normal', stats: ['+5 to Strength'], alloc: true, attribute: true, attr: 1 },
      { id: 4, name: 'Asc', type: 'Notable', stats: ['x'], alloc: false, dist: 1, ascendancy: true }
    ]
  }
  it('busca sem acento em pt e en, mais perto primeiro; nome pt, efeito no nó pequeno, (en) sem fonte', () => {
    expect(searchNodes(st, 'MANA').map((n) => n.id)).toEqual([2, 1])
    expect(searchNodes(st, 'regeneracao').map((n) => n.id)).toEqual([1])
    expect(searchNodes(st, 'forca', 'pegos').map((n) => n.id)).toEqual([3])
    expect(searchNodes(st, '  ')).toEqual([])
    expect(nodeLabel(st.nodes[0]!, st)).toBe('Velocidade de regeneração de mana aumentada em 10%')
    expect(nodeLabel(st.nodes[1]!, st)).toBe('Foco Arcano')
    expect(nodeLabel(st.nodes[2]!, st)).toBe('Atributo: +5 à Força')
    expect(nodeLabel(st.nodes[3]!, st)).toBe('Asc (en)')
    expect([passaLimite(st.nodes[0]!, st), passaLimite(st.nodes[1]!, st), passaLimite(st.nodes[3]!, st)]).toEqual([true, false, true])
  })
  it('ganho em % de cada skill, golpes e o resto que muda', () => {
    const rows = treeRows({ before: { TotalNumberOfHits: 10, Life: 100, ManaRegen: 5 }, beforeDps: [200, false], nodes: [
      { id: 2, op: 'add', cost: 1, path: [], after: { TotalNumberOfHits: 11, Life: 120, ManaRegen: 5 }, dps: [220, false] },
      { id: 1, op: 'remove', refund: 2, refundAsc: 0, dependents: [9], after: { TotalNumberOfHits: 10, Life: 100, ManaRegen: 4 }, dps: [200, false] }
    ] }, { dano: 0.5, defesa: 0.5 })
    expect(rows[0]!.dps[0]).toBeCloseTo(10); expect(rows[0]!.dps[1]).toBeUndefined(); expect(rows[0]!.golpes).toBeCloseTo(10)
    expect(rows[0]!.nota[0]!.valor).toBeCloseTo(10); expect(rows[0]!.extras).toEqual(['+20 vida'])
    expect([rows[1]!.op, rows[1]!.points, rows[1]!.dependents, rows[1]!.extras]).toEqual(['tirar', 2, [9], ['muda 1 outro(s) número(s) do PoB']])
  })
})

describe.skipIf(!hasTestEngine())('fase 12b (motor)', () => {
  const engine = new EngineProcess(testEnginePaths(), 120000)
  beforeAll(async () => { await engine.start() }, 120000)
  afterAll(async () => { await engine.stop() })

  it('pegar, trocar atributo e tirar nós = ganho mostrado antes = PoB sozinho', async () => {
    const c = await engine.request('classes', {})
    const sorc = arr(c.classes).find((x) => x.name === 'Sorceress')!
    await engine.request('new_build', { classId: sorc.id, ascendClassId: arr(sorc.ascendancies)[0]!.id, level: 60 })
    const cat = await engine.request('gem_catalog', {})
    const spark = arr(cat.actives).find((g) => g.name === 'Spark')!
    await engine.request('gem_group_set', { gems: [{ id: spark.id, level: spark.level ?? 1, quality: 0 }] })
    const tracks = [{ group: 1, active: 1 }]

    let st = await engine.request('tree_state', {})
    expect(st.points.used).toBe(0)
    // PoB 0.28 (árvore 1.0.1): o nó de atributo ganhou 3 escolhas novas (Damage, Defences, Cost Efficiency)
    expect(st.attributes.map((a) => a.name)).toEqual(['Strength', 'Dexterity', 'Intelligence', 'Damage', 'Defences', 'Cost Efficiency'])
    // as 3 novas pedem o nó que libera (Traveller's Wisdom, do Pathfinder): a Sorceress não escolhe
    expect(st.attributes.map((a) => a.liberada)).toEqual([true, true, true, false, false, false])
    // notável mais perto da árvore normal
    const notable = st.nodes.filter((n) => n.type === 'Notable' && !n.ascendancy && n.dist).sort((a, b) => a.dist! - b.dist! || a.id - b.id)[0]!
    let g = await engine.request('tree_gains', { ids: [notable.id], tracks })
    const add = arr(g.nodes)[0] as TreeGain
    expect(add.op).toBe('add')
    let s = await engine.request('tree_alloc', { id: notable.id })
    expect(diffs(add.after, s.stats as Record<string, number>)).toEqual([])
    st = await engine.request('tree_state', {})
    expect(st.points.used).toBe(add.cost)

    // nó de atributo vizinho: três escolhas; pegar Inteligência
    const attrNode = st.nodes.filter((n) => n.attribute && !n.alloc && n.dist === 1).sort((a, b) => a.id - b.id)[0]!
    g = await engine.request('tree_gains', { ids: [attrNode.id], tracks })
    const rows = arr(g.nodes) as TreeGain[]
    expect(rows.map((r) => r.attr)).toEqual([1, 2, 3])
    s = await engine.request('tree_alloc', { id: attrNode.id, attr: 3 })
    expect(diffs(rows[2]!.after, s.stats as Record<string, number>)).toEqual([])
    st = await engine.request('tree_state', {})
    expect(st.nodes.find((n) => n.id === attrNode.id)!.attr).toBe(3)
    s = await engine.request('tree_attr', { id: attrNode.id, attr: 1 })
    expect(diffs(rows[0]!.after, s.stats as Record<string, number>)).toEqual([])

    // um nó da ascensão
    const ascNode = st.nodes.filter((n) => n.ascendancy && !n.alloc && n.dist).sort((a, b) => a.dist! - b.dist! || a.id - b.id)[0]!
    g = await engine.request('tree_gains', { ids: [ascNode.id], tracks })
    s = await engine.request('tree_alloc', { id: ascNode.id })
    expect(diffs((arr(g.nodes)[0] as TreeGain).after, s.stats as Record<string, number>)).toEqual([])

    // salvar e abrir no PoB sozinho
    expect(diffs(s.stats as Record<string, number>, pobOficial((await engine.request('export_xml', {})).xml))).toEqual([])

    // tirar o notável: o que sai junto e os pontos devolvidos
    g = await engine.request('tree_gains', { ids: [notable.id], tracks })
    const rem = arr(g.nodes)[0] as TreeGain
    expect(rem.op).toBe('remove')
    const usedBefore = (await engine.request('tree_state', {})).points.used
    s = await engine.request('tree_dealloc', { id: notable.id })
    expect(diffs(rem.after, s.stats as Record<string, number>)).toEqual([])
    expect((await engine.request('tree_state', {})).points.used).toBe(usedBefore - rem.refund!)
  }, 300000)
  it('Pathfinder com Traveller\'s Wisdom: as 3 escolhas novas do nó de atributo ficam liberadas e valem = PoB sozinho', async () => {
    const c = await engine.request('classes', {})
    const ranger = arr(c.classes).find((x) => x.name === 'Ranger')!
    const pf = arr(ranger.ascendancies).find((a) => a.name === 'Pathfinder')
    if (!pf) return
    await engine.request('new_build', { classId: ranger.id, ascendClassId: pf.id, level: 60 })
    await engine.request('tree_alloc', { id: 46454 })
    let st = await engine.request('tree_state', {})
    expect(st.attributes.map((a) => a.liberada)).toEqual([true, true, true, true, true, true])
    const attr = st.nodes.filter((n) => n.attribute && !n.alloc && !n.ascendancy && n.dist).sort((a, b) => a.dist! - b.dist! || a.id - b.id)[0]!
    await engine.request('tree_alloc', { id: attr.id, attr: 4 })
    st = await engine.request('tree_state', {})
    expect(st.nodes.find((n) => n.id === attr.id)!.attr).toBe(4)
    const s = await engine.request('summary', {})
    const o = pobOficial((await engine.request('export_xml', {})).xml)
    expect(same(s.stats.Life!, o.Life!)).toBe(true)
  }, 120000)
})

describe('fase 15 (ordem da árvore automática)', async () => {
  const { runTreeAuto } = await import('../src/shared/treeAuto')
  it('ascensão, depois árvore, depois trocas; para quando o motor diz que acabou', async () => {
    const calls: string[] = []
    let n = 0
    const req = (async (cmd: string, p: { asc?: boolean; budget?: number; free?: number }) => {
      calls.push(`${cmd}${p.asc ? ':asc' : ''}:${p.budget ?? p.free}`)
      if (cmd === 'tree_swap_step') return n++ < 1 ? { done: false, remove: 5, removed: [6], refund: 3, add: 7, cost: 2, path: [], nota: 1, after: {}, dps: [] } : { done: true, reason: 'nenhuma troca melhora' }
      if (!p.asc && p.budget === 1) return { done: false, id: 8, cost: 1, path: [], after: {}, dps: [] }
      if (p.asc) return p.budget === 2 ? { done: false, id: 1, cost: 2, path: [], after: {}, dps: [] } : { done: false, id: 2, cost: 2, path: [], after: {}, dps: [] }
      return p.budget! >= 3 ? { done: false, id: 3, cost: 3, path: [], after: {}, dps: [] } : { done: true, reason: 'nenhum nó melhora a nota' }
    }) as never
    const r = await runTreeAuto(req, { budget: 5, ascBudget: 4, maxSwaps: 3, tracks: [], pesos: { dano: 0.5, defesa: 0.5 }, metas: {} })
    expect(calls).toEqual(['tree_auto_step:asc:4', 'tree_auto_step:asc:2', 'tree_auto_step:5', 'tree_auto_step:2', 'tree_swap_step:2', 'tree_swap_step:2', 'tree_auto_step:1'])
    expect(r.passos.map((p) => p.tipo)).toEqual(['ascensao', 'ascensao', 'arvore', 'troca', 'arvore'])
    expect([r.devolvidos, r.devolvidosGastos]).toEqual([1, 1])
    expect([r.gastos, r.ascGastos, r.motivo, r.motivoTrocas]).toEqual([3, 4, 'nenhum nó melhora a nota', 'nenhuma troca melhora'])
  })
})
