// 0.1.91 (P0b): auditoria de cobertura de dados. Diz o que existe no jogo atual e o motor do app (PoB) ainda não tem:
// únicos (lista oficial do trade, data/trade2/items-en.json), gemas reais (dados do jogo) e nós notáveis/chaves/ascensão
// (PassiveSkills). E o contrário: mods do PoB que não estão nos dados do jogo (sobras que não podem entrar em item raro).
// Uso: npm run cobertura   (DADOS_JOGO=<pasta extraída do jogo>, padrão /mnt/project-files/dados-jogo-1.0.0.5.3)
// Saída: bench/resultado/cobertura-<data>/faltam.md + faltam.json. Só lê; não muda nada.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { resolve } from 'node:path'
import { it } from 'vitest'
import { testEnginePaths } from '../tests/enginePaths'
import { EngineProcess } from '../src/main/engine/EngineProcess'

const DIR = resolve(__dirname)
const DADOS = process.env.DADOS_JOGO ?? '/mnt/project-files/dados-jogo-1.0.0.5.3'
const OUT = resolve(DIR, 'resultado', 'cobertura-' + new Date().toISOString().slice(0, 10))
const lerJson = (f: string): any => {
  const p = resolve(DADOS, f)
  if (existsSync(p)) return JSON.parse(readFileSync(p, 'utf8'))
  if (existsSync(p + '.gz')) return JSON.parse(gunzipSync(readFileSync(p + '.gz')).toString('utf8'))
  return null
}

it('cobertura de dados', async () => {
  mkdirSync(OUT, { recursive: true })
  const trade = JSON.parse(readFileSync(resolve(DIR, '../data/trade2/items-en.json'), 'utf8')).result as { id: string; entries: any[] }[]
  const partes = new Set(['accessory', 'armour', 'weapon', 'jewel', 'flask'])
  const unicos = trade.filter((c) => partes.has(c.id)).flatMap((c) => c.entries.filter((x) => x.name && x.flags?.unique).map((x) => ({ name: x.name, type: x.type })))
  const gemasJogo = lerJson('gemas-jogo.json') as any[] | null
  // gema que conta = a que o trade oficial vende (os dados do jogo também têm gemas de teste, [DNT], removidas)
  const gemasTrade = new Set(trade.filter((c) => c.id === 'gem').flatMap((c) => c.entries.map((x) => x.type ?? x.text)))
  const gemas = (gemasJogo ?? []).filter((g) => gemasTrade.has(g.name)).map((g) => ({ id: g.id, name: g.name, ge: g.ge }))
  const passivas = (lerJson('English/PassiveSkills.json') ?? []) as any[]
  // a tabela também traz o atlas e árvores de joia (ids Atlas*, Brequel*, AbyssJewel*): fora da árvore do personagem
  const foraDaArvore = /^(Atlas|Brequel|AbyssJewel)/
  const nos = passivas.filter((n) => (n.IsNotable || n.IsKeystone || n.Ascendancy !== null) && !foraDaArvore.test(n.Id)).map((n) => n.Id as string)
  const mods = ((lerJson('English/Mods.json') ?? []) as any[]).filter((m) => m.Domain === 1).map((m) => m.Id as string)
  const e = new EngineProcess(testEnginePaths(), 600000)
  await e.start()
  const req = ((c: string, p: object) => e.request(c as never, p as never)) as any
  await req('new_build', { classId: 1, ascendClassId: 0, level: 90 })
  const r = await req('cobertura_dados', { unicos, gemas, nos, mods })
  e.stop()
  const lista = (x: any) => (Array.isArray(x) ? x : [])
  const ver = (() => { try { return JSON.parse(readFileSync(resolve(DADOS, 'config.json'), 'utf8')).patch } catch { return '?' } })()
  const md = [
    `# Cobertura de dados: o que o jogo tem e o motor do app ainda não (${new Date().toISOString().slice(0, 10)})`,
    '',
    `Fontes: trade oficial (data/trade2/items-en.json, ${unicos.length} únicos), dados do jogo ${ver} (${gemas.length} gemas que o trade vende, ${nos.length} nós notáveis/chaves/ascensão, ${mods.length} mods de item). Motor: PoB do app.`,
    '',
    `## Únicos do trade sem dados no PoB (${lista(r.unicosSemPoB).length})`,
    'No app: ficam "sem dado" (o .build e a importação avisam). Só entram por fonte: PoB novo, GGPK, anúncio do trade ou Ctrl+C de item real.',
    ...lista(r.unicosSemPoB).map((u: any) => `- ${u.name} (${u.type ?? '?'})`),
    '',
    `## Gemas reais do jogo sem PoB (${lista(r.gemasSemPoB).length})`,
    ...lista(r.gemasSemPoB).map((g: any) => `- ${g.name ?? g.id} \`${g.id}\`${lista(g.efeitos).length ? ' — efeito no PoB: ' + lista(g.efeitos).map((x: any) => `${x.id} ${x.temEfeito ? 'sim' : 'não'}`).join(', ') : ''}`),
    '',
    `## Nós notáveis/chaves/ascensão do jogo que a árvore do PoB não tem (${lista(r.nosSemPoB).length})`,
    'Sem atlas e árvores de joia. Pode ter ascensões que ainda não saíram (a tabela do jogo traz todas); confira antes de agir.',
    ...lista(r.nosSemPoB).slice(0, 300).map((n: string) => `- \`${n}\``),
    '',
    `## Ao contrário: o PoB tem e o jogo não`,
    `- Únicos no PoB fora do trade: ${lista(r.unicosSoNoPoB).length} (sobras da 0.5/Standard ou fora do trade).`,
    `- Notáveis/chaves/ascensão no PoB fora do PassiveSkills: ${r.nosSoNoPoB}.`,
    `- Mods de item no PoB fora da tabela Mods do jogo: ${r.modsSoNoPoB}${lista(r.modsSoNoPoBExemplos).length ? ' (ex.: ' + lista(r.modsSoNoPoBExemplos).slice(0, 10).join(', ') + ')' : ''}. Item raro montado pelo app só pode usar mod que está no jogo.`,
  ].join('\n')
  writeFileSync(resolve(OUT, 'faltam.md'), md + '\n')
  writeFileSync(resolve(OUT, 'faltam.json'), JSON.stringify(r, null, 1))
}, 1800000)
