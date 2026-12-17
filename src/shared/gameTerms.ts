// Idioma dos TERMOS DO JOGO na tela (nomes de itens, mods, gemas, nós, classes e ascensões).
// Leandro, 17/12/2026: joga com o cliente em inglês (combina com o trade), então o padrão é inglês.
// Botões, explicações e o glossário da interface (dano por segundo, vida efetiva...) continuam em português.
// 'pt' mantém o modo antigo (nomes oficiais do cliente pt-BR, pelas listas do trade), para quem joga em português.
export type GameTermsLang = 'en' | 'pt'
export const GAME_TERMS_LANGS: { id: GameTermsLang; label: string }[] = [
  { id: 'en', label: 'Inglês (como no jogo em inglês e no trade)' },
  { id: 'pt', label: 'Português (como no cliente pt-BR)' }
]

let lang: GameTermsLang = 'en'

/** cada processo (app e telas) chama ao ler as configurações */
export function setGameTermsLang(l: unknown): void {
  lang = l === 'pt' ? 'pt' : 'en'
}

export function gameTermsLang(): GameTermsLang {
  return lang
}

/** termos do jogo em inglês: o texto do PoB/jogo vai para a tela como está */
export const gameTermsEn = (): boolean => lang === 'en'

/** marca de nome sem tradução oficial: só faz sentido com os termos do jogo em português */
export const enTag = (): string => (lang === 'en' ? '' : ' (en)')
