// Fase 15 (solver da árvore): o modelo (pontos, ligação, metas, uma escolha por nó de atributo) e o laço com o PoB.
// A árvore que o solver deixa no motor = a mesma árvore aberta no PoB sozinho; aplicar em outra build dá os mesmos números.
import { hasTestEngine, testEnginePaths } from './enginePaths'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { EngineProcess } from '../src/main/engine/EngineProcess'
import { HighsWorker } from '../src/main/build/HighsWorker'
import { runTreeAuto } from '../src/shared/treeAuto'
import { resolver, runTreeSolver, PASSOU, type TreeModel, type SolverReq } from '../src/shared/treeSolver'

const dir = resolve(__dirname, 'golden')
const same = (a?: number, b?: number) => a === b || (typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b)))
function pobOficial(xml: string): Record<string, number> {
  const p = testEnginePaths()
  const f = join(mkdtempSync(join(tmpdir(), 'f16-')), 'b.xml')
  writeFileSync(f, xml)
  const out = execFileSync(p.luajit, [join(dir, 'pob-oficial.lua'), f], { cwd: p.pobSrc, env: { ...process.env, LUA_CPATH: `${p.luaCPath};;` }, maxBuffer: 64 << 20, stdio: ['ignore', 'pipe', 'ignore'] })
  return JSON.parse(out.toString('utf8').trim().split('\n').pop()!).output
}

const highs = new HighsWorker()
afterAll(() => highs.stop())
const solve = (lp: string, tempo?: number) => highs.solve(lp, tempo ?? 30)

// árvore de brinquedo: S(início) - A - C - D (D vale muito); S - B (vale pouco); C - E - A (volta); G sozinho longe
function brinquedo(): TreeModel {
  const n = (id: number, linked: number[], nota?: number, extra: object = {}) => ({ id, linked, ...(nota !== undefined ? { com: { nota } } : {}), ...extra })
  return {
    base: { nota: 0, FireResist: 50, MissingFireResist: 25, FireResistTotal: 50 },
    used: 0,
    nodes: [
      n(0, [1, 2], undefined, { start: true, alloc: true }),
      n(1, [0, 3, 5], 0.1),
      n(2, [0], 1),
      n(3, [1, 4, 5], 0.1),
      n(4, [3], 10),
      n(5, [1, 3], 0, { attribute: true, opcoes: [{ nota: 0.5 }, { nota: 2 }, { nota: 0.7 }] }),
      n(6, [7], 100),
      n(7, [6], 100)
    ]
  }
}

