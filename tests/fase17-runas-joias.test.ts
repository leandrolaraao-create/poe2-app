// Fase 17 (parte 2): runas e joias no craft. Dados do jogo, conta, próximo passo e a medida na build (motor de verdade).
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { hasTestEngine, testEnginePaths } from './enginePaths'
import { EngineProcess } from '../src/main/engine/EngineProcess'
import { medir } from '../src/main/precos/MedirCraft'
import { caminhos, comparar, Craft, custoRunas, filtrosPronto, lerItem, proximoPasso, runasPostas, type CraftDados, type PlanoCraft } from '../src/shared/craft'
import { pesosDe } from '../src/shared/nota'

const ler = (f: string) => JSON.parse(readFileSync(join(__dirname, '..', f), 'utf8'))
const c = new Craft(ler('data/craft/craft.json') as CraftDados)
const runa = (n: string) => c.dados.runas.find((r) => r.n[0] === n)!.id
const emocao = (n: string) => c.dados.essencias.find((e) => e.n[0] === n)!
const preco = (n: string) => ({ 'Orb of Transmutation': 0.01, 'Regal Orb': 0.1, 'Exalted Orb': 1, 'Liquid Paranoia': 3, 'Greater Iron Rune': 0.5 } as Record<string, number>)[n]
const texto = (o: { base: string; mods?: string[]; runas?: string[]; encaixes?: number; extra?: string; rar?: string }) => [
  'Item Class: X', `Rarity: ${o.rar ?? 'Rare'}`, 'Dusk Knot', o.base, '--------', ...(o.encaixes ? [`Sockets: ${'S '.repeat(o.encaixes)}`, '--------'] : []), 'Item Level: 80', '--------',
  ...(o.runas?.length ? [...o.runas.map((r) => `${r} (rune)`), '--------'] : []),
  ...(o.mods ?? []).flatMap((id) => { const m = c.mod(id)!; return [`{ ${m.g === 'P' ? 'Prefix' : 'Suffix'} Modifier "${m.n[0]}" (Tier: 1) }`, ...m.t.map((t) => t.replace(/\((-?[\d.]+)-(-?[\d.]+)\)/g, '$1($1-$2)'))] }),
  ...(o.extra ? ['--------', o.extra] : [])
].join('\n')
const plano = (p: Partial<PlanoCraft> & { base: string }): PlanoCraft => ({ ilvl: 80, mods: [], nivel: 0, ...p })
const passo = (p: PlanoCraft, t: string) => proximoPasso(c, p, lerItem(c, t)!)

describe('joias: dados', () => {
  it('mod de joia só nasce em joia, e mod de equipamento não nasce em joia', () => {
    for (const b of c.dados.bases.filter((x) => x.j)) {
      const p = c.possiveis(b, 100)
      expect(p.length, b.n[0]).toBeGreaterThan(20)
      expect(p.every((m) => m.j), b.n[0]).toBe(true)
    }
    expect(c.possiveis(c.base('Iron Ring')!, 100).some((m) => m.j)).toBe(false)
    expect(c.nasce(c.mod('JewelAttackDamage')!, c.base('Time-Lost Ruby')!)).toBe(false)
  })
  it('cada emoção líquida garante o mod da joia certa; com dois resultados possíveis, não garante nenhum', () => {
    const p = emocao('Liquid Paranoia')
    expect(c.resultado(p, c.base('Ruby')!).mods.map((m) => m.id)).toEqual(['JewelAttackDamage'])
    expect(c.resultado(p, c.base('Sapphire')!).mods.map((m) => m.id)).toEqual(['JewelCastSpeed'])
    expect(c.resultado(p, c.base('Diamond')!).mods).toEqual([])
    expect(c.resultado(p, c.base('Time-Lost Ruby')!).mods).toEqual([])
    expect(c.resultado(p, c.base('Iron Ring')!).mods).toEqual([])
    expect(c.resultado(emocao('Potent Liquid Contempt'), c.base('Ruby')!).mods).toHaveLength(2)
    expect(c.garantem(c.mod('CraftedJewelAdditionalSuffixAllowed')!, c.base('Ruby')!)).toEqual([])
  })
})

