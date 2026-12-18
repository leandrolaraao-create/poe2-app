// Varredura por mecânica (Leandro 18/12/2026): únicos até o nível da etapa e nós da árvore que tocam as mecânicas da
// skill X, em 4 tipos (mais dano, mais vezes/mais forte, espalhar, liga a mecânica), medidos no PoB; linha que o PoB não
// lê fica "sem dado". Builds: Monge Poisonburst do banco de provas (o PoB não dá veneno à skill: Plaguefinger "liga"
// o veneno) e o Druida do Fuzilamento até o 22 (ignição: Cracklecreep espalha a ignição, linha que o PoB não lê).
import { hasTestEngine, testEnginePaths } from './enginePaths'
import { readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { EngineProcess } from '../src/main/engine/EngineProcess'
import { lista, medidaTxt, motivo, porTipo, type UnicoVarredura } from '../src/shared/varredura'

const fx = (n: string) => readFileSync(join(resolve(__dirname, 'fixtures', 'varredura'), n), 'utf8')

describe('varredura: funções da tela', () => {
  const base = { nome: 'X', tipos: [4], mecanicas: ['Poison'], semDado: false, nivel: 0, linhas: [{ linha: '25% chance to Poison on Hit', lida: true, achados: [{ mec: 'Poison', tipo: 4 }] }] } as UnicoVarredura
  it('medida: sem dado quando a linha que importa não é lida e a medida deu zero; motivo em português', () => {
    expect(medidaTxt(12.34, base)).toBe('+12,3%')
    expect(medidaTxt(0, { ...base, semDado: true })).toBe('sem dado')
    expect(medidaTxt(undefined, base)).toBe('sem dado')
    expect(medidaTxt(5, { ...base, semMedida: 'já está na build' })).toBe('já está na build')
    expect(motivo(base)).toMatch(/liga a mecânica \(veneno\)/)
  })
  it('por tipo: o que mais ajuda primeiro', () => {
    const l = [{ ...base, nome: 'A', nota: 1 }, { ...base, nome: 'B', nota: 5 }, { ...base, nome: 'C', tipos: [1] }] as UnicoVarredura[]
    expect(porTipo(l, 4).map((x) => x.nome)).toEqual(['B', 'A'])
  })
})

describe.skipIf(!hasTestEngine())('varredura por mecânica no motor', () => {
  const a = new EngineProcess(testEnginePaths(), 300000)
  beforeAll(async () => { await a.start() }, 120000)
  afterAll(async () => { await a.stop() })

  it('Monge Poisonburst: sem veneno no PoB, Plaguefinger e o nó de chance de veneno "ligam" o veneno; só leitura', async () => {
    await a.request('load_xml', { xml: fx('monge-veneno.xml') })
    const gg = await a.request('gem_groups', {})
    const tracks = [{ group: gg.mainGroup!, active: 1 }]
    const antes = (await a.request('summary', {})).stats
    const r = await a.request('varredura', { tracks })
    expect(r.skill).toBe('Poisonburst Arrow')
    const mecs = lista(r.mecanicas)
    expect(mecs).toEqual(expect.arrayContaining(['Chaos', 'Projectile']))
    expect(mecs).not.toContain('Poison')
    const pf = lista(r.unicos).find((u) => u.nome.startsWith('Plaguefinger'))!
    expect(lista(pf.tipos)).toEqual([4])
    expect(lista(pf.mecanicas)).toEqual(['Poison'])
    expect(pf.dano!).toBeGreaterThan(1)
    const no = lista(r.nos).find((n) => lista(n.linhas).some((l) => /chance to Poison/.test(l.linha)))!
    expect(lista(no.tipos)).toContain(4)
    // espalhar ignição não entra: a skill não tem ignição
    expect(lista(r.unicos).some((u) => lista(u.tipos).includes(3) && lista(u.mecanicas).includes('Ignite'))).toBe(false)
    // nada do que a skill não tem aparece como "mais dano" (só como "liga")
    for (const p of [...lista(r.unicos), ...lista(r.nos)]) {
      for (const l of lista(p.linhas)) for (const x of lista(l.achados)) if (x.tipo !== 4) expect(mecs).toContain(x.mec)
    }
    expect((await a.request('summary', {})).stats).toEqual(antes)
  }, 300000)

  it('Druida ignição nível 22: únicos até o nível da etapa; espalhar ignição = sem dado; árvore automática pega notável longe pela varredura', async () => {
    await a.request('load_xml', { xml: fx('druida-fogo-nivel22.xml') })
    const gg = await a.request('gem_groups', {})
    const tracks = [{ group: gg.mainGroup!, active: 1 }]
    const r = await a.request('varredura', { tracks })
    expect(r.skill).toBe('Ember Fusillade')
    expect(lista(r.mecanicas)).toEqual(expect.arrayContaining(['Fire', 'Ignite', 'Projectile']))
    expect(lista(r.unicos).every((u) => u.nivel <= 22)).toBe(true)
    const cc = lista(r.unicos).find((u) => u.nome.startsWith('Cracklecreep'))!
    expect(lista(cc.tipos)).toContain(3)
    expect(cc.semDado).toBe(true)
    const esp = lista(cc.linhas).find((l) => lista(l.achados).some((x) => x.tipo === 3))!
    expect(esp.lida).toBe(false)
    // nível da etapa menor: menos únicos
    const r10 = await a.request('varredura', { tracks, level: 10, maxEval: 0 })
    expect(lista(r10.unicos).every((u) => u.nivel <= 10)).toBe(true)
    expect(lista(r10.unicos).length).toBeLessThan(lista(r.unicos).length)
    expect(lista(r10.unicos).every((u) => u.semMedida)).toBe(true)
    // árvore automática com a varredura: algum passo vem de um notável além do alcance (3 pontos)
    const passos = []
    for (let i = 0; i < 3; i++) passos.push(await a.request('tree_auto_step', { tracks, budget: 12, maxDist: 3, varredura: true, pesos: { dano: 0.5, defesa: 0.5 }, metas: {} }))
    const v = passos.find((s) => s.varredura)
    expect(v).toBeTruthy()
    expect(v!.cost!).toBeGreaterThan(3)
  }, 300000)
})
