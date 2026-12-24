// Fase 17: craft assistido. Dados do jogo, caminhos, comparação com o trade e o próximo passo.
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { caminhos, comparar, Craft, lerItem, proximoPasso, tipoDoMod, type CraftDados, type PlanoCraft } from '../src/shared/craft'

const c = new Craft(JSON.parse(readFileSync(join(__dirname, '../data/craft/craft.json'), 'utf8')) as CraftDados)
const PRECO: Record<string, number> = {
  'Orb of Transmutation': 0.01, 'Orb of Augmentation': 0.02, 'Regal Orb': 0.1, 'Exalted Orb': 1, 'Greater Exalted Orb': 3, 'Omen of Dextral Exaltation': 4,
  'Omen of Sinistral Exaltation': 4, 'Essence of the Body': 2, 'Perfect Essence of the Body': 20
}
const preco = (n: string) => PRECO[n]
const item = (rar: string, mods: string[], o: { ilvl?: number; extra?: string; base?: string } = {}) => [
  'Item Class: Rings', `Rarity: ${rar}`, ...(rar === 'Rare' ? ['Dusk Knot'] : []), o.base ?? 'Iron Ring', '--------', `Item Level: ${o.ilvl ?? 80}`, '--------',
  ...mods.flatMap((id) => {
    const [i, q = ''] = id.split('@')
    const m = c.mod(i!)!
    return [`{ ${q ? q + ' ' : ''}${m.g === 'P' ? 'Prefix' : 'Suffix'} Modifier "${m.n[0]}" (Tier: 1) }`, ...m.t.map((t) => t.replace(/\((-?[\d.]+)-(-?[\d.]+)\)/g, '$1($1-$2)'))]
  }), ...(o.extra ? ['--------', o.extra] : [])
].join('\n')
const plano = (mods: string[], p: Partial<PlanoCraft> = {}): PlanoCraft => ({ base: 'Iron Ring', ilvl: 80, mods, nivel: 0, ...p })
const passo = (p: PlanoCraft, t: string) => proximoPasso(c, p, lerItem(c, t)!)

describe('dados de craft', () => {
  it('só tem "pode nascer" (1) ou não (0): sem frequência no arquivo do jogo, a chance é sem dado', () => {
    expect(new Set(c.dados.mods.flatMap((m) => m.w.map(([, v]) => v)))).toEqual(new Set([0, 1]))
  })
  it('níveis mínimos das moedas Greater e Perfect', () => {
    expect(Object.values(c.dados.minimo).sort()).toEqual([35, 35, 35, 44, 44, 50, 50, 50, 70, 70])
  })
  it('valores da 1.0.1 que o jogo mudou depois do PoB', () => {
    expect(c.mod('SpellDamage1')!.t).toEqual(['(14-18)% increased Spell Damage'])
  })
  it('essência: garantida na base certa; lista de atributos (3 resultados) não garante nenhum', () => {
    const anel = c.base('Iron Ring')!
    const vida = c.possiveis(anel, 82, 'P').find((m) => m.id === 'IncreasedLife1')!
    expect(c.garantem(vida, anel).map((e) => e.n[0])).toContain('Essence of the Body')
    expect(c.garantem(c.mod('Strength1')!, anel).map((e) => e.n[0])).not.toContain('Lesser Essence of the Infinite')
  })
  it('lê os mods dos itens reais (inglês e português) pelo nome e pela faixa', () => {
    let total = 0, lidos = 0
    for (const dir of ['ctrlc-en', 'ctrlc-ptbr']) for (const f of readdirSync(join(__dirname, 'fixtures', dir))) {
      if (!f.endsWith('.txt')) continue
      const it = lerItem(c, readFileSync(join(__dirname, 'fixtures', dir, f), 'utf8'))
      if (!it?.base || it.raridade === 'UNIQUE') continue
      for (const m of it.mods) { total++; if (m.mod) lidos++; else console.log('sem dado', f, m.nome, m.texto) }
    }
    console.log(`mods lidos: ${lidos} de ${total}`)
    expect(lidos / total).toBeGreaterThan(0.7)
  })
})

describe('caminhos e comparação', () => {
  const life = 'IncreasedLife5'
  it('um mod garantido por essência: custo exato e veredito', () => {
    const k = caminhos(c, plano([life]), 0, preco).find((x) => x.titulo === 'Essence of the Body')!
    expect(k.sorte).toEqual([])
    expect(k.custoCerto).toBeCloseTo(2.01)
    expect(comparar(k, 10).veredito).toBe('craft')
    expect(comparar(k, 2).veredito).toBe('comprar')
    expect(comparar(k, 10, 9).veredito).toBe('comprar')
    expect(comparar(k).veredito).toBe('sem-dado')
  })
  it('com sorte: usos que cabem no preço pronto, sem chance inventada', () => {
    const k = caminhos(c, plano([life, 'FireResist1']), 0, preco).find((x) => x.titulo === 'Essence of the Body')!
    expect(k.sorte).toHaveLength(1)
    expect(k.sorte[0]!.custoUso).toBe(5)
    const r = comparar(k, 22.01)
    expect(r.veredito).toBe('depende')
    expect(r.usos![0]!.n).toBe(4)
    expect(r.texto).toContain('sem dado')
    expect(comparar(k, 6).veredito).toBe('comprar')
  })
  it('moeda sem negócio na hora = sem dado, nunca zero', () => {
    const k = caminhos(c, plano([life]), 0, () => undefined)[0]!
    expect(k.custoCerto).toBeUndefined()
    expect(comparar(k, 10).veredito).toBe('sem-dado')
  })
  it('alvo impossível é recusado com o motivo', () => {
    expect(c.problemas(plano(['FireResist1', 'FireResist2'])).join()).toContain('mesma família')
    expect(c.problemas(plano(['IncreasedLife5'], { ilvl: 1 })).length + c.garantem(c.mod('IncreasedLife5')!, c.base('Iron Ring')!).length).toBeGreaterThan(0)
    expect(caminhos(c, plano([]), 0, preco)).toEqual([])
  })
})

