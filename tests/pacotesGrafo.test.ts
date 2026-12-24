import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { EngineProcess } from '../src/main/engine/EngineProcess'
import { hasTestEngine, testEnginePaths } from './enginePaths'

// 0.1.91 (P3, desenho do Leandro 24/12): pacotes de até 3 peças pelo grafo (quem produz + quem consome), trava padrão
// dano e sobrevivência ≥ 100%, ordem por ganho por custo, um cartão por pacote. Build: Stormweaver do banco.
describe.skipIf(!hasTestEngine())('Pacotes do grafo (P3)', () => {
  const e = new EngineProcess(testEnginePaths(), 600000)
  const req = ((c: string, p: object) => e.request(c as never, p as never)) as any
  const condData = readFileSync(resolve(__dirname, '../src/shared/data/condicoes.json'), 'utf8')
  beforeAll(async () => {
    await e.start()
    await req('load_xml', { xml: readFileSync(resolve(__dirname, '../bench/builds/spark-comet-stormweaver-animeprincess.xml'), 'utf8') })
  }, 300000)
  afterAll(() => e.stop())

  it('acha "preso": quem prende + Excruciation, até 3 peças, medido de verdade e dentro da trava', async () => {
    const r = await req('pacotes_grafo', { condData })
    expect(r.minDano).toBe(100)
    expect(r.minDefesa).toBe(100)
    expect(r.pacotes.length).toBeGreaterThan(0)
    for (const c of r.pacotes) {
      expect(c.pecas.length).toBeGreaterThanOrEqual(2)
      expect(c.pecas.length).toBeLessThanOrEqual(3)
      expect(c.real.dps).toBeGreaterThan(0)
      if (c.real.defesa !== undefined && c.real.defesa !== null) expect(c.real.defesa).toBeGreaterThanOrEqual(-1e-9)
    }
    const pin = r.pacotes.find((c: any) => c.var === 'conditionEnemyPinned' && c.pecas.some((p: any) => p.nome === 'Excruciation'))
    expect(pin).toBeTruthy()
    // ordem por ganho por custo
    for (let i = 1; i < r.pacotes.length; i++) expect(r.pacotes[i - 1].porCusto).toBeGreaterThanOrEqual(r.pacotes[i].porCusto)
    // só leitura: a build não mudou
    const s = await req('summary', {})
    expect(s.potencial).not.toBe(true)
  }, 600000)

  it('trava de sobrevivência alta corta pacotes e o app conta quantos', async () => {
    const r = await req('pacotes_grafo', { condData, minDefesa: 1000, maxMedidas: 120 })
    expect(r.pacotes.length).toBe(0)
    expect(r.cortados.defesa).toBeGreaterThan(0)
  }, 600000)

  it('únicos entram (um por pacote, no lugar do item da parte); sem trava aparecem', async () => {
    const r = await req('pacotes_grafo', { condData, minDano: 0, minDefesa: 0, maxCards: 60 })
    const comUnico = r.pacotes.filter((c: any) => c.pecas.some((p: any) => p.tipo === 'unico'))
    expect(comUnico.length).toBeGreaterThan(0)
    for (const c of comUnico) {
      expect(c.pecas.filter((p: any) => p.tipo === 'unico').length).toBe(1)
      const u = c.pecas.find((p: any) => p.tipo === 'unico')
      expect(u.slot).toBeTruthy()
      expect(u.raw).toContain('Rarity: UNIQUE')
    }
  }, 600000)
})
