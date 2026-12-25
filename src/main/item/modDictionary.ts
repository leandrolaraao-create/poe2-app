import { gameTermsEn } from '@shared/gameTerms'
// Dicionário pt-BR -> inglês dos textos de mod, montado só com os dados do trade oficial (data/trade2/).
// O par (grupo, id) é o mesmo nos dois sites; a ordem das listas não é (conferido em 08/12/2026).

export interface TradeStatsFile {
  result: { id: string; label: string; entries: { id: string; text: string; type: string }[] }[]
}

interface Template {
  group: string
  id: string
  pt: string
  en: string
  regex: RegExp
  /** quantos valores (#) o texto tem */
  slots: number
}

export interface LineTranslation {
  /** texto em inglês com os valores do item, ou undefined se não houver tradução segura */
  en?: string
  status: 'traduzida' | 'sem-traducao' | 'ambigua'
  /** opções em inglês quando a tradução é ambígua */
  candidates?: string[]
  /** a linha tem 2+ valores: a ordem dos valores é a mesma nos dois idiomas, conferida só pelos exemplos reais */
  multiValue?: boolean
}

// Número como aparece no jogo: com sinal opcional e decimal com ponto ou vírgula.
const NUM = '([+-]?\\d+(?:[.,]\\d+)?)'
const IGNORED_GROUPS = new Set(['pseudo'])

