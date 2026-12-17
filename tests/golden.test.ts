// Etapa de base: os números do app são os do PoB.
// 1) app = PoB oficial: para cada build fixa, o PoB sozinho (tests/golden/pob-oficial.lua, o mesmo caminho da tela do PoB)
//    e a ponte do app têm que dar os mesmos números.
// 2) nada mudou sem querer: os números de hoje são os guardados em tests/golden/*.json (versão do PoB anotada).
//    Para regravar de propósito (patch novo aprovado): GOLDEN_UPDATE=1 npx vitest run tests/golden.test.ts
// 3) o selo de 3 itens do Ctrl+C também fica travado (tests/golden/itens.json).
import { hasTestEngine, testEnginePaths } from './enginePaths'
import { execFileSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { EngineProcess } from '../src/main/engine/EngineProcess'
import { sealContent } from '../src/shared/sealFormat'
import { setGameTermsLang } from '@shared/gameTerms'
// estes testes conferem os nomes no modo pt-BR (termos do jogo em português); o padrão do app é inglês
setGameTermsLang('pt')

const dir = resolve(__dirname, 'golden')
const builds = readdirSync(join(dir, 'builds')).filter((f) => f.endsWith('.xml')).sort()
const UPDATE = process.env['GOLDEN_UPDATE'] === '1'
const ITENS = ['02-raro-elmo.txt', '06-raro-botas.txt', '08-raro-anel.txt']

interface Golden { pobVersion?: string; stats: Record<string, number>; alvos?: Record<string, Record<string, number>>; golpes?: unknown }
/** fase 3: os outros alvos do PoB (Pinnacle é o padrão, já coberto em stats) */
const ALVOS = ['None', 'Boss', 'Uber'] as const

/** PoB sozinho, sem a ponte do app; alvo = a caixa "Is the enemy a Boss?" escolhida como na tela do PoB */
function pobOficial(xmlFile: string, alvo?: string, soTipo?: string): { version?: string; output: Record<string, number> } {
  const p = testEnginePaths()
  const env = { ...process.env, LUA_CPATH: `${p.luaCPath};;` }
  const out = execFileSync(p.luajit, [join(dir, 'pob-oficial.lua'), xmlFile, ...(alvo || soTipo ? [alvo ?? ''] : []), ...(soTipo ? [soTipo] : [])], { cwd: p.pobSrc, env, maxBuffer: 64 << 20, stdio: ['ignore', 'pipe', 'ignore'] })
  return JSON.parse(out.toString('utf8').trim().split('\n').pop()!)
}

/** mesma conta em ponto flutuante: igual até 1e-9 relativo */
const same = (a: number, b: number) => a === b || Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b))
function diffs(app: Record<string, number>, ref: Record<string, number>, keys: string[]): string[] {
  return keys.filter((k) => !(typeof app[k] === 'number' && typeof ref[k] === 'number' && same(app[k]!, ref[k]!)))
    .map((k) => `${k}: app ${app[k] ?? 'sem dado'} · referência ${ref[k] ?? 'sem dado'}`)
}

