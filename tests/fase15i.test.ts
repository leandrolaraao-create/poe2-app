// Peça 4 (15i): Configuração honesta. Desliga as caixas sem fonte na build e liga as que ela sustenta; o número final é
// o do PoB sozinho com essa Configuração. A referência fica com a do autor: o que ela liga e a build não sustenta é
// "o que falta para chegar lá".
import { hasTestEngine, testEnginePaths } from './enginePaths'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { EngineProcess } from '../src/main/engine/EngineProcess'

const dir = resolve(__dirname, 'golden')
const data = readFileSync(resolve(__dirname, '../src/shared/data/condicoes.json'), 'utf8')
const same = (a: number, b: number) => a === b || Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b))
const diffs = (a: Record<string, number>, b: Record<string, number>) =>
  Object.keys(a).filter((k) => k !== 'MinMaximumHitTaken' && k !== 'Foco' && k !== 'Defesa' && !(typeof b[k] === 'number' && same(a[k]!, b[k]!))).map((k) => `${k}: ${a[k]} · ${b[k]}`)
const log = (s: string) => { console.log(s); if (process.env.F15I_LOG) writeFileSync(process.env.F15I_LOG, s + '\n', { flag: 'a' }) }
function pobOficial(xml: string): Record<string, number> {
  const p = testEnginePaths()
  const f = join(mkdtempSync(join(tmpdir(), 'f15i-')), 'b.xml')
  writeFileSync(f, xml)
  const env = { ...process.env, LUA_CPATH: `${p.luaCPath};;` }
  const out = execFileSync(p.luajit, [join(dir, 'pob-oficial.lua'), f], { cwd: p.pobSrc, env, maxBuffer: 64 << 20, stdio: ['ignore', 'pipe', 'ignore'] })
  return JSON.parse(out.toString('utf8').trim().split('\n').pop()!).output
}

describe.skipIf(!hasTestEngine())('fase 15i (motor)', () => {
  const a = new EngineProcess(testEnginePaths(), 300000)
  const b = new EngineProcess(testEnginePaths(), 300000)
  beforeAll(async () => { await Promise.all([a.start(), b.start()]) }, 120000)
  afterAll(async () => { await Promise.all([a.stop(), b.stop()]) })

  for (const nome of ['orbe-trovejante', 'mercenario-96']) {
    it(`${nome}: Configuração honesta = PoB sozinho; nenhuma caixa sem fonte fica ligada`, async () => {
      await a.request('load_xml', { xml: readFileSync(join(dir, 'builds', `${nome}.xml`), 'utf8') })
      const antes = (await a.request('summary', {})).stats as Record<string, number>
      const r = await a.request('conditions_honest', { data, ligar: true })
      const depois = r.summary.stats as Record<string, number>
      log(`15i ${nome}: desligou [${r.desligadas.map((c: { rotulo: string }) => c.rotulo).join(' | ')}] ligou [${r.ligadas.map((c: { rotulo: string }) => c.rotulo).join(' | ')}] DPS ${antes.CombinedDPS} → ${depois.CombinedDPS}`)
      const dd = diffs(depois, pobOficial((await a.request('export_xml', {})).xml))
      expect(dd).toEqual([])
      const rep = await a.request('conditions', { data })
      expect(rep.caixasSemFonte.length ?? 0).toBe(0)
    }, 300000)
  }

  it('referência (orbe, Configuração do autor) contra a build do mercenário: o que falta', async () => {
    await a.request('load_xml', { xml: readFileSync(join(dir, 'builds', 'mercenario-96.xml'), 'utf8') })
    await a.request('conditions_honest', { data, ligar: true })
    await b.request('load_xml', { xml: readFileSync(join(dir, 'builds', 'orbe-trovejante.xml'), 'utf8') })
    const ref = await b.request('conditions_supported', { data })
    const minha = await a.request('conditions_supported', { data })
    const tem = new Set((minha.caixas as { var: string }[]).map((c) => c.var))
    const falta = (ref.caixas as { var: string; rotulo: string; aplicadores: unknown[] }[]).filter((c) => !tem.has(c.var))
    log(`15i falta: ${falta.map((c) => `${c.rotulo} (${c.aplicadores.length} fonte(s) na referência)`).join(' | ')}`)
    // a referência liga caixas que o mercenário não sustenta
    expect(falta.length).toBeGreaterThan(0)
  }, 300000)
})