describe('joias: conta e próximo passo', () => {
  const [P1, P2, P3] = c.possiveis(c.base('Ruby')!, 100, 'P').filter((m) => m.id !== 'JewelAttackDamage').map((m) => m.id) as [string, string, string]
  const [S1, S2] = c.possiveis(c.base('Ruby')!, 100, 'S').map((m) => m.id) as [string, string]
  it('joia rara: 2 prefixos e 2 sufixos', () => {
    expect(c.problemas(plano({ base: 'Ruby', mods: [P1, P2, S1, S2] }))).toEqual([])
    expect(c.problemas(plano({ base: 'Ruby', mods: [P1, P2, P3] })).join()).toContain('no máximo 2 prefixos')
  })
  it('emoção garante; o teto de tentativas usa os 2 lugares que sobram', () => {
    const k = caminhos(c, plano({ base: 'Ruby', mods: ['JewelAttackDamage', S1] }), 0, preco)
    expect(k.map((x) => x.titulo)).toEqual(['Liquid Paranoia', 'Sem emoção líquida'])
    expect(k[0]!.custoCerto).toBeCloseTo(3.11)
    expect(k[0]!.livres).toBe(2)
    // sobram 12,89 ex: 2 Exalted e depois recomeçar a (3,11 + 2) / 2 = 2,555 ex
    expect(comparar(k[0]!, 16).usos).toBe(2 + 4)
  })
  it('emoção não usa o presságio Crystallisation (o texto dele só fala de liga e essência)', () => {
    const p = plano({ base: 'Ruby', mods: ['JewelAttackDamage', S1], garantida: emocao('Liquid Paranoia').id })
    const r = passo(p, texto({ base: 'Ruby', mods: [P1, S1] }))
    expect(r.usar).toEqual(['Liquid Paranoia'])
    expect(r.linhas.join()).toContain('RISCO: 1 dos 2')
    expect(passo(p, texto({ base: 'Ruby', mods: ['JewelAttackDamage', S1] })).palavra).toBe('PRONTO')
  })
  it('2 prefixos já enchem o lado', () => {
    const r = passo(plano({ base: 'Ruby', mods: [P1] }), texto({ base: 'Ruby', mods: [P2, P3] }))
    expect(r.usar).toEqual(['Orb of Annulment'])
    expect(r.linhas.join()).toContain('os 2 prefixos')
  })
  it('busca no trade: os filtros das joias existem na lista oficial', () => {
    const ids = new Map((ler('data/trade2/stats-en.json') as { result: { entries: { id: string; text: string }[] }[] }).result.flatMap((g) => g.entries.map((e) => [e.id, e.text] as const)))
    const fora = c.dados.mods.filter((m) => m.j && m.w.length).flatMap((m) => filtrosPronto(c, { base: 'Ruby', ilvl: 1, mods: [m.id] }, ids).fora)
    if (fora.length) console.log('fora do trade:', fora)
    expect(fora.length).toBeLessThan(5)
  })
})

