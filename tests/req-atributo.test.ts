// Requisito de atributo na árvore (18/12/2026): no jogo, gema com requisito de Força/Destreza/Inteligência que falta
// cai de nível; o PoB só avisa. Achado na build "Druida do Fuzilamento" até o nível 22: a árvore automática saía com
// Inteligência 21 para gemas que pedem 41. Regra por mecânica (vale para qualquer gema/item): o requisito conta como
// meta (metas.req) na árvore automática, nas trocas e no solver, e os nós de atributo já pegos podem trocar de escolha.
import { hasTestEngine, testEnginePaths } from './enginePaths'
import { readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { EngineProcess } from '../src/main/engine/EngineProcess'
import { HighsWorker } from '../src/main/build/HighsWorker'
import { runTreeAuto, trocarAtributos } from '../src/shared/treeAuto'
import { runTreeSolver, type SolverReq } from '../src/shared/treeSolver'

describe.skipIf(!hasTestEngine())('requisito de atributo na árvore', () => {
  const a = new EngineProcess(testEnginePaths(), 900000)
  const highs = new HighsWorker()
  const xml = readFileSync(join(resolve(__dirname, 'fixtures'), 'req-atributo', 'druida-fuzilamento-22.xml'), 'utf8')
  const tracks = [{ group: 1, active: 1 }]
  const pesos = { dano: 0.5, defesa: 0.5 }
  const req = ((c: string, p: unknown) => a.request(c as never, p as never)) as never
  beforeAll(async () => { await a.start() }, 120000)
  afterAll(async () => { highs.stop(); await a.stop() })
  const attrs = async () => { const s = (await a.request('summary', {})).stats as Record<string, number>; return { Str: s.Str!, Int: s.Int!, ReqStr: s.ReqStr!, ReqInt: s.ReqInt! } }
  const nosAttr = async () => ((await a.request('tree_state', {})) as unknown as { nodes: { id: number; alloc?: boolean; attribute?: boolean }[] }).nodes.filter((n) => n.alloc && n.attribute).map((n) => n.id)

  it('nós de atributo pegos na escolha errada: troca a escolha até fechar a Inteligência (sem gastar ponto)', async () => {
    await a.request('load_xml', { xml })
    const ids = await nosAttr()
    expect(ids.length).toBeGreaterThanOrEqual(4)
    for (const id of ids) await a.request('tree_attr', { id, attr: 1 })
    const antes = await attrs()
    expect(antes.Int).toBeLessThan(antes.ReqInt)
    const used = (await a.request('tree_state', {}) as unknown as { points: { used: number } }).points.used
    const r = await trocarAtributos(req, { tracks, pesos, metas: { req: true } })
    expect(r.passos.length).toBeGreaterThan(0)
    expect(r.passos.every((x) => x.tipo === 'atributo' && x.cost === 0 && x.de === 1 && x.attr !== 1)).toBe(true)
    const depois = await attrs()
    expect(depois.Int).toBeGreaterThanOrEqual(depois.ReqInt)
    expect(depois.Str).toBeGreaterThanOrEqual(depois.ReqStr)
    expect((await a.request('tree_state', {}) as unknown as { points: { used: number } }).points.used).toBe(used)
  }, 300000)

  it('árvore automática do zero: sem a meta a Inteligência fica abaixo do pedido; com ela, fecha', async () => {
    const fim: Record<string, { Int: number; ReqInt: number; Str: number; ReqStr: number }> = {}
    for (const comReq of [false, true]) {
      await a.request('load_xml', { xml })
      await a.request('tree_set', { nodes: [] })
      const g = await runTreeAuto(req, { budget: 24, maxSwaps: 0, tracks, pesos, metas: { req: comReq } })
      expect(g.gastos).toBe(24)
      fim[String(comReq)] = await attrs()
    }
    expect(fim.false!.Int).toBeLessThan(fim.false!.ReqInt)
    expect(fim.true!.Int).toBeGreaterThanOrEqual(fim.true!.ReqInt)
    expect(fim.true!.Str).toBeGreaterThanOrEqual(fim.true!.ReqStr)
  }, 600000)

  it('solver (livres): fecha o requisito, trocando a escolha dos nós que ficam se precisar', async () => {
    await a.request('load_xml', { xml })
    for (const id of await nosAttr()) await a.request('tree_attr', { id, attr: 1 })
    const r = await runTreeSolver(req as SolverReq, (lp, t) => highs.solve(lp, t ?? 30), { modo: 'livres', livres: 1, tracks, pesos, metas: { req: true }, rodadas: 1, tempoExato: 5 })
    expect(r.depois.falta).toBe(0)
    expect(r.trocouAttr.length).toBeGreaterThan(0)
    const s = await attrs()
    expect(s.Int).toBeGreaterThanOrEqual(s.ReqInt)
  }, 600000)
})