describe('fase 15 solver (modelo)', () => {
  it('conta do HiGHS que não termina (o limite de tempo dele não vale): a thread é parada, erro "passou do tempo", a próxima funciona', async () => {
    // thread que recebe a conta e nunca responde (como o HiGHS preso na árvore inteira do Monge nível 80)
    const presa = new HighsWorker(`require('node:worker_threads').parentPort.on('message', () => { for (;;) {} })`)
    const t0 = Date.now()
    await expect(presa.solve('Maximize\n obj: x\nSubject To\n c: x <= 1\nEnd', 1, 1)).rejects.toThrow(PASSOU)
    expect(Date.now() - t0).toBeLessThan(5000)
    // parar (botão cancelar) também termina a conta pendente na hora
    const p2 = presa.solve('Maximize\n obj: x\nSubject To\n c: x <= 1\nEnd', 60, 0)
    setTimeout(() => presa.stop(), 200)
    await expect(p2).rejects.toThrow(/parado/)
    // a thread de verdade segue funcionando depois de uma parada
    highs.stop()
    expect((await solve('Maximize\n obj: x\nSubject To\n c: x <= 1\nEnd')).status).toBe('Optimal')
  }, 30000)

  it('3 pontos: pega o caminho até o nó que vale muito; nó solto nunca entra', async () => {
    const r = await resolver(brinquedo(), { modo: 'zero', budget: 3, metas: {} }, solve)
    expect(r.escolha.map((e) => e.id).sort()).toEqual([1, 3, 4])
    expect(r.valor).toBeCloseTo(10.2)
  })
  it('4 pontos: nó de atributo entra com uma escolha só (a melhor)', async () => {
    const r = await resolver(brinquedo(), { modo: 'zero', budget: 4, metas: {} }, solve)
    expect(r.escolha.map((e) => e.id).sort()).toEqual([1, 3, 4, 5])
    expect(r.escolha.find((e) => e.id === 5)!.attr).toBe(2)
  })
  it('meta de resistência: o nó que dá resistência ganha do que dá nota', async () => {
    const m = brinquedo()
    // B dá +25% de fogo (bate o limite); D dá nota
    m.nodes[2]!.com = { nota: 1, FireResist: 75, MissingFireResist: 0, FireResistTotal: 75 }
    const sem = await resolver(m, { modo: 'zero', budget: 3, metas: {} }, solve)
    expect(sem.escolha.map((e) => e.id)).not.toContain(2)
    const com = await resolver(m, { modo: 'zero', budget: 3, metas: { res: ['Fire'] } }, solve)
    expect(com.escolha.map((e) => e.id)).toContain(2)
  })
  it('nó que o PoB deixa pegar sem ligação: entra só com a fonte, e não serve de caminho', async () => {
    const m = brinquedo()
    m.nodes[6]!.salto = [1]
    const r = await resolver(m, { modo: 'zero', budget: 2, metas: {} }, solve)
    expect(r.escolha.map((e) => e.id).sort()).toEqual([1, 6])
    const r3 = await resolver(m, { modo: 'zero', budget: 3, metas: {} }, solve)
    expect(r3.escolha.map((e) => e.id)).not.toContain(7)
  })
  it('conjunto de arma: fica e continua ligado; nó normal não passa por ele', async () => {
    const n = (id: number, linked: number[], extra: object = {}) => ({ id, linked, ...extra })
    const m: TreeModel = { base: { nota: 0 }, used: 0, nodes: [
      n(0, [1, 4], { start: true, alloc: true }), n(1, [0, 2], { com: { nota: 0.1 } }), n(2, [1, 3], { alloc: true, ws: 1 }),
      n(3, [2], { com: { nota: 50 } }), n(4, [0], { com: { nota: 1 } })
    ] }
    const r = await resolver(m, { modo: 'zero', budget: 1, metas: {} }, solve)
    expect(r.escolha.map((e) => e.id).sort()).toEqual([1, 2])
  })
  it('modo livres: a árvore de hoje fica e os pontos são só os livres', async () => {
    const m = brinquedo()
    m.nodes[1]!.alloc = true
    const r = await resolver(m, { modo: 'livres', budget: 2, metas: {} }, solve)
    expect(r.escolha.map((e) => e.id).sort()).toEqual([3, 4])
  })
})

