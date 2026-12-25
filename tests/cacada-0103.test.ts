import { readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { EngineProcess } from '../src/main/engine/EngineProcess'
import { hasTestEngine, testEnginePaths } from './enginePaths'

// Erros achados na 0.1.103 (junção de todos os PRs + PoB 0.28), cada um reproduzido antes da correção.
const root = resolve(__dirname, '..')
const golden = (n: string) => readFileSync(join(root, 'tests', 'golden', 'builds', n + '.xml'), 'utf8')
const banco = (n: string) => readFileSync(join(root, 'bench', 'builds', n + '.xml'), 'utf8')
const pob = testEnginePaths()
const temCaixasDeMissao = (() => { try { return readFileSync(join(pob.pobSrc, 'Modules', 'Data.lua'), 'utf8').includes('Data/QuestRewards') } catch { return true } })()

const abrir = async (missoes: boolean) => {
  const antes = EngineProcess.missoes
  EngineProcess.missoes = missoes
  const e = new EngineProcess(testEnginePaths(), 300000)
  await e.start()
  EngineProcess.missoes = antes
  return e
}
const req = (e: EngineProcess, c: string, p: object = {}) => e.request(c as never, p as never) as Promise<any>

describe.skipIf(!hasTestEngine())('arquivo de build que não abre', () => {
  let e: EngineProcess
  const boa = golden('mercenario-96')
  beforeAll(async () => { e = await abrir(false) }, 300000)
  afterAll(async () => { await e.stop() })

  const ruins: [string, string][] = [
    ['cortado no meio', boa.slice(0, boa.length / 2)],
    ['do Path of Building do PoE1', '<PathOfBuilding><Build level="90" targetVersion="3_0" className="Witch"/></PathOfBuilding>'],
    ['com árvore que o motor não conhece', boa.replaceAll('treeVersion="0_5"', 'treeVersion="9_9"')]
  ]
  it.each(ruins)('%s: dá erro, a build de antes continua e a próxima boa abre', async (_n, ruim) => {
    const antes = await req(e, 'load_xml', { xml: boa })
    await expect(req(e, 'load_xml', { xml: ruim })).rejects.toThrow()
    expect((await req(e, 'summary')).stats.Life).toBe(antes.stats.Life)
    expect((await req(e, 'load_xml', { xml: boa })).stats.Life).toBe(antes.stats.Life)
  }, 300000)
})

describe.skipIf(!hasTestEngine() || temCaixasDeMissao)('recompensas de missão', () => {
  let com: EngineProcess, sem: EngineProcess
  beforeAll(async () => { com = await abrir(true); sem = await abrir(false) }, 300000)
  afterAll(async () => { await com.stop(); await sem.stop() })

  it('escolha com as linhas em outra ordem (medalhão) acha o nó', async () => {
    const m = (await req(com, 'load_xml', { xml: banco('spark-comet-stormweaver-animeprincess') })).missoesConvertidas
    expect(m.semNo).toEqual([])
    expect(m.linhas).toBeUndefined()
    expect(m.nos.some((n: any) => /Charm Slot/.test(n.linha))).toBe(true)
  }, 300000)

  it('escolha sem nó na árvore nova vira linha da Configuração e não se perde ao exportar', async () => {
    const xml = banco('spark-comet-stormweaver-animeprincess').replace('+5% to all Elemental Resistances', '12% increased Cooldown Recovery Rate')
    const m = (await req(com, 'load_xml', { xml })).missoesConvertidas
    expect(m.linhas).toEqual(['12% increased Cooldown Recovery Rate'])
    const de = (await req(com, 'export_xml')).xml
    expect(de).toContain('12% increased Cooldown Recovery Rate')
  }, 300000)

  it('build salva no PoB 0.28 sem nó de missão marcado fica igual ao PoB', async () => {
    const pobSo = await req(sem, 'load_xml', { xml: banco('raxx-plant-oracle-endgame') })
    const salva = (await req(sem, 'export_xml')).xml
    const b = await req(com, 'load_xml', { xml: salva })
    expect(b.missoesConvertidas.modo).toBe('nenhuma')
    for (const k of ['Spirit', 'Life', 'Mana', 'FireResist']) expect(b.stats[k], k).toBe(pobSo.stats[k])
  }, 300000)

  it('build do zero só ganha as recompensas que o nível alcança, e acompanha a troca de nível', async () => {
    const esp = async (level: number) => (await req(com, 'new_build', { classId: 1, ascendClassId: 0, level })).stats.Spirit
    expect(await esp(1)).toBe(0)
    expect(await esp(22)).toBe(30)
    expect(await esp(60)).toBe(60)
    expect((await req(com, 'set_level', { level: 100 })).stats.Spirit).toBe(100)
    expect((await req(com, 'set_level', { level: 1 })).stats.Spirit).toBe(0)
  }, 300000)
})
