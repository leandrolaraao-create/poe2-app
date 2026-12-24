// Fase 5 (calibração com o jogo, 24/12): compara o que o PoB calcula com o que a pessoa leu no painel do personagem e no
// painel da habilidade, e aponta a primeira suspeita. As suspeitas são testadas no PoB (comando `calibracao` da ponte):
// aqui só se vê qual delas leva o número do app ao número do jogo. Suspeita não é prova, e nada muda na conta sozinho.
import { RESIST_PENALTIES } from './ipc'

export type ChaveCal = 'Life' | 'EnergyShield' | 'Mana' | 'Spirit' | 'Str' | 'Dex' | 'Int' | 'Armour' | 'Evasion'
  | 'FireResist' | 'ColdResist' | 'LightningResist' | 'ChaosResist'
  | 'dps' | 'golpeMin' | 'golpeMax' | 'usos' | 'critico' | 'custoMana' | 'recarga'
export type ValoresCal = Partial<Record<ChaveCal, number>>

export interface HipoteseCal {
  tipo: 'caixa' | 'missoes' | 'penalidade' | 'estagios' | 'parte' | 'nivel' | 'acerto'
  /** só os números que mudam */
  valores: ValoresCal
  var?: string
  rotulo?: string
  ligar?: boolean
  valor?: number
  de?: number
  indice?: number
  quantas?: number
}
export interface LinhaNaoLida { tipo: 'item' | 'no' | 'gema'; onde?: string; slot?: string; id?: number; linha: string }

export interface CalibracaoRaw {
  group: number
  skill?: string
  desligada?: string
  valores: ValoresCal
  /** o PoB devolve {} no lugar de lista vazia */
  hipoteses: HipoteseCal[] | Record<string, never>
  naoLidas: LinhaNaoLida[] | Record<string, never>
  penalidade: number
  manaCheia?: boolean
  estagios?: { nome: string; estagios: number }[] | Record<string, never>
  /** ataque com duas armas: a faixa do golpe é a da mão principal */
  maos?: number
  /** o tempo acabou antes de testar todas as suspeitas */
  parcial?: boolean
}
const lista = <T>(v: T[] | Record<string, never> | undefined): T[] => (Array.isArray(v) ? v : [])

export interface CampoCal { chave: ChaveCal; nome: string; grupo: 'personagem' | 'habilidade'; unidade?: string; casas: number; se: string }
const ITENS = 'confira se itens, joias e árvore do app são os mesmos do jogo'
const GEMA = 'confira nível, qualidade e suportes da gema'
export const CAMPOS: CampoCal[] = [
  { chave: 'dps', nome: 'Dano por segundo', grupo: 'habilidade', casas: 0, se: GEMA },
  { chave: 'golpeMin', nome: 'Dano total, o menor', grupo: 'habilidade', casas: 0, se: GEMA },
  { chave: 'golpeMax', nome: 'Dano total, o maior', grupo: 'habilidade', casas: 0, se: GEMA },
  { chave: 'usos', nome: 'Usos por segundo', grupo: 'habilidade', casas: 2, se: 'confira velocidade de ataque ou conjuração em itens e árvore' },
  { chave: 'critico', nome: 'Chance de crítico', grupo: 'habilidade', unidade: '%', casas: 1, se: 'confira crítico em itens e árvore' },
  { chave: 'custoMana', nome: 'Custo de mana', grupo: 'habilidade', casas: 0, se: 'confira o nível da gema e os suportes' },
  { chave: 'recarga', nome: 'Recarga (segundos)', grupo: 'habilidade', unidade: ' s', casas: 2, se: GEMA },
  { chave: 'Life', nome: 'Vida', grupo: 'personagem', casas: 0, se: ITENS },
  { chave: 'EnergyShield', nome: 'Escudo de energia', grupo: 'personagem', casas: 0, se: ITENS },
  { chave: 'Mana', nome: 'Mana', grupo: 'personagem', casas: 0, se: ITENS },
  { chave: 'Spirit', nome: 'Espírito (Spirit)', grupo: 'personagem', casas: 0, se: 'confira itens com espírito' },
  { chave: 'Str', nome: 'Força', grupo: 'personagem', casas: 0, se: 'confira os nós de atributo da árvore' },
  { chave: 'Dex', nome: 'Destreza', grupo: 'personagem', casas: 0, se: 'confira os nós de atributo da árvore' },
  { chave: 'Int', nome: 'Inteligência', grupo: 'personagem', casas: 0, se: 'confira os nós de atributo da árvore' },
  { chave: 'Armour', nome: 'Armadura', grupo: 'personagem', casas: 0, se: ITENS },
  { chave: 'Evasion', nome: 'Evasão', grupo: 'personagem', casas: 0, se: ITENS },
  { chave: 'FireResist', nome: 'Resistência a fogo', grupo: 'personagem', unidade: '%', casas: 0, se: ITENS },
  { chave: 'ColdResist', nome: 'Resistência a frio', grupo: 'personagem', unidade: '%', casas: 0, se: ITENS },
  { chave: 'LightningResist', nome: 'Resistência a raio', grupo: 'personagem', unidade: '%', casas: 0, se: ITENS },
  { chave: 'ChaosResist', nome: 'Resistência a caos', grupo: 'personagem', unidade: '%', casas: 0, se: ITENS }
]
const CAMPO = new Map(CAMPOS.map((c) => [c.chave, c]))