describe.skipIf(!hasTestEngine())('fase 15 solver (motor)', () => {
  const a = new EngineProcess(testEnginePaths(), 600000)
  const b = new EngineProcess(testEnginePaths(), 600000)
  beforeAll(async () => { await Promise.all([a.start(), b.start()]) }, 120000)
  afterAll(async () => { await Promise.all([a.stop(), b.stop()]) })
  const req = ((c: string, p: unknown) => (a.request as (c: string, p: unknown) => Promise<never>)(c, p)) as SolverReq

  it('tree_set: árvore solta dá erro e a build não muda', async () => {
    const xml = readFileSync(join(dir, 'builds', 'orbe-trovejante.xml'), 'utf8')
    await b.request('load_xml', { xml })
    const antes = (await b.request('export_xml', {})).xml
    const st = await b.request('tree_state', {})
    const longe = st.nodes.find((n) => !n.alloc && !n.ascendancy && (n.dist ?? 0) > 5)!
    const pegos = st.nodes.filter((n) => n.alloc && !n.ascendancy && n.type !== 'ClassStart').map((n) => ({ id: n.id, ...(n.attr ? { attr: n.attr } : {}) }))
    await expect(b.request('tree_set', { nodes: [...pegos, { id: longe.id }] })).rejects.toThrow(/sem ligação/)
    expect(pobOficial((await b.request('export_xml', {})).xml).CombinedDPS).toBe(pobOficial(antes).CombinedDPS)
  }, 300000)

  it('trocas da árvore automática não tiram nó de conjunto de arma (gastaria ponto da árvore normal)', async () => {
    await a.request('load_xml', { xml: readFileSync(join(dir, 'builds', 'orbe-trovejante.xml'), 'utf8') })
    const gg = await a.request('gem_groups', {})
    const p0 = (await a.request('tree_state', {})).points
    expect(p0.weaponSet1).toBeGreaterThan(0)
    const g = await runTreeAuto((c, p) => a.request(c as never, p as never) as never, { budget: 0, maxDist: 3, tracks: [{ group: gg.mainGroup!, active: 1 }], pesos: { dano: 0.5, defesa: 0.5 }, metas: { res: ['Fire', 'Cold', 'Lightning'] }, ascBudget: 0, maxSwaps: 4 })
    expect(g.passos.length).toBeGreaterThan(0)
    const p1 = (await a.request('tree_state', {})).points
    expect([p1.used, p1.weaponSet1, p1.weaponSet2]).toEqual([p0.used, p0.weaponSet1, p0.weaponSet2])
  }, 600000)

  for (const [build, modo, livres] of [['orbe-trovejante', 'livres', 10], ['orbe-trovejante', 'zero', 0], ['mercenario-96', 'zero', 0]] as const) {
    it(`${build} (${modo}): a árvore do solver no motor = PoB sozinho; nunca pior que a de partida`, async () => {
      const xml = readFileSync(join(dir, 'builds', build + '.xml'), 'utf8')
      await a.request('load_xml', { xml })
      const gg = await a.request('gem_groups', {})
      const tracks = [{ group: gg.mainGroup!, active: 1 }]
      const t0 = Date.now()
      const r = await runTreeSolver(req, solve, { modo, livres, tracks, pesos: { dano: 0.5, defesa: 0.5 }, metas: { res: ['Fire', 'Cold', 'Lightning'], req: true }, rodadas: modo === 'zero' ? undefined : 2, tempoExato: 5 })
      const linha = `solver ${build} ${modo}: ${r.rodadas.map((x) => `${x.global ? "G" : x.maxSaem ?? ""}${x.metodo} est ${x.estimada.toFixed(1)} real ${x.real?.toFixed(2) ?? x.erro} (${x.segundos.toFixed(0)} s)`).join(' | ')}; nota ${r.depois.nota?.toFixed(2)}, +${r.entrou.length} −${r.saiu.length}, ${(Date.now() - t0) / 1000} s`
      console.log(linha)
      if (process.env.F16_LOG) writeFileSync(process.env.F16_LOG, linha + '\n', { flag: 'a' })
      expect(r.depois.used).toBeLessThanOrEqual(r.antes.used + livres)
      expect(r.depois.falta).toBeLessThanOrEqual(r.antes.falta + 1e-9)
      if (r.depois.falta === r.antes.falta) expect(r.depois.nota ?? 0).toBeGreaterThanOrEqual(-1e-9)
      // o motor ficou com a árvore final: igual ao PoB sozinho
      const xmlFim = (await a.request('export_xml', {})).xml
      const o = pobOficial(xmlFim)
      // tree_measure mede com a X como principal; a build exportada tem a X como principal (mainGroup)
      expect([same(r.depois.CombinedDPS, o.CombinedDPS), same(r.depois.TotalNumberOfHits, o.TotalNumberOfHits), same(r.depois.Life, o.Life)]).toEqual([true, true, true])
      // aplicar a mesma árvore noutra cópia da build de partida (como o botão "Aplicar") dá a mesma build
      await b.request('load_xml', { xml })
      await b.request('tree_set', { nodes: r.arvore })
      const o2 = pobOficial((await b.request('export_xml', {})).xml)
      expect([same(o2.CombinedDPS, o.CombinedDPS), same(o2.TotalNumberOfHits, o.TotalNumberOfHits), same(o2.Life, o.Life)]).toEqual([true, true, true])
    }, 900000)
  }

  it('o solver passa do tempo na rodada global: segue com as outras, avisa e nunca fica pior que a árvore de partida', async () => {
    const xml = readFileSync(join(dir, 'builds', 'orbe-trovejante.xml'), 'utf8')
    await a.request('load_xml', { xml })
    const gg = await a.request('gem_groups', {})
    // 1ª chamada (a rodada global, a maior) cai numa thread presa; as outras no HiGHS de verdade
    const presa = new HighsWorker(`require('node:worker_threads').parentPort.on('message', () => { for (;;) {} })`)
    let n = 0
    const s2 = (lp: string, tempo?: number) => (++n === 1 ? presa.solve(lp, 1, 1) : solve(lp, tempo))
    const t0 = Date.now()
    const r = await runTreeSolver(req, s2, { modo: 'zero', livres: 0, tracks: [{ group: gg.mainGroup!, active: 1 }], pesos: { dano: 0.5, defesa: 0.5 }, metas: { res: ['Fire', 'Cold', 'Lightning'], req: true }, rodadas: 2, tempoExato: 5 })
    presa.stop()
    expect(r.passouTempo).toBe(1)
    expect(r.rodadas[0]!.global).toBe(true)
    expect(r.rodadas[0]!.erro).toMatch(PASSOU)
    expect(r.rodadas.length).toBeGreaterThan(1)
    expect(r.depois.used).toBeLessThanOrEqual(r.antes.used)
    expect(r.depois.falta).toBeLessThanOrEqual(r.antes.falta + 1e-9)
    if (r.depois.falta === r.antes.falta) expect(r.depois.nota ?? 0).toBeGreaterThanOrEqual(-1e-9)
    const o = pobOficial((await a.request('export_xml', {})).xml)
    expect([same(r.depois.CombinedDPS, o.CombinedDPS), same(r.depois.Life, o.Life)]).toEqual([true, true])
    console.log(`solver com a global presa: ${r.rodadas.map((x) => `${x.global ? 'G' : x.maxSaem}: ${x.real?.toFixed(2) ?? x.erro}`).join(' | ')}; ${(Date.now() - t0) / 1000} s`)
  }, 900000)
})

