// Números do PoB na tela: inteiro arredondado (como o jogo mostra) e, se houver parte decimal, o valor
// com 2 casas entre colchetes (o que o PoB calculou). Ex.: 1234,47 -> "1.234 [1.234,47]"; 1234 -> "1.234".
// Pedido do Leandro em 09/12. ESCOLHA DO APP: arredondamento ao inteiro mais próximo; o valor entre colchetes
// é o exato, para comparar com o painel do jogo.

const int = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 })
const dec = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

// U4 (simplificação 24/12): o valor exato entre colchetes aparece só com "Avançado" ligado; para quem chega, o número
// arredondado, como o jogo mostra (o exato continua na conta "por que esse número?").
let exato = true
export function setNumeroExato(v: boolean): void { exato = v }

/** "1.234 [1.234,47]"; sem parte decimal (até 0,005) = só o inteiro; ausente = "sem dado" */
export function gameNum(v: number | undefined, signed = false): string {
  if (v === undefined || !Number.isFinite(v)) return 'sem dado'
  const r = Math.round(v)
  // correção 13: abaixo de 1, "0 [0,14]" parecia zero; mostra só o número com casas
  if (r === 0 && Math.abs(v) >= 0.005) return (signed && v > 0 ? '+' : '') + dec.format(v).replace('-', '−')
  const sign = (x: number) => (signed && x > 0 ? '+' : '')
  const head = sign(r) + int.format(r === 0 ? 0 : r).replace('-', '−')
  if (Math.abs(v - r) < 0.005 || !exato) return head
  return `${head} [${sign(v)}${dec.format(v).replace('-', '−')}]`
}