/** "1.176", "1.176,5", "3,1", "3.1", "77%", "0,8 s". Ponto seguido de 3 dígitos é milhar, como o jogo em português mostra. */
export function lerNumero(txt: string | undefined): number | undefined {
  const t = (txt ?? '').replace(/[%s\s+]/gi, '').replace('−', '-')
  if (!t) return undefined
  let n = t
  if (t.includes(',')) n = /,\d{3}(,\d{3})*(\.\d+)?$/.test(t) && !/\.\d{3},/.test(t) && t.includes('.') ? t.replace(/,/g, '') : t.replace(/\./g, '').replace(',', '.')
  else if (/^-?[1-9]\d{0,2}(\.\d{3})+$/.test(t)) n = t.replace(/\./g, '')
  return /^-?\d+(\.\d+)?$/.test(n) ? Number(n) : NaN
}

/** folga = só o arredondamento do painel; no dano por segundo, também 1% (o jogo arredonda o golpe antes de multiplicar) */
export function bate(chave: ChaveCal, app: number, jogo: number): boolean {
  const casas = CAMPO.get(chave)?.casas ?? 0
  const folga = 10 ** -casas
  return Math.abs(app - jogo) <= (chave === 'dps' ? Math.max(folga, Math.abs(jogo) * 0.01) : folga) + 1e-9
}

export interface Suspeita { h: HipoteseCal; titulo: string; fazer: string; valor: number; bate: boolean; explica: ChaveCal[]; estraga: ChaveCal[] }
export interface LinhaCal { campo: CampoCal; app?: number; jogo?: number; estado: 'vazio' | 'invalido' | 'sem-dado' | 'bate' | 'difere'; diferenca?: number; suspeitas: Suspeita[] }
export interface CalibracaoView {
  linhas: LinhaCal[]
  conferidas: number
  batem: number
  /** a que explica mais números de uma vez */
  primeira?: Suspeita
  semExplicacao: LinhaCal[]
}

export function textoHipotese(h: HipoteseCal): { titulo: string; fazer: string } {
  const pen = RESIST_PENALTIES.find((p) => p.value === h.valor)?.label ?? `${h.valor}%`
  switch (h.tipo) {
    case 'caixa': {
      if (h.var?.startsWith('quest')) {
        return h.ligar ? { titulo: `recompensa de missão que o PoB não conta: "${h.rotulo}"`, fazer: 'marque essa missão na aba Configuration do seu PoB e atualize o personagem' }
          : { titulo: `recompensa de missão que você talvez ainda não tenha: "${h.rotulo}"`, fazer: 'se ainda não fez essa missão, desmarque na aba Configuration do seu PoB e atualize o personagem' }
      }
      return { titulo: `condição "${h.rotulo}" ${h.ligar ? 'ligada no jogo e desligada no app' : 'ligada no app e desligada no jogo'}`, fazer: `${h.ligar ? 'marque' : 'desmarque'} essa caixa na aba Configuration do seu PoB e atualize o personagem` }
    }
    case 'missoes':
      return { titulo: h.valor === 0 ? `recompensas de missão: o PoB conta ${h.quantas} e você talvez não tenha nenhuma` : `recompensas de missão: o PoB conta ${h.quantas} de depois do ato ${h.valor}`,
        fazer: 'desmarque na aba Configuration do seu PoB as missões que ainda não fez e atualize o personagem' }
    case 'penalidade': return { titulo: `penalidade de resistência: o jogo parece usar a de ${pen}`, fazer: 'troque a penalidade de resistência nos Ajustes das contas, na lateral' }
    case 'estagios': return { titulo: 'habilidade com o mínimo de estágios (sem canalizar até o fim)', fazer: 'nada a corrigir: compare com a canalização cheia, ou desligue "Como no painel do jogo"' }
    case 'parte': return { titulo: `o painel do jogo está mostrando outra parte da habilidade: "${h.rotulo ?? h.indice}"`, fazer: 'compare com a primeira parte do painel da habilidade no jogo' }
    case 'nivel': return { titulo: `gema no nível ${h.valor} (o app tem ${h.de})`, fazer: 'atualize o personagem: a gema subiu ou desceu de nível desde a importação, ou falta um item com "+ nível"' }
    case 'acerto': return { titulo: `o painel não descontou a chance de acertar (${Math.round(h.valor ?? 0)}% no PoB)`, fazer: 'nada a corrigir na build: anote, porque isso vira regra do app se se repetir em outros ataques' }
  }
}

