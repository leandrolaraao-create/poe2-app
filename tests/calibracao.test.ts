import { existsSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { Calibracoes } from '../src/main/build/Calibracoes'
import { EngineProcess } from '../src/main/engine/EngineProcess'
import { bate, calibrar, filaDeRegras, lerNumero, medidaDe, naoLidasPara, type CalibracaoRaw, type HipoteseCal } from '../src/shared/calibracao'
import { hasTestEngine, testEnginePaths } from './enginePaths'

// PoB 0.28: como no app, a build antiga ganha as recompensas de missão que o PoB 0.26 ligava (os números daqui são dessa época)
EngineProcess.missoes = true

const raw = (o: Partial<CalibracaoRaw>): CalibracaoRaw => ({ group: 1, valores: {}, hipoteses: [], naoLidas: [], penalidade: -60, ...o })

describe('calibração: comparar', () => {
  it('lê o número como a pessoa digita', () => {
    expect(['1.176', '1.176,5', '3,1', '3.1', '77%', '0,8 s', '-12', '0.125', '1,176.5'].map(lerNumero)).toEqual([1176, 1176.5, 3.1, 3.1, 77, 0.8, -12, 0.125, 1176.5])
    expect(lerNumero(' ')).toBeUndefined()
    expect(lerNumero('abc')).toBeNaN()
  })
  it('folga é só a do arredondamento: 20 de vida a mais aparece', () => {
    expect(bate('Life', 1603, 1604)).toBe(true)
    expect(bate('Life', 1603, 1623)).toBe(false)
    expect(bate('dps', 137.6, 138)).toBe(true)
    expect(bate('dps', 105.95, 138)).toBe(false)
  })
  // números medidos no Emaranhar do Druida 19 (19/12): 105,95/s sem a mana cheia, 137,64/s com ela, o jogo mostra 138
  it('Emaranhar: aponta a mana cheia, que fecha a conta', () => {
    const v = calibrar(raw({ valores: { dps: 105.95 }, hipoteses: [
      { tipo: 'caixa', var: 'conditionCritRecently', rotulo: 'Have you Crit Recently?', ligar: true, valores: { dps: 112 } },
      { tipo: 'nivel', valor: 9, de: 8, valores: { dps: 119 } },
      { tipo: 'caixa', var: 'conditionFullMana', rotulo: 'Are you always on Full Mana?', ligar: true, valores: { dps: 137.64 } }
    ] }), { dps: '138' })
    expect(v.primeira?.h.var).toBe('conditionFullMana')
    expect(v.semExplicacao).toHaveLength(0)
  })
  it('a suspeita que explica mais números vem primeiro; a que estraga o que batia perde', () => {
    const h: HipoteseCal[] = [
      { tipo: 'caixa', var: 'a', rotulo: 'A', ligar: true, valores: { FireResist: 40, Life: 900 } },
      { tipo: 'penalidade', valor: -10, valores: { FireResist: 40, ColdResist: 35 } }
    ]
    const v = calibrar(raw({ valores: { FireResist: -10, ColdResist: -15, Life: 500 }, hipoteses: h }), { FireResist: '40', ColdResist: '35', Life: '500' })
    expect(v.primeira?.h.tipo).toBe('penalidade')
    expect(v.primeira?.titulo).toMatch(/Ato 2/)
    expect([v.batem, v.conferidas]).toEqual([1, 3])
  })
  it('sem suspeita que feche: diz que não fecha e puxa a linha não lida que fala do número', () => {
    const r = raw({ valores: { Life: 500, dps: 100 }, hipoteses: [{ tipo: 'nivel', valor: 9, de: 8, valores: { dps: 130 } }],
      naoLidas: [{ tipo: 'item', onde: 'Botas', linha: 'Gain 5 Life per thing' }, { tipo: 'item', onde: 'Botas', linha: 'Divine Flight' }] })
    const v = calibrar(r, { Life: '560', dps: '140' })
    expect(v.primeira).toBeUndefined()
    expect(v.linhas.find((l) => l.campo.chave === 'dps')?.suspeitas[0]).toMatchObject({ bate: false, valor: 130 })
    expect(v.semExplicacao.map((l) => l.campo.chave)).toEqual(['dps', 'Life'])
    const n = naoLidasPara(r, v.semExplicacao)
    expect(n.citam.map((x) => x.linha)).toEqual(['Gain 5 Life per thing'])
    expect(n.outras).toHaveLength(1)
  })
  it('listas vazias do Lua ({}) não quebram', () => {
    expect(calibrar(raw({ valores: { Life: 1 }, hipoteses: {}, naoLidas: {} }), { Life: '9' }).semExplicacao).toHaveLength(1)
  })
})

describe('calibração: medidas guardadas', () => {
  const novo = () => join(mkdtempSync(join(tmpdir(), 'cal-')), 'calibracoes.json')
  const med = (jogo: string) => { const r = raw({ skill: 'Bone Blast', valores: { dps: 32 } }); return medidaDe(r, calibrar(r, { dps: jogo }), { personagem: 'Druid', nivel: 19 }) }
  it('guarda, junta o que se repete na fila e apaga', () => {
    const c = new Calibracoes(novo(), () => ({ versaoApp: 'x' }))
    c.salvar(med('38')); c.salvar(med('38'))
    const l = c.salvar(med('32'))
    expect(l).toHaveLength(3)
    expect(filaDeRegras(l)).toMatchObject([{ chave: 'dps', skill: 'Bone Blast', vezes: 2 }])
    expect(c.apagar(l[0]!.id)).toHaveLength(2)
    expect(c.lista()).toHaveLength(2)
    expect(() => c.salvar({ linhas: [] })).toThrow()
  })
  it('arquivo estragado fica de lado, não é perdido', () => {
    const f = novo()
    writeFileSync(f, '{oops')
    const c = new Calibracoes(f, () => ({}))
    expect(c.salvar(med('38'))).toHaveLength(1)
    expect(existsSync(f)).toBe(true)
    expect(readdirSync(join(f, '..')).some((n) => n.includes('estragado'))).toBe(true)
  })
})

describe.skipIf(!hasTestEngine())('calibração no motor', () => {
  const e = new EngineProcess(testEnginePaths(), 120000)
  beforeAll(async () => { await e.start() }, 120000)
  afterAll(() => e.stop())
  const fix = (...p: string[]) => readFileSync(join(__dirname, 'fixtures', ...p), 'utf8')
  const hips = (r: CalibracaoRaw) => (Array.isArray(r.hipoteses) ? r.hipoteses : [])
  async function alvo(nome: string): Promise<{ group: number; active: number; painel?: { golpe: number; dps?: number } }> {
    const sk = await e.request('skills', {})
    for (const g of sk.groups) for (const a of g.actives) if (a.name === nome) return { group: g.index, active: a.index, painel: a.painel }
    throw new Error(`${nome} não está na build`)
  }

  it('só leitura: nada muda na build nem nas chaves, e o ponto de partida é o painel do jogo', async () => {
    await e.request('load_xml', { xml: fix('build-b.xml') })
    await e.request('set_como_jogo', { on: false })
    await e.request('set_potencial', { on: true })
    const s = await alvo('Spark')
    // a linha "como no painel do jogo" da lateral não conta as caixas do Potencial
    await e.request('set_potencial', { on: false })
    const semPot = (await alvo('Spark')).painel
    await e.request('set_potencial', { on: true })
    expect((await alvo('Spark')).painel!.dps).toBeCloseTo(semPot!.dps!, 4)
    const antes = JSON.stringify(await e.request('summary', {}))
    const r = await e.request('calibracao', { group: s.group, active: s.active })
    expect(JSON.stringify(await e.request('summary', {}))).toBe(antes)
    expect(r.skill).toBe('Spark')
    expect(r.parcial).toBeFalsy()
    // o mesmo número que a lateral mostra com a chave ligada e sem o Potencial
    await e.request('set_potencial', { on: false })
    await e.request('set_como_jogo', { on: true })
    const p = (await alvo('Spark')).painel
    await e.request('set_como_jogo', { on: false })
    expect(r.valores.dps).toBeCloseTo(p!.dps!, 4)
    // Zênite: desligar a mana cheia tira os 30%
    const mana = hips(r).find((h) => h.var === 'conditionFullMana')
    expect(mana?.ligar).toBe(false)
    expect(r.valores.dps! / mana!.valores.dps!).toBeCloseTo(1.3, 2)
  }, 120000)

  it('cada suspeita dá o mesmo número que a build mudada de verdade (penalidade, missões, condição)', async () => {
    const xml = fix('ritmo', 'terremoto-nivel22.xml')
    await e.request('load_xml', { xml })
    const r = await e.request('calibracao', {})
    await e.request('set_config', { name: 'resistancePenalty', value: -30 })
    const pen = await e.request('summary', {})
    await e.request('set_config', { name: 'resistancePenalty', value: null })
    expect(hips(r).find((h) => h.tipo === 'penalidade' && h.valor === -30)?.valores.FireResist).toBe(pen.stats.FireResist)
    // jogo no ato 2: sem as missões de depois; o app acha pela vida e pelo espírito
    const ate1 = hips(r).find((h) => h.tipo === 'missoes' && h.valor === 1)!
    const v = calibrar(r, { Life: String(ate1.valores.Life), Spirit: String(ate1.valores.Spirit), Str: String(r.valores.Str) })
    expect(v.primeira?.h).toMatchObject({ tipo: 'missoes', valor: 1 })
    expect(v.primeira?.explica).toEqual(['Life', 'Spirit'])
  }, 120000)

  it('ataque tem golpe e dano por segundo no painel (o PoB guarda por mão)', async () => {
    await e.request('load_xml', { xml: fix('ritmo', 'terremoto-nivel22.xml') })
    const r = await e.request('calibracao', {})
    const s = await alvo('Earthquake')
    expect(s.painel?.golpe).toBeGreaterThan(r.valores.golpeMin!)
    expect(r.valores.golpeMax).toBeGreaterThan(r.valores.golpeMin!)
    expect(r.valores.critico).toBeGreaterThan(0)
  }, 120000)

  it('gema desatualizada: com o número do nível de cima, a primeira suspeita é o nível', async () => {
    await e.request('load_xml', { xml: fix('build-a.xml') })
    const r = await e.request('calibracao', {})
    const h = hips(r).find((x) => x.tipo === 'nivel' && x.valor! > x.de!)!
    const v = calibrar(r, { dps: String(Math.round(h.valores.dps!)), golpeMax: String(h.valores.golpeMax), custoMana: String(h.valores.custoMana), Life: String(r.valores.Life) })
    expect(v.primeira?.h).toMatchObject({ tipo: 'nivel', valor: h.valor })
  }, 120000)
})
