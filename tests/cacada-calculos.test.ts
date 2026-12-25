import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { EngineProcess } from '../src/main/engine/EngineProcess'
import { tresCaminhos, type PacoteGrafo } from '../src/shared/pacotes'
import { hasTestEngine, testEnginePaths } from './enginePaths'

// Caçada de 25/12 nos cálculos e no otimizador: cada caso aqui dava número errado, ou que mudava sozinho, na 0.1.106.
const ler = (f: string): string => readFileSync(join(__dirname, '..', f), 'utf8')
const TITA = 'bench/builds/aftershock-titan-carnarius.xml'
const MONGE = 'bench/builds/monge-veneno.xml'
const RAXX = 'bench/builds/raxx-plant-oracle-endgame.xml'
const GUIA = 'tests/fixtures/dano-alvo/guia-ato1-nivel22.xml'
const COND = ler('src/shared/data/condicoes.json')
const grafo = JSON.stringify(JSON.parse(COND))

describe.skipIf(!hasTestEngine)('caçada nos cálculos', () => {
  let engine: EngineProcess
  const abrir = async (xml: string, chaves: Partial<Pick<typeof EngineProcess, 'potencial' | 'buildInteira' | 'missoes' | 'grafoCondicoes'>> = {}): Promise<void> => {
    const antes = { potencial: EngineProcess.potencial, buildInteira: EngineProcess.buildInteira, missoes: EngineProcess.missoes, grafoCondicoes: EngineProcess.grafoCondicoes }
    Object.assign(EngineProcess, chaves)
    engine = new EngineProcess(testEnginePaths(), 120000)
    try { await engine.start() } finally { Object.assign(EngineProcess, antes) }
    if (xml) await engine.request('load_xml', { xml })
  }
  const stats = async (): Promise<Record<string, number>> => (await engine.request('summary', {})).stats as Record<string, number>
  const principal = async (): Promise<{ group: number; active: number }[]> => {
    const s = await engine.request('skills', {})
    return [{ group: s.mainGroup!, active: s.groups.find((g) => g.index === s.mainGroup)!.mainActive ?? 1 }]
  }
  afterEach(async () => { await engine?.stop() })

  it('build inteira: reabrir a mesma build dá o mesmo dano (skills do outro conjunto de armas não somem)', async () => {
    await abrir(ler(TITA), { buildInteira: true })
    const a = await engine.request('summary', {})
    const lista = await engine.request('skills', {})
    await engine.request('load_xml', { xml: (await engine.request('export_xml', {})).xml })
    const b = await engine.request('summary', {})
    expect(b.stats.CombinedDPS).toBeCloseTo(a.stats.CombinedDPS as number, 3)
    expect((await engine.request('skills', {})).groups.map((g) => g.actives.length)).toEqual(lista.groups.map((g) => g.actives.length))
    // Volcanic Steps e Volcanic Eruption saem do Ancestral Cry, que está no outro conjunto
    expect(lista.groups.find((g) => g.actives.some((x) => x.name === 'Volcanic Steps'))).toBeTruthy()
  }, 120000)

  it('regravar o grupo de gemas sem mudar nada não muda o dano (parte, estágios, conjunto de números)', async () => {
    await abrir(ler(MONGE))
    const antes = await stats()
    for (const g of (await engine.request('gem_groups', {})).groups) {
      if (g.source || !g.gems.length || g.gems.some((x) => !x.known)) continue
      await engine.request('gem_group_set', { group: g.index, gems: g.gems.map((x) => ({ id: x.id!, level: x.level!, quality: x.quality! })) })
    }
    expect((await stats()).CombinedDPS).toBeCloseTo(antes.CombinedDPS!, 3)
  }, 120000)

  it('gema corrompida com qualidade acima de 20 continua editável; gema nova continua até 20', async () => {
    const xml = ler(TITA).replace(/(<Gem [^>]*nameSpec="Sunder"[^>]*quality=")\d+(")/, '$123$2')
    await abrir(xml)
    const g = (await engine.request('gem_groups', {})).groups.find((x) => x.gems[0]?.quality === 23)!
    const gems = g.gems.map((x) => ({ id: x.id!, level: x.level!, quality: x.quality! }))
    await engine.request('gem_group_set', { group: g.index, gems })
    expect((await engine.request('gem_groups', {})).groups[g.index - 1]!.gems[0]!.quality).toBe(23)
    await expect(engine.request('gem_group_set', { group: g.index, gems: [{ ...gems[0]!, quality: 24 }] })).rejects.toThrow(/qualidade/)
    await expect(engine.request('gem_group_set', { gems: [{ ...gems[0]!, quality: 21 }] })).rejects.toThrow(/qualidade/)
  }, 120000)

  it('calibração e "por que esse número?" não mudam a build', async () => {
    await abrir(ler(TITA), { missoes: true })
    const antes = await stats()
    await engine.request('calibracao', { seconds: 60 })
    expect(await stats()).toEqual(antes)
    const { xml } = await engine.request('export_xml', {})
    await engine.request('explain', { stat: 'CombinedDPS' })
    expect((await engine.request('export_xml', {})).xml).toBe(xml)
  }, 120000)

  it('suportes automáticos não deixam a build sem atributo (o PoB pede 5 por suporte)', async () => {
    await abrir(ler(TITA), { missoes: true })
    const tracks = await principal()
    await engine.request('support_auto_prepare', { tracks })
    for (let i = 0; i < 5; i++) {
      const r = await engine.request('support_auto_step', { tracks, metas: { res: ['Fire', 'Cold', 'Lightning'], req: true }, pesos: { dano: 0.7, defesa: 0.3 }, slots: 5, linhagem: true })
      if (r.done) break
    }
    const s = await stats()
    for (const a of ['Str', 'Dex', 'Int']) expect(s[a]!, a).toBeGreaterThanOrEqual(s[`Req${a}`] ?? 0)
  }, 120000)

  it('árvore automática experimenta o atributo dos nós do caminho (meta de mana pega Inteligência)', async () => {
    await abrir(ler(GUIA), { missoes: true })
    const r = await engine.request('tree_auto_step', { tracks: await principal(), metas: { mana: 20000 }, pesos: { dano: 0.5, defesa: 0.5 }, budget: 6, maxDist: 4 })
    // o destino é um notável (sem escolha); os nós de atributo do caminho dão mais mana com Inteligência (3)
    expect(r).toMatchObject({ done: false, modo: 'meta', attr: 3 })
    const no = (await engine.request('tree_state', {})).nodes.find((n) => n.id === r.id)!
    expect(no.attribute).toBeFalsy()
  }, 120000)

  it('Potencial: o motor que nasce com o grafo de condições dá o mesmo antes e depois de conferir um item', async () => {
    await abrir(ler(RAXX), { potencial: true, grafoCondicoes: grafo })
    const antes = await stats()
    await engine.request('conditions_keys', { data: grafo, raw: 'Rarity: NORMAL\nGold Ring' })
    expect((await stats()).CombinedDPS).toBeCloseTo(antes.CombinedDPS!, 3)
  }, 120000)

  it('combos: o dano medido é o da habilidade, sem somar o da peça; gema que o PoB desliga não vira combo', async () => {
    await abrir('', { potencial: true, buildInteira: true, missoes: true })
    const druida = (await engine.request('classes', {})).classes.find((c) => c.name === 'Druid')!
    await engine.request('new_build', { classId: druida.id, ascendClassId: 0, level: 12 })
    await engine.request('gem_group_set', { gems: [{ id: 'Metadata/Items/Gems/SkillGemContagion', level: 1, quality: 0 }] })
    const r = await engine.request('pacotes_grafo', { tracks: [{ group: 1, active: 1 }], condData: grafo })
    const l = Array.isArray(r.pacotes) ? r.pacotes : []
    expect(l.length).toBeGreaterThan(0)
    // antes: Freezing Trap + Contagion dava +3.889% (o dano da armadilha entrava como ganho do Contagion)
    for (const c of l) expect(c.real.dps!, c.pecas.map((x) => x.nome).join(' + ')).toBeLessThan(500)
    // a build está sem arma: Escape Shot (arco) não produz nada
    expect(l.flatMap((c) => c.pecas.map((x) => x.nome))).not.toContain('Escape Shot')
    for (const c of l) expect(c.tudoLigado!.dpsSeg!).toBeGreaterThanOrEqual(c.real.dpsSeg! - 1e-6)
  }, 120000)

  it('únicos: não põe arma que a habilidade principal não usa, nem mede outra skill no lugar dela', async () => {
    await abrir(ler(MONGE), { potencial: true, buildInteira: true, missoes: true })
    const tracks = await principal()
    const antes = (await engine.request('summary', {})).mainSkill!
    expect(antes.disableReason).toBeFalsy()
    await engine.request('unique_auto_prepare', { slots: ['Weapon 1', 'Weapon 2'], range: 0.5 })
    // antes: Matsya (bastão) entrava no lugar do arco e o dano da build ia a 0
    for (let i = 0; i < 4; i++) {
      const p = await engine.request('unique_auto_step', { tracks, metas: { res: ['Fire', 'Cold', 'Lightning'], req: true, spirit: 0 }, pesos: { dano: 0.5, defesa: 0.5 } })
      if (p.done) break
    }
    const s = await engine.request('summary', {})
    expect(s.mainSkill!.name).toBe(antes.name)
    expect(s.mainSkill!.disableReason).toBeFalsy()
    expect(s.stats.CombinedDPS as number).toBeGreaterThan(0)
  }, 120000)

  it('únicos: testar uma joia não solta nós da árvore', async () => {
    await abrir(ler('bench/builds/infernalist-lacaios-minionliger-poeninja.xml'), { potencial: true, buildInteira: true, missoes: true })
    const tracks = await principal()
    const pegos = async (): Promise<number[]> => (await engine.request('tree_state', {})).nodes.filter((n) => n.alloc).map((n) => n.id).sort((a, b) => a - b)
    const antes = await pegos()
    await engine.request('unique_auto_prepare', { slots: [], jewels: true, range: 0.5 })
    let ultimo: Record<string, number> | undefined
    for (let i = 0; i < 4; i++) {
      const p = await engine.request('unique_auto_step', { tracks, metas: { res: ['Fire', 'Cold', 'Lightning'], req: true, spirit: 0 }, pesos: { dano: 0.5, defesa: 0.5 } })
      if (p.done) break
      ultimo = p.after as Record<string, number>
    }
    // antes: a joia testada tirava a que segura nós fora do caminho, e desfazer o teste não os pegava de volta
    expect(await pegos()).toEqual(antes)
    if (ultimo) expect((await stats()).CombinedDPS).toBeCloseTo(ultimo.CombinedDPS!, 3)
  }, 240000)
})

describe('3 caminhos', () => {
  const p = (estado: string, dps: number, defesa: number, porCusto: number): PacoteGrafo => ({ estado, var: estado, rotulo: estado, pecas: [], pontos: 1, encaixes: 0, real: { dps, defesa, dpsSeg: 100 }, porCusto })
  it('lê a variação em %: +30% entra mesmo que a build dê milhares de dano, −20% não', () => {
    const r = { pacotes: [p('a', 30, 0, 30), p('a', 25, 0, 25), p('b', -20, 50, 90), p('c', 2, 0, 2), p('d', 0, 40, 1), p('e', 5, 0, 5)], cortados: { dano: 0, defesa: 0 }, minDano: 100, minDefesa: 100, medidas: 6, estadosOlhados: 5 }
    expect(tresCaminhos(r).map((x) => x.estado)).toEqual(['a', 'e', 'c'])
    expect(tresCaminhos(undefined)).toEqual([])
  })
})