// no empate, a causa mais comum primeiro: dado desatualizado, ato, missão, condição
const ORDEM: HipoteseCal['tipo'][] = ['penalidade', 'nivel', 'missoes', 'estagios', 'caixa', 'parte', 'acerto']

export function calibrar(raw: CalibracaoRaw, digitado: Partial<Record<ChaveCal, string>>): CalibracaoView {
  const linhas: LinhaCal[] = CAMPOS.map((campo) => {
    const app = raw.valores[campo.chave]
    const jogo = lerNumero(digitado[campo.chave])
    const estado: LinhaCal['estado'] = jogo === undefined ? 'vazio' : Number.isNaN(jogo) ? 'invalido' : app === undefined ? 'sem-dado' : bate(campo.chave, app, jogo) ? 'bate' : 'difere'
    return { campo, app, jogo: estado === 'invalido' ? undefined : jogo, estado, ...(estado === 'difere' ? { diferenca: jogo! - app! } : {}), suspeitas: [] }
  })
  const medidas = linhas.filter((l) => l.estado === 'bate' || l.estado === 'difere')
  const difere = medidas.filter((l) => l.estado === 'difere')
  const todas: { h: HipoteseCal; explica: ChaveCal[]; estraga: ChaveCal[]; saldo: number }[] = []
  for (const h of lista(raw.hipoteses)) {
    const explica: ChaveCal[] = [], estraga: ChaveCal[] = []
    let perto = false
    for (const l of medidas) {
      const v = h.valores[l.campo.chave]
      if (v === undefined) continue
      const b = bate(l.campo.chave, v, l.jogo!)
      if (l.estado === 'difere') {
        if (b) explica.push(l.campo.chave)
        else if (Math.abs(v - l.jogo!) < Math.abs(l.diferenca!) / 2) perto = true
      } else if (!b) estraga.push(l.campo.chave)
    }
    if (explica.length || perto) todas.push({ h, explica, estraga, saldo: explica.length - estraga.length })
  }
  todas.sort((a, b) => b.saldo - a.saldo || a.estraga.length - b.estraga.length || ORDEM.indexOf(a.h.tipo) - ORDEM.indexOf(b.h.tipo))
  for (const l of difere) {
    const c = l.campo.chave
    const cand = todas.flatMap((t) => {
      const valor = t.h.valores[c]
      if (valor === undefined) return []
      const b = bate(c, valor, l.jogo!)
      const falta = Math.abs(valor - l.jogo!)
      if (!b && falta >= Math.abs(l.diferenca!) / 2) return []
      return [{ h: t.h, ...textoHipotese(t.h), valor, bate: b, explica: t.explica, estraga: t.estraga, falta }]
    })
    const certas = cand.filter((x) => x.bate)
    // sem nenhuma que feche: a que mais aproxima, sem estragar o que já batia
    const usa = certas.length ? certas.slice(0, 3) : cand.filter((x) => !x.estraga.length).sort((a, b) => a.falta - b.falta).slice(0, 1)
    l.suspeitas = usa.map(({ falta: _f, ...s }) => s)
  }
  const melhor = todas.find((t) => t.explica.length)
  const primeira = melhor && melhor.saldo > 0
    ? { h: melhor.h, ...textoHipotese(melhor.h), valor: melhor.h.valores[melhor.explica[0]!]!, bate: true, explica: melhor.explica, estraga: melhor.estraga } : undefined
  return { linhas, conferidas: medidas.length, batem: medidas.length - difere.length, primeira, semExplicacao: difere.filter((l) => !l.suspeitas.some((s) => s.bate)) }
}

