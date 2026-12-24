import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { EngineProcess } from '../src/main/engine/EngineProcess'
import { hasTestEngine, testEnginePaths } from './enginePaths'

// 0.1.91 (P1): chave Potencial (caixas de estado ligadas pela função do próprio PoB) e a cadeia quem produz/consome.
// Build: guia Endgame do Raxx (bench/builds), o caso que achou os 7 notáveis valendo 0 (19/12).
describe.skipIf(!hasTestEngine())('Potencial e cadeia de interações', () => {
  const e = new EngineProcess(testEnginePaths(), 300000)
  const req = ((c: string, p: object) => e.request(c as never, p as never)) as any
  const data = readFileSync(resolve(__dirname, '../src/shared/data/condicoes.json'), 'utf8')
  const xml = readFileSync(resolve(__dirname, '../bench/builds/raxx-plant-oracle-endgame.xml'), 'utf8')
  beforeAll(async () => { await e.start(); await req('load_xml', { xml }) }, 300000)
  afterAll(() => e.stop())

  it('tudo ligado > piso; crítico e disparo com quem consome e quem produz', async () => {
    const r = await req('potencial_info', { data })
    expect(r.dpsTudoLigado).toBeGreaterThan(r.dpsPiso * 1.3)
    const est = (v: string) => r.estados.find((x: any) => x.var === v)
    const crit = est('conditionCritRecently')
    expect(crit.consumidores.map((c: any) => c.nome)).toContain('Sudden Escalation')
    expect(crit.fontes.length).toBeGreaterThan(0)
    const disp = est('conditionTriggeredSkillRecently')
    expect(disp.consumidores.map((c: any) => c.nome)).toContain('Power of the Storm')
    expect(disp.fontes.length).toBeGreaterThan(0)
    expect(est('buffArcaneSurge').fontes.map((f: any) => f.nome)).toContain('Aspiring Genius')
    // efeito ruim no jogador (chão) nunca entra
    expect(r.estados.some((x: any) => /^conditionOn/.test(x.var))).toBe(false)
  }, 300000)

  it('Excruciation só consome "preso": não é fonte (linha que qualifica o alvo)', async () => {
    const r = await req('potencial_info', { data })
    const pin = r.estados.find((x: any) => x.var === 'conditionEnemyPinned')
    expect(pin.consumidores.map((c: any) => c.nome)).toContain('Excruciation')
    expect(pin.fontes.map((f: any) => f.nome)).not.toContain('Excruciation')
  }, 300000)

  it('chave liga e desliga; caixa marcada pela pessoa é respeitada', async () => {
    const piso = (await req('summary', {})).stats.CombinedDPS
    const on = await req('set_potencial', { on: true })
    expect(on.summary.stats.CombinedDPS).toBeGreaterThan(piso * 1.3)
    expect(on.summary.potencialLigadas.map((c: any) => c.var)).toContain('conditionCritRecently')
    // a pessoa desmarca o crítico há pouco no PoB: o app não liga essa
    await req('set_config', { name: 'conditionCritRecently', value: false })
    const s2 = await req('summary', {})
    expect(s2.potencialLigadas.map((c: any) => c.var)).not.toContain('conditionCritRecently')
    await req('set_config', { name: 'conditionCritRecently', value: null })
    const off = await req('set_potencial', { on: false })
    expect(off.summary.stats.CombinedDPS).toBeCloseTo(piso, 3)
    expect(off.summary.potencialLigadas.length).toBe(0)
  }, 300000)

  it('ranking da árvore: nó que usa a condição vem com "depende de X" e a fonte da build', async () => {
    const st = await req('tree_state', {})
    const no = st.nodes.find((n: any) => n.name === 'Sudden Escalation')
    expect(no?.alloc).toBe(true)
    await req('tree_dealloc', { id: no.id })
    const g = await req('tree_gains', { ids: [no.id], tracks: [] })
    const lin = g.nodes.find((x: any) => x.id === no.id && x.op === 'add')
    const dep = (Array.isArray(lin.depende) ? lin.depende : []).find((d: any) => d.var === 'conditionCritRecently')
    expect(dep).toBeTruthy()
    expect(typeof dep.fonte).toBe('string')
    await req('load_xml', { xml })
  }, 300000)
})
