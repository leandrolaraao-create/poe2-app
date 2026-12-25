import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { EngineProcess } from '../src/main/engine/EngineProcess'
import { hasTestEngine, testEnginePaths } from './enginePaths'

// PoB 0.28: as recompensas de missão viraram nós da árvore (e as caixas da Configuração sumiram). Build salva antes
// perde vida, resistências e espírito. O app converte: na árvore 1_0 pega os nós de missão que repetem o que o PoB 0.26
// ligava; na árvore antiga (sem esses nós) as mesmas linhas vão para um grupo dos Custom Modifiers da Configuração. Fonte: Data/QuestRewards.lua do PoB 0.26.
const root = resolve(__dirname, '..')
const golden = resolve(__dirname, 'golden')
const pob = testEnginePaths()
const temCaixasDeMissao = (() => { try { return readFileSync(join(pob.pobSrc, 'Modules', 'Data.lua'), 'utf8').includes('Data/QuestRewards') } catch { return true } })()
const same = (a: number, b: number) => a === b || Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b))
function pobOficial(xml: string): Record<string, number> {
  const f = join(mkdtempSync(join(tmpdir(), 'q28-')), 'b.xml')
  writeFileSync(f, xml)
  const out = execFileSync(pob.luajit, [join(golden, 'pob-oficial.lua'), f], { cwd: pob.pobSrc, env: { ...process.env, LUA_CPATH: `${pob.luaCPath};;` }, maxBuffer: 64 << 20, stdio: ['ignore', 'pipe', 'ignore'] })
  return JSON.parse(out.toString('utf8').trim().split('\n').pop()!).output
}

describe.skipIf(!hasTestEngine() || temCaixasDeMissao)('recompensas de missão no PoB 0.28', () => {
  let com: EngineProcess, sem: EngineProcess
  const req = (e: EngineProcess, c: string, p: object) => e.request(c as never, p as never) as Promise<any>
  beforeAll(async () => {
    EngineProcess.missoes = false; sem = new EngineProcess(testEnginePaths(), 300000); await sem.start()
    EngineProcess.missoes = true; com = new EngineProcess(testEnginePaths(), 300000); await com.start()
    EngineProcess.missoes = false
  }, 300000)
  afterAll(async () => { await com.stop(); await sem.stop() })

  it('árvore 1_0 (Raxx): pega os 9 nós de missão de linha fixa, a build exportada no PoB sozinho dá o mesmo', async () => {
    const xml = readFileSync(join(root, 'bench', 'builds', 'raxx-plant-oracle-endgame.xml'), 'utf8')
    const a = await req(sem, 'load_xml', { xml })
    const b = await req(com, 'load_xml', { xml })
    expect(a.missoesConvertidas).toBeUndefined()
    expect(b.missoesConvertidas.modo).toBe('nos')
    expect(b.missoesConvertidas.nos.map((n: any) => n.linha).sort()).toEqual([
      '+10% to Cold Resistance', '+10% to Fire Resistance', '+10% to Lightning Resistance', '+20 to maximum Life',
      '+30 to Spirit', '+30 to Spirit', '+40 to Spirit', '5% increased Maximum Mana', '5% increased maximum Life'
    ])
    expect(b.missoesConvertidas.semNo).toEqual([])
    expect(b.stats.Spirit - a.stats.Spirit).toBe(100)
    for (const r of ['FireResist', 'ColdResist', 'LightningResist']) expect(b.stats[r] - a.stats[r]).toBe(10)
    const ref = pobOficial((await req(com, 'export_xml', {})).xml)
    const bad = ['Life', 'Mana', 'Spirit', 'FireResist', 'ColdResist', 'LightningResist', 'TotalEHP'].filter((k) => !same(b.stats[k], ref[k]!))
    expect(bad).toEqual([])
    // carregar de novo a build já convertida não pega nada outra vez
    const c = await req(com, 'load_xml', { xml: (await req(com, 'export_xml', {})).xml })
    expect(c.missoesConvertidas).toBeUndefined()
    expect(c.stats.Life).toBe(b.stats.Life)
  }, 300000)

  it('árvore 0_5 (mercenário 96): as linhas de missão vão para os Custom Modifiers e voltam os números do PoB 0.26 guardados', async () => {
    const xml = readFileSync(join(golden, 'builds', 'mercenario-96.xml'), 'utf8')
    const b = await req(com, 'load_xml', { xml })
    expect(b.missoesConvertidas.modo).toBe('linhas')
    // tests/golden/mercenario-96.json guardado com o PoB 0.26 (antes da troca)
    const old: Record<string, number> = { Life: 1603, Mana: 1176, Spirit: 215, FireResist: 79, ColdResist: 79, LightningResist: 77 }
    for (const k of Object.keys(old)) expect(b.stats[k], k).toBe(old[k])
    // as linhas ficam num grupo dos Custom Modifiers: a build exportada dá o mesmo no PoB sozinho e não converte de novo
    const x = (await req(com, 'export_xml', {})).xml
    expect(x).toContain('Recompensas de missão (PoB 0.26, convertidas pelo app)')
    const ref = pobOficial(x)
    for (const k of Object.keys(old)) expect(ref[k], 'PoB sozinho ' + k).toBe(old[k])
    const c = await req(com, 'load_xml', { xml: x })
    expect(c.missoesConvertidas).toBeUndefined()
    expect(c.stats.Life).toBe(old.Life)
  }, 300000)
  it('build nova do app (árvore 1_0): pega também as missões que a 1.0.1 trouxe (Uhtred, Medved, Vorana) e o PoB sozinho dá o mesmo', async () => {
    const c = await req(com, 'classes', {})
    const sorc = c.classes.find((x: any) => x.name === 'Sorceress')
    const s = await req(com, 'new_build', { classId: sorc.id, ascendClassId: sorc.ascendancies[0].id, level: 90 })
    const conv = s.missoesConvertidas
    expect(conv?.modo).toBe('nos')
    const nomes = conv.nos.map((n: any) => n.nome)
    for (const n of ["Uhtred's Boon", "Medved's Boon", "Vorana's Boon"]) expect(nomes).toContain(n)
    expect(conv.nos.length).toBe(12)
    const o = pobOficial((await req(com, 'export_xml', {})).xml)
    for (const k of ['Life', 'Mana', 'Spirit', 'FireResist', 'ColdResist', 'LightningResist']) expect(same(s.stats[k], o[k]!), k).toBe(true)
    // build salva antes (Raxx) continua sem as 3 novas
  }, 300000)
})
