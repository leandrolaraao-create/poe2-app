// E3 (plano de evolução, 13/12/2026): camada de regras do app. Piloto: Spell Totem, "20% more damage per Power Charge
// consumed" (dado da gema e nota oficial 1.0), stat que o PoB 868135a tem nos dados mas não lê.
import { hasTestEngine, testEnginePaths } from './enginePaths'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { EngineProcess } from '../src/main/engine/EngineProcess'

const dir = resolve(__dirname, 'golden')
function pobOficial(xml: string): Record<string, number> {
  const p = testEnginePaths()
  const f = join(mkdtempSync(join(tmpdir(), 'e3-')), 'b.xml')
  writeFileSync(f, xml)
  const out = execFileSync(p.luajit, [join(dir, 'pob-oficial.lua'), f], { cwd: p.pobSrc, env: { ...process.env, LUA_CPATH: `${p.luaCPath};;` }, maxBuffer: 64 << 20, stdio: ['ignore', 'pipe', 'ignore'] })
  return JSON.parse(out.toString('utf8').trim().split('\n').pop()!).output
}

describe.skipIf(!hasTestEngine())('E3: regras do app', () => {
  const a = new EngineProcess(testEnginePaths(), 300000)
  beforeAll(async () => { await a.start() }, 120000)
  afterAll(async () => { await a.stop() })

  it('a regra do Spell Totem está ativa (o PoB não lê o stat) e diz a fonte', async () => {
    const r = await a.request('regras', {})
    const st = (r.regras as { id: string; ativa?: boolean; valor?: number; fonte: string }[]).find((x) => x.id === 'spell-totem-cargas-de-poder')!
    expect(st.ativa).toBe(true)
    expect(st.valor).toBe(20)
    expect(st.fonte).toMatch(/nota oficial 1\.0/)
  })

  it('Gemling com 3 cargas de poder: com Ancestral Bond a regra não entra (= PoB); sem ele, dano × 1,6 sobre o PoB', async () => {
    const xml = readFileSync(join(dir, 'builds', 'gemling-totem.xml'), 'utf8')
    await a.request('load_xml', { xml })
    await a.request('set_main_skill', { group: 1, active: 2 })
    const com = (await a.request('summary', {})).stats.CombinedDPS!
    expect(com).toBeCloseTo(pobOficial((await a.request('export_xml', {})).xml).CombinedDPS!, 6)
    const c = await a.request('exige_cargas', { tracks: [{ group: 1, active: 2 }] })
    await a.request('tree_dealloc', { id: (c.nos as number[])[0]! })
    const sem = (await a.request('summary', {})).stats.CombinedDPS!
    const pob = pobOficial((await a.request('export_xml', {})).xml).CombinedDPS!
    // 60% mais no dano do Arc (o DPS combinado não é linear por pouco: 1,6014)
    expect(sem / pob).toBeCloseTo(1.6, 2)
    // "por que esse número?" mostra a regra com a fonte
    const e = await a.request('explain', { stat: 'CombinedDPS' })
    const f = (e.fontes as { regra?: string; valor: number }[]).find((x) => x.regra)
    expect(f?.regra).toMatch(/Spell Totem.*fonte: dado da gema/)
    expect(f?.valor).toBe(60)
  }, 120000)
})
