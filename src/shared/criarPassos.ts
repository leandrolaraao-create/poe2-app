// Passos 5 e 6 de "Criar build" (simplificação 24/12): requisitos que faltam e conferência com o painel do jogo.
// Só saídas do PoB (summary.stats). Resistência: limite comum do jogo 75% (o PoB devolve MissingXResist = o que falta).
import type { BuildSummary, Stats } from './engine'

export interface Requisito { chave: string; nome: string; tem?: number; precisa?: number; falta: number; unidade: string; como: string }

const n = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) ? v : undefined)

export function requisitos(s: Stats): Requisito[] {
  const st = s as Record<string, number | undefined>
  const out: Requisito[] = []
  const ATR: [string, string][] = [['Str', 'Força (Strength)'], ['Dex', 'Destreza (Dexterity)'], ['Int', 'Inteligência (Intelligence)']]
  for (const [k, nome] of ATR) {
    const tem = n(st[k]), precisa = n(st['Req' + k])
    if (!precisa) continue
    out.push({ chave: k, nome, tem, precisa, falta: tem === undefined ? 0 : Math.max(0, precisa - tem), unidade: '',
      como: 'um nó de atributo da árvore (o app escolhe pelo que falta na árvore automática) ou um item com a linha do atributo' })
  }
  const RES: [string, string][] = [['Fire', 'Resistência a fogo'], ['Cold', 'Resistência a frio'], ['Lightning', 'Resistência a raio'], ['Chaos', 'Resistência a caos']]
  for (const [k, nome] of RES) {
    const tem = n(st[k + 'Resist'])
    const falta = n(st['Missing' + k + 'Resist']) ?? 0
    if (tem === undefined) continue
    // caos fora do limite é comum no começo do jogo: só entra se o PoB disser que falta
    if (k === 'Chaos' && falta <= 0) continue
    out.push({ chave: k + 'Resist', nome, tem, precisa: falta > 0 ? tem + falta : undefined, falta, unidade: '%',
      como: 'linha de resistência em anel, amuleto, cinto ou botas (os raros que mais rendem estão em Itens) ou nó de resistência' })
  }
  const sp = n(st.SpiritUnreserved)
  if (sp !== undefined && sp < 0) out.push({ chave: 'Spirit', nome: 'Espírito (Spirit) livre', tem: sp, precisa: 0, falta: -sp, unidade: '', como: 'tirar uma aura/buff ou pegar espírito em item' })
  const custo = n(st.ManaCost), livre = n(st.ManaUnreserved)
  if (custo !== undefined && livre !== undefined && custo > livre) out.push({ chave: 'Mana', nome: 'Mana livre para usar a habilidade', tem: livre, precisa: custo, falta: custo - livre, unidade: '', como: 'mais mana (item ou nó) ou um suporte que não aumente o custo' })
  return out
}

export interface LinhaConferir { chave: string; nome: string; onde: string; app?: number; unidade?: string; seDiferente: string }

export function conferir(b: BuildSummary): LinhaConferir[] {
  const st = b.stats as Record<string, number | undefined>
  const itens = 'confira se os itens equipados são os mesmos'
  return [
    { chave: 'Life', nome: 'Vida', onde: 'topo do painel', app: n(st.Life), seDiferente: itens },
    { chave: 'EnergyShield', nome: 'Escudo de energia', onde: 'topo do painel', app: n(st.EnergyShield), seDiferente: itens },
    { chave: 'Mana', nome: 'Mana', onde: 'topo do painel', app: n(st.Mana), seDiferente: itens },
    { chave: 'Spirit', nome: 'Espírito (Spirit)', onde: 'topo do painel', app: n(st.Spirit), seDiferente: 'confira auras e itens com espírito' },
    { chave: 'Str', nome: 'Força', onde: 'atributos', app: n(st.Str), seDiferente: 'confira os nós de atributo da árvore' },
    { chave: 'Dex', nome: 'Destreza', onde: 'atributos', app: n(st.Dex), seDiferente: 'confira os nós de atributo da árvore' },
    { chave: 'Int', nome: 'Inteligência', onde: 'atributos', app: n(st.Int), seDiferente: 'confira os nós de atributo da árvore' },
    { chave: 'FireResist', nome: 'Resistência a fogo', onde: 'aba Resistências', app: n(st.FireResist), unidade: '%', seDiferente: 'confira o ato escolhido na lateral (penalidade) e os itens' },
    { chave: 'ColdResist', nome: 'Resistência a frio', onde: 'aba Resistências', app: n(st.ColdResist), unidade: '%', seDiferente: 'confira o ato escolhido na lateral (penalidade) e os itens' },
    { chave: 'LightningResist', nome: 'Resistência a raio', onde: 'aba Resistências', app: n(st.LightningResist), unidade: '%', seDiferente: 'confira o ato escolhido na lateral (penalidade) e os itens' },
    { chave: 'CombinedDPS', nome: `Dano por segundo${b.mainSkill?.name ? ` de ${b.mainSkill.name}` : ''}`, onde: 'painel da habilidade (passe o mouse na gema)', app: n(st.CombinedDPS),
      seDiferente: 'ligue "Como no painel do jogo" na lateral; se continuar diferente, confira suportes e nível das gemas' }
  ]
}
