// Banco de provas (plano de evolução, E0c): para cada build de referência, o app monta a build com as funções
// que já tem (itens da referência; gemas, árvore e ascensão do zero) e a tabela compara com a referência.
// Mesma Configuração e mesma versão de árvore nos dois lados. Saída: bench/resultado/<data>/ (tabela.md + json + xml).
// Uso: npm run banco   (BANCO_SO=nome para uma build só; PESO_DANO=0.5 padrão)
import { mkdirSync, readFileSync, writeFileSync, appendFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { it } from 'vitest'
import { testEnginePaths } from '../tests/enginePaths'
import { DEFAULT_SETTINGS } from '../src/main/settings/Settings'
import { EngineProcess } from '../src/main/engine/EngineProcess'
import { HighsWorker } from '../src/main/build/HighsWorker'
import { runTreeAuto } from '../src/shared/treeAuto'
import { runTreeSolver } from '../src/shared/treeSolver'
import { runAuto } from '../src/shared/itemAuto'
import { ehSinergia } from '../src/shared/pacotes'

interface BuildDef { nome: string; arquivo: string; origem: string; travas: number[]; cega?: boolean; condicoesJogo?: string[] }
const DIR = resolve(__dirname)
const defs: BuildDef[] = JSON.parse(readFileSync(resolve(DIR, 'builds.json'), 'utf8')).builds
const SO = process.env.BANCO_SO
const PD = Number(process.env.PESO_DANO ?? '0.5')
// E5: o app também usa os pacotes (pensar como criador); BANCO_E5=0 roda só as funções de antes da E5
const E5 = process.env.BANCO_E5 !== '0'
// correção 8: a régua padrão é a do app (100% do dano e 100% do tempo da referência; antes 80/90, desenho E4); BANCO_METAS=antiga volta à régua velha
const METAS_REF = process.env.BANCO_METAS !== 'antiga'
const OUT = resolve(DIR, 'resultado', process.env.BANCO_TAG ?? new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-'))
const CHAVES = ['CombinedDPS', 'EHPSurvivalTime', 'TotalEHP', 'Life', 'EnergyShield', 'SpiritUnreserved'] as const

it('banco de provas', async () => {
  mkdirSync(OUT, { recursive: true })
  const LOG = (m: string) => appendFileSync(resolve(OUT, 'log.txt'), new Date().toISOString().slice(11, 19) + ' ' + m + '\n')
  // como no app: build antiga ganha as recompensas de missão (PoB 0.28; no 0.26 a Configuração já aplica)
  EngineProcess.missoes = true
  // as mesmas chaves com que o app sai (Configurações padrão): Potencial, Build inteira, Dano no alvo, rajada.
  // BANCO_CHAVES=0 mede com as chaves desligadas (como o banco media até a 0.1.105)
  if (process.env.BANCO_CHAVES !== '0') {
    EngineProcess.potencial = DEFAULT_SETTINGS.potencial
    EngineProcess.buildInteira = DEFAULT_SETTINGS.buildInteira
    EngineProcess.danoNoAlvo = DEFAULT_SETTINGS.danoNoAlvo
    EngineProcess.inimigoAndando = DEFAULT_SETTINGS.inimigoAndando
    EngineProcess.rajada = DEFAULT_SETTINGS.rajada
    EngineProcess.comoNoJogo = DEFAULT_SETTINGS.comoNoJogo
  }
  const e = new EngineProcess(testEnginePaths(), 1800000)
  await e.start()
  const highs = new HighsWorker()
  const solve = async (lp: string) => {
    const r: any = await Promise.race([highs.solve(lp, 30), new Promise<any>((ok) => setTimeout(() => ok({ status: 'TRAVOU', cols: {} }), 60000))])
    if (r.status === 'TRAVOU') LOG('solver travou (60 s)')
    return r
  }
  const req = ((c: string, p: object) => e.request(c as never, p as never)) as any
  const numeros = async () => {
    const s = (await req('summary', {})).stats ?? {}
    return Object.fromEntries(CHAVES.map((k) => [k, typeof s[k] === 'number' ? s[k] : null])) as Record<(typeof CHAVES)[number], number | null>
  }
  // 0.1.91 (P0): régua (b) = os mesmos números com as caixas "condições do jogo" da build ligadas (mesma lista nos
  // dois lados). Liga pelo XML (as caixas do PoB, sem passar pela lista de permitidas do set_config) e volta como estava.
  const comCondicoes = async (vars?: string[]) => {
    if (!vars?.length) return null
    const antes = (await req('export_xml', {})).xml as string
    const inputs = vars.map((v) => `<Input boolean="true" name="${v}"/>`).join('')
    const limpo = vars.reduce((x, v) => x.replace(new RegExp(`<Input[^>]*name="${v}"[^>]*/>`, 'g'), ''), antes)
    // as caixas ficam dentro do conjunto de Configuração ativo (<ConfigSet>), não direto em <Config>
    const ativo = antes.match(/<Config[^>]*activeConfigSet="(\d+)"/)?.[1] ?? '1'
    const re = new RegExp(`(<ConfigSet[^>]*id="${ativo}"[^>]*>)`)
    await req('load_xml', { xml: re.test(limpo) ? limpo.replace(re, `$1${inputs}`) : limpo.replace(/<Config([^>]*)>/, `<Config$1>${inputs}`) })
    const n = await numeros()
    await req('load_xml', { xml: antes })
    return n
  }
  const linhas: any[] = []
  for (const d of defs.filter((x) => !SO || x.nome === SO)) {
    const t0 = Date.now()
    const xml = readFileSync(resolve(DIR, 'builds', d.arquivo), 'utf8')
    const cfg = xml.match(/<Config[\s\S]*?<\/Config>/)![0]
    // referência
    const sum = await req('load_xml', { xml })
    const tv = await req('tree_version', {})
    const gg0 = await req('gem_groups', {})
    const principal = gg0.groups.find((g: any) => g.index === gg0.mainGroup)
    const ativas = principal.gems.filter((m: any) => !m.support && m.enabled)
    const ref = await numeros()
    const refJogo = await comCondicoes(d.condicoesJogo)
    LOG(`${d.nome}: referência ${JSON.stringify(ref)} árvore ${tv.atual}`)
    // o app monta: tira os grupos que não vêm de item ou nó, a árvore e a ascensão; mantém itens e Configuração
    const cls = await req('classes', {})
    const asc = cls.classes.flatMap((c: any) => c.ascendancies).find((a: any) => a.name === sum.ascendancy)
    for (;;) { const gg = await req('gem_groups', {}); const g = gg.groups.find((x: any) => !x.source); if (!g) break; await req('gem_group_remove', { group: g.index }) }
    if (asc) await req('asc_set', { ascendClassId: asc.id })
    const st0 = await req('tree_state', {})
    for (const n of st0.nodes.filter((n: any) => n.alloc && n.type !== 'ClassStart' && !n.ascendancy)) { try { await req('tree_dealloc', { id: n.id }) } catch { /* nó que sai junto com outro */ } }
    await req('set_level', { level: sum.level })
    await req('load_xml', { xml: (await req('export_xml', {})).xml.replace(/<Config[\s\S]*?<\/Config>/, cfg) })
    // skill principal: as mesmas gemas ativas do grupo principal da referência; suportes o app escolhe
    // skill principal que vem de um nó (ex.: Summon Infernal Hound do nó Loyal Hellhound do Infernalist): a gema não
    // tem id para recriar; o app pega o mesmo nó (fica travado) e usa o grupo que ele dá
    const doNo = /^Tree:(\d+)$/.exec(principal.source ?? '')
    if (doNo) await req('tree_alloc', { id: Number(doNo[1]) })
    else await req('gem_group_set', { gems: ativas.map((m: any) => ({ id: m.id, level: m.level, quality: Math.min(20, m.quality ?? 0) })) })
    // 0.1.112: a parte da skill que o criador escolheu no PoB (StatSetIndex; ex.: Poisonburst Arrow na parte "Poison
    // Burst", só veneno) vai também para a gema que o app recria. Sem isso o app media outra parte (o golpe da flecha) e a
    // comparação misturava as duas (Monge: 1813%). Mesma regra dos dois lados.
    const partes = [...xml.matchAll(/<Gem [^>]*skillId="([^"]+)"[^>]*>\s*<StatSetIndex index="(\d+)" grantedEffect="([^"]+)"\/>/g)]
    if (!doNo && partes.length) {
      let x = (await req('export_xml', {})).xml as string
      for (const [, skillId, idx, ge] of partes) {
        x = x.replace(new RegExp(`(<Gem [^>]*skillId="${skillId}"[^>]*?)\\s*/>`, 'g'), `$1><StatSetIndex index="${idx}" grantedEffect="${ge}"/></Gem>`)
      }
      await req('load_xml', { xml: x })
      LOG(`${d.nome}: parte da skill do criador mantida (${partes.map((m) => `${m[1]} = ${m[2]}`).join(', ')})`)
    }
    const gg = await req('gem_groups', {})
    const grupo = doNo ? gg.groups.find((g: any) => g.source === principal.source).index : gg.groups.filter((g: any) => !g.source).at(-1).index
    const sk = await req('skills', {})
    const g0 = (Array.isArray(sk.groups) ? sk.groups : []).find((g: any) => g.index === grupo)
    const nomePrincipal = sum.mainSkill?.name
    let active = 1
    if (g0) { const i = (g0.actives ?? []).findIndex((a: any) => a.name === nomePrincipal); if (i >= 0) active = i + 1 }
    await req('set_main_skill', { group: grupo, active })
    const tracks = [{ group: grupo, active }]
    // grupo que vem de nó muda de número quando a árvore muda (o PoB refaz os grupos de nó): acha de novo pela origem
    const acharGrupo = async () => {
      if (!doNo) return
      const g = (await req('gem_groups', {})).groups.find((x: any) => x.source === principal.source)
      if (!g) throw new Error(`a skill principal (${principal.source}) sumiu da build`)
      // o principal do PoB também é um número de grupo: põe de novo sempre
      tracks[0].group = g.index
      await req('set_main_skill', { group: g.index, active })
    }
    const pesos = { dano: PD, defesa: 1 - PD }
    // BANCO_METAS=ref: as metas padrão do desenho E4 sobre a referência (BANCO_PCT, padrão ≥ 100% do dano e do tempo de sobrevivência)
    // BANCO_PCT=100,100 = metas de dano e tempo em % da referência (padrão 100,100, o do app)
    const [pD, pT] = (process.env.BANCO_PCT ?? '100,100').split(',').map((x) => Number(x) / 100)
    const metasRef = METAS_REF && ref.CombinedDPS && ref.EHPSurvivalTime ? { dps: pD! * ref.CombinedDPS, tempo: pT! * ref.EHPSurvivalTime } : {}
    const metas = { res: ['Fire', 'Cold', 'Lightning'] as any, req: true, ...metasRef }
    for (const id of d.travas) await req('tree_alloc', { id })
    const ascIds = asc ? { ascEscolha: { ids: [asc.id] } } : {}
    const travas = [...d.travas, ...(doNo ? [Number(doNo[1])] : [])]
    const gemasTravadas: string[] = []
    // E5: spirit nunca negativo (regra do desenho E4, passo 5), não é meta de dano nem de defesa
    const metasE5 = E5 ? { ...metas, spirit: 0 } : metas
    const supE5 = E5 ? { linhagem: true, subirTier: true } : { linhagem: false, subirTier: false }
    await runTreeAuto(req, { budget: 0, ascBudget: 8, maxSwaps: 0, maxDist: 3, tracks, pesos, metas, ...ascIds, ...(travas.length ? { lock: travas } : {}) })
    await acharGrupo()
    await runAuto(req, { tracks, pesos, metas, supports: { slots: 5, ...supE5 }, buffs: { on: true } })
    let pacote = ''
    if (E5) {
      // o melhor pacote que rende mais junto (sinergia, mesma régua da tela) entra inteiro e fica travado; sem pacote
      // com sinergia, nada entra (as peças sozinhas o solver e as gemas já testam)
      await acharGrupo()
      const pr = await req('pacotes', { tracks })
      const lista = (Array.isArray(pr.pacotes) ? pr.pacotes : []).filter((x: any) => typeof x.junto?.dps === 'number' && x.junto.dps > 0 && ehSinergia(x))
      lista.sort((x: any, y: any) => y.junto.dps - x.junto.dps)
      const best = lista[0]
      if (best) {
        for (const x of [best.escalonador, best.conversor]) {
          try {
            if (x.tipo === 'no') { await req('tree_alloc', { id: x.id }); travas.push(x.id) }
            else { await req('gem_group_set', { gems: [{ id: x.id, level: x.nivel ?? 1, quality: 0 }] }); gemasTravadas.push(x.id) }
          } catch (err) { LOG(`${d.nome}: pacote, ${x.nome}: ${(err as Error).message}`) }
        }
        pacote = `${best.escalonador.nome} + ${best.conversor.nome} (junto ${Math.round(best.junto.dps)}%, sinergia ${best.sinergia?.toFixed(2) ?? 'sem dado'})`
        LOG(`${d.nome}: pacote aplicado ${pacote}`)
      } else { pacote = 'nenhum com sinergia'; LOG(`${d.nome}: nenhum pacote com sinergia`) }
    }
    const lock = travas.length ? { lock: travas } : {}
    for (let volta = 0; volta < 2; volta++) {
      const st = await req('tree_state', {})
      await acharGrupo()
      await runTreeSolver(req, solve, { modo: 'zero', livres: st.points.levelMax - st.points.used, tracks, pesos, metas: metasE5, ...lock })
      await acharGrupo()
      await runTreeAuto(req, { budget: 0, ascBudget: 8, maxSwaps: 0, maxDist: 3, tracks, pesos, metas: metasE5, ...ascIds, ...lock })
      await acharGrupo()
      await runAuto(req, { tracks, pesos, metas: metasE5, supports: { slots: 5, ...supE5 }, ...(volta === 1 && E5 ? { buffs: { on: true, keepIds: gemasTravadas } } : {}) })
    }
    await acharGrupo()
    const app = await numeros()
    const appJogo = await comCondicoes(d.condicoesJogo)
    const min = Math.round((Date.now() - t0) / 6000) / 10
    LOG(`${d.nome}: app ${JSON.stringify(app)} em ${min} min`)
    writeFileSync(resolve(OUT, `${d.nome}-app.xml`), (await req('export_xml', {})).xml)
    // 0.1.111: cartão "segunda skill que soma" (Build inteira). O app só sugere; aqui mede o que dá se a pessoa clicar
    // no primeiro cartão, à parte (a linha do app fica sem o clique)
    let clique: { cartao: string; n: Awaited<ReturnType<typeof numeros>> } | undefined
    try {
      const xmlApp = (await req('export_xml', {})).xml as string
      const ps = await req('pacotes_soma', { tracks, minDano: 0, minDefesa: 0 })
      const c = ps.pacotes?.[0]
      if (c) {
        const gema = c.pecas.find((x: any) => x.tipo === 'gema')
        await req('gem_group_set', { gems: gema.gemas.map((g: any) => ({ id: g.id, level: g.level ?? 1, quality: g.quality ?? 0 })) })
        await acharGrupo()
        clique = { cartao: c.pecas.map((x: any) => `${x.nome} ${x.nivel}`).join(' + '), n: await numeros() }
        LOG(`${d.nome}: com o cartão "${clique.cartao}" clicado: ${JSON.stringify(clique.n)}`)
        await req('load_xml', { xml: xmlApp })
        await acharGrupo()
      } else LOG(`${d.nome}: nenhum cartão de segunda skill que soma${ps.motivo ? ` (${ps.motivo})` : ''}`)
    } catch (err) { LOG(`${d.nome}: cartão da segunda skill falhou: ${(err as Error).message}`) }
    linhas.push({ nome: d.nome, cega: !!d.cega, arvore: tv.atual, ref, app, refJogo, appJogo, condicoesJogo: d.condicoesJogo ?? [], min, pacote, clique,
      grupos: (await req('gem_groups', {})).groups.map((g: any) => g.gems.map((m: any) => m.name).join(' + ')) })
  }
  const pct = (a: number | null, b: number | null) => (a != null && b ? Math.round((a / b) * 100) + '%' : 'sem dado')
  const f = (n: number | null) => (n == null ? 'sem dado' : Math.abs(n) >= 1000 ? Math.round(n).toLocaleString('pt-BR') : String(Math.round(n * 10) / 10))
  let md = `# Banco de provas, ${OUT.split('/').at(-1)}\n\nPeso dano ${PD}. App = funções atuais (itens da referência; gemas, árvore e ascensão do zero)${E5 ? '; com pacotes (E5)' : ''}${METAS_REF ? `; metas: ${process.env.BANCO_PCT ?? '100,100'} (% do dano, % do tempo de sobrevivência da referência)${process.env.BANCO_CHAVES !== '0' ? '; chaves do app ligadas (Potencial, Build inteira, Dano no alvo)' : '; chaves do app desligadas'}` : '; metas: resistências e atributos'}.\n\n`
  for (const l of linhas) if (l.pacote) md += `- ${l.nome}: pacote ${l.pacote}\n`
  md += '\n'
  md += '| Build | Medida | Referência | App | App/Ref |\n|---|---|---|---|---|\n'
  for (const l of linhas) for (const k of CHAVES) md += `| ${l.nome}${l.cega ? ' (cega)' : ''} | ${k} | ${f(l.ref[k])} | ${f(l.app[k])} | ${k === 'SpiritUnreserved' ? '' : pct(l.app[k], l.ref[k])} |\n`
  const comJogo = linhas.filter((l) => l.refJogo && l.appJogo)
  if (comJogo.length) {
    md += '\n## Régua (b): com as condições do jogo ligadas nos dois lados\n\n'
    for (const l of comJogo) md += `- ${l.nome}: ${l.condicoesJogo.join(', ')}\n`
    md += '\n| Build | Medida | Referência | App | App/Ref |\n|---|---|---|---|---|\n'
    for (const l of comJogo) for (const k of CHAVES) md += `| ${l.nome} | ${k} | ${f(l.refJogo[k])} | ${f(l.appJogo[k])} | ${k === 'SpiritUnreserved' ? '' : pct(l.appJogo[k], l.refJogo[k])} |\n`
  }
  const comClique = linhas.filter((l) => l.clique)
  if (comClique.length) {
    md += '\n## Se a pessoa clicar no cartão da segunda skill que soma (Build inteira)\n\n| Build | Cartão | Dano ref | Dano app + cartão | % | Sobrev. app + cartão |\n|---|---|---|---|---|---|\n'
    for (const l of comClique) md += `| ${l.nome} | ${l.clique!.cartao} | ${f(l.ref.CombinedDPS)} | ${f(l.clique!.n.CombinedDPS)} | ${pct(l.clique!.n.CombinedDPS, l.ref.CombinedDPS)} | ${f(l.clique!.n.EHPSurvivalTime)} |\n`
  }
  writeFileSync(resolve(OUT, 'tabela.md'), md)
  writeFileSync(resolve(OUT, 'resultado.json'), JSON.stringify(linhas, null, 1))
  highs.stop()
  await e.stop()
}, 7200000)