describe('runas', () => {
  const elmo = c.dados.bases.find((b) => b.c === 'Helmet')!.n[0], ferro = runa('Greater Iron Rune')
  const vida = c.possiveis(c.base(elmo)!, 80, 'P')[0]!.id
  it('efeito pelo tipo da base; anel não tem encaixe', () => {
    expect(c.efeitoRuna(c.runa(ferro)!, c.base(elmo)!)!.t).toEqual(['18% increased Armour, Evasion and Energy Shield'])
    expect(c.efeitoRuna(c.runa(ferro)!, c.dados.bases.find((b) => b.c === 'Wand')!)!.t).toEqual(['50% increased Spell Damage'])
    expect(c.runasDa(c.base('Iron Ring')!)).toEqual([])
    expect(c.problemas(plano({ base: 'Iron Ring', runas: [ferro] })).join()).toContain('não tem encaixe')
  })
  it('limites do jogo: por runa e por grupo', () => {
    const b = c.base(elmo)!
    const anc = c.runasDa(b).filter((x) => x.r.lt === 'Ancient Augment')
    if (anc.length > 1) expect(c.problemasRunas(b, [anc[0]!.r.id, anc[1]!.r.id]).join()).toContain('Ancient Augment')
    const um = c.runasDa(b).find((x) => x.r.l === 1 && !x.r.lt)!
    expect(c.problemasRunas(b, [um.r.id, um.r.id]).join()).toContain('limite de 1')
    expect(c.problemasRunas(b, [ferro, ferro])).toEqual([])
    expect(c.problemasRunas(b, Array(b.e! + 1).fill(ferro)).join()).toContain('no máximo')
  })
  it('custo das runas: soma com repetição; sem preço = sem dado', () => {
    expect(custoRunas(c, plano({ base: elmo, runas: [ferro, ferro] }), preco)!.total).toBe(1)
    expect(custoRunas(c, plano({ base: elmo, runas: [ferro] }), () => undefined)!.total).toBeUndefined()
    expect(custoRunas(c, plano({ base: elmo }), preco)).toBeUndefined()
  })
  it('depois dos mods: abre encaixe, encaixa e confere a soma que o jogo mostra', () => {
    const p = plano({ base: elmo, mods: [vida], runas: [ferro, ferro] })
    const e = (encaixes: number, runas: string[] = [], extra?: string) => passo(p, texto({ base: elmo, mods: [vida], encaixes, runas, extra }))
    expect(e(1).usar).toEqual(["Artificer's Orb"])
    expect(e(2)).toMatchObject({ palavra: 'ENCAIXE AS RUNAS', usar: ['Greater Iron Rune', 'Greater Iron Rune'] })
    expect(e(2, ['18% increased Armour, Evasion and Energy Shield']).palavra).toBe('ENCAIXE AS RUNAS')
    expect(e(2, ['36% increased Armour, Evasion and Energy Shield']).palavra).toBe('PRONTO')
    expect(e(1, [], 'Corrupted').palavra).toBe('NÃO SERVE')
    expect(e(2, [], 'Corrupted').palavra).toBe('ENCAIXE AS RUNAS')
    // faltando mod, a runa espera
    expect(passo(p, texto({ base: elmo, mods: ['FireResist1'], encaixes: 2 })).usar![0]).toBe('Exalted Orb')
  })
  it('cópia em português: não dá para conferir a runa, e o app diz', () => {
    const it = lerItem(c, readFileSync(join(__dirname, 'fixtures/ctrlc-ptbr/02-raro-elmo.txt'), 'utf8'))!
    expect([it.encaixes, it.runas.length]).toEqual([1, 1])
    expect(runasPostas(c, c.base(elmo)!, [ferro], it)).toBeUndefined()
  })
})

describe('ossos do Abyss', () => {
  const anel = c.base('Iron Ring')!
  const [u] = c.dados.mods.filter((m) => m.o && m.g === 'P' && c.ossosDe(m, anel, 80).some((o) => !o.tag) && c.pressagioSenhor(m, anel))
  const p = plano({ base: 'Iron Ring', mods: [u!.id, 'FireResist1'] })
  const com = (mods: string[]) => texto({ base: 'Iron Ring', mods }).replace(new RegExp(`\\{ (Prefix|Suffix) Modifier "(${c.dados.mods.filter((m) => m.o).map((m) => m.n[0]).filter((n, i, a) => a.indexOf(n) === i).join('|')})"`, 'g'), '{ Desecrated $1 Modifier "$2"')
  it('profanado nunca vem de moeda; o osso respeita classe, nível do item e nível do mod', () => {
    expect(c.possiveis(anel, 100).some((m) => m.o)).toBe(false)
    expect(c.ossosDe(u!, anel, 80).map((o) => o.n[0]).sort()).toEqual(['Altered Collarbone', 'Ancient Collarbone', 'Preserved Collarbone'])
    expect(c.ossosDe(u!, anel, 64)).toEqual([])
    const brecha = c.dados.mods.find((m) => m.o && m.w.some(([n]) => n === 'breach_desecration') && c.ossosDe(m, anel, 80).length)!
    expect(c.ossosDe(brecha, anel, 80).map((o) => o.n[0])).toEqual(['Altered Collarbone'])
    expect(c.ossosDe(u!, c.base('Ruby')!, 80)).toEqual([])
    expect(c.opcoes('Ruby', 80).filter((o) => o.soOsso).length).toBeGreaterThan(10)
  })
  it('só um profanado por item', () => {
    const dois = c.dados.mods.filter((m) => m.o && c.ossosDe(m, anel, 80).length && !m.f.some((f) => u!.f.includes(f)))[0]!
    expect(c.problemas(plano({ base: 'Iron Ring', mods: [u!.id, dois.id] })).join()).toContain('mais de um mod profanado')
    expect(c.problemas(p)).toEqual([])
  })
  it('conta: osso mais barato, 1 por item, chance sem dado', () => {
    const pr = (n: string) => ({ 'Preserved Collarbone': 2, 'Ancient Collarbone': 30 } as Record<string, number>)[n] ?? preco(n)
    const k = caminhos(c, plano({ base: 'Iron Ring', mods: [u!.id] }), 0, pr)[0]!
    expect(k.osso!.osso).toMatchObject({ nome: 'Preserved Collarbone', preco: 2 })
    const r = comparar(k, 10)
    expect([r.veredito, r.usos]).toEqual(['depende', 4]) // 10 / (0,11 + 2)
    expect(r.texto).toContain('sem dado')
    expect(comparar(caminhos(c, plano({ base: 'Iron Ring', mods: [u!.id] }), 0, preco)[0]!, 10).veredito).toBe('sem-dado')
  })
  it('próximo passo: osso, errado sai com Omen of Light, pronto', () => {
    expect(passo(p, com(['ColdResist1'])).usar![0]).toMatch(/Collarbone$/)
    const errado = c.dados.mods.find((m) => m.o && m.g === 'S' && c.ossosDe(m, anel, 80).length)!
    expect(passo(p, com(['ColdResist1', errado.id])).usar).toEqual(['Orb of Annulment', 'Omen of Light'])
    expect(passo(p, com(['FireResist1', u!.id])).palavra).toBe('PRONTO')
  })
})

