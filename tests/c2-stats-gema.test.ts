import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { EngineProcess } from '../src/main/engine/EngineProcess'
import { hasTestEngine, testEnginePaths } from './enginePaths'

// 0.1.91 (P6): stat de buff que o PoB lista na gema e não mapeia, lido por forma.
// Herald of Blood 1.0: "herald_of_blood_bleeding_effect_granted_+%" (dados do jogo 1.0.0.5.3: 7 no nível 1, 26 no 20)
// = aumento da magnitude do sangramento enquanto o buff está ativo.
const HERALD = '<Skill enabled="true" includeInFullDPS="nil" label="" mainActiveSkill="1" mainActiveSkillCalcs="1" set1="true" set2="true" set3="true">' +
  '<Gem corruptLevel="nil" corrupted="nil" count="1" enableGlobal1="true" enableGlobal2="true" enabled="true" gemId="Metadata/Items/Gems/SkillGemHeraldOfBlood" level="20" nameSpec="Herald of Blood" quality="0" skillId="HeraldOfBloodPlayer" variantId="HeraldOfBlood"/></Skill>'

describe.skipIf(!hasTestEngine())('C2: stats de gema que o PoB não mapeia', () => {
  const e = new EngineProcess(testEnginePaths(), 300000)
  const req = ((c: string, p: object) => e.request(c as never, p as never)) as any
  const base = readFileSync(join(__dirname, 'fixtures', 'ritmo', 'terremoto-nivel22.xml'), 'utf8')
  beforeAll(async () => { await e.start() }, 300000)
  afterAll(() => e.stop())

  it('Herald of Blood nível 20: sangramento × 1,26 / magnitude base (26% de aumento)', async () => {
    await req('load_xml', { xml: base })
    const sem = (await req('summary', {})).stats
    expect(sem.BleedDPS).toBeGreaterThan(0)
    const i = base.lastIndexOf('</Skill>') + '</Skill>'.length
    await req('load_xml', { xml: base.slice(0, i) + HERALD + base.slice(i) })
    const com = (await req('summary', {})).stats
    // a build não tem outro "increased magnitude" de sangramento: o sangramento sobe exatamente 26%
    expect(com.BleedDPS / sem.BleedDPS).toBeCloseTo(1.26, 9)
  }, 300000)
})
