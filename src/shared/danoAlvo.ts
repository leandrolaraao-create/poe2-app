// 0.1.85 "dano no alvo" (Leandro 18/12): o motor soma as partes da skill que acertam o mesmo alvo (tabela revisada
// engine/partes-skills.json). Aqui só o texto em português de cada parte para a tela.
import type { DanoParte } from './engine'
import { numCasas } from './numFormat'
import { gameTermsEn } from './gameTerms'
import condicoes from './data/condicoes.json'

const ESTADOS = (condicoes as unknown as { estados: Record<string, { en: string; pt?: string }> }).estados

export const TIPO_PARTE_PT: Record<string, string> = {
  principal: 'parte principal',
  soma: 'acerta o mesmo alvo em todo uso',
  condicao: 'só com condição',
  repeticao: 'golpes repetidos no alvo',
  outros_alvos: 'acerta outros inimigos, não o alvo',
  alternativa: 'variante que troca o golpe',
  sem_dado: 'sem dado'
}

export function estadoPt(e?: string): string | undefined {
  if (!e) return undefined
  const x = ESTADOS[e]
  return x ? x.pt ?? x.en : e
}

/** o nome do estado no idioma dos termos do jogo */
export function estadoNome(e?: string): string | undefined {
  return e && gameTermsEn() ? ESTADOS[e]?.en ?? e : estadoPt(e)
}

export interface DanoParteView {
  rotulo: string
  valor?: number
  conta: boolean
  nota: string
}

/** Uma linha por parte: o que é, quanto deu e por que entrou ou ficou fora da soma. */
export function danoPartesView(partes: DanoParte[] | Record<string, never> | undefined): DanoParteView[] {
  if (!Array.isArray(partes)) return []
  return partes.map((p) => {
    const rot = `${p.indice}. ${p.rotulo ?? 'parte'} (en)`
    let nota = TIPO_PARTE_PT[p.tipo] ?? p.tipo
    if (p.tipo === 'condicao') {
      const est = estadoPt(p.estado) ?? 'condição'
      const modo = p.modo === 'substitui' ? 'troca a parte principal' : 'soma'
      nota = p.estadoAtivo ? `com ${est}: a build aplica, ${modo}` : `com ${est}: a build não aplica (fora da soma)`
    } else if (p.tipo === 'repeticao' && p.golpesPorSegundo !== undefined) {
      nota = `${p.golpesPorSegundo} golpes por segundo no alvo, pelos dados do jogo${p.hipotese ? ' (com hipótese, ver motivo)' : ''}`
    } else if (p.tipo === 'principal') {
      nota = p.conta === false ? 'parte principal (trocada pela parte com condição)' : 'parte principal (o número que o PoB mostra)'
    }
    if (p.efeitos?.length) {
      const nomes = p.efeitos.map((e) => (e.tipo === 'Bleed' ? 'o sangramento' : 'a queimadura')).join(' e ')
      const volta = p.efeitos[0]!
      nota = `conta só ${nomes} do golpe final: dura ${numCasas(volta.duracao, 1)} s e a sequência volta em ${numCasas(volta.volta, 1)} s; o golpe em si fica sem dado`
      return { rotulo: rot, valor: p.dps, conta: p.conta === true, nota }
    }
    if (p.taxa) nota += p.taxa.fracao > 0 ? ` · conta em ${Math.round(p.taxa.fracao * 100)}% dos golpes (acúmulo de ${p.taxa.acumuloPorGolpe.toFixed(0)}% por golpe, PoB)${p.taxa.teto ? '; é o teto: ' + p.taxa.teto : ''}` : ' · acúmulo 0 por golpe no PoB: não conta'
    if (p.limite) nota += ` · limitada a ${p.limite.maximo} ao mesmo tempo, ${p.limite.vida} s cada = ${numCasas(p.limite.porSeg, 2)} por segundo (você usa ${numCasas(p.limite.usosPorSeg, 2)} por segundo; dados da gema)`
    if (p.dps === undefined && p.tipo !== 'principal' && (p.tipo === 'soma' || p.tipo === 'condicao' || p.tipo === 'repeticao')) nota += ' · o PoB não calculou esta parte (sem dado)'
    return { rotulo: rot, valor: p.dps, conta: p.conta === true, nota: p.motivo ? `${nota} · ${p.motivo}` : nota }
  })
}
