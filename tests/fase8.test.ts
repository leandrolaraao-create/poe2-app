import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { EngineProcess } from '../src/main/engine/EngineProcess'
import { fotografar, Historico, personagemDe, sha1 } from '../src/main/historico/Historico'
import { HistoricoApp } from '../src/main/historico/HistoricoApp'
import { decodePobCode } from '../src/main/build/pobCode'
import { DEFAULT_SETTINGS } from '../src/main/settings/Settings'
import type { AppSettings, ImportResult } from '@shared/ipc'
import { compararFotos, diferencasContas, lerItemPob, type FotoConteudo, type FotoItem } from '@shared/historico'
import { hasTestEngine, testEnginePaths } from './enginePaths'

const pasta = (): string => mkdtempSync(join(tmpdir(), 'historico-'))
const xmlA = readFileSync(join(__dirname, 'fixtures/build-a.xml'), 'utf8')
const item = (slot: string, nome: string, linhas: string[]): FotoItem => ({ slot, nome, base: 'Base', raridade: 'RARE', linhas, chave: [nome, ...linhas].join('\n') })
const vazio: FotoConteudo = { itens: [], grupos: [], nos: [] }
const no = (id: number, nome: string, tipo = 'Normal') => ({ id, nome, tipo, stats: [nome] })

describe('fase 8: comparar fotos', () => {
  it('lê o item do PoB sem as marcações e ignora o id único', () => {
    const t = (uid: string) => `Rarity: RARE\nDemon Barb\nDueling Wand\nUnique ID: ${uid}\nItem Level: 79\nQuality: 20\nImplicits: 1\n{enchant}{rune}+1 to Level of all Spell Skills\n{crafted}+173 to maximum Mana`
    const i = lerItemPob('Weapon 1', t('a'))
    expect(i).toMatchObject({ nome: 'Demon Barb', base: 'Dueling Wand', linhas: ['Quality: 20', '+1 to Level of all Spell Skills', '+173 to maximum Mana'] })
    expect(lerItemPob('Weapon 1', t('b')).chave).toBe(i.chave)
  })
  it('único com variantes: só as linhas da variante escolhida', () => {
    const i = lerItemPob('Belt', 'Rarity: UNIQUE\nX\nY\nSelected Variant: 2\nImplicits: 0\n{variant:1}antiga\n{variant:2,3}nova\ncomum')
    expect(i.linhas).toEqual(['nova', 'comum'])
  })
  it('troca, item novo, item tirado e o mesmo item mudado; anel que só mudou de lado não conta', () => {
    const a = { ...vazio, itens: [item('Helmet', 'Elmo A', ['+10 vida']), item('Ring 1', 'Anel A', ['x']), item('Ring 2', 'Anel B', ['y']), item('Belt', 'Cinto', ['z']), item('Boots', 'Bota', ['+1'])] }
    const b = { ...vazio, itens: [item('Helmet', 'Elmo B', ['+10 vida', '+5 mana']), item('Ring 1', 'Anel B', ['y']), item('Ring 2', 'Anel A', ['x']), item('Gloves', 'Luva', ['w']), item('Boots', 'Bota', ['+2'])] }
    const d = compararFotos(a, b).itens
    expect(d.map((x) => [x.slot, x.tipo]).sort()).toEqual([['Belt', 'saiu'], ['Boots', 'mudou'], ['Gloves', 'entrou'], ['Helmet', 'trocou']])
    expect(d.find((x) => x.slot === 'Helmet')).toMatchObject({ mais: ['+5 mana'], menos: [] })
  })
  it('gemas: suporte trocado, nível e habilidade nova', () => {
    const g = (n: string, nivel: number, sup: string[]) => ({ ativas: [{ nome: n, nivel, qualidade: 0 }], suportes: sup.map((nome) => ({ nome, nivel: 1, qualidade: 0 })) })
    const d = compararFotos({ ...vazio, grupos: [g('Spark', 10, ['Pierce'])] }, { ...vazio, grupos: [g('Spark', 12, ['Execute']), g('Comet', 5, [])] }).gemas
    expect(d).toEqual([
      { nome: 'Spark', tipo: 'mudou', mudancas: ['+ suporte Execute', '− suporte Pierce', 'Spark: nível 10 → 12'] },
      { nome: 'Comet', tipo: 'entrou', mudancas: [] }
    ])
  })
  it('árvore: junta nós iguais e põe os notáveis na frente', () => {
    const d = compararFotos({ ...vazio, nos: [no(1, 'Vida')] }, { ...vazio, nos: [no(2, 'Dano'), no(3, 'Dano'), no(4, 'Grande', 'Notable')] })
    expect(d.nosMais.map((n) => [n.nome, n.vezes])).toEqual([['Grande', 1], ['Dano', 2]])
    expect([d.pontosMais, d.pontosMenos]).toEqual([3, 1])
  })
})

describe('fase 8: de quem é a build', () => {
  const s = { className: 'Druid', ascendancy: 'Oracle', stats: {} }
  it('API e código do PoB do mesmo personagem caem no mesmo histórico', () => {
    const xml = `<PathOfBuilding2><Import lastRealm="PoE2" lastCharacterHash="${sha1('Fulano')}"/></PathOfBuilding2>`
    expect(personagemDe({ kind: 'codigo-pob', importedAt: '' }, xml, s).chave).toBe(personagemDe({ kind: 'api-ggg', characterName: 'Fulano', importedAt: '' }, '', s).chave)
  })
  it('sem o personagem no código, separa pelo arquivo ou pela classe', () => {
    expect(personagemDe({ kind: 'arquivo-pob', file: 'C:\\Builds\\Minha.xml', importedAt: '' }, '<Import/>', s)).toEqual({ chave: 'arquivo:C:\\Builds\\Minha.xml', nome: 'Minha' })
    expect(personagemDe({ kind: 'codigo-pob', importedAt: '' }, '<Import/>', s).chave).toBe('classe:Druid')
  })
})

