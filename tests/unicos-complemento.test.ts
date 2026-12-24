import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { EngineProcess } from '../src/main/engine/EngineProcess'
import { hasTestEngine, testEnginePaths } from './enginePaths'

// 0.1.91 (P0b parte 3): complemento de únicos só com texto de item real (Ctrl+C do jogo ou anúncio do trade).
describe.skipIf(!hasTestEngine())('complemento de únicos', () => {
  const e = new EngineProcess(testEnginePaths(), 300000)
  const req = ((c: string, p: object) => e.request(c as never, p as never)) as any
  const ctrlc = readFileSync(join(__dirname, 'fixtures', 'ctrlc-en', '01-unico-varinha.txt'), 'utf8')
  beforeAll(async () => { await e.start(); await req('load_xml', { xml: readFileSync(join(__dirname, 'fixtures', 'build-a.xml'), 'utf8') }) }, 300000)
  afterAll(() => e.stop())

  it('recusa: único que o PoB já tem, item que não é único, fonte que não é Ctrl+C nem trade', async () => {
    const r = await req('unicos_complemento', { itens: [
      { fonte: 'ctrlc', texto: ctrlc },
      { fonte: 'ctrlc', texto: ctrlc.replace('Rarity: Unique', 'Rarity: Rare') },
      { fonte: 'print', texto: ctrlc }
    ] })
    expect(r.aceitos).toEqual([])
    expect(r.recusados.map((x: any) => x.motivo)).toEqual([
      'o PoB já tem este único (fica o do PoB)', 'não é único', 'fonte não aceita (só Ctrl+C do jogo ou anúncio do trade oficial)'
    ])
  }, 300000)

  // só para exercitar o caminho de entrada: o nome é trocado AQUI, no teste; nada disso vai para os dados do app
  it('aceita um único fora do PoB: entra na lista de únicos do otimizador com as linhas do texto', async () => {
    const nome = 'Teste Fora Do PoB'
    const r = await req('unicos_complemento', { itens: [{ fonte: 'ctrlc', texto: ctrlc.replace('Sanguine Diviner', nome) }] })
    expect(r.aceitos.map((x: any) => x.nome)).toEqual([nome])
    expect(r.aceitos[0].base).toBe('Bone Wand')
    const nomes = await req('unique_names', {})
    expect(JSON.stringify(nomes)).toContain(nome)
  }, 300000)
})