const stripLocal = (s: string): string => s.replace(/\s*\((?:Local|Local Jewel)\)\s*$/i, '').trim()
const escapeRe = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** Chave de busca: números e # viram "#", espaços normalizados, sem diferença de maiúsculas. */
const skeleton = (s: string): string => s.replace(/[+-]?(?:\d+(?:[.,]\d+)?|#)/g, '#').replace(/\s+/g, ' ').trim().toLowerCase()

function compile(ptText: string): RegExp {
  const parts = ptText.split('#').map((p) => escapeRe(p).replace(/\s+/g, '\\s+'))
  // "+#" no modelo: o sinal faz parte do texto fixo, então o número que vem depois não tem sinal próprio.
  return new RegExp('^' + parts.join(NUM) + '$', 'i')
}

export class ModDictionary {
  private byKey = new Map<string, Template[]>()
  /** o mesmo, do inglês para o pt (textos que vêm do PoB, ex.: stats dos nós da árvore) */
  private byEnKey = new Map<string, Template[]>()
  /** skills concedidas por item: nome pt -> nome en (do par "Concede Habilidade: X nível #" / "Grants Skill: Level # Y") */
  private grantedSkills = new Map<string, string>()
  readonly size: number
  /** fase 6b: modelos por idioma do cliente, com o id do mod no trade (grupo.stat_x) */
  private tradeIdx: Record<'pt' | 'en', Map<string, { group: string; id: string; regex: RegExp; local: boolean }[]>> = { pt: new Map(), en: new Map() }

  /** "Disparo Flamejante" -> "Firebolt" (lista oficial do trade); sem par = undefined */
  grantedSkill(ptName: string): string | undefined {
    return this.grantedSkills.get(ptName.trim().toLowerCase())
  }

  constructor(pt: TradeStatsFile, en: TradeStatsFile) {
    const enIndex = new Map<string, string[]>()
    for (const g of en.result) {
      for (const e of g.entries) {
        const k = `${g.id}\u0000${e.id}`
        const list = enIndex.get(k) ?? []
        list.push(e.text)
        enIndex.set(k, list)
      }
    }
    const seen = new Map<string, number>()
    let n = 0
    for (const g of pt.result) {
      if (IGNORED_GROUPS.has(g.id)) continue
      for (const e of g.entries) {
        const k = `${g.id}\u0000${e.id}`
        // Mesmo id repetido no grupo (variantes): pareia pela ordem dentro do id.
        const ord = seen.get(k) ?? 0
        seen.set(k, ord + 1)
        const enText = enIndex.get(k)?.[ord]
        if (!enText) continue
        const gp = /^Concede Habilidade: (.+) nível #$/.exec(e.text)
        const ge = /^Grants Skill: Level # (.+)$/.exec(enText)
        if (gp && ge) this.grantedSkills.set(gp[1]!.toLowerCase(), ge[1]!)
        const ptClean = stripLocal(e.text)
        const enClean = stripLocal(enText)
        for (const [ptLine, enLine] of zipLines(ptClean, enClean)) {
          const t: Template = { group: g.id, id: e.id, pt: ptLine, en: enLine, regex: compile(ptLine), slots: ptLine.split('#').length - 1 }
          for (const [lang, txt] of [['pt', ptLine], ['en', enLine]] as const) {
            const k = skeleton(txt)
            const l = this.tradeIdx[lang].get(k) ?? []
            if (!l.some((x) => x.id === e.id)) l.push({ group: g.id, id: e.id, regex: compile(txt), local: /\((?:Local|Local Jewel)\)\s*$/i.test(e.text) })
            this.tradeIdx[lang].set(k, l)
          }
          const key = skeleton(ptLine)
          const list = this.byKey.get(key) ?? []
          if (!list.some((x) => x.pt === t.pt && x.en === t.en)) {
            list.push(t)
            n++
          }
          this.byKey.set(key, list)
          const ek = skeleton(enLine)
          const el = this.byEnKey.get(ek) ?? []
          if (!el.some((x) => x.pt === t.pt && x.en === t.en)) el.push(t)
          this.byEnKey.set(ek, el)
        }
      }
    }
    this.size = n
  }

  /** Texto do PoB em inglês -> como o cliente pt-BR escreve. Só com par único no trade; senão undefined. */
  toPt(line: string): string | undefined {
    const clean = line.trim()
    // termos do jogo em inglês (padrão desde 17/12/2026): o texto do PoB já é o do jogo
    if (gameTermsEn()) return clean
    const cands = (this.byEnKey.get(skeleton(clean)) ?? []).filter((t) => compile(t.en).test(clean))
    const pts = [...new Set(cands.map((t) => {
      const m = compile(t.en).exec(clean)!
      let i = 1
      return t.pt.replace(/#/g, () => (m[i++] ?? '#').replace('.', ','))
    }))]
    return pts.length === 1 ? pts[0] : undefined
  }

  /**
   * Fase 6b: o mod do trade oficial para uma linha do item (no idioma do cliente) e os valores dela.
   * Só com um id único no grupo certo (explícito, implícito, runa, encantamento); senão undefined (fica fora da busca).
   */
  tradeStat(line: string, lang: 'pt' | 'en', grupos: string[], preferirLocal = false, daBase?: ReadonlySet<string>): { id: string; valores: number[] } | undefined {
    let clean = line.trim()
    const achar = (l: string) => (this.tradeIdx[lang].get(skeleton(l)) ?? []).filter((t) => grupos.includes(t.group) && t.regex.test(l))
    let cands = achar(clean)
    let invertida = false
    // "35% reduced Attribute Requirements": o trade só lista a forma "increased". O mod entra na busca, sem valor mínimo
    if (!cands.length) for (const [re, troca] of lang === 'en' ? INVERSE_EN : INVERSE.map(([r, f]) => [r, f] as const)) {
      if (!re.test(clean)) continue
      const pos = clean.replace(re, troca)
      const c = achar(pos)
      if (c.length) { cands = c; clean = pos; invertida = true; break }
    }
    // mesmo texto em mais de um mod do trade: vale o que os arquivos do jogo deixam nascer nesta base (nas luvas,
    // "increased Attack Speed" é o mod global; na arma, o local)
    if (daBase && new Set(cands.map((c) => c.id)).size > 1) {
      const pref = cands.filter((c) => daBase.has(c.id.replace(/^\w+\.stat_/, '')))
      if (new Set(pref.map((c) => c.id)).size === 1) cands = pref
    }
    // o mesmo texto local (arma/armadura) e global: o trade separa; vale o do tipo do item, se só um for desse tipo
    if (new Set(cands.map((c) => c.id)).size > 1) {
      const pref = cands.filter((c) => c.local === preferirLocal)
      if (new Set(pref.map((c) => c.id)).size === 1) cands = pref
    }
    const ids = [...new Set(cands.map((c) => c.id))]
    if (ids.length !== 1) return undefined
    const m = cands[0]!.regex.exec(clean)!
    return { id: ids[0]!, valores: invertida ? [] : m.slice(1).map((v) => Number(v.replace(',', '.'))).filter((v) => isFinite(v)) }
  }

  /** a linha é um mod da lista oficial do trade, no idioma do cliente? (para separar mods de texto solto no Ctrl+C simples) */
  conheceMod(line: string, lang: 'pt' | 'en'): boolean {
    if (lang === 'pt') return this.translateLine(line).status !== 'sem-traducao'
    const tem = (l: string) => (this.tradeIdx.en.get(skeleton(l)) ?? []).some((t) => t.regex.test(l))
    const l = line.trim()
    return tem(l) || tem(l.replace(/\breduced\b/i, 'increased').replace(/\bless\b/i, 'more'))
  }

  translateLine(line: string): LineTranslation {
    const direct = this.translateExact(line)
    if (direct.status !== 'sem-traducao') return direct
    // O trade só lista a forma "aumentado/mais"; no jogo o mesmo mod com valor negativo aparece como
    // "reduzido/menos" (em inglês "reduced/less"). Tenta a forma positiva e troca só essa palavra no inglês.
    for (const [ptNeg, ptPos, enPos, enNeg] of INVERSE) {
      if (!ptNeg.test(line)) continue
      const pos = this.translateExact(line.replace(ptNeg, (w) => ptPos(w)))
      if (pos.status === 'traduzida' && pos.en && enPos.test(pos.en)) {
        return { ...pos, en: pos.en.replace(enPos, enNeg) }
      }
    }
    return direct
  }

  private translateExact(line: string): LineTranslation {
    const clean = line.trim()
    const cands = (this.byKey.get(skeleton(clean)) ?? []).filter((t) => t.regex.test(clean))
    const ens = [...new Set(cands.map((t) => fill(t, clean)))]
    if (ens.length === 0) return { status: 'sem-traducao' }
    if (ens.length > 1) return { status: 'ambigua', candidates: ens }
    const t = cands[0]!
    return { status: 'traduzida', en: ens[0], multiValue: t.slots > 1 || undefined }
  }
}

/** pares negativo -> positivo (pt) e positivo -> negativo (en); a palavra mantém gênero e número */
const INVERSE: [RegExp, (w: string) => string, RegExp, string][] = [
  [/\breduzid([oa]s?)\b/i, (w) => w.replace(/reduzid/i, (m) => (m[0] === 'R' ? 'Aumentad' : 'aumentad')), /\bincreased\b/i, 'reduced'],
  [/\bmenos\b/i, (w) => (w[0] === 'M' ? 'Mais' : 'mais'), /\bmore\b/i, 'less']
]

const INVERSE_EN: (readonly [RegExp, (w: string) => string])[] = [
  [/\breduced\b/i, () => 'increased'],
  [/\bless\b/i, () => 'more']
]

function fill(t: Template, line: string): string {
  const m = t.regex.exec(line)!
  let i = 1
  return t.en.replace(/#/g, () => (m[i++] ?? '#').replace(',', '.'))
}

/** Mods de várias linhas: só pareia linha a linha se os dois idiomas têm o mesmo número de linhas. */
function zipLines(pt: string, en: string): [string, string][] {
  const a = pt.split('\n').map((s) => s.trim())
  const b = en.split('\n').map((s) => s.trim())
  if (a.length !== b.length) return []
  return a.map((s, i) => [s, b[i]!] as [string, string]).filter(([p, e]) => p.split('#').length === e.split('#').length)
}
