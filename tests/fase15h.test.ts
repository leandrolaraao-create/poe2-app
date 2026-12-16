// Fase 15h: skills de apoio (auras, heralds, maldições, marcas, buffs) e os suportes delas, uma coisa por passo, medida
// no PoB. "Do zero" desliga os grupos de apoio da build. Aplicar noutro motor (buff_set, o caminho do botão "Aplicar")
// dá os mesmos números, e a build final aberta no PoB sozinho também. Spirit livre nunca fica negativo.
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
const log = (s: string) => { console.log(s); if (process.env.F15H_LOG) writeFileSync(process.env.F15H_LOG, s + '\n', { flag: 'a' }) }
function pobOficial(xml: string): Record<string, number> {
  const p = testEnginePaths()
  const f = join(mkdtempSync(join(tmpdir(), 'f15h-')), 'b.xml')
  writeFileSync(f, xml)
  const env = { ...process.env, LUA_CPATH: `${p.luaCPath};;` }
  const out = execFileSync(p.luajit, [join(dir, 'pob-oficial.lua'), f], { cwd: p.pobSrc, env, maxBuffer: 64 << 20, stdio: ['ignore', 'pipe', 'ignore'] })
  return JSON.parse(out.toString('utf8').trim().split('\n').pop()!).output
}

describe.skipIf(!hasTestEngine())('fase 15h (motor)', () => {
  const a = new EngineProcess(testEnginePaths(), 300000)
  const b = new EngineProcess(testEnginePaths(), 300000)
  beforeAll(async () => { await Promise.all([a.start(), b.start()]) }, 120000)
  afterAll(async () => { await Promise.all([a.stop(), b.stop()]) })

  for (const [nome, keep] of [['orbe-trovejante', false], ['mercenario-96', false], ['orbe-trovejante', true]] as const) {
    it(`${nome}${keep ? ' (mantendo os que tem)' : ''}: skills de apoio do PoB; spirit não piora abaixo de 0; aplicar noutro motor = mesmos números = PoB sozinho`, async () => {
      const xml = readFileSync(join(dir, 'builds', `${nome}.xml`), 'utf8')
      await a.request('load_xml', { xml })
      await b.request('load_xml', { xml })
      const gg = await a.request('gem_groups', {})
      const tracks = [{ group: gg.mainGroup!, active: 1 }]
      const t0 = Date.now()
      const r = await runAuto((c, p) => a.request(c as never, p as never) as never, {
        tracks, pesos: { dano: 0.5, defesa: 0.5 }, metas: { res: ['Fire', 'Cold', 'Lightning'], req: true }, buffs: { on: true, keep }
      })
      const ap = r.apoio!
      log(`15h ${nome}${keep ? ' keep' : ''}: desligou [${ap.desligados.map((d) => d.name).join(', ')}] mantidos ${ap.mantidos}; passos ${ap.passos.map((p) => `${p.tipo === 'suporte' ? `+${p.name} em ${p.grupo}` : p.name}${p.persistente ? '' : '*'} (${p.modo} ${p.nota?.toFixed(1)})`).join(' → ')}; parou: ${ap.motivo}; spirit livre ${ap.spiritAntes} → ${ap.spiritLivre}; ${ap.calculos} cálculos, ${((Date.now() - t0) / 1000).toFixed(1)} s`)
      expect(ap.spiritLivre ?? 0).toBeGreaterThanOrEqual(Math.min(0, ap.spiritAntes ?? 0))
      for (const g of ap.grupos) expect(g.supports.length).toBeLessThanOrEqual(5)
      const fim = (await a.request('summary', {})).stats as Record<string, number>
      const xmlFim = (await a.request('export_xml', {})).xml
      const dd = diffs(fim, pobOficial(xmlFim)); log('pob: ' + dd.slice(0, 8).join('; '))
      expect(dd).toEqual([])
      // aplicar noutro motor: só os grupos que o app pôs (os mantidos já estão lá)
      const novos = ap.grupos.slice(ap.mantidos)
      const s = await b.request('buff_set', { off: ap.desligados.map((d) => d.group), add: novos.map((g) => ({ id: g.id!, level: g.level, supports: g.supports.map((x) => ({ id: x.id, level: x.level })) })) })
      // com keep, suportes postos em grupos mantidos não passam por buff_set: o teste só compara quando não houve
      if (!ap.passos.some((p) => p.tipo === 'suporte' && ap.grupos.slice(0, ap.mantidos).some((g) => g.name === p.grupo))) {
        const d2 = diffs(fim, (s as { stats: Record<string, number> }).stats); log('b: ' + d2.slice(0, 8).join('; '))
        expect(d2).toEqual([])
      }
    }, 900000)
  }
})
