// Gera data/craft/craft.json (fase 17): quais mods podem nascer em cada base, moedas com nível mínimo e essências.
// Fontes: tabelas oficiais do jogo exportadas com pathofexile-dat (Mods, Tags, Stats, ModFamily, BaseItemTypes, ItemClasses, CurrencyItems,
// TieredCurrency, Essences, EssenceMods, EssenceTargetItemCategories, en e pt) + o texto dos mods e as tags das bases do PoB.
// O arquivo do jogo só diz SE um mod nasce (1) ou não (0): a frequência não está nele. O script para se isso mudar.
// Uso: luajit scripts/craft-pob.lua . > /tmp/pob.json && node scripts/craft-dados.mjs <pasta tables> /tmp/pob.json <patch>
import { readFileSync, writeFileSync } from 'node:fs'
const [, , dir, pobFile, patch] = process.argv
const ler = (n, l = 'English') => JSON.parse(readFileSync(`${dir}/${l}/${n}.json`, 'utf8'))
const pob = JSON.parse(readFileSync(pobFile, 'utf8'))
const mods = ler('Mods'), modsPt = ler('Mods', 'Portuguese'), tags = ler('Tags'), fam = ler('ModFamily')
const bases = ler('BaseItemTypes'), basesPt = ler('BaseItemTypes', 'Portuguese'), classes = ler('ItemClasses')
const trade = JSON.parse(readFileSync('data/trade2/items-en.json', 'utf8'))
const noTrade = new Set(trade.result.flatMap((g) => g.entries.filter((e) => !e.flags?.unique).map((e) => e.type)))
const pesos = new Set()
const aviso = []
const arr = (v) => (Array.isArray(v) ? v : [])
// nome pt com gênero e número ("<if:MS>{Sadio}<elif:FS>{Sadia}...") -> todas as formas que o Ctrl+C pode mostrar
const nomes = (en, pt) => [...new Set([en, ...(/<(?:el)?if:/.test(pt) ? [...pt.matchAll(/\{([^}]*)\}/g)].map((x) => x[1]) : [pt])])].filter(Boolean)
const usados = new Map()
const essMods = ler('EssenceMods'), ess = ler('Essences'), alvo = ler('EssenceTargetItemCategories')
const precisa = new Set(essMods.flatMap((e) => [e.Mod, ...e.OutcomeMods]).filter((x) => x !== null))
const valoresDe = (m) => [1, 2, 3, 4].filter((i) => m[`Stat${i}`] != null).flatMap((i) => m[`Stat${i}Value`]).map((v) => Math.abs(v))
mods.forEach((m, i) => {
  if (m.Domain !== 1 || ![1, 2].includes(m.GenerationType)) return
  m.SpawnWeight_Values.forEach((v) => pesos.add(v))
  const t = m.SpawnWeight_Tags.map((q, k) => [tags[q].Id, m.SpawnWeight_Values[k]])
  // nascer só pela tag do Genesis Tree (artesanato próprio da Brecha) não é nascer com moeda: fica fora
  const nasce = t.some(([n, v]) => v > 0 && !n.startsWith('genesis_tree'))
  if (!nasce && !precisa.has(i)) return
  const p = pob.mods[m.Id]
  if (!p) { aviso.push(`mod sem texto no PoB: ${m.Id}`); return }
  if (nasce && (JSON.stringify(t) !== JSON.stringify(arr(p.chave).map((k, j) => [k, p.peso[j]])) || p.nivel !== m.Level)) { aviso.push(`mod diferente entre o jogo e o PoB: ${m.Id}`); return }
  // o texto do PoB tem de ter os mesmos números do jogo de hoje (stat por minuto ou em ms fica fora da conferência)
  const nums = arr(p.txt).join(' ').match(/\d+(?:\.\d+)?/g)?.map(Number) ?? []
  const faltou = valoresDe(m).filter((v) => v !== 0 && ![v, v / 60, v / 100, v / 1000, v / 10].some((x) => nums.some((n) => Math.abs(n - x) < 0.06)))
  let txt = arr(p.txt)
  if (faltou.length && nums.length && m.Stat2 == null && txt.length === 1 && (txt[0].match(/\(\d+-\d+\)/g) ?? []).length === 1 && !/second/.test(txt[0])) {
    // o jogo mudou a faixa depois do PoB: vale a do jogo (um stat, uma faixa: sem dúvida de qual número é)
    const novo = txt[0].replace(/\(\d+-\d+\)/, `(${m.Stat1Value[0]}-${m.Stat1Value[1]})`)
    aviso.push(`faixa do jogo no lugar da do PoB: ${m.Id} "${txt[0]}" -> "${novo}"`)
    txt = [novo]
  } else if (faltou.length && nums.length) aviso.push(`valor a conferir: ${m.Id} jogo ${valoresDe(m)} x "${arr(p.txt).join(' / ')}"`)
  usados.set(i, { id: m.Id, n: nomes(m.Name, modsPt[i].Name), g: m.GenerationType === 1 ? 'P' : 'S', l: m.Level, f: m.Families.map((x) => fam[x].Id), w: nasce ? t.filter(([n]) => !n.startsWith('genesis_tree')) : [], t: txt, h: arr(p.hash).map(([h, l]) => [h, txt.length === 1 ? txt[0] : l]) })
})
if ([...pesos].some((v) => v !== 0 && v !== 1)) throw new Error('os arquivos do jogo agora têm pesos além de 0/1: rever a conta de chance (' + [...pesos] + ')')
const tagsUsadas = new Set([...usados.values()].flatMap((m) => m.w.map(([n]) => n)))
const B = []
const vistas = new Set()
bases.forEach((b, i) => {
  const p = pob.bases[b.Id]
  if (!p || p.oculta || !noTrade.has(b.Name)) return
  if (p.nome !== b.Name) { aviso.push(`base com nome diferente: ${b.Id}`); return }
  if (arr(p.tags).some((t) => t === 'not_for_sale' || t === 'demigods')) return
  const chaveB = JSON.stringify([b.Name, arr(p.tags).filter((t) => tagsUsadas.has(t))])
  if (vistas.has(chaveB)) return
  vistas.add(chaveB)
  B.push({ n: nomes(b.Name, basesPt[i].Name), c: classes[b.ItemClass].Id, t: arr(p.tags).filter((t) => tagsUsadas.has(t)), d: b.DropLevel })
})
const E = {}
const cur = new Map(ler('CurrencyItems').map((c) => [c.BaseItemType, c]))
for (const e of essMods) {
  const x = ess[e.Essence]
  const b = bases[x.BaseItemType], desc = cur.get(x.BaseItemType)?.Description ?? ''
  const tipo = /^Upgrades a \[ItemRarity\|Magic\] item to a \[ItemRarity\|Rare\] item, adding a guaranteed modifier$/.test(desc.trim()) ? 'magico'
    : /^Removes a random modifier and augments a \[ItemRarity\|Rare\]/.test(desc.trim()) ? 'raro' : undefined
  if (!tipo) { aviso.push(`essência com texto desconhecido: ${b.Name}: ${desc}`); continue }
  const ids = (e.Mod !== null ? [e.Mod] : e.OutcomeMods)
  if (ids.some((i) => !usados.has(i))) { aviso.push(`essência com mod fora da lista: ${b.Name} ${ids.map((i) => mods[i].Id)}`); continue }
  const r = (E[b.Id] ??= { id: b.Id, n: nomes(b.Name, basesPt[x.BaseItemType].Name), tipo, da: [] })
  r.da.push({ c: alvo[e.TargetItemCategory].ItemClasses.map((c) => classes[c].Id), m: ids.map((i) => usados.get(i).id), ...(e.OutcomeModWeights.length ? { w: e.OutcomeModWeights } : {}) })
}
const moedas = {}
for (const t of ler('TieredCurrency')) if (t.MinimumModLevel > 0) moedas[bases[t.BaseItemType].Id] = t.MinimumModLevel
writeFileSync('data/craft/craft.json', JSON.stringify({ fonte: `arquivos oficiais do jogo, patch ${patch}; texto dos mods e tags das bases pelo PoB`, patch, mods: [...usados.values()], bases: B, essencias: Object.values(E), minimo: moedas }))
console.log(usados.size, 'mods;', B.length, 'bases;', Object.keys(E).length, 'essências;', moedas)
console.log(aviso.length, 'avisos'); console.log(aviso.slice(0, 40).join('\n'))