describe('próximo passo', () => {
  const ess = c.dados.essencias.find((e) => e.n[0] === 'Essence of the Body')!.id
  const alvo = plano(['IncreasedLife5', 'FireResist1'], { garantida: ess })
  it('normal, mágico, raro e pronto', () => {
    expect(passo(alvo, item('Normal', [])).usar).toEqual(['Orb of Transmutation'])
    expect(passo(alvo, item('Magic', ['ColdResist1'])).usar).toEqual(['Essence of the Body'])
    expect(passo(alvo, item('Rare', ['ColdResist1', 'IncreasedLife7'])).usar).toEqual(['Exalted Orb', 'Omen of Dextral Exaltation'])
    expect(passo(alvo, item('Rare', ['FireResist3', 'IncreasedLife7'])).palavra).toBe('PRONTO')
  })
  it('mod da mesma família da essência sai antes', () => {
    expect(passo(alvo, item('Magic', ['IncreasedLife1'])).usar).toEqual(['Orb of Annulment'])
  })
  it('mágico com um lado cheio: Augmentation só pode pôr no outro', () => {
    expect(passo(plano(['FireResist1']), item('Magic', ['IncreasedMana1'])).usar).toEqual(['Orb of Augmentation'])
    expect(passo(plano(['FireResist1']), item('Magic', ['ColdResist1'])).usar).toEqual(['Regal Orb'])
  })
  it('sufixos cheios sem nenhum desejado: Annulment só de sufixo', () => {
    const r = passo(plano(['FireResist1', 'IncreasedLife1']), item('Rare', ['IncreasedLife7', 'ColdResist3', 'LightningResist3', 'Strength3']))
    expect(r.usar).toEqual(['Orb of Annulment', 'Omen of Dextral Annulment'])
    expect(r.tom).toBe('agora')
  })
  it('sufixos misturados: Whittling quando o de menor nível é ruim; senão mostra o risco', () => {
    const p = plano(['FireResist1', 'ColdResist3'])
    expect(passo(p, item('Rare', ['ColdResist3', 'LightningResist3', 'Strength1'])).usar).toEqual(['Chaos Orb', 'Omen of Whittling'])
    const r = passo(p, item('Rare', ['ColdResist3', 'LightningResist8', 'Strength8']))
    expect(r.tom).toBe('pior')
    expect(r.linhas.join()).toContain('RISCO: 1 dos 3')
  })
  it('fixo, corrompido, nível baixo e cópia simples', () => {
    expect(passo(plano(['FireResist5']), item('Rare', ['FireResist1@Fractured'])).palavra).toBe('NÃO SERVE')
    expect(passo(alvo, item('Rare', ['ColdResist1'], { extra: 'Corrupted' })).palavra).toBe('NÃO SERVE')
    expect(passo(plano(['FireResist8']), item('Normal', [], { ilvl: 5 })).palavra).toBe('NÃO SERVE')
    expect(passo(alvo, 'Item Class: Rings\nRarity: Rare\nDusk Knot\nIron Ring\n--------\nItem Level: 80\n--------\n+12% to Fire Resistance').palavra).toBe('SEM DADO')
  })
  it('Perfect: só quando o nível mínimo não corta um tier que serve', () => {
    const r = item('Rare', ['ColdResist1'])
    expect(passo(plano(['FireResist1'], { nivel: 2 }), r).usar![0]).toBe('Exalted Orb')
    expect(passo(plano(['FireResist8'], { nivel: 2, ilvl: 82 }), item('Rare', ['ColdResist1'], { ilvl: 82 })).usar![0]).toBe('Perfect Exalted Orb')
  })
  it('essência perfeita: presságio protege o lado com mods do alvo', () => {
    const pe = c.dados.essencias.find((e) => e.n[0] === 'Perfect Essence of the Body')!
    const base = c.dados.bases.find((b) => b.c === 'Body Armour')!.n[0]
    const g = c.resultado(pe, c.base(base)!).mods[0]!
    const p = plano([g.id, 'FireResist1'], { garantida: pe.id, base })
    // só há 1 mod, e é do alvo: qualquer saída o tira, e o app avisa
    const r2 = passo(p, item('Rare', ['FireResist3', 'IncreasedMana1', 'Strength3'], { base }))
    expect(r2.usar).toEqual(['Perfect Essence of the Body', 'Omen of Sinistral Crystallisation'])
    expect(r2.tom).toBe('agora')
    expect(passo(p, item('Rare', ['FireResist3'], { base })).tom).toBe('pior')
  })
  it('tipo = texto sem números', () => { expect(tipoDoMod(c.mod('IncreasedLife1')!)).toBe(tipoDoMod(c.mod('IncreasedLife7')!)) })
})
