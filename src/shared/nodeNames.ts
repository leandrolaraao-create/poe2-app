// Nome dos nós da árvore na tela: em inglês (padrão) ou como aparece no cliente pt-BR do jogo. O PoB só tem os nomes em inglês.
// Fonte: lista oficial do trade do jogo ("Allocates #" / "Atribui #", com o id do nó), gerada por
// scripts/node-names-ptbr.py. Só os notáveis estão nessa lista; os outros nós ficam sem nome em pt
// (sem dado) e a tela mostra os efeitos deles, que já vêm em pt.
import data from './data/node-names-ptbr.json'
import { gameTermsEn } from './gameTerms'

const NODES: Record<string, [string, string]> = data.nos as unknown as Record<string, [string, string]>

/** nome oficial em pt do nó; undefined se o jogo não lista o nó ou se o nome em inglês não confere (outra versão da árvore) */
export function nodePt(id: number | string, enName: string | undefined): string | undefined {
  // termos do jogo em inglês (padrão desde 17/12/2026): o nome do PoB é o do jogo, para todos os nós
  if (gameTermsEn()) return enName || undefined
  const e = NODES[String(id)]
  return e && e[0] === enName ? e[1] : undefined
}
