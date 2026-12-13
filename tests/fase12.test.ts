// Fase 12a: montagem manual. A build montada no app, salva (export_xml) e aberta no PoB sozinho, dá os mesmos números.
import { hasTestEngine, testEnginePaths } from './enginePaths'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { EngineProcess } from '../src/main/engine/EngineProcess'
import { classPtFrom } from '../src/shared/montar'
import { decodePobCode, encodePobCode } from '../src/main/build/pobCode'

const dir = resolve(__dirname, 'golden')
const same = (a: number, b: number) => a === b || Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b))
const arr = <T>(v: T[] | Record<string, never> | undefined): T[] => (Array.isArray(v) ? v : [])

function pobOficial(xml: string): Record<string, number> {
  const p = testEnginePaths()
  const f = join(mkdtempSync(join(tmpdir(), 'f12-')), 'b.xml')
  writeFileSync(f, xml)
  const env = { ...process.env, LUA_CPATH: `${p.luaCPath};;` }
  const out = execFileSync(p.luajit, [join(dir, 'pob-oficial.lua'), f], { cwd: p.pobSrc, env, maxBuffer: 64 << 20, stdio: ['ignore', 'pipe', 'ignore'] })
  return JSON.parse(out.toString('utf8').trim().split('\n').pop()!).output
}

describe('fase 12a (tela)', () => {
  it('nome da classe em pt só pelo texto oficial do trade', () => {
    expect(classPtFrom('Pode atribuir habilidades passivas do ponto inicial da Feiticeira')).toBe('Feiticeira')
    expect(classPtFrom('Pode atribuir habilidades passivas do ponto inicial do Guerreiro')).toBe('Guerreiro')
    expect(classPtFrom(undefined)).toBeUndefined()
    expect(classPtFrom('Can Allocate Passive Skills from the Witch\'s starting point (en)')).toBeUndefined()
  })
})

describe.skipIf(!hasTestEngine())('fase 12a (motor)', () => {
  const engine = new EngineProcess(testEnginePaths(), 120000)
  beforeAll(async () => { await engine.start() }, 120000)
  afterAll(async () => { await engine.stop() })

  it('build do zero com gemas e item = PoB sozinho com o código exportado', async () => {
    const c = await engine.request('classes', {})
    const sorc = arr(c.classes).find((x) => x.name === 'Sorceress')!
    expect(arr(sorc.ascendancies).map((a) => a.name)).toContain('Stormweaver')
    let s = await engine.request('new_build', { classId: sorc.id, ascendClassId: arr(sorc.ascendancies)[0]!.id, level: 40 })
    expect([s.className, s.ascendancy, s.level]).toEqual(['Sorceress', 'Stormweaver', 40])
    const cat = await engine.request('gem_catalog', {})
    const spark = arr(cat.actives).find((g) => g.name === 'Spark')!
    const sups = arr(cat.supports).filter((g) => g.usable && (g.tier ?? 0) >= 1).slice(0, 2)
    s = await engine.request('gem_group_set', { gems: [{ id: spark.id, level: spark.level ?? 1, quality: 10 }, ...sups.map((g) => ({ id: g.id, level: g.level ?? 1, quality: 0 }))] })
    expect(s.mainSkill?.name).toBe('Spark')
    expect(s.stats.CombinedDPS).toBeGreaterThan(0)
    const groups = await engine.request('gem_groups', {})
    expect(arr(groups.groups)[0]!.gems.map((g) => g.level)).toEqual([spark.level ?? 1, ...sups.map((g) => g.level ?? 1)])
    // um item (texto no formato do PoB), como o app faz depois de ler o Ctrl+C
    s = await engine.request('equip', { raw: 'Rarity: RARE\nTeste\nSapphire Ring\nImplicits: 1\n+(20-30)% to Cold Resistance\n+30 to maximum Mana\n+10 to Intelligence', slot: 'Ring 1' })
    const xml = (await engine.request('export_xml', {})).xml
    expect(decodePobCode(encodePobCode(xml))).toBe(xml)
    const ref = pobOficial(xml)
    const app = s.stats as Record<string, number>
    const keys = Object.keys(app).filter((k) => k !== 'MinMaximumHitTaken' && k !== 'Foco' && k !== 'Defesa')
    expect(keys.filter((k) => !(typeof ref[k] === 'number' && same(app[k]!, ref[k]!))).map((k) => `${k}: app ${app[k]} · PoB ${ref[k]}`)).toEqual([])

    // nível, tirar item e tirar grupo
    expect((await engine.request('set_level', { level: 50 })).level).toBe(50)
    s = await engine.request('unequip', { slot: 'Ring 1' })
    expect(arr((await engine.request('equipped', {}))).find((x) => x.slot === 'Ring 1')?.item).toBeUndefined()
    s = await engine.request('gem_group_remove', { group: 1 })
    expect(arr((await engine.request('gem_groups', {})).groups)).toHaveLength(0)
  }, 300000)

  it('editar a build importada e salvar = PoB sozinho', async () => {
    await engine.request('load_xml', { xml: readFileSync(join(dir, 'builds', 'orbe-trovejante.xml'), 'utf8') })
    const g = arr((await engine.request('gem_groups', {})).groups).find((x) => !x.source && x.gems.length > 1)!
    const gems = g.gems.filter((x) => x.id).map((x) => ({ id: x.id!, level: x.level ?? 1, quality: x.quality ?? 0 }))
    gems.pop() // tira o último suporte
    const s = await engine.request('gem_group_set', { group: g.index, gems })
    const ref = pobOficial((await engine.request('export_xml', {})).xml)
    const app = s.stats as Record<string, number>
    const keys = Object.keys(app).filter((k) => k !== 'MinMaximumHitTaken' && k !== 'Foco' && k !== 'Defesa')
    expect(keys.filter((k) => !(typeof ref[k] === 'number' && same(app[k]!, ref[k]!))).map((k) => `${k}: app ${app[k]} · PoB ${ref[k]}`)).toEqual([])
  }, 300000)
})
