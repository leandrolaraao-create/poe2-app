import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { EngineProcess } from '../src/main/engine/EngineProcess'
import { hasTestEngine, testEnginePaths } from './enginePaths'

// 0.1.76: arquivo .build do planejador (teste do guia Plant Oracle do Mobalytics, 17/12/2026)
describe.skipIf(!hasTestEngine())('from_planner (arquivo .build)', () => {
  const e = new EngineProcess(testEnginePaths(), 120000)
  beforeAll(async () => { await e.start() }, 120000)
  afterAll(() => e.stop())
  const d = JSON.parse(readFileSync(resolve(__dirname, 'fixtures/planner-teste.build'), 'utf8'))

  it('monta únicos pelo nome, frascos no encaixe que o PoB aceita, avisa nós soltos e pontos; principal = maior DPS', async () => {
    const r = await e.request('from_planner', { ...d, level: 15 })
    const faltam = r.faltam as string[]
    const avisos = (r.avisos ?? []) as string[]
    // nó solto (intelligence40) vira aviso, e o repetido não conta duas vezes
    expect(faltam.some((f) => f.startsWith('1 nó(s) da árvore'))).toBe(true)
    expect(faltam.filter((f) => !f.includes('nó(s) da árvore'))).toEqual([])
    expect(avisos.some((a) => a.includes('Nightscale') && a.includes('Ingenuity'))).toBe(true)
    expect(avisos.some((a) => a.includes('Ela cabe a partir do nível'))).toBe(true)
    expect(r.nivelMinimo).toBeGreaterThan(15)
    expect(avisos.some((a) => a.startsWith('Penalidade de resistência'))).toBe(true)
    await e.request('load_xml', { xml: r.xml, name: 'ref' })
    const eq = (await e.request('equipped', {})) as { slot: string; item?: { name?: string } }[]
    const em = (s: string) => eq.find((x) => x.slot === s)?.item
    expect(em('Gloves')).toBeTruthy()
    expect(em('Belt')).toBeTruthy()
    expect(em('Flask 1')).toBeTruthy()
    expect(em('Flask 2')).toBeTruthy()
    expect(em('Charm 1')).toBeTruthy()
    // principal = a de maior DPS (Thrashing Vines vem depois de Entangle no arquivo)
    const sk = await e.request('skills', {})
    const dps = sk.groups.map((g) => Math.max(...g.actives.map((a) => a.CombinedDPS ?? 0)))
    expect(sk.mainGroup).toBe(dps.indexOf(Math.max(...dps)) + 1)
  }, 120000)
})
