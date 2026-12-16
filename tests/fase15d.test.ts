// Fase 15d: suportes e mods de item automáticos. Cada passo é calculado pelo PoB; aplicar o resultado noutro motor
// (support_set + item_mold_apply, o mesmo caminho do botão "Aplicar") dá os mesmos números, e a build final aberta
// no PoB sozinho também. Os moldes respeitam as regras do jogo que o PoB traz (mod nasce na base, nível até o teto,
// um por grupo, até 3 prefixos e 3 sufixos).
import { hasTestEngine, testEnginePaths } from './enginePaths'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { EngineProcess } from '../src/main/engine/EngineProcess'
import { runAuto } from '../src/shared/itemAuto'

const dir = resolve(__dirname, 'golden')
const same = (a: number, b: number) => a === b || Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b))
const diffs = (a: Record<string, number>, b: Record<string, number>) =>
  Object.keys(a).filter((k) => k !== 'MinMaximumHitTaken' && k !== 'Foco' && k !== 'Defesa' && !(typeof b[k] === 'number' && same(a[k]!, b[k]!))).map((k) => `${k}: ${a[k]} · ${b[k]}`)
function pobOficial(xml: string): Record<string, number> {
  const p = testEnginePaths()
  const f = join(mkdtempSync(join(tmpdir(), 'f15d-')), 'b.xml')
  writeFileSync(f, xml)
  const env = { ...process.env, LUA_CPATH: `${p.luaCPath};;` }
  const out = execFileSync(p.luajit, [join(dir, 'pob-oficial.lua'), f], { cwd: p.pobSrc, env, maxBuffer: 64 << 20, stdio: ['ignore', 'pipe', 'ignore'] })
  return JSON.parse(out.toString('utf8').trim().split('\n').pop()!).output
}

describe.skipIf(!hasTestEngine())('fase 15d (motor)', () => {
  const a = new EngineProcess(testEnginePaths(), 300000)
  const b = new EngineProcess(testEnginePaths(), 300000)
  beforeAll(async () => { await Promise.all([a.start(), b.start()]) }, 120000)
  afterAll(async () => { await Promise.all([a.stop(), b.stop()]) })

  for (const nome of ['orbe-trovejante', 'mercenario-96']) {
    it(`${nome}: suportes + moldes; aplicar noutro motor = mesmos números = PoB sozinho`, async () => {
      const xml = readFileSync(join(dir, 'builds', `${nome}.xml`), 'utf8')
      await a.request('load_xml', { xml })
      await b.request('load_xml', { xml })
      const gg = await a.request('gem_groups', {})
      const X = gg.mainGroup!
      const tracks = [{ group: X, active: 1 }]
      const daItem = !!gg.groups[X - 1]!.source
      const nSup = gg.groups[X - 1]!.gems.filter((g) => g.support).length
      const eq = await a.request('equipped', {})
      const slots = eq.filter((e) => e.item).map((e) => e.slot)
      const level = (await a.request('summary', {})).level ?? 1
      const t0 = Date.now()
      const r = await runAuto((c, p) => a.request(c as 'item_molds', p as Record<string, never>) as never, {
        tracks, pesos: { dano: 0.5, defesa: 0.5 }, metas: { res: ['Fire', 'Cold', 'Lightning'], req: true },
        supports: { slots: Math.max(1, nSup) }, items: { slots, level, range: 0.5 }
      })
      console.log(`15d ${nome}: ${r.suportes?.passos.map((p) => p.name).join(', ')} | ${r.itens?.passos.length} mods, ${r.itens?.molds.length} moldes em ${((Date.now() - t0) / 1000).toFixed(1)} s (${r.suportes?.motivo}; ${r.itens?.motivo})`)
      if (daItem) expect(r.suportes!.motivo).toBe('a habilidade vem de um item')
      else expect(r.suportes!.passos.length).toBeGreaterThan(0)
      expect(r.itens!.passos.length).toBeGreaterThan(3)
      // regras do molde
      for (const m of r.itens!.molds) {
        expect(m.mods.filter((x) => x.list === 'prefixes').length).toBeLessThanOrEqual(3)
        expect(m.mods.filter((x) => x.list === 'suffixes').length).toBeLessThanOrEqual(3)
        for (const x of m.mods) expect(x.level ?? 0).toBeLessThanOrEqual(level)
      }
      // resistências: a meta foi batida (os moldes dão resistência de sobra nessas builds)
      const fim = r.itens!.passos.at(-1)!.after
      for (const e of ['Fire', 'Cold', 'Lightning']) expect(fim[`Missing${e}Resist`] ?? 0).toBe(0)
      // aplicar noutro motor
      if (!daItem) await b.request('support_set', { group: X, supports: r.suportes!.passos.map((p) => ({ id: p.id, level: p.level })) })
      const s = await b.request('item_mold_apply', { molds: r.itens!.molds.map((m) => ({ slot: m.slot, mods: m.mods.map((x) => ({ list: x.list, modId: x.modId, range: x.range })) })) })
      expect(diffs(fim, s.stats as Record<string, number>)).toEqual([])
      expect(diffs(fim, pobOficial((await b.request('export_xml', {})).xml))).toEqual([])
    }, 600000)
  }
})