describe('Genesis Tree', () => {
  it('aponta os nós do tipo do mod, sem nível mínimo acima do mod', () => {
    const am = c.dados.bases.find((b) => b.c === 'Amulet')!.n[0]
    const g = c.genesis(plano({ base: am, mods: ['FireResist8', 'Strength1'] }))!
    expect(g.presente).toBe('Ornate Wombgift')
    expect(g.mods[0]!.nos.map((n) => n.t)).toEqual(expect.arrayContaining(['Birthed Items always have a Fire Resistance Modifier', 'Birthed Items always have a Resistance Modifier']))
    expect(g.mods[0]!.nos.some((n) => /Cold|Prefix/.test(n.t))).toBe(false)
    expect(g.mods[1]!.nos.every((n) => (n.l ?? 0) <= 1)).toBe(true)
    expect(g.mods[1]!.nos.map((n) => n.n)).toContain('Inherited Talents: Strength')
    expect(c.genesis(plano({ base: 'Ruby', mods: ['JewelArmour'] }))).toBeUndefined()
  })
})

describe.skipIf(!hasTestEngine())('medir na build (motor)', () => {
  const engine = new EngineProcess(testEnginePaths(), 120000)
  beforeAll(async () => { await engine.start(); await engine.request('load_xml', { xml: readFileSync(join(__dirname, 'fixtures/build-a.xml'), 'utf8') }) }, 120000)
  afterAll(async () => { await engine.stop() })
  const req = engine.request.bind(engine) as typeof engine.request

  it('runa no elmo: a de resistência muda a resistência; a build volta igual', async () => {
    const antes = (await engine.request('summary', {})).stats
    const eq = await engine.request('equipped', {})
    const base = (Array.isArray(eq) ? eq : []).find((s) => s.slot === 'Helmet')!.item!.baseName!
    const prog: number[] = []
    const r = await medir(req, c, base, pesosDe('equilibrio', 50), { onProgress: (p) => prog.push(p.done), cancelled: () => prog.length > 4 })
    expect(r.slot).toBe('Helmet')
    const ls = Object.values(r.linhas)
    expect(ls.length).toBeGreaterThan(20)
    expect(ls.some((l) => l.extras.some((e) => e.includes('res.')))).toBe(true)
    expect((await engine.request('summary', {})).stats).toEqual(antes)
  }, 300000)
  it('mod de joia: medido numa joia encaixada na árvore', async () => {
    const js = await engine.request('joias_na_arvore', {})
    expect(Array.isArray(js) && js.length).toBeTruthy()
    let n = 0
    const r = await medir(req, c, 'Sapphire', pesosDe('equilibrio', 50), { cancelled: () => n++ > 1 })
    expect(r.slot).toMatch(/^Jewel/)
    expect(Object.values(r.linhas).some((l) => (l.dps ?? 0) !== 0 || l.extras.length)).toBe(true)
  }, 300000)
})
