// Fase 15f: únicos e joias únicas automáticos. Candidatos = únicos dos dados do PoB que cabem na parte e no nível;
// cada passo é calculado pelo PoB e confirmado equipando de verdade. Aplicar o resultado noutro motor (equip, o mesmo
// caminho do botão "Aplicar") dá os mesmos números, e a build final aberta no PoB sozinho também.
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
  const f = join(mkdtempSync(join(tmpdir(), 'f15f-')), 'b.xml')
  writeFileSync(f, xml)
  const env = { ...process.env, LUA_CPATH: `${p.luaCPath};;` }
  const out = execFileSync(p.luajit, [join(dir, 'pob-oficial.lua'), f], { cwd: p.pobSrc, env, maxBuffer: 64 << 20, stdio: ['ignore', 'pipe', 'ignore'] })
  return JSON.parse(out.toString('utf8').trim().split('\n').pop()!).output
}

describe.skipIf(!hasTestEngine())('fase 15f (motor)', () => {
  const a = new EngineProcess(testEnginePaths(), 300000)
  const b = new EngineProcess(testEnginePaths(), 300000)
  beforeAll(async () => { await Promise.all([a.start(), b.start()]) }, 120000)
  afterAll(async () => { await Promise.all([a.stop(), b.stop()]) })

  for (const nome of ['orbe-trovejante', 'mercenario-96']) {
    it(`${nome}: únicos nas partes e joias; nível e limite respeitados; aplicar noutro motor = mesmos números = PoB sozinho`, async () => {
      const xml = readFileSync(join(dir, 'builds', `${nome}.xml`), 'utf8')
      await a.request('load_xml', { xml })
      await b.request('load_xml', { xml })
      const gg = await a.request('gem_groups', {})
      const tracks = [{ group: gg.mainGroup!, active: 1 }]
      const eq = await a.request('equipped', {})
      const slots = eq.map((e) => e.slot)
      const s0 = await a.request('summary', {})
      const level = s0.level ?? 1
      const spirit0 = (s0.stats as Record<string, number>).SpiritUnreserved ?? 0
      const t0 = Date.now()
      const r = await runAuto((c, p) => a.request(c as 'item_molds', p as Record<string, never>) as never, {
        tracks, pesos: { dano: 0.5, defesa: 0.5 }, metas: { res: ['Fire', 'Cold', 'Lightning'], req: true },
        uniques: { slots, jewels: true, level, range: 0.5 }
      })
      const u = r.unicos!
      const linha = (`15f ${nome}: ${u.candidatos} únicos, ${u.slots.length} partes; ${u.passos.map((p) => `${p.slot}: ${p.antes ?? 'vazio'} → ${p.name} (${p.modo} ${p.nota?.toFixed(1)})`).join(' | ')}; ${u.calculos} cálculos em ${((Date.now() - t0) / 1000).toFixed(1)} s (${u.motivo})`)
      console.log(linha)
      if (process.env.F15F_LOG) writeFileSync(process.env.F15F_LOG, linha + '\n', { flag: 'a' })
      expect(u.candidatos).toBeGreaterThan(200)
      expect(u.passos.length).toBeGreaterThan(0)
      for (const p of u.passos) expect(p.level ?? 0).toBeLessThanOrEqual(level)
      // cada passo melhora: meta primeiro, depois a nota (> 0 contra a build do passo)
      for (const p of u.passos) if (p.modo === 'nota') expect(p.nota!).toBeGreaterThan(0)
      // E2: nenhum passo deixa o spirit negativo (ou mais negativo que a build de partida)
      for (const p of u.passos) expect(p.after.SpiritUnreserved ?? 0).toBeGreaterThanOrEqual(Math.min(0, spirit0))
      // aplicar noutro motor
      let s: { stats: unknown } | undefined
      for (const x of u.postos) s = await b.request('equip', { slot: x.slot, raw: x.raw })
      const fim = u.passos.at(-1)!.after
      expect(diffs(fim, s!.stats as Record<string, number>)).toEqual([])
      expect(diffs(fim, pobOficial((await b.request('export_xml', {})).xml))).toEqual([])
    }, 900000)
  }

  it('mercenario-96: "manter os únicos que já tenho" não troca nenhum único da build (o Mageblood fica)', async () => {
    const xml = readFileSync(join(dir, 'builds', 'mercenario-96.xml'), 'utf8')
    await a.request('load_xml', { xml })
    const gg = await a.request('gem_groups', {})
    const eq0 = await a.request('equipped', {})
    const unicos0 = eq0.filter((e) => e.item?.rarity === 'UNIQUE').map((e) => `${e.slot}|${e.item!.name}`)
    expect(unicos0.some((x) => x.includes('Mageblood'))).toBe(true)
    const r = await runAuto((c, p) => a.request(c as 'item_molds', p as Record<string, never>) as never, {
      tracks: [{ group: gg.mainGroup!, active: 1 }], pesos: { dano: 0.5, defesa: 0.5 }, metas: { res: ['Fire', 'Cold', 'Lightning'], req: true },
      uniques: { slots: eq0.map((e) => e.slot), jewels: true, level: 96, range: 0.5, keep: true }
    })
    const eq1 = await a.request('equipped', {})
    for (const x of unicos0) expect(eq1.some((e) => `${e.slot}|${e.item?.name}` === x)).toBe(true)
    for (const p of r.unicos!.passos) expect(unicos0.some((x) => x.startsWith(p.slot + '|'))).toBe(false)
  }, 900000)
})
