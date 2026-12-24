import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { EngineProcess } from '../src/main/engine/EngineProcess'
import { HistoricoApp } from '../src/main/historico/HistoricoApp'
import { PatchApp } from '../src/main/patch/PatchApp'
import { PATCHES } from '../src/shared/data/patches'
import { cabe, cruzarPatch, motorTemPatch, quebraEntre, type Grafo, type PatchDados } from '../src/shared/patch'
import type { FotoConteudo } from '../src/shared/historico'
import type { ImportResult } from '../src/shared/ipc'
import { DEFAULT_SETTINGS } from '../src/main/settings/Settings'
import { hasTestEngine, testEnginePaths } from './enginePaths'

const v = (jogo: string, pobVersao: string) => ({ jogo, pob: 'x', pobVersao })
const vazio: PatchDados = { de: v('1.0.0', '0.26.0'), para: v('1.0.1', '0.28.0'), skills: [], semTexto: [], nos: [], mods: [], modsNovos: 0, bases: [], unicos: [], glossario: [], ligacoes: [], estados: {}, gemaIds: {} }
const build = (x: Partial<FotoConteudo>): FotoConteudo => ({ itens: [], grupos: [], nos: [], ...x })
const semGrafo: Grafo = { aplica: [], consome: [] }
const p101 = PATCHES.find((p) => p.para.jogo === '1.0.1.2.2')!

describe('fase 14: cruzar o patch com a build', () => {
  it('Contagion (patch 1.0.1 real): mostra a linha nova e a mudança vem da tabela do jogo', () => {
    const r = cruzarPatch(p101, build({ grupos: [{ ativas: [{ nome: 'Contagion', nivel: 5, qualidade: 0 }], suportes: [] }] }), semGrafo)
    const c = r.impactos.find((i) => i.lugar === 'habilidade')!
    expect(c).toMatchObject({ peca: 'Contagion', fonte: 'jogo' })
    expect(c.mais.some((l) => /^Spreads Poison to \d+ enemies$/.test(l))).toBe(true)
  })
  it('habilidade mostra só o nível da gema; mudança em outro nível não é impacto', () => {
    const p: PatchDados = { ...vazio, skills: [{ id: 'A', nome: 'Raio', gemas: ['Raio'], suporte: false, tipo: 'mudou', fonte: 'jogo', niveis: [{ n: [10, 20], menos: ['x 1'], mais: ['x 2'], campos: { custoMana: [9, 6] } }] }] }
    const com = (nivel?: number) => cruzarPatch(p, build({ grupos: [{ ativas: [{ nome: 'Raio', nivel }], suportes: [] }] }), semGrafo).impactos
    expect(com(12)[0]).toMatchObject({ menos: ['Custo de mana: 9', 'x 1'], mais: ['Custo de mana: 6', 'x 2'] })
    expect(com(5)).toEqual([])
    expect(com(undefined)[0]!.avisos[0]).toContain('sem dado do nível')
  })
  it('nó que saiu e ligação cortada só contam para quem os usa', () => {
    const shaper = p101.nos.find((n) => n.id === 18849)!
    expect(shaper).toMatchObject({ tipo: 'saiu', fonte: 'jogo' })
    const no = (id: number, nome: string) => ({ id, nome, tipo: 'Notable', stats: [] })
    const dois = cruzarPatch(p101, build({ nos: [no(18849, 'Shaper of Winter'), no(29398, 'Chill Duration')] }), semGrafo).impactos
    expect(dois.find((i) => i.no === 18849)!.avisos[0]).toContain('não existe mais')
    expect(dois.find((i) => i.no === 29398)!.avisos.join()).toContain('ligação com Shaper of Winter acabou')
    expect(cruzarPatch(p101, build({ nos: [no(29398, 'Chill Duration')] }), semGrafo).impactos).toEqual([])
  })
  it('linha de item: casa pela faixa antiga, no tipo de item certo, e avisa quando é ambígua', () => {
    expect(cabe('10% increased Cold Damage', '(8-12)% increased Cold Damage')).toBe(true)
    expect(cabe('13% increased Cold Damage', '(8-12)% increased Cold Damage')).toBe(false)
    expect(cabe('Adds 3 to 7 Fire Damage', 'Adds (2-4) to (6-9) Fire Damage')).toBe(true)
    const item = (slot: string, linhas: string[], base = 'Gold Ring', raridade = 'RARE') => ({ slot, nome: 'Item X', base, raridade, linhas, chave: 'k' })
    const mods: PatchDados['mods'] = [{ id: 'Cold1', onde: 'equipamento', tipo: 'mudou', menos: ['(8-12)% increased Cold Damage'], mais: ['(12-14)% increased Cold Damage'], antes: '(8-12)% increased Cold Damage', depois: '(12-14)% increased Cold Damage', fonte: 'jogo', ambiguo: true }]
    const r = (i: FotoConteudo['itens'][number]) => cruzarPatch({ ...vazio, mods }, build({ itens: [i] }), semGrafo).impactos
    expect(r(item('Ring 1', ['10% increased Cold Damage']))[0]!.avisos).toHaveLength(2)
    expect(r(item('Ring 1', ['20% increased Cold Damage']))).toEqual([])
    expect(r(item('Jewel', ['10% increased Cold Damage']))).toEqual([])
    expect(r(item('Ring 1', ['10% increased Cold Damage'], 'Gold Ring', 'UNIQUE'))).toEqual([])
  })
  it('grafo: sinergia nova só quando a build tem o par; removida só para quem usa a peça', () => {
    const p: PatchDados = { ...vazio, estados: { freeze: { en: 'Frozen' } }, gemaIds: { Gelo: ['GeloPlayer'] }, ligacoes: [
      { tipo: 'nova', papel: 'consome', estado: 'freeze', chave: 'item:trigger x when you hit a frozen enemy', texto: 'Trigger X when you Hit a Frozen enemy', fonte: 'pob' },
      { tipo: 'removida', papel: 'consome', estado: 'freeze', chave: 'no:7', texto: 'mais dano em congelados', nome: 'Nó Sete', fonte: 'jogo' }] }
    const grafo: Grafo = { aplica: [{ estado: 'freeze', chave: 'skill:GeloPlayer' }], consome: [] }
    const gelo = { grupos: [{ ativas: [{ nome: 'Gelo', nivel: 1 }], suportes: [] }] }
    expect(cruzarPatch(p, build({}), grafo).sinergias).toEqual([])
    expect(cruzarPatch(p, build(gelo), grafo).sinergias).toMatchObject([{ tipo: 'nova', naBuild: false, com: ['Gelo'] }])
    const comNo = cruzarPatch(p, build({ ...gelo, nos: [{ id: 7, nome: 'Nó Sete', tipo: 'Notable', stats: [] }] }), grafo).sinergias
    expect(comNo.map((s) => [s.tipo, s.naBuild])).toEqual([['removida', true], ['nova', false]])
  })
  it('motor em dia com o patch', () => {
    expect(motorTemPatch('0.26.0', vazio)).toBe(false)
    expect(motorTemPatch('0.28.0', vazio)).toBe(true)
    expect(motorTemPatch('0.30', vazio)).toBe(true)
    expect(motorTemPatch(undefined, vazio)).toBeUndefined()
    // o app converte as recompensas de missão da build antiga: 0.26 -> 0.28 deixou de quebrar a comparação
    expect(quebraEntre('0.26.0', '0.28.0')).toBeUndefined()
    expect(quebraEntre('0.28.0', '0.29.0')).toBeUndefined()
  })
})

