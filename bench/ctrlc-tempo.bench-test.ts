// Tempo da comparação do Ctrl+C (o caminho inteiro do app: ItemEvaluator no motor real, com as chaves do padrão do app).
// Guarda também o resultado completo, para conferir que uma versão mais rápida mostra exatamente os mesmos números.
//   npm run tempo                          mede e grava bench/saida-tempo.json (ou TEMPO_SAIDA)
//   TEMPO_CONTRA=antes.json npm run tempo  confere o resultado contra uma medição anterior
// Outras: TEMPO_BUILDS=raxx,spark (parte do nome), TEMPO_ITENS=anel, TEMPO_ACOMPANHA=1 (uma skill acompanhada),
// TEMPO_BRIDGE=caminho/bridge.lua, TEMPO_COMO_JOGO=1.
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { expect, it } from 'vitest'
import { EngineProcess } from '../src/main/engine/EngineProcess'
import { ItemEvaluator, type EvaluationOutcome } from '../src/main/item/ItemEvaluator'
import { testEnginePaths } from '../tests/enginePaths'

const root = resolve(__dirname, '..')
const env = process.env
const escolhe = (lista: string[], filtro?: string) => (filtro ? lista.filter((n) => filtro.split(',').some((f) => n.includes(f))) : lista)
const condicoes = readFileSync(resolve(root, 'src/shared/data/condicoes.json'), 'utf8')
type Medida = { ms: number; seloMs: number; resultado: EvaluationOutcome }

/** diferença entre dois resultados: número com folga relativa de 1e-9 (a ordem de soma do Lua varia), o resto idêntico */
export function difere(a: unknown, b: unknown, onde = ''): string[] {
  if (typeof a === 'number' && typeof b === 'number') return Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b)) ? [] : [`${onde}: ${a} -> ${b}`]
  if (a && b && typeof a === 'object' && typeof b === 'object') {
    const ks = new Set([...Object.keys(a), ...Object.keys(b)])
    return [...ks].flatMap((k) => difere((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k], `${onde}.${k}`))
  }
  return a === b ? [] : [`${onde}: ${JSON.stringify(a)} -> ${JSON.stringify(b)}`]
}

it('tempo do Ctrl+C', async () => {
  EngineProcess.potencial = true
  EngineProcess.buildInteira = true
  EngineProcess.missoes = true
  EngineProcess.comoNoJogo = env['TEMPO_COMO_JOGO'] === '1'
  const paths = testEnginePaths()
  if (env['TEMPO_BRIDGE']) paths.bridge = resolve(root, env['TEMPO_BRIDGE'])
  const builds = escolhe(readdirSync(resolve(root, 'bench/builds')), env['TEMPO_BUILDS'])
  const dirItens = resolve(root, 'tests/fixtures/ctrlc-ptbr')
  const itens = escolhe(readdirSync(dirItens), env['TEMPO_ITENS'])
  const saida: Record<string, Medida> = {}
  for (const b of builds) {
    const e = new EngineProcess(paths, 600000)
    try {
      await e.request('load_xml', { xml: readFileSync(resolve(root, 'bench/builds', b), 'utf8') })
      await e.request('conditions_keys', { data: condicoes }) // o app carrega o grafo de condições junto com a build
      const ev = new ItemEvaluator(e, resolve(root, 'data/trade2'))
      if (env['TEMPO_ACOMPANHA'] === '1') {
        const s = await e.request('skills', {})
        const outra = s.groups.find((g) => g.index !== s.mainGroup && g.actives.some((a) => a.name))
        if (outra) ev.track = [{ group: outra.index, active: outra.actives[0]!.index }]
      }
      const linhas: string[] = []
      for (const f of itens) {
        const t0 = performance.now()
        let seloMs = 0
        const resultado = await (ev.evaluateText as (t: string, antes?: () => void) => Promise<EvaluationOutcome>).call(ev, readFileSync(resolve(dirItens, f), 'utf8'), () => { seloMs = performance.now() - t0 })
        const ms = performance.now() - t0
        saida[`${b}|${f}`] = JSON.parse(JSON.stringify({ ms, seloMs: seloMs || ms, resultado }))
        linhas.push(`  ${f.padEnd(34)} ${(seloMs || ms).toFixed(0).padStart(7)} ${ms.toFixed(0).padStart(7)}`)
      }
      process.stderr.write([`${b}  (ms até o selo | ms até tudo)`, ...linhas].join('\n') + "\n")
    } finally { await e.stop() }
  }
  writeFileSync(resolve(root, env['TEMPO_SAIDA'] ?? 'bench/saida-tempo.json'), JSON.stringify(saida))
  const contra = env['TEMPO_CONTRA']
  if (contra && existsSync(contra)) {
    const antes = JSON.parse(readFileSync(contra, 'utf8')) as Record<string, Medida>
    const dif = Object.keys(saida).filter((k) => antes[k]).flatMap((k) => difere(antes[k]!.resultado, saida[k]!.resultado, k))
    const soma = (o: Record<string, Medida>, c: 'ms' | 'seloMs') => Object.keys(saida).reduce((s, k) => s + (o[k]?.[c] ?? 0), 0) / Object.keys(saida).length
    process.stderr.write(`média até tudo: ${soma(antes, 'ms').toFixed(0)} -> ${soma(saida, 'ms').toFixed(0)} ms; até o selo: ${soma(antes, 'seloMs').toFixed(0)} -> ${soma(saida, 'seloMs').toFixed(0)} ms\n`)
    expect(dif).toEqual([])
  }
})
