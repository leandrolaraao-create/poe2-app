// Erros de tela achados no app aberto (25/12): build que some ao reabrir, "Druid None", números com ponto, textos.
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { UltimaBuild } from '../src/main/build/UltimaBuild'
import { GuiaSeguido } from '../src/main/build/GuiaSeguido'
import { estadoNome } from '../src/shared/danoAlvo'
import { gameNumPar, numCasas, setNumeroExato } from '../src/shared/numFormat'
import { ascensaoDe, classeTxt } from '../src/shared/personagem'

describe('telas 0.1.105', () => {
  it('guarda e lê a última build, e não trava com arquivo ausente ou estragado', () => {
    const f = join(mkdtempSync(join(tmpdir(), 'ub-')), 'ultima-build.json')
    const u = new UltimaBuild(f)
    expect(u.ler()).toBeUndefined()
    const g = { xml: '<PathOfBuilding2/>', source: { kind: 'codigo-pob' as const }, importedXml: '<PathOfBuilding2/>', importedSource: { kind: 'codigo-pob' as const } }
    u.guardar(g as never)
    expect(new UltimaBuild(f).ler()).toEqual(g)
    writeFileSync(f, '{"xml":')
    expect(new UltimaBuild(f).ler()).toBeUndefined()
  })
  it('guarda o guia seguido, apaga ao parar e ignora arquivo estragado', () => {
    const f = join(mkdtempSync(join(tmpdir(), 'gs-')), 'guia-seguido.json')
    const s = new GuiaSeguido(f)
    expect(s.ler()).toBeUndefined()
    const g = { fonte: { tipo: 'etapas' as const, nome: 'Guia', etapas: [{ nome: 'ACT 1', dados: { passives: [] } }], escolhida: 0, nivel: 12 }, skill: 'Entangle' }
    s.guardar(g)
    expect(new GuiaSeguido(f).ler()).toEqual(g)
    s.guardar()
    s.guardar() // parar de novo não dá erro
    expect(s.ler()).toBeUndefined()
    writeFileSync(f, '{"fonte":{"tipo":"etapas","nome":"x","etapas":[]}}')
    expect(s.ler()).toBeUndefined()
  })
  it('classe sem ascensão não mostra "None"', () => {
    expect(classeTxt({ className: 'Druid', ascendancy: 'None' })).toBe('Druid')
    expect(classeTxt({ className: 'Druid', ascendancy: 'Oracle' })).toBe('Druid Oracle')
    expect(ascensaoDe('None')).toBeUndefined()
  })
  it('casas com vírgula, e as casas aparecem quando os inteiros são iguais', () => {
    expect(numCasas(0.94, 1)).toBe('0,9')
    expect(numCasas(-1.5, 1)).toBe('−1,5')
    setNumeroExato(false)
    expect(gameNumPar(3.1, 2.51)).toEqual(['3,10', '2,51'])
    expect(gameNumPar(100, 250)).toEqual(['100', '250'])
    setNumeroExato(true)
  })
  it('estado do inimigo pelo nome do jogo', () => {
    expect(estadoNome('chill')).toBe('Chill')
    expect(estadoNome(undefined)).toBeUndefined()
  })
})
