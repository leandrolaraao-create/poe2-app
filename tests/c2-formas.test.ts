import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { EngineProcess } from '../src/main/engine/EngineProcess'
import { hasTestEngine, testEnginePaths } from './enginePaths'

// 0.1.91 (P6): camada C2 por forma de linha. Aftershock (Surpassing chance) pelo glossário oficial: 1 golpe igual ao
// impacto a cada 100% de chance. Titan Aftershock do banco (Carnarius, Sunder).
// PoB 0.28: o próprio PoB passou a multiplicar o dano pelo Aftershock (output.AftershockEffect, mesma conta). A regra
// do app se aposenta sozinha nesse caso, para não contar o Aftershock duas vezes.
const pob = testEnginePaths()
const same = (a: number, b: number) => a === b || Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b))
function pobOficial(xml: string): Record<string, number> {
  const f = join(mkdtempSync(join(tmpdir(), 'c2-')), 'b.xml')
  writeFileSync(f, xml)
  const out = execFileSync(pob.luajit, [join(__dirname, 'golden', 'pob-oficial.lua'), f], { cwd: pob.pobSrc, env: { ...process.env, LUA_CPATH: `${pob.luaCPath};;` }, maxBuffer: 64 << 20, stdio: ['ignore', 'pipe', 'ignore'] })
  return JSON.parse(out.toString('utf8').trim().split('\n').pop()!).output
}

describe.skipIf(!hasTestEngine())('C2: formas de linha que o PoB não lê', () => {
  const e = new EngineProcess(testEnginePaths(), 300000)
  const req = ((c: string, p: object) => e.request(c as never, p as never)) as any
  beforeAll(async () => { await e.start() }, 300000)
  afterAll(() => e.stop())

  it('Titan: chance de Aftershock vira golpes a mais (1 + chance/100) no dano do acerto, contada uma vez só', async () => {
    await req('load_xml', { xml: readFileSync(resolve(__dirname, '../bench/builds/aftershock-titan-carnarius.xml'), 'utf8') })
    const s = await req('summary', {})
    expect(s.mainSkill.name).toBe('Sunder')
    const o = pobOficial((await req('export_xml', {})).xml)
    if (o.AftershockEffect !== undefined) {
      // o PoB já conta: o app não soma de novo e dá o mesmo que o PoB sozinho
      expect(o.AftershockChance).toBeGreaterThan(100)
      expect(o.AftershockEffect).toBeCloseTo(1 + o.AftershockChance! / 100, 9)
      expect(s.aftershock).toBeUndefined()
      // golpe médio do Sunder vira dano/s pela regra do app (P7); o dano/s do acerto tem de ser o do PoB, sem Aftershock a mais
      expect(same(s.stats.TotalDPS, o.TotalDPS!)).toBe(true)
      expect(s.stats.CombinedDPS).toBeLessThan(s.stats.TotalDPS * 1.5)
    } else {
      expect(s.aftershock.chance).toBeGreaterThan(100)
      expect(s.aftershock.golpesPorUso).toBeCloseTo(1 + s.aftershock.chance / 100, 9)
      expect(s.aftershock.dps).toBeCloseTo(s.stats.TotalDPS * s.aftershock.chance / 100 * s.aftershock.multiplicador, 6)
      expect(s.stats.CombinedDPS).toBeGreaterThan(s.aftershock.dps)
    }
  }, 300000)
})