describe.skipIf(!hasTestEngine())('fase 14: com o motor', () => {
  const xml = readFileSync(resolve(__dirname, 'fixtures/build-a.xml'), 'utf8')
  const pasta = mkdtempSync(join(tmpdir(), 'fase14-'))
  const nomes = { gema: (x: string) => x, no: (n: { nome: string }) => n.nome, linha: (x: string) => x }
  let e: EngineProcess
  let pob = '0.1.0'
  let st = { ...DEFAULT_SETTINGS }
  let hist: HistoricoApp
  beforeAll(async () => { e = new EngineProcess(testEnginePaths()); await e.start() })
  afterAll(() => { hist.fechar(); e.stop() })

  it('lê a build do motor, diz se as contas já têm o patch e lembra o que a pessoa viu', async () => {
    await e.request('load_xml', { xml })
    const app = new PatchApp({ arquivo: () => join(pasta, 'visto.json'), principal: () => e, pob: () => '0.26.0', nomes, log: () => {} })
    const r = await app.ver()
    expect(r.patches[0]!.para.jogo).toBe('1.0.1.2.2')
    expect(r).toMatchObject({ motorEmDia: false, visto: '' })
    app.marcarVisto()
    expect((await app.ver()).visto).toBe('1.0.1.2.2')
  })
  it('troca de motor: mede a mesma foto de novo; sem mudança real, os números são iguais; outra conta mudada = não compara', async () => {
    hist = new HistoricoApp({
      arquivo: () => join(pasta, 'h.sqlite'), paths: testEnginePaths, principal: () => e, origem: () => ({ kind: 'codigo-pob', importedAt: '' }), importado: () => xml,
      referencia: () => undefined, settings: () => st, pob: () => pob, condicoes: async () => {}, nomes, mudou: () => {}, progresso: () => {}, log: () => {}
    })
    const r: ImportResult = { summary: await e.request('load_xml', { xml }), source: { kind: 'codigo-pob', importedAt: '' } }
    await hist.importou(r)
    expect(await hist.impactoMotor()).toBeUndefined()
    pob = '0.2.0'
    const m = (await hist.impactoMotor())!
    expect(m).toMatchObject({ de: '0.1.0', para: '0.2.0' })
    expect(m.linhas.length).toBeGreaterThan(5)
    expect(m.linhas.filter((l) => l.antes !== l.depois)).toEqual([])
    st = { ...st, enemyType: 'None' }
    const outro = (await hist.impactoMotor())!
    expect(outro.linhas).toEqual([])
    expect(outro.aviso).toContain('alvo das contas')
  })
})
