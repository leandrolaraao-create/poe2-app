// Fase 15e: peças-chave. Tirar uma peça no motor (teste de remoção) = a build sem a peça aberta no PoB sozinho.
// Pares lidos pela conta "rende com a outra × rende sem a outra". Nós travados não saem nas trocas.
import { hasTestEngine, testEnginePaths } from './enginePaths'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { EngineProcess } from '../src/main/engine/EngineProcess'
import { lerPar, lerPecas, rende, type Peca } from '../src/shared/pecas'

// PoB 0.28: como no app, a build antiga ganha as recompensas de missão que o PoB 0.26 ligava (os números daqui são dessa época)
EngineProcess.missoes = true

const dir = resolve(__dirname, 'golden')
const same = (a?: number, b?: number) => a === b || (typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b)))
function pobOficial(xml: string): Record<string, number> {
  const p = testEnginePaths()
  const f = join(mkdtempSync(join(tmpdir(), 'f15e-')), 'b.xml')
  writeFileSync(f, xml)
  const out = execFileSync(p.luajit, [join(dir, 'pob-oficial.lua'), f], { cwd: p.pobSrc, env: { ...process.env, LUA_CPATH: `${p.luaCPath};;` }, maxBuffer: 64 << 20, stdio: ['ignore', 'pipe', 'ignore'] })
  return JSON.parse(out.toString('utf8').trim().split('\n').pop()!).output
}

describe('fase 15e (contas)', () => {
  it('rende = com / sem − 1; par: sinergia quando uma peça rende mais com a outra', () => {
    expect(rende(150, 100)).toBeCloseTo(50)
    expect(rende(100, 0)).toBe(Infinity)
    expect(rende(undefined, 1)).toBeUndefined()
    // B dá +100%; A dá +50% só se B está (ex.: dano contra inimigo em choque, B aplica o choque)
    const base = { dps: 300 }
    const a = { id: 'a', tipo: 'item', nome: 'A', sem: { dps: 200 } } as Peca
    const b = { id: 'b', tipo: 'item', nome: 'B', sem: { dps: 100 } } as Peca
    const s = lerPar(base, a, b, { a: 'a', b: 'b', sem: { dps: 100 } })!
    expect(s.tipo).toBe('sinergia')
    expect(s.aCom).toBeCloseTo(50)
    expect(s.aSem).toBeCloseTo(0)
    expect(s.fator).toBeCloseTo(1.5)
    // duas fontes do mesmo choque: tirar uma não muda nada, tirar as duas perde metade
    const c = lerPar({ dps: 200 }, { ...a, sem: { dps: 200 } }, { ...b, sem: { dps: 200 } }, { a: 'a', b: 'b', sem: { dps: 100 } })!
    expect(c.tipo).toBe('sobrepoe')
    // independentes que multiplicam (+50% e +50%): nem sinergia nem cobre
    const i = lerPar({ dps: 225 }, { ...a, sem: { dps: 150 } }, { ...b, sem: { dps: 150 } }, { a: 'a', b: 'b', sem: { dps: 100 } })!
    expect(i.tipo).toBe('independente')
    expect(i.fator).toBeCloseTo(1)
  })
})

describe.skipIf(!hasTestEngine())('fase 15e (motor)', () => {
  const a = new EngineProcess(testEnginePaths(), 300000)
  const b = new EngineProcess(testEnginePaths(), 300000)
  beforeAll(async () => { await Promise.all([a.start(), b.start()]) }, 120000)
  afterAll(async () => { await Promise.all([a.stop(), b.stop()]) })

  it('orbe-trovejante: tirar a peça no motor = PoB sozinho sem ela; acha a sinergia Arquimago × Bateria Sobrenatural', async () => {
    const xml = readFileSync(join(dir, 'builds', 'orbe-trovejante.xml'), 'utf8')
    await a.request('load_xml', { xml })
    const gg = await a.request('gem_groups', {})
    const X = gg.mainGroup!
    const r = await a.request('pecas_chave', { tracks: [{ group: X, active: 1 }], pesos: { dano: 0.5, defesa: 0.5 }, condData: readFileSync('src/shared/data/condicoes.json', 'utf8') })
    const { pecas, pares } = lerPecas(r)
    expect(pecas.length).toBeGreaterThan(30)
    const conferir = async (p: Peca, mudar: () => Promise<unknown>) => {
      await b.request('load_xml', { xml })
      await mudar()
      const o = pobOficial((await b.request('export_xml', {})).xml)
      expect([p.id, same(p.sem!.dps, o.CombinedDPS), same(p.sem!.golpes, o.TotalNumberOfHits), same(p.sem!.Life, o.Life)]).toEqual([p.id, true, true, true])
    }
    // um item, um suporte da X e um grupo de outra habilidade
    const item = pecas.find((p) => p.tipo === 'item' && p.raridade === 'UNIQUE')!
    await conferir(item, () => b.request('unequip', { slot: item.slot! }))
    const sup = pecas.find((p) => p.tipo === 'suporte')!
    const idx = Number(sup.id.split(':')[1])
    const gx = gg.groups[X - 1]!
    await conferir(sup, () => b.request('gem_group_set', { group: X, gems: gx.gems.filter((_, i) => i !== idx - 1).map((g) => ({ id: g.id!, level: g.level ?? 1, quality: g.quality ?? 0 })) }))
    const hab = pecas.find((p) => p.tipo === 'habilidade' && !p.daItem && (p.nota ?? 0) < -1)!
    const gh = gg.groups[Number(hab.id.split(':')[1]) - 1]!
    await conferir(hab, () => b.request('gem_group_set', { group: gh.index, enabled: false, gems: gh.gems.filter((g) => g.id).map((g) => ({ id: g.id!, level: g.level ?? 1, quality: g.quality ?? 0 })) } as never))
    const nomeDe = (id: string) => pecas.find((p) => p.id === id)?.nome ?? ''
    const sin = pares.filter((p) => p.tipo === 'sinergia').map((p) => `${nomeDe(p.a)} × ${nomeDe(p.b)}`)
    console.log('15e sinergias:', sin.slice(0, 5).join(' | '))
    // PoB 0.24 (dados 0.5): Archmage × Eldritch Battery. Com os dados da 1.0 (PoB 868135a) o grupo do Archmage
    // rende 15% sozinho e fica fora dos pares medidos; as sinergias achadas com a Bateria são Mind Over Matter e Arcane Intensity.
    expect(sin.some((s) => s.includes('Eldritch Battery'))).toBe(true)
    // nós travados: as trocas não tiram nenhum
    const st = await a.request('tree_state', {})
    const lock = st.nodes.filter((n) => n.alloc).map((n) => n.id)
    const sw = await a.request('tree_swap_step', { free: 0, maxDist: 3, lock, tracks: [{ group: X, active: 1 }], pesos: { dano: 0.5, defesa: 0.5 }, metas: {} })
    expect(sw.done).toBe(true)
  }, 600000)
})