describe('fase 8: arquivo do histórico', () => {
  it('arquivo estragado é posto de lado, nunca apagado', () => {
    const p = pasta()
    const f = join(p, 'historico.sqlite')
    writeFileSync(f, 'isto não é um banco '.repeat(50))
    const h = new Historico(f)
    expect(h.aviso).toContain('estragado')
    expect(h.lista().fotos).toEqual([])
    h.fechar()
    const velho = readdirSync(p).find((x) => x.includes('estragado'))!
    expect(readFileSync(join(p, velho), 'utf8')).toContain('isto não é um banco')
  })
})

describe.skipIf(!hasTestEngine())('fase 8: com o motor', () => {
  let e: EngineProcess
  let xml = xmlA
  let st: AppSettings = { ...DEFAULT_SETTINGS }
  const arquivo = join(pasta(), 'historico.sqlite')
  const logs: string[] = []
  const novo = (): HistoricoApp => new HistoricoApp({
    arquivo: () => arquivo, paths: testEnginePaths, principal: () => e, origem: () => ({ kind: 'codigo-pob', importedAt: '' }), importado: () => xml,
    referencia: () => ({ xml: xmlA, nome: 'guia X' }), settings: () => st, pob: () => 'teste', condicoes: async () => {},
    nomes: { gema: (x) => x, no: (n) => n.nome, linha: (x) => x }, mudou: () => {}, progresso: () => {}, log: (m) => logs.push(m)
  })
  let app = novo()
  const importar = async (): Promise<ImportResult> => {
    const r: ImportResult = { summary: await e.request('load_xml', { xml }), source: { kind: 'codigo-pob', importedAt: '' } }
    await app.importou(r)
    return r
  }
  beforeAll(async () => { e = new EngineProcess(testEnginePaths()); await e.start() })
  afterAll(() => { app.fechar(); e.stop() })

  it('a foto tem itens, joias, gemas, árvore e os mesmos números do motor', async () => {
    const r = await importar()
    const c = await fotografar(e, { comoNoJogo: false, danoNoAlvo: true, honesta: true, ligarSozinho: false })
    expect(c.conteudo.itens.filter((i) => i.slot !== 'Jewel').length).toBe(r.summary.equippedItems)
    expect(c.conteudo.itens.some((i) => i.slot === 'Jewel')).toBe(true)
    expect(c.conteudo.nos.length).toBeGreaterThan(50)
    const l = await app.lista()
    expect(l.fotos).toHaveLength(1)
    expect(l.fotos[0]!.medida.stats.Life).toBe(r.summary.stats.Life)
    expect(l.fotos[0]!.medida.habilidades.find((h) => h.nome === r.summary.mainSkill!.name)?.dps).toBe(r.summary.stats.CombinedDPS)
    expect(decodePobCode(app.codigo(l.fotos[0]!.id))).toBe(xmlA)
  })
  it('importar igual não cria outra foto; nível novo cria; o arquivo guarda tudo ao reabrir', async () => {
    await importar()
    expect((await app.lista()).fotos).toHaveLength(1)
    xml = xmlA.replace(/(<Build\b[^>]*\blevel=")\d+/, '$190')
    await importar()
    app.fechar()
    app = novo()
    const f = (await app.lista()).fotos
    expect(f.map((x) => x.nivel)).toEqual([96, 90])
    expect(new Set(f.map((x) => x.personagem)).size).toBe(1)
    const d = app.comparar(f[0]!.id, f[1]!.id)
    expect([d.itens, d.gemas, d.nosMais, d.nosMenos]).toEqual([[], [], [], []])
  })
  it('alvo a partir do guia fica no histórico do personagem e não entra na linha do tempo', async () => {
    const chave = (await app.lista()).personagens[0]!.chave
    await app.guardar({ tipo: 'alvo', de: 'referencia', personagem: chave })
    const f = (await app.lista()).fotos.at(-1)!
    expect(f).toMatchObject({ tipo: 'alvo', personagem: chave, origem: 'guia X', nivel: 96 })
  })
  it('mudou o alvo das contas: avisa; medir de novo iguala as contas sem perder os números do dia', async () => {
    const antes = await app.lista()
    st = { ...st, enemyType: 'None' }
    const chave = antes.personagens[0]!.chave
    expect(diferencasContas(antes.fotos[0]!.medida.contexto, (await app.lista()).contextoAgora!)).toEqual(['alvo das contas'])
    expect(await app.medirDeNovo(chave)).toEqual({ feitas: 3, falhas: 0 })
    const depois = await app.lista()
    expect(depois.fotos.every((f) => f.remedida && diferencasContas(f.medida.contexto, depois.contextoAgora!).length === 0)).toBe(true)
    expect(depois.fotos[0]!.medida.stats.TotalNumberOfHits).not.toBe(antes.fotos[0]!.medida.stats.TotalNumberOfHits)
    app.voltarMedidas(chave)
    expect((await app.lista()).fotos.map((f) => f.medida)).toEqual(antes.fotos.map((f) => f.medida))
  })
  it('anotar e apagar', async () => {
    const f = (await app.lista()).fotos
    app.anotar(f[0]!.id, '  troquei a arma ')
    app.apagar(f[1]!.id)
    const g = (await app.lista()).fotos
    expect(g).toHaveLength(2)
    expect(g[0]!.nota).toBe('troquei a arma')
    expect(() => app.comparar(f[0]!.id, f[1]!.id)).toThrow('não está mais')
    expect(logs.some((l) => /^ERRO/.test(l))).toBe(false)
  })
})
