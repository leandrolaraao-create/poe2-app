// E1 (plano de evolução, 13/12/2026): defeitos achados nos comparativos da Gemling, cada um com o caso que o mostrou.
import { hasTestEngine, testEnginePaths } from './enginePaths'
import { readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { EngineProcess } from '../src/main/engine/EngineProcess'

const gemlingXml = () => readFileSync(join(resolve(__dirname, 'golden'), 'builds', 'gemling-totem.xml'), 'utf8')

describe.skipIf(!hasTestEngine())('E1: defeitos (motor)', () => {
  const a = new EngineProcess(testEnginePaths(), 300000)
  beforeAll(async () => { await a.start() }, 120000)
  afterAll(async () => { await a.stop() })

  it('o número do grupo não muda quando a skill dada por um nó (ou item) sai da lista', async () => {
    await a.request('load_xml', { xml: gemlingXml() })
    const gg = await a.request('gem_groups', {})
    const dado = gg.groups.find((g) => (g.source ?? '').startsWith('Tree:'))!
    const depois = gg.groups.find((g) => g.index === dado.index + 1)!
    expect(depois, 'precisa de um grupo depois do grupo dado pelo nó').toBeTruthy()
    const nome = depois.gems.find((m) => !m.support)!.name
    // o app guarda o número (lido acima) e usa numa medida
    await a.request('tree_measure', { tracks: [{ group: depois.index, active: 1 }], pesos: { dano: 0.5, defesa: 0.5 }, metas: {} })
    // o nó que dá a skill sai: o PoB tira o grupo dele e os de depois sobem uma posição
    const no = Number(dado.source!.slice(5))
    await a.request('tree_dealloc', { id: no })
    // o mesmo número continua apontando para a mesma skill
    await a.request('set_main_skill', { group: depois.index, active: 1 })
    const s = await a.request('summary', {})
    expect(s.mainSkill?.name).toContain(nome)
    // e depois de ler a lista de novo, vale o número novo
    const gg2 = await a.request('gem_groups', {})
    expect(gg2.groups.find((g) => g.gems.some((m) => m.name === nome))!.index).toBe(depois.index - 1)
  }, 120000)
})

describe('E1: ascensão do zero não fica trocando dois nós que se excluem', () => {
  it('nó que volta na mesma rodada encerra a parte (antes ia até o teto de 80 passos)', async () => {
    const { runTreeAuto } = await import('../src/shared/treeAuto')
    let n = 0
    // pegar um solta o outro sem gastar ponto: o motor alterna 101, 102, 101, ...
    const req = (async (cmd: string, p: { asc?: boolean }) => {
      if (cmd === 'tree_auto_step' && p.asc) return { done: false, id: n++ % 2 ? 102 : 101, cost: 0, path: [], after: {}, dps: [] }
      return { done: true, reason: 'nenhum nó melhora a nota' }
    }) as never
    const r = await runTreeAuto(req, { budget: 0, ascBudget: 8, tracks: [], pesos: { dano: 0.5, defesa: 0.5 }, metas: {} })
    expect(r.passos.map((p) => p.id)).toEqual([101, 102, 101])
    expect(r.motivoAsc).toMatch(/se excluem/)
  })
})

describe.skipIf(!hasTestEngine())('E1: Spell Totem exige 3 cargas (o PoB não confere)', () => {
  const a = new EngineProcess(testEnginePaths(), 300000)
  beforeAll(async () => { await a.start() }, 120000)
  afterAll(async () => { await a.stop() })
  it('acha a exigência no dado da gema e o Ancestral Bond pego; sem ele, o aviso cita o nó', async () => {
    const { travaCargas } = await import('../src/shared/cargas')
    await a.request('load_xml', { xml: gemlingXml() })
    const r = await a.request('exige_cargas', { tracks: [{ group: 1, active: 2 }] })
    expect(r.skills).toEqual([{ group: 1, skill: 'Spell Totem', cargas: 3 }])
    expect(travaCargas(r).lock).toEqual(r.nos)
    expect((r.nos as number[]).length).toBe(1)
    await a.request('tree_dealloc', { id: (r.nos as number[])[0]! })
    const r2 = await a.request('exige_cargas', { tracks: [{ group: 1, active: 2 }] })
    const t = travaCargas(r2)
    expect(t.lock).toEqual([])
    expect(t.aviso).toMatch(/Spell Totem exige 3 cargas.*Ancestral Bond/)
  }, 120000)
  it('skill sem exigência: nada a travar', async () => {
    const { travaCargas } = await import('../src/shared/cargas')
    expect(travaCargas({ skills: [], nos: [], candidatos: [] })).toEqual({ lock: [] })
  })
})

describe.skipIf(!hasTestEngine())('E1: build salva na árvore 0.5', () => {
  const a = new EngineProcess(testEnginePaths(), 300000)
  beforeAll(async () => { await a.start() }, 120000)
  afterAll(async () => { await a.stop() })
  it('o resumo diz a versão da árvore; converter passa para a mais nova e lista os nós que saíram', async () => {
    const s = await a.request('load_xml', { xml: gemlingXml() })
    expect(s.arvore).toEqual({ atual: '0_5', ultima: '1_0' })
    const c = await a.request('tree_convert', {})
    expect(c.arvore).toEqual({ atual: '1_0', ultima: '1_0' })
    expect(c.conversao!.de).toBe('0_5')
    expect((c.conversao!.perdidos as { name: string }[]).length).toBeGreaterThan(0)
    // o nível do personagem não cai junto com os nós (a build usa o nível automático do PoB)
    expect(c.level).toBe(s.level)
    // de novo: nada muda
    const c2 = await a.request('tree_convert', {})
    expect(c2.conversao!.perdidos).toEqual([])
  }, 120000)
})