// palavras do texto oficial (em inglês) que ligam uma linha não lida ao número que divergiu
const PALAVRAS: Partial<Record<ChaveCal, RegExp>> = {
  dps: /damage|critical|speed|penetrat|hit|cast|attack/i, golpeMin: /damage/i, golpeMax: /damage/i, usos: /speed|cast|attack/i, critico: /critical/i,
  custoMana: /cost|mana/i, recarga: /cooldown/i, Life: /life/i, EnergyShield: /energy shield/i, Mana: /mana/i, Spirit: /spirit/i,
  Str: /strength|attribute/i, Dex: /dexterity|attribute/i, Int: /intelligence|attribute/i, Armour: /armour/i, Evasion: /evasion/i,
  FireResist: /resist/i, ColdResist: /resist/i, LightningResist: /resist/i, ChaosResist: /resist/i
}
/** Linhas que o PoB não lê: primeiro as que falam de um número que divergiu sem explicação. */
export function naoLidasPara(raw: CalibracaoRaw, linhas: LinhaCal[]): { citam: LinhaNaoLida[]; outras: LinhaNaoLida[] } {
  const res = linhas.flatMap((l) => PALAVRAS[l.campo.chave] ?? [])
  const citam: LinhaNaoLida[] = [], outras: LinhaNaoLida[] = []
  // nome interno de gema (stat_com_sublinhado) também vale: as palavras aparecem nele
  for (const n of lista(raw.naoLidas)) (res.some((r) => r.test(n.linha.replace(/_/g, ' '))) ? citam : outras).push(n)
  return { citam, outras }
}

// ---- medidas guardadas: a fila de regras (C5 da "Cobertura do motor") é o que se repete sem explicação
export interface MedidaCal {
  id: string
  quando: string
  personagem: string
  nivel?: number
  skill?: string
  versaoApp?: string
  versaoPob?: string
  linhas: { chave: ChaveCal; app: number; jogo: number; bate: boolean; suspeita?: string }[]
  naoLidas: string[]
}
export type MedidaNova = Omit<MedidaCal, 'id' | 'quando' | 'versaoApp' | 'versaoPob'>

export function medidaDe(raw: CalibracaoRaw, v: CalibracaoView, quem: { personagem: string; nivel?: number }): MedidaNova {
  return { ...quem, skill: raw.skill,
    linhas: v.linhas.filter((l) => l.estado === 'bate' || l.estado === 'difere').map((l) => {
      const s = l.suspeitas.find((x) => x.bate)
      return { chave: l.campo.chave, app: l.app!, jogo: l.jogo!, bate: l.estado === 'bate', ...(s ? { suspeita: s.titulo } : {}) }
    }),
    naoLidas: v.semExplicacao.length ? naoLidasPara(raw, v.semExplicacao).citam.map((n) => `${n.linha} (${n.onde ?? n.tipo})`).slice(0, 20) : [] }
}

export interface ItemFila { chave: ChaveCal; nome: string; skill?: string; vezes: number; razao: number; ultima: string }
/** divergências sem explicação, juntas por habilidade e número: as que mais se repetem primeiro */
export function filaDeRegras(ms: MedidaCal[]): ItemFila[] {
  const m = new Map<string, ItemFila>()
  for (const x of [...ms].sort((a, b) => a.quando.localeCompare(b.quando))) {
    for (const l of x.linhas) {
      if (l.bate || l.suspeita) continue
      const campo = CAMPO.get(l.chave)
      if (!campo) continue
      const skill = campo.grupo === 'habilidade' ? x.skill : undefined
      const k = `${l.chave}|${skill ?? ''}`
      m.set(k, { chave: l.chave, nome: campo.nome, skill, vezes: (m.get(k)?.vezes ?? 0) + 1, razao: l.app ? l.jogo / l.app : NaN, ultima: x.quando })
    }
  }
  return [...m.values()].sort((a, b) => b.vezes - a.vezes || b.ultima.localeCompare(a.ultima))
}

const f = (v: number): string => v.toLocaleString('pt-BR', { maximumFractionDigits: 2 })
export function relatorio(m: MedidaNova & Partial<MedidaCal>): string {
  return [`Calibração · ${m.personagem}${m.nivel ? ` nível ${m.nivel}` : ''}${m.skill ? ` · ${m.skill}` : ''}${m.versaoApp ? ` · app ${m.versaoApp}` : ''}${m.versaoPob ? ` · PoB ${m.versaoPob}` : ''}`,
    ...m.linhas.map((l) => `${CAMPO.get(l.chave)?.nome ?? l.chave}: app ${f(l.app)}, jogo ${f(l.jogo)} — ${l.bate ? 'bate' : l.suspeita ? `suspeita: ${l.suspeita}` : 'sem explicação'}`),
    ...(m.naoLidas.length ? ['Linhas que o PoB não lê e falam desses números:', ...m.naoLidas.map((n) => `- ${n}`)] : [])].join('\n')
}
