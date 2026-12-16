// Fase 15g: ascensão do zero. Cada ascensão da classe é refeita do zero com os pontos que a pessoa diz ter (gulosa, o
// PoB mede cada passo) e fica a de melhor medida. Aplicar noutro motor (asc_set e os passos, o mesmo caminho do botão
// "Aplicar") dá os mesmos números, e a build final aberta no PoB sozinho também.
import { hasTestEngine, testEnginePaths } from './enginePaths'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { EngineProcess } from '../src/main/engine/EngineProcess'
import { runTreeAuto } from '../src/shared/treeAuto'

const dir = resolve(__dirname, 'golden')
const same = (a: number, b: number) => a === b || Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b))
const diffs = (a: Record<string, number>, b: Record<string, number>) =>
  Object.keys(a).filter((k) => k !== 'MinMaximumHitTaken' && k !== 'Foco' && k !== 'Defesa' && !(typeof b[k] === 'number' && same(a[k]!, b[k]!))).map((k) => `${k}: ${a[k]} · ${b[k]}`)
function pobOficial(xml: string): Record<string, number> {
  const p = testEnginePaths()
  const f = join(mkdtempSync(join(tmpdir(), 'f15g-')), 'b.xml')
  writeFileSync(f, xml)
  const env = { ...process.env, LUA_CPATH: `${p.luaCPath};;` }
  const out = execFileSync(p.luajit, [join(dir, 'pob-oficial.lua'), f], { cwd: p.pobSrc, env, maxBuffer: 64 << 20, stdio: ['ignore', 'pipe', 'ignore'] })
  return JSON.parse(out.toString('utf8').trim().split('\n').pop()!).output
}

describe.skipIf(!hasTestEngine())('fase 15g (motor)', () => {
  const a = new EngineProcess(testEnginePaths(), 300000)
  const b = new EngineProcess(testEnginePaths(), 300000)
  beforeAll(async () => { await Promise.all([a.start(), b.start()]) }, 120000)
  afterAll(async () => { await Promise.all([a.stop(), b.stop()]) })

  for (const nome of ['orbe-trovejante', 'mercenario-96']) {
    it(`${nome}: todas as ascensões da classe do zero; fica a melhor; aplicar noutro motor = mesmos números = PoB sozinho`, async () => {
      const xml = readFileSync(join(dir, 'builds', `${nome}.xml`), 'utf8')
      await a.request('load_xml', { xml })
      await b.request('load_xml', { xml })
      const gg = await a.request('gem_groups', {})
      const tracks = [{ group: gg.mainGroup!, active: 1 }]
      const lista = await a.request('asc_list', {})
      const ids = (lista.ascendancies as { id: number }[]).map((x) => x.id)
      expect(ids.length).toBeGreaterThan(1)
      const t0 = Date.now()
      const r = await runTreeAuto((c, p) => a.request(c as never, p as never) as never, {
        budget: 0, ascBudget: 8, maxSwaps: 0, maxDist: 3, tracks, pesos: { dano: 0.5, defesa: 0.5 }, metas: { res: ['Fire', 'Cold', 'Lightning'] },
        ascEscolha: { ids }
      })
      const e = r.ascEscolha!
      const linha = `15g ${nome}: ${e.tentativas.map((t) => `${t.nome} ${t.nos} nós, fica ${t.mantidos}, árvore perde ${t.perdidos} (${t.motivo}) falta ${t.falta.toFixed(2)} nota ${t.nota?.toFixed(1)}`).join(' | ')} → ${e.nome} em ${((Date.now() - t0) / 1000).toFixed(1)} s`
      console.log(linha)
      if (process.env.F15G_LOG) writeFileSync(process.env.F15G_LOG, linha + '\n', { flag: 'a' })
      expect(e.tentativas.length).toBe(ids.length)
      expect(r.ascGastos).toBeLessThanOrEqual(8)
      // a escolhida é a melhor medida
      const best = e.tentativas.find((t) => t.id === e.escolhida)!
      for (const t of e.tentativas) expect(t.falta > best.falta + 1e-9 || (t.nota ?? -Infinity) <= (best.nota ?? -Infinity) + 1e-9).toBe(true)
      // o motor ficou com a escolhida: igual ao PoB sozinho
      const fim = (await a.request('summary', {})).stats as Record<string, number>
      const dd = diffs(fim, pobOficial((await a.request("export_xml", {})).xml)); if (process.env.F15G_LOG) writeFileSync(process.env.F15G_LOG, dd.slice(0, 8).join("; ") + "\n", { flag: "a" })
      expect(dd).toEqual([])
      // aplicar noutro motor
      let s = await b.request('asc_set', { ascendClassId: e.escolhida })
      for (const p of r.passos) s = await b.request('tree_alloc', { id: p.id, ...(p.attr ? { attr: p.attr } : {}) })
      const d2 = diffs(fim, s.stats as Record<string, number>); if (process.env.F15G_LOG) writeFileSync(process.env.F15G_LOG, 'b: ' + d2.slice(0, 8).join('; ') + '\n', { flag: 'a' })
      expect(d2).toEqual([])
      expect((await b.request('summary', {})).ascendancy).toBe(e.nome)
    }, 900000)
  }
})