// Foco da nota (pedido do Leandro 10/12): a parte "dano" da nota usa a saída escolhida do PoB.
describe.skipIf(!hasTestEngine())('foco da nota (motor)', () => {
  const a = new EngineProcess(testEnginePaths(), 600000)
  beforeAll(async () => { await a.start() }, 120000)
  afterAll(async () => { await a.stop() })

  it('foco desconhecido dá erro; foco em queimadura: a nota do nó = variação da queimadura no PoB sozinho', async () => {
    const xml = readFileSync(join(dir, 'builds', 'orbe-trovejante.xml'), 'utf8')
    await a.request('load_xml', { xml })
    await expect(a.request('set_focus', { key: 'Scorch' })).rejects.toThrow(/foco desconhecido/)
    await a.request('set_focus', { key: 'Ignite' })
    const gg = await a.request('gem_groups', {})
    const tracks = [{ group: gg.mainGroup!, active: 1 }]
    const o0 = pobOficial((await a.request('export_xml', {})).xml)
    expect(o0.IgniteDPS).toBeGreaterThan(0)
    // peso só do dano: nota = variação % da queimadura. 38300 = "30% increased Flammability Magnitude"
    const model = await a.request('tree_model', { tracks, pesos: { dano: 1, defesa: 0 }, maxDist: 2, fixosPegos: true })
    const e = model.nodes.find((x) => x.id === 38300)!
    await a.request('tree_alloc', { id: 38300 })
    const o1 = pobOficial((await a.request('export_xml', {})).xml)
    expect(o1.IgniteDPS!).toBeGreaterThan(o0.IgniteDPS!)
    expect(e.com!.nota!).toBeCloseTo((o1.IgniteDPS! - o0.IgniteDPS!) / o0.IgniteDPS! * 100, 6)
    // a medida do solver guarda o foco
    const m = await a.request('tree_measure', { tracks, pesos: { dano: 1, defesa: 0 }, metas: {} })
    expect(m.Foco).toBe(o1.IgniteDPS)
    // menor é melhor (tempo até a maldição pegar): sem maldição como X = sem dado, a nota fica só com a defesa
    await a.request('set_focus', { key: 'CurseDelay' })
    const m2 = await a.request('tree_measure', { tracks, pesos: { dano: 1, defesa: 0 }, metas: {} })
    expect(m2.Foco).toBeUndefined()
    await a.request('set_focus', { key: 'CombinedDPS' })
  }, 300000)
})
