// Gera data/craft/craft.json (fase 17): quais mods podem nascer em cada base, moedas com nível mínimo e essências.
// Fontes: tabelas oficiais do jogo exportadas com pathofexile-dat (Mods, Tags, Stats, ModFamily, BaseItemTypes, ItemClasses, CurrencyItems,
// TieredCurrency, Essences, EssenceMods, EssenceTargetItemCategories, en e pt) + o texto dos mods e as tags das bases do PoB.
// Joias: os mesmos Mods (domínio 11) e LiquidEmotionOutcomes (o mod que cada emoção líquida garante em cada joia).
// Runas, núcleos e ídolos: SoulCores, SoulCoreStats, SoulCoreStatCategories, SoulCoreTypes e SoulCoreLimits; o texto do efeito vem do PoB e
// só entra se os números forem os do jogo.
// Profanação: os Mods do domínio 28 (com a marca de Ulaman, Amanamu, Kurgal ou da Brecha) e AbyssBenchTicketTypes (os ossos).
// Genesis Tree: nós de PassiveSkills (BrequelTree...) que garantem um tipo de mod ou o nível mínimo dele, com o texto oficial de
// data/statdescriptions/stat_descriptions.csd (4º argumento). O tipo é a marca do próprio mod (ImplicitTags).
// O arquivo do jogo só diz SE um mod nasce (1) ou não (0): a frequência não está nele. O script para se isso mudar.
// Uso: luajit scripts/craft-pob.lua . > /tmp/pob.json && node scripts/craft-dados.mjs <pasta tables> /tmp/pob.json <patch> <stat_descriptions.csd>
import { readFileSync, writeFileSync } from 'node:fs'
const [, , dir, pobFile, patch, csdFile] = process.argv
const ler = (n, l = 'English') => JSON.parse(readFileSync(`${dir}/${l}/${n}.json`, 'utf8'))
const pob = JSON.parse(readFileSync(pobFile, 'utf8'))
const mods = ler('Mods'), modsPt = ler('Mods', 'Portuguese'), tags = ler('Tags'), fam = ler('ModFamily')
const bases = ler('BaseItemTypes'), basesPt = ler('BaseItemTypes', 'Portuguese'), classes = ler('ItemClasses')
const trade = JSON.parse(readFileSync('data/trade2/items-en.json', 'utf8'))
const noTrade = new Set(trade.result.flatMap((g) => g.entries.filter((e) => !e.flags?.unique).map((e) => e.type)))
const pesos = new Set()
// nós da Genesis Tree que dizem algo certo sobre os mods do anel, amuleto ou cinto
const CSD = readFileSync(csdFile), csd = CSD.toString(CSD[0] === 0xff && CSD[1] === 0xfe ? 'utf16le' : 'utf8')
const limpo = (t) => t.replace(/\[[^\]|]*\|([^\]]*)\]/g, '$1').replace(/[[\]]/g, '')
const textoStat = (id, v) => {
  const i = csd.search(new RegExp(`\\s1 ${id}\\s`))
  const m = i < 0 ? undefined : /"([^"]*)"/.exec(csd.slice(i))
  return m && limpo(m[1]).replace(/\\n/g, ' ').replace(/\{0(?::[^}]*)?\}/g, String(v))
}
const stats = ler('Stats'), NOS = [], tiposNo = new Set()
const ARVORE = { Rings: 'Ring', Amulets: 'Amulet', Belts: 'Belt' }
for (const p of ler('PassiveSkills')) {
  const q = /^BrequelTree(Rings|Amulets|Belts)/.exec(p.Id)
  if (!q || !p.Name || p.Name.includes('DNT') || p.Stats.length !== 1) continue
  const id = stats[p.Stats[0]].Id, v = p.Stat1Value
  const g = /^brequel_reward_guarantee_(.+)_modifier$/.exec(id), n = /^brequel_reward_minimum_(?:(.+)_)?modifier_level[ab]?$/.exec(id)
  if (!g && !n) continue
  const tipo = (g ? g[1] : n[1] ?? '').replace(/^defence$/, 'defences')
  const t = textoStat(id, v)
  if (!t) { console.log('nó sem texto:', p.Id, id); continue }
  tiposNo.add(tipo)
  if (!NOS.some((x) => x.c === ARVORE[q[1]] && x.t === t && x.n === p.Name)) NOS.push({ c: ARVORE[q[1]], n: p.Name, t, q: tipo, ...(n ? { l: v } : {}) })
}
const aviso = []
const arr = (v) => (Array.isArray(v) ? v : [])
// nome pt com gênero e número ("<if:MS>{Sadio}<elif:FS>{Sadia}...") -> todas as formas que o Ctrl+C pode mostrar
const nomes = (en, pt) => [...new Set([en, ...(/<(?:el)?if:/.test(pt) ? [...pt.matchAll(/\{([^}]*)\}/g)].map((x) => x[1]) : [pt])])].filter(Boolean)
const usados = new Map()
const essMods = ler('EssenceMods'), ess = ler('Essences'), alvo = ler('EssenceTargetItemCategories')
const emocoes = ler('LiquidEmotionOutcomes'), JOIAS = ['Ruby', 'Emerald', 'Sapphire', 'Diamond']
const daEmocao = (e, j) => [e[`${j}Prefix`], e[`${j}Suffix`]].filter((x) => x != null)
const JOIA = 11, PROFANADO = 28
const precisa = new Set([...emocoes.flatMap((e) => JOIAS.flatMap((j) => daEmocao(e, j))), ...essMods.flatMap((e) => [e.Mod, ...e.OutcomeMods])].filter((x) => x !== null))
const valoresDe = (m) => [1, 2, 3, 4].filter((i) => m[`Stat${i}`] != null).flatMap((i) => m[`Stat${i}Value`]).map((v) => Math.abs(v))
const marcas = (m) => { const a = m.Domain === 1 ? m.ImplicitTags.map((x) => tags[x].Id).filter((x) => tiposNo.has(x)) : []; return a.length ? { a } : {} }
mods.forEach((m, i) => {
  if (![1, JOIA, PROFANADO].includes(m.Domain) || ![1, 2].includes(m.GenerationType)) return
  m.SpawnWeight_Values.forEach((v) => pesos.add(v))
  const t = m.SpawnWeight_Tags.map((q, k) => [tags[q].Id, m.SpawnWeight_Values[k]])
  // nascer só pela tag do Genesis Tree (artesanato próprio da Brecha) não é nascer com moeda: fica fora
  const nasce = t.some(([n, v]) => v > 0 && !n.startsWith('genesis_tree'))
  if (!nasce && !precisa.has(i)) return
  // profanado de mapa, de único (Kulemak, Watcher) e afins não entra em equipamento comum
  if (m.Domain === PROFANADO && t.some(([n, v]) => v > 0 && /^(map|kulemak|watcher)/.test(n))) return
  const p = (m.Domain === JOIA ? pob.joias : m.Domain === PROFANADO ? pob.profanados : pob.mods)[m.Id]
  if (!p) { aviso.push(`mod sem texto no PoB: ${m.Id}`); return }
  if (nasce && (JSON.stringify(t) !== JSON.stringify(arr(p.chave).map((k, j) => [m.Domain === JOIA && k === 'jewel' ? 'default' : k, p.peso[j]])) || p.nivel !== m.Level)) { aviso.push(`mod diferente entre o jogo e o PoB: ${m.Id}`); return }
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
  usados.set(i, { id: m.Id, n: nomes(m.Name, modsPt[i].Name), g: m.GenerationType === 1 ? 'P' : 'S', ...(m.Domain === JOIA || (m.Domain === PROFANADO && t.some(([n, v]) => v > 0 && /jewel$/.test(n))) ? { j: 1 } : {}), ...(m.Domain === PROFANADO ? { o: 1 } : {}), l: m.Level, f: m.Families.map((x) => fam[x].Id), ...marcas(m), w: nasce ? t.filter(([n]) => !n.startsWith('genesis_tree')) : [], t: txt, h: arr(p.hash).map(([h, l]) => [h, txt.length === 1 ? txt[0] : l]) })
})
if ([...pesos].some((v) => v !== 0 && v !== 1)) throw new Error('os arquivos do jogo agora têm pesos além de 0/1: rever a conta de chance (' + [...pesos] + ')')
const tagsUsadas = new Set([...usados.values()].flatMap((m) => m.w.map(([n]) => n)))
const B = []
const vistas = new Set()
bases.forEach((b, i) => {
  const p = pob.bases[b.Id]
  if (!p || p.oculta || !noTrade.has(b.Name)) return
  if (p.nome !== b.Name) { aviso.push(`base com nome diferente: ${b.Id}`); return }
  const joia = classes[b.ItemClass].Id === 'Jewel'
  // joia de raio (Time-Lost) tem a marca "não vende em loja", mas existe e está no trade
  if (arr(p.tags).some((t) => (t === 'not_for_sale' && !joia) || t === 'demigods')) return
  const chaveB = JSON.stringify([b.Name, arr(p.tags).filter((t) => tagsUsadas.has(t))])
  if (vistas.has(chaveB)) return
  vistas.add(chaveB)
  B.push({ n: nomes(b.Name, basesPt[i].Name), c: classes[b.ItemClass].Id, t: arr(p.tags).filter((t) => tagsUsadas.has(t)), d: b.DropLevel, ...(joia ? { j: 1 } : {}), ...(p.encaixes ? { e: p.encaixes, r: p.runaDe } : {}) })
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
// emoções líquidas: tiram 1 mod ao acaso de uma joia rara e põem o garantido
for (const x of emocoes) {
  const b = bases[x.BaseItemType], desc = (cur.get(x.BaseItemType)?.Description ?? '').replace(/\s+/g, ' ').trim()
  const m = /^Removes a random modifi?er and Augments a \S+ (\[BasicJewel\|Basic Jewel\]|Time-Lost \[Jewel\]) with a new guaranteed \[Crafted\]( \[Fracture\|Fractured\])? modifier$/.exec(desc)
  if (!m || (x.RadiusJewel === 1) !== m[1].startsWith('Time-Lost')) { aviso.push(`emoção com texto desconhecido: ${b.Name}: ${desc}`); continue }
  const da = []
  for (const j of JOIAS) {
    const ids = daEmocao(x, j)
    if (!ids.length) continue
    if (ids.some((i) => !usados.has(i))) { aviso.push(`emoção com mod fora da lista: ${b.Name} ${ids.map((i) => mods[i].Id)}`); continue }
    da.push({ c: ['Jewel'], b: (x.RadiusJewel ? 'Time-Lost ' : '') + j, m: ids.map((i) => usados.get(i).id) })
  }
  E[b.Id] = { id: b.Id, n: nomes(b.Name, basesPt[x.BaseItemType].Name), tipo: 'raro', emocao: 1, ...(m[2] ? { fixo: 1 } : {}), da }
}
// runas e afins
const TIPOS = { All: ['weapon', 'armour', 'caster'], 'Martial Weapon': ['weapon'], 'Caster Weapon': ['caster'], 'Wand or Staff': ['wand', 'staff'], Armour: ['armour'], 'Buckler or Targe': ['buckler', 'targe'],
  'Non-parrying Shields': ['tower shield', 'crest shield'], 'Martial Or Caster Weapon': ['weapon', 'caster'], 'Martial Weapon Wand or Staff': ['weapon', 'wand', 'staff'], 'Quarterstaff or Spear': ['quarterstaff', 'spear'],
  Shield: ['targe', 'buckler', 'crest shield', 'tower shield', 'shield'], 'Maces or Talisman': ['one hand mace', 'two hand mace', 'talisman'], 'Crossbow Bow or Spear': ['crossbow', 'bow', 'spear'], 'One Hand Mace or Quarterstaff': ['one hand mace', 'quarterstaff'] }
const sc = ler('SoulCores'), scCat = ler('SoulCoreStatCategories'), scTipo = ler('SoulCoreTypes'), scLim = ler('SoulCoreLimits')
const porRuna = new Map()
for (const s of ler('SoulCoreStats')) porRuna.set(s.SoulCore, [...(porRuna.get(s.SoulCore) ?? []), s])
const numeros = (t) => (t.join(' ').match(/\d+(?:\.\d+)?/g) ?? []).map(Number)
const bate = (vals, txt) => { const n = numeros(txt); return !n.length || vals.every((v) => v === 0 || Math.abs(v) === 1 || [1, 60, 100, 1000, 10].some((d) => n.some((x) => Math.abs(x - Math.abs(v) / d) < 0.06))) }
const R = []
sc.forEach((s, i) => {
  const b = bases[s.BaseItemType], p = pob.runas[b.Name]
  if (!noTrade.has(b.Name)) { aviso.push(`runa fora da lista do trade: ${b.Name}`); return }
  if (!p) { aviso.push(`runa sem texto no PoB: ${b.Name}`); return }
  const em = {}
  for (const x of porRuna.get(i) ?? []) {
    const cat = scCat[x.StatCategory].Id
    for (const t of TIPOS[cat] ?? [cat.toLowerCase()]) {
      const q = p[t]
      if (!q) { if (x.Stats.length || x.BondedStats.length) aviso.push(`runa sem o efeito em ${t} no PoB: ${b.Name}`); continue }
      if (q.nivel !== s.RequiredLevel || !bate(x.StatsValues, arr(q.txt)) || !bate(x.BondedStatsValues, arr(q.junto))) { aviso.push(`runa diferente entre o jogo e o PoB: ${b.Name} em ${t}: ${x.StatsValues}/${x.BondedStatsValues} x ${arr(q.txt).join(' / ')} | ${arr(q.junto).join(' / ')}`); continue }
      em[t] = { t: arr(q.txt), ...(arr(q.junto).length ? { b: arr(q.junto) } : {}) }
    }
  }
  if (!Object.keys(em).length) { aviso.push(`runa sem efeito nos dados: ${b.Name}`); return }
  const lim = s.Limit != null ? scLim[s.Limit] : undefined
  R.push({ id: b.Id, n: nomes(b.Name, basesPt[s.BaseItemType].Name), k: limpo(scTipo[s.Type].Name), q: s.RequiredLevel, ...(lim ? { l: lim.Limit, ...(lim.Text ? { lt: limpo(lim.Text.replace('{0} ', '')) } : {}) } : {}),
    ...(s.IsSocketBound ? { presa: 1 } : {}), ...(s.CanSocketInCorruptedSanctified ? { cor: 1 } : {}), em })
})
// ossos: em que classes entram, nível de item máximo e nível mínimo do mod
const OSSOS = ler('AbyssBenchTicketTypes').flatMap((x) => {
  const b = bases[x.BaseItemType], cl = x.UsableOnItemClasses.map((c) => classes[c].Id)
  if (!noTrade.has(b.Name) || cl.includes('Map')) return []
  return [{ id: b.Id, n: nomes(b.Name, basesPt[x.BaseItemType].Name), c: cl, ...(x.MaximumItemLevel ? { max: x.MaximumItemLevel } : {}), ...(x.MinimumModLevel ? { min: x.MinimumModLevel } : {}), ...(x.Tag != null ? { tag: tags[x.Tag].Id } : {}) }]
})
const RECOMP = ler('BrequelFruitRewardTypes'), presente = {}
for (const x of ler('BrequelFruitTypes')) { const c = ARVORE[RECOMP[x.Reward].Id]; if (c) presente[c] = bases[x.BaseItemType].Name }
const moedas = {}
for (const t of ler('TieredCurrency')) if (t.MinimumModLevel > 0) moedas[bases[t.BaseItemType].Id] = t.MinimumModLevel
writeFileSync('data/craft/craft.json', JSON.stringify({ fonte: `arquivos oficiais do jogo, patch ${patch}; texto dos mods e tags das bases pelo PoB`, patch, mods: [...usados.values()], bases: B, essencias: Object.values(E), minimo: moedas, runas: R, ossos: OSSOS, genesis: { presente, nos: NOS } }))
console.log(usados.size, 'mods;', B.length, 'bases;', Object.keys(E).length, 'essências;', R.length, 'runas;', OSSOS.length, 'ossos;', NOS.length, 'nós da Genesis Tree;', moedas)
console.log(aviso.length, 'avisos'); console.log(aviso.slice(0, 40).join('\n'))