describe.skipIf(!hasTestEngine())('números de referência (app = PoB)', () => {
  const engine = new EngineProcess(testEnginePaths(), 120000)
  beforeAll(async () => { await engine.start() }, 120000)
  afterAll(async () => { await engine.stop() })

  for (const b of builds) {
    it(`${b}: app = PoB oficial e = números guardados`, async () => {
      const file = join(dir, 'builds', b)
      const s = await engine.request('load_xml', { xml: readFileSync(file, 'utf8'), name: b })
      const app = s.stats as Record<string, number>
      // MinMaximumHitTaken e Defesa são do app (o menor dos "maior golpe" do PoB; a medida da defesa da nota); o resto vem igual do PoB
      const keys = Object.keys(app).filter((k) => k !== 'MinMaximumHitTaken' && k !== 'Foco' && k !== 'Defesa').sort()
      expect(keys.length).toBeGreaterThan(10)
      const of = pobOficial(file)
      expect(diffs(app, of.output, keys), 'a ponte do app deu número diferente do PoB sozinho').toEqual([])

      // fase 3: cada alvo do PoB, escolhido pela ponte, = o PoB sozinho com a mesma caixa
      const alvos: Record<string, Record<string, number>> = {}
      for (const a of ALVOS) {
        const sa = await engine.request('set_config', { name: 'enemyIsBoss', value: a })
        expect(sa.alvo?.tipo).toBe(a)
        const appA = sa.stats as Record<string, number>
        const keysA = Object.keys(appA).filter((k) => k !== 'MinMaximumHitTaken' && k !== 'Foco' && k !== 'Defesa').sort()
        expect(diffs(appA, pobOficial(file, a).output, keysA), `alvo ${a}: a ponte do app deu número diferente do PoB sozinho`).toEqual([])
        alvos[a] = Object.fromEntries(keysA.map((k) => [k, appA[k]!]))
      }
      // voltar ao alvo do código dá os mesmos números de antes
      const back = await engine.request('set_config', { name: 'enemyIsBoss', value: null })
      expect(diffs(back.stats as Record<string, number>, app, keys), 'voltar ao alvo do código mudou os números').toEqual([])

      // fase 4a: golpes aguentados por tipo = PoB sozinho com os outros tipos zerados na Configuração
      const golpes = await engine.request('golpes', {})
      expect(golpes.misto.golpes).toBe(app['TotalNumberOfHits'])
      for (const t of Array.isArray(golpes.tipos) ? golpes.tipos : []) {
        const o = pobOficial(file, undefined, t.tipo).output
        // tipo que o alvo não tem: o PoB dá infinito (fica fora do output) e o app não mostra número
        if (o['TotalNumberOfHits'] === undefined) { expect(t.golpes).toBeUndefined(); continue }
        expect(t.danoPorGolpe, `dano do alvo ${t.tipo}`).toBe(o[`${t.tipo}EnemyDamage`])
        expect(diffs({ g: t.golpes!, s: t.semEvitar! }, { g: o['TotalNumberOfHits']!, s: o['NumberOfDamagingHits']! }, ['g', 's']), `golpes ${t.tipo}`).toEqual([])
      }
      // depois dos golpes, a build volta igual
      const depois = (await engine.request('summary', {})).stats as Record<string, number>
      expect(diffs(depois, app, keys), 'golpes mexeu na build').toEqual([])

      const gfile = join(dir, b.replace(/\.xml$/, '.json'))
      if (UPDATE || !existsSync(gfile)) {
        const g: Golden = { pobVersion: of.version, stats: Object.fromEntries(keys.map((k) => [k, app[k]!])), alvos, golpes }
        writeFileSync(gfile, JSON.stringify(g, null, 1) + '\n')
        return
      }
      const g = JSON.parse(readFileSync(gfile, 'utf8')) as Golden
      const all = [...new Set([...keys, ...Object.keys(g.stats)])].sort()
      expect(diffs(app, g.stats, all), `números mudaram (guardados com o PoB ${g.pobVersion}, agora PoB ${of.version})`).toEqual([])
      expect(golpes, 'golpes aguentados mudaram').toEqual(g.golpes)
      for (const a of ALVOS) {
        const ga = g.alvos?.[a] ?? {}
        const allA = [...new Set([...Object.keys(alvos[a]!), ...Object.keys(ga)])].sort()
        expect(diffs(alvos[a]!, ga, allA), `alvo ${a}: números mudaram`).toEqual([])
      }
    }, 300000)
  }

  it('selo do Ctrl+C de 3 itens contra o mercenário nível 96 = guardado', async () => {
    await engine.request('load_xml', { xml: readFileSync(join(dir, 'builds', 'mercenario-96.xml'), 'utf8') })
    const { ItemEvaluator } = await import('../src/main/item/ItemEvaluator')
    const ev = new ItemEvaluator(engine, resolve(__dirname, '../data/trade2'))
    const now: Record<string, unknown> = {}
    for (const f of ITENS) {
      const out = await ev.evaluateText(readFileSync(resolve(__dirname, 'fixtures/ctrlc-ptbr', f), 'utf8'))
      expect(out.ok, `${f}: ${out.error}`).toBe(true)
      const c = sealContent(out.evaluation!, out.skippedLines.length + out.pobUnsupported.length)
      now[f] = { veredito: c.verdict, linhas: c.lines, dps: out.evaluation!.slots.map((s) => [s.slot, s.dps.before, s.dps.after]) }
    }
    const gfile = join(dir, 'itens.json')
    if (UPDATE || !existsSync(gfile)) { writeFileSync(gfile, JSON.stringify(now, null, 1) + '\n'); return }
    expect(now, 'o selo mudou').toEqual(JSON.parse(readFileSync(gfile, 'utf8')))
  }, 300000)
})
