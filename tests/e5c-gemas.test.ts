// E5c (plano de evolução, 13/12/2026): gemas que faltavam. Suportes de linhagem entram (sem preço, uma cópia na build
// toda), o suporte sobe de tier na mesma família quando o PoB mostra ganho, e o app avisa o encaixe que rende 0 no PoB.
import { hasTestEngine, testEnginePaths } from './enginePaths'
import { readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { EngineProcess } from '../src/main/engine/EngineProcess'
import { runAuto } from '../src/shared/itemAuto'

const RC1 = 'Metadata/Items/Gems/SkillGemRapidCastingSupport'
const RC2 = 'Metadata/Items/Gems/SkillGemRapidCastingSupportTwo'

describe.skipIf(!hasTestEngine())('E5c: gemas', () => {
  const a = new EngineProcess(testEnginePaths(), 900000)
  const xml = readFileSync(join(resolve(__dirname, 'golden'), 'builds', 'gemling-totem.xml'), 'utf8')
  const tracks = [{ group: 1, active: 2 }]
  const pesos = { dano: 0.5, defesa: 0.5 }
  const req = ((c: string, p: unknown) => a.request(c as 'item_molds', p as Record<string, never>)) as never
  beforeAll(async () => { await a.start() }, 120000)
  afterAll(async () => { await a.stop() })
  const grupo1 = async (troca: Record<string, string | null>) => {
    const g1 = (await a.request('gem_groups', {})).groups.find((g) => g.index === 1)!
    const gems = g1.gems.filter((x) => troca[x.name!] !== null).map((x) => ({ id: troca[x.name!] ?? x.id!, level: x.level ?? 1, quality: Math.min(20, x.quality ?? 0) }))
    await a.request('gem_group_set', { group: 1, gems })
  }

  it('o encaixe que rende 0 no PoB aparece (na Gemling: Sione\'s Temper, linhagem, no totem do Arco)', async () => {
    await a.request('load_xml', { xml })
    const z = await a.request('support_zero', { tracks })
    expect(Object.values(z.zero).map((x) => x.name)).toEqual(["Sione's Temper"])
    // só leitura: o grupo continua igual
    expect((await a.request('gem_groups', {})).groups.find((g) => g.index === 1)!.gems.every((g) => g.enabled)).toBe(true)
  }, 120000)

  it('sobe o tier na mesma família quando rende mais (Rapid Casting I → II); travado fica', async () => {
    await a.request('load_xml', { xml })
    await grupo1({ 'Zenith II': RC1 })
    const travado = await a.request('support_upgrade', { tracks, metas: {}, pesos, keepIds: [RC1] })
    expect(Object.values(travado.trocas)).toEqual([])
    const u = await a.request('support_upgrade', { tracks, metas: {}, pesos })
    const t = Object.values(u.trocas)
    expect(t.map((x) => [x.de, x.id])).toEqual([[RC1, RC2]])
    expect(t[0]!.nota!).toBeGreaterThan(0)
    const g1 = (await a.request('gem_groups', {})).groups.find((g) => g.index === 1)!
    expect(g1.gems.some((g) => g.id === RC2)).toBe(true)
  }, 300000)

  it('linhagem: só com a opção; uma cópia na build toda; marcada como linhagem', async () => {
    await a.request('load_xml', { xml })
    // tira os suportes de linhagem do totem e abre um encaixe
    await grupo1({ "Dominus' Grasp": null, "Sione's Temper": null })
    const base = { tracks, pesos, metas: { res: [] as never[], req: false } }
    const sem = await runAuto(req, { ...base, supports: { slots: 5, keep: true, linhagem: false, subirTier: false } })
    expect(sem.suportes!.passos.some((p) => p.linhagem)).toBe(false)
    await a.request('load_xml', { xml })
    await grupo1({ "Dominus' Grasp": null, "Sione's Temper": null })
    const com = await runAuto(req, { ...base, supports: { slots: 5, keep: true, linhagem: true, subirTier: false } })
    const lin = com.suportes!.passos.filter((p) => p.linhagem)
    // a Gemling usa Dominus' Grasp no totem: com linhagem liberada, o app acha algum suporte de linhagem que rende
    expect(lin.length).toBeGreaterThan(0)
    // nenhum suporte de linhagem já usado em outro grupo da build entra de novo
    const outros = (await a.request('gem_groups', {})).groups.filter((g) => g.index !== 1).flatMap((g) => g.gems.map((x) => x.id))
    for (const p of lin) expect(outros).not.toContain(p.id)
  }, 900000)
})

describe.skipIf(!hasTestEngine())('E5c: linhagem que só rende sozinha', () => {
  const a = new EngineProcess(testEnginePaths(), 900000)
  beforeAll(async () => { await a.start() }, 120000)
  afterAll(async () => { await a.stop() })
  it('Uhtred\'s Exodus trava os outros encaixes: o app mede o conjunto sem ela e fica o melhor', async () => {
    await a.request('load_xml', { xml: readFileSync(join(resolve(__dirname, 'fixtures', 'e5'), 'gemling-app-0.1.72.xml'), 'utf8') })
    const gg = await a.request('gem_groups', {})
    const tracks = [{ group: gg.mainGroup!, active: 2 }]
    const req = ((c: string, p: unknown) => a.request(c as 'item_molds', p as Record<string, never>)) as never
    const r = await runAuto(req, { tracks, pesos: { dano: 0.5, defesa: 0.5 }, metas: { res: [], req: false }, supports: { slots: 5, linhagem: true, subirTier: false } })
    const s = r.suportes!
    const final = (await a.request('gem_groups', {})).groups.find((g) => g.index === gg.mainGroup)!.gems.filter((g) => g.support).map((g) => g.id)
    expect(s.linhagemSozinha).toBeDefined()
    const { tentativas, escolhida } = s.linhagemSozinha!
    expect(tentativas.length).toBeGreaterThan(1)
    // o escolhido é o de nota maior entre os medidos, e é o que ficou na build
    expect(Math.max(...tentativas.map((t) => t.nota ?? -Infinity))).toBe(tentativas[escolhida]!.nota)
    expect(final.length).toBe(tentativas[escolhida]!.suportes.length)
    expect(s.passos.map((p) => p.name)).toEqual(tentativas[escolhida]!.suportes)
  }, 900000)
})
