import { readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { EngineProcess, fraseDoErro } from '../src/main/engine/EngineProcess'
import { BuildService } from '../src/main/build/BuildService'
import { checkXml } from '../src/main/build/pobCode'
import { medidaDe } from '../src/shared/historico'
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

describe('mensagens de erro', () => {
  it('a tela recebe só a frase, sem caminho nem pilha do Lua', () => {
    expect(fraseDoErro('/x/engine/bridge.lua:3683: o nó já está pego\nstack traceback:\n\t[C]: in assert')).toBe('o nó já está pego')
    expect(fraseDoErro('[string "/x/bridge.lua"]:12: xml vazio')).toBe('xml vazio')
    expect(fraseDoErro('a build usa a árvore 9_9')).toBe('a build usa a árvore 9_9')
  })
  it('arquivo do PoB do PoE1 diz que é do PoE1', () => {
    expect(() => checkXml('<PathOfBuilding><Build/></PathOfBuilding>', 'o arquivo')).toThrow(/PoE1/)
    expect(() => checkXml('<html></html>', 'o arquivo')).toThrow(/o arquivo não é/)
  })
})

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
    const erro = await req(e, 'load_xml', { xml: ruim }).then(() => '', (x: Error) => x.message)
    // uma frase para a pessoa: sem cor do PoB, tecla nem quebra de linha; arquivo cortado diz que está incompleto
    expect(erro).toMatch(_n === 'cortado no meio' ? /incompleto ou estragado/ : /./)
    expect(erro).not.toMatch(/\^\d|\n|Press |\.lua/)
    expect((await req(e, 'summary')).stats.Life).toBe(antes.stats.Life)
    expect((await req(e, 'load_xml', { xml: boa })).stats.Life).toBe(antes.stats.Life)
  }, 300000)

  it('Heart of Ice (golpe médio no PoB 0.28) não vira dano por segundo na Evolução', async () => {
    await req(e, 'load_xml', { xml: banco('spark-comet-stormweaver-animeprincess') })
    const sk = await req(e, 'skills')
    const a = sk.groups.flatMap((g: any) => g.actives).filter((x: any) => x.golpe).map((x: any) => x.name)
    expect(a).toContain('Heart of Ice')
    expect(a).not.toContain('Spark')
    const m = medidaDe(await req(e, 'summary'), sk, {} as never)
    expect(m.habilidades.find((h) => h.nome === 'Heart of Ice')?.dps).toBeUndefined()
    expect(m.habilidades.find((h) => h.nome === 'Spark')?.dps).toBeGreaterThan(0)
  }, 300000)

  it('"acabei de equipar" vale também para os motores separados (gemas, árvore, itens)', async () => {
    const b = new BuildService(e)
    await b.importPobCode(boa)
    const s = await b.equip('Rarity: RARE\nTeste\nIron Ring\nImplicits: 0\n+77 to maximum Life', 'Ring 1')
    const outro = await req(e, 'load_xml', { xml: b.lastXml })
    expect(outro.stats.Life).toBe(s.stats.Life)
    expect(b.lastXml).toContain('+77 to maximum Life')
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

  it('nó de missão não é sugestão de árvore, e trocar a árvore pela do guia não tira as recompensas', async () => {
    const xml = banco('raxx-plant-oracle-endgame')
    const b = await req(com, 'load_xml', { xml })
    const missao = new Set(b.missoesConvertidas.nos.map((n: any) => n.id))
    const nos = (await req(com, 'tree_state')).nodes.filter((n: any) => n.alloc && !n.ascendancy).map((n: any) => ({ id: n.id, ...(n.attr ? { attr: n.attr } : {}) }))
    expect((await req(com, 'tree_set', { nodes: nos })).stats.Spirit).toBe(b.stats.Spirit)
    await req(sem, 'load_xml', { xml })
    const g = (await req(sem, 'node_gains', { maxDist: 1 })).nodes
    expect(g.length).toBeGreaterThan(0)
    expect(g.filter((n: any) => missao.has(n.id))).toEqual([])
  }, 300000)

  it('build do zero só ganha as recompensas que o nível alcança, e acompanha a troca de nível', async () => {
    const esp = async (level: number) => (await req(com, 'new_build', { classId: 1, ascendClassId: 0, level })).stats.Spirit
    expect(await esp(1)).toBe(0)
    expect(await esp(22)).toBe(30)
    // nível da área de cada recompensa no jogo 1.0.1.2.2: Azak Bog 40, Blighted Crypt 58
    expect(await esp(39)).toBe(30)
    expect(await esp(40)).toBe(60)
    expect(await esp(57)).toBe(60)
    expect(await esp(58)).toBe(100)
    expect((await req(com, 'set_level', { level: 64 })).stats.Spirit).toBe(100)
    // a partir do 65 entra também a Uhtred's Boon da 1.0.1 (+10 de espírito)
    expect((await req(com, 'set_level', { level: 65 })).stats.Spirit).toBe(110)
    expect((await req(com, 'set_level', { level: 100 })).stats.Spirit).toBe(110)
    expect((await req(com, 'set_level', { level: 1 })).stats.Spirit).toBe(0)
  }, 300000)

  it('build do zero reaberta continua acompanhando o nível, e no nível 1 não pede para marcar missão', async () => {
    for (const level of [1, 22]) {
      await req(com, 'new_build', { classId: 1, ascendClassId: 0, level })
      const xml = (await req(com, 'export_xml')).xml
      const r = await req(com, 'load_xml', { xml, doZero: true })
      expect(r.stats.Spirit).toBe(level === 1 ? 0 : 30)
      expect(r.missoesConvertidas.modo).toBe('nos')
      expect((await req(com, 'set_level', { level: 60 })).stats.Spirit).toBe(100)
      expect((await req(com, 'set_level', { level: 1 })).stats.Spirit).toBe(0)
    }
  }, 300000)
})
