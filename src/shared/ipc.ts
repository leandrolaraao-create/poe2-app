// Contrato entre o processo principal e a interface.
import type { BuildSummary, EnemyType, Golpes, SkillList } from './engine'
import type { ItemEvaluation } from './evaluate'

export interface EngineStatus {
  state: 'parado' | 'iniciando' | 'pronto' | 'erro'
  /** versão do Path of Building carregado, mostrada junto de cada número (lição da fase 2) */
  pobVersion?: string
  message?: string
  /** resultado da última procura por versão nova do PoB */
  update?: string
  /** versão do app (0.1.<execução da CI>) e commit, para saber qual instalador está rodando */
  appVersion?: string
  appCommit?: string
}

/** De onde veio a build atual. */
export type BuildSource =
  | { kind: 'codigo-pob'; importedAt: string }
  | { kind: 'api-ggg'; characterName: string; importedAt: string }
  | { kind: 'arquivo-pob'; file: string; importedAt: string }
  | { kind: 'arquivo-build'; file: string; level: number; importedAt: string }
  /** fase 12a: montada no app (do zero ou editando a build importada) */
  | { kind: 'montada'; base: string; importedAt: string; /** há um personagem importado para onde voltar */ importada?: boolean }

export type Result<T> = { ok: true; value: T } | { ok: false; error: string }

export interface ImportResult {
  summary: BuildSummary
  source: BuildSource
}


import type { SlotGroup } from './ranking'
import type { HotKey } from './hotkeys'
import type { NodeGainRow } from './nodeGains'
export type { NodeGainRow }

/** E2: medida da defesa na nota */
export type NotaDefesa = 'golpes' | 'tempo' | 'media'
export const NOTA_DEFESAS: { id: NotaDefesa; label: string }[] = [
  { id: 'tempo', label: 'Tempo de sobrevivência (inclui golpes e lentidão do alvo)' },
  { id: 'media', label: 'Média de golpes e tempo de sobrevivência' },
  { id: 'golpes', label: 'Golpes do alvo aguentados' }
]

export interface AppSettings {
  /** idioma dos termos do jogo na tela (itens, mods, gemas, nós, ascensões); a interface fica em português */
  gameTerms: import('./gameTerms').GameTermsLang
  /** quais teclas de copiar do jogo disparam a avaliação */
  copyKeys: { ctrlC: boolean; ctrlAltC: boolean }
  /** quanto tempo o selo fica na tela */
  sealSeconds: number
  /** números de rank em cima dos itens: true = ficam até a tecla de limpar; false = somem sozinhos */
  markersStay: boolean
  /** quando somem sozinhos: depois de quantos segundos */
  markerSeconds: number
  /** a tecla de limpar os números também apaga a lista da janela de análise */
  clearAlsoList: boolean
  /** ordem dos critérios do ranking (depois de "não quebra nada"); padrão DPS, EHP */
  rankOrder: import('./rankCriteria').CriterionId[]
  /** critérios próprios por slot (vêm antes dos gerais); slot sem lista = só os gerais */
  rankOrderBySlot: Record<string, import('./rankCriteria').CriterionId[]>
  /** título da janela do jogo (para prender o overlay) */
  gameWindowTitle: string
  /** tecla que mostra/esconde a janela de análise no overlay ('' = desligada) */
  panelKey: HotKey | null
  /** tecla que apaga os números de rank em cima dos itens ('' = desligada) */
  clearKey: HotKey | null
  /** tecla que liga/desliga o modo de mover e redimensionar a janela de análise com o mouse */
  editKey: HotKey | null
  /** tecla que relê o arquivo da build salvo pelo PoB (atualizar personagem) */
  refreshKey: HotKey | null
  /** fase 4a: "Acabei de equipar" (o último item avaliado vira o equipado no app) */
  equipKey: HotKey | null
  /** fase 18a: mostra/esconde os preços em cima das casas do baú */
  bauKey: HotKey | null
  /** fase 4b: objetivo da nota do item e peso do dano (0-100, só no personalizado) */
  notaObjetivo: import('./nota').Objetivo
  notaPesoDano: number
  /** foco da parte "dano" da nota nas funções automáticas (id de FOCOS em foco.ts) */
  notaFoco: string
  /** E2: a medida da defesa na nota: golpes aguentados, tempo de sobrevivência ou a média dos dois */
  notaDefesa: NotaDefesa
  /** arquivo .xml da build salvo pelo Path of Building; '' = nenhum */
  pobBuildFile: string
  /** skills que a pessoa acompanha nas análises (pelo nome): cada uma ganha a sua linha de DPS em cada item */
  trackedSkills: string[]
  /** penalidade de resistência usada nas contas: null = a que veio no código do PoB; senão 0, -10 … -60 */
  resistPenalty: number | null
  /** fase 3: alvo das contas (caixa "Is the enemy a Boss?" do PoB) para o app inteiro; null = o que veio no código do PoB */
  enemyType: EnemyType | null
  /** liga sozinho as caixas da Configuração do PoB quando a build aplica o estado e o PoB calcula (grafo de condições) */
  conditionsAuto: boolean
  /** peça 4: desliga as caixas da Configuração ligadas sem nada na build que aplique o estado (a referência fica com a do autor) */
  conditionsHonest: boolean
  /** 0.1.80 (Leandro 17/12): habilidades com estágios no máximo, como o painel do jogo; desligado = o mínimo do PoB */
  comoNoJogo: boolean
  /** 0.1.85 (Leandro 18/12): dano no alvo = soma das partes da skill que acertam o mesmo alvo; desligado = só a parte 1, como o PoB */
  danoNoAlvo: boolean
  /** 0.1.91 (P1, Leandro 19/12): ranking pelo potencial (caixas de estado ligadas, sem tempo ativo), com o piso ao lado */
  potencial: boolean
  /** 0.1.91 (P2): dano = soma das skills disparadas, de lacaio, de totem e persistentes com a principal */
  buildInteira: boolean
  /** 0.1.91 (P7): inimigo andando (sangramento +100% no PoB); padrão desligado */
  inimigoAndando: boolean
  /** 0.1.91 (P4): lançamentos por rajada em skills de segurar e soltar (0 = máximo da gema) */
  rajada: number
  /** fase 6: liga dos preços e da busca no trade ('' = a de mais mercados no câmbio oficial, sem HC) */
  liga: string
  /** fase 6a: buscar o câmbio oficial da GGG (um pedido por hora, no máximo) */
  cambioLigado: boolean
  /** fase 6b: valor mínimo dos mods na busca do trade, em % do valor do item */
  tradeMinPct: number
  /** fase 6b (pedido do Leandro 17/12): o Ctrl+C no jogo já abre a busca no trade, no navegador */
  tradeAoCopiar: boolean
  /** fase 6c (Leandro 17/12, aceitou o risco 7i): consultar o trade a cada Ctrl+C e mostrar os preços no overlay */
  tradeNoOverlay: boolean
  /** fase 7: a partir de quanto vale a pena vender um item da bolsa */
  vendaMinValor: number
  vendaMinMoeda: import('./cambio').RefMoeda
  /** posição e tamanho da janela de análise, em % da janela do jogo */
  panelRect: PanelRect
}

export interface PanelRect {
  /** canto esquerdo, % da largura do jogo */
  x: number
  /** topo, % da altura do jogo */
  y: number
  /** largura, % da largura do jogo */
  w: number
  /** altura máxima, % da altura do jogo */
  h: number
}

export const RESIST_PENALTIES = [
  { value: 0, label: 'Ato 1 (0%)' }, { value: -10, label: 'Ato 2 (−10%)' }, { value: -20, label: 'Ato 3 (−20%)' },
  { value: -30, label: 'Ato 4 (−30%)' }, { value: -40, label: 'Ato 5 (−40%)' }, { value: -50, label: 'Ato 6 (−50%)' },
  { value: -60, label: 'Fim de jogo (−60%)' }
] as const


/** Item que não deu para avaliar (fica fora do ranking, listado à parte). */
export interface PanelError {
  at: string
  name: string
  error: string
}

/** Número do rank em cima do lugar onde o mouse estava na tecla (posição relativa à janela do jogo). */
export interface RankMarker {
  x: number
  y: number
  /** "1" ou, para item que cabe em mais de um slot, "1/3" na ordem dos slots */
  label: string
  verdict: SealPayload['verdict']
  /** fase 7: destino do item (a cor e o ícone do número) */
  destino?: import('./bolsa').Destino
}

export interface PanelPayload {
  visible: boolean
  groups: (SlotGroup & { slotLabels?: string[] })[]
  errors: PanelError[]
  markers: RankMarker[]
  rect: PanelRect
  /** modo interativo: a janela recebe o mouse (arrastar, redimensionar, rolar, filtrar slots, trocar skill) */
  editing: boolean
  /** skills da build para trocar no modo interativo; o DPS do ranking é da marcada */
  skills: OverlaySkill[]
  /** recalculando o ranking (ex.: trocou a skill) */
  busy?: string
  /** ordem dos critérios do ranking (nomes curtos), para mostrar no topo */
  order?: string[]
  /** fase 3: alvo das contas (nome em português), sempre à vista */
  alvo?: string
  /** U5: as teclas do app (nome e tecla), para a faixa da janela */
  teclas?: { nome: string; tecla: string }[]
  /** fase 7: os itens da sessão por destino (upgrade, base, vender, sem dado, jogar fora) */
  bolsa?: import('./bolsa').GrupoBolsa[]
}

export interface OverlaySkill {
  group: number
  active: number
  name: string
  selected: boolean
  /** acompanhada nas análises (linha de DPS própria em cada item) */
  tracked: boolean
}

/** Uma avaliação feita pela tecla, para o painel mostrar com todos os detalhes. */
export interface EvaluationRecord {
  at: string
  /** tempo da avaliação inteira (texto -> PoB -> selo), em ms */
  ms?: number
  itemName?: string
  ok: boolean
  error?: string
  evaluation?: ItemEvaluation
  skippedLines: string[]
  pobUnsupported: string[]
  mismatches: { prop: string; game: number; pob?: number }[]
  /** mods do item que dependem de um estado: ativo ou parado na build (aba Condições) */
  conditions?: import('./conditions').ConditionRow[]
  /** texto do item no formato do PoB ("Por que esse número?" com o item trocado) */
  pobRaw?: string
  /** 0.1.80: guia em paralelo: nota contra o guia e contra a variação */
  paralelo?: import('./paralelo').ParaleloItem
  /** fase 11: a nota do item na build de referência (o alvo), mesma conta da nota na sua build */
  alvo?: { nome: string; slot?: string; nota?: number; dano?: number; defesa?: number; quebra?: string }
  /** fase 7: o que fazer com o item da bolsa */
  destino?: import('./bolsa').ItemBolsa
  /** fase 6b: busca do item no site oficial do trade (o app não consulta o site; o navegador abre) */
  trade?: { url: string; liga: string; filtros: import('./tradeLink').FiltroTrade[]; fora: string[]; busca: import('./tradeLink').BuscaTrade }
  /** fase 6c: resultado da consulta do trade (uma por tecla ou clique) */
  tradeResultado?: import('./tradeLink').TradeResultado
  /** fase 6a: preço pelo câmbio oficial (moedas e itens de câmbio) */
  cambio?: CambioItem
}

/** Fase 6a: preço de um item no câmbio oficial da GGG (resumo de uma hora). */
export interface CambioItem {
  nome: string
  liga: string
  /** início da hora do resumo (unix, s) */
  horaIni: number
  pilha?: number
  preco?: import('./cambio').PrecoCambio
  /** sem preço: por quê */
  semDado?: string
}

/** Fase 6a: a tabela do câmbio na aba Preços */
export interface CambioTela {
  ok: boolean
  erro?: string
  ligado: boolean
  liga?: string
  ligas: { liga: string; mercados: number }[]
  buscadoEm?: number
  tabela?: import('./cambio').CambioTabela
}

/** Medições para o teste no PC (etapa 9). */
export interface Diagnostics {
  platform: string
  engineBootMs?: number
  engineRamMB?: number
  /** soma do conjunto de trabalho de todos os processos do Electron (conta DLLs compartilhadas mais de uma vez) */
  electronRamMB?: number
  /** soma da memória privada (só Windows/macOS; no Linux fica sem dado) */
  electronPrivateMB?: number
  /** memória privada por tipo de processo (Browser, GPU, Tab, Utility…); conjunto de trabalho quando não há privada */
  electronByType?: Record<string, number>
  /** memória privada do motor (só Windows) */
  enginePrivateMB?: number
  lastEvaluationMs?: number
  gameAttached: boolean
  gameFullscreen?: boolean
  keyboardHook: boolean
  /** última vez que a tecla de copiar foi apertada e o que o app fez com ela */
  lastCopyKey?: CopyKeyTrace
  /** por que o overlay/escuta do teclado não ligou (mensagem do erro) */
  overlayError?: string
  /** escuta do teclado parada, explicada para a pessoa */
  hookProblem?: string
  /** quantas teclas a escuta recebeu desde que o app abriu, e quantas com o jogo em foco (só conta; não guarda quais) */
  keysSeen?: { total: number; withGameFocus: number }
}

export type CopyKeyOutcome =
  | 'jogo sem foco'
  | 'tecla segurada (ignorada)'
  | 'ainda lendo a anterior'
  | 'esperando o jogo copiar'
  | 'o jogo não copiou item'
  | 'item lido'
  | 'mesmo texto da cópia anterior'

export interface CopyKeyTrace {
  at: string
  key: string
  outcome: CopyKeyOutcome
  /** quantas vezes a tecla de copiar foi ignorada por o jogo não estar em foco, desde que o app abriu */
  ignoredNoFocus: number
}

export interface AppApi {
  getDiagnostics(): Promise<Diagnostics>
  /** abre a pasta do registro (logs) no Explorer */
  openLogs(): Promise<void>
  exportarEstado(tela: unknown): Promise<Result<{ salvo: string }>>
  getEngineStatus(): Promise<EngineStatus>
  importPobCode(code: string): Promise<Result<ImportResult>>
  /** escolhe o arquivo da build salvo pelo PoB (abre a janela de arquivos) e importa */
  choosePobFile(): Promise<Result<ImportResult> | undefined>
  /** relê o arquivo da build já escolhido */
  /** a build de quando o app fechou (ou a que o motor já tem, se só a tela recarregou); undefined = nenhuma */
  reabrirBuild(): Promise<Result<ImportResult | undefined>>
  refreshPobFile(): Promise<Result<ImportResult>>
  getSkills(): Promise<Result<SkillList>>
  /** fase 8: histórico de builds */
  historicoLista(): Promise<Result<import('./historico').HistoricoLista>>
  historicoComparar(a: number, b: number): Promise<Result<import('./historico').DiffFotos>>
  /** guarda a build de agora (foto a pedido) ou a build-alvo (a de agora ou a referência carregada) */
  historicoGuardar(tipo: 'manual' | 'alvo', de: 'agora' | 'referencia', personagem?: string): Promise<Result<number>>
  historicoAnotar(id: number, nota: string): Promise<Result<void>>
  historicoApagar(id: number): Promise<Result<void>>
  /** código do PoB da foto na área de transferência */
  historicoCopiar(id: number): Promise<Result<void>>
  /** mede de novo todas as fotos do personagem com as contas de agora (motor separado) */
  historicoMedir(chave: string): Promise<Result<{ feitas: number; falhas: number }>>
  historicoVoltarMedidas(chave: string): Promise<Result<void>>
  onHistoricoMudou(cb: () => void): void
  onHistoricoProgresso(cb: (p: { feitas: number; total: number }) => void): void
  /** fase 14: o que os patches mudaram na build de agora */
  patchVer(): Promise<Result<import('./patch').PatchVisao>>
  /** não avisar mais sobre o patch mais novo */
  patchVisto(): Promise<Result<void>>
  /** os números da build antes e depois da troca de versão do motor */
  patchMotor(): Promise<Result<import('./patch').ImpactoMotor | undefined>>
  /** ranking de skills e suportes (só gemas da build; calculado pelo PoB) */
  supportRanking(): Promise<Result<import('./supportRanking').SupportView>>
  /** ranking de gemas pelo nível do personagem (motor separado) */
  rankGems(mode: import('./gemRank').GemRankMode, slots: number, supportLevel?: number, pairs?: boolean): Promise<Result<import('./gemRank').GemRankResult>>
  cancelGems(): Promise<void>
  onGemsProgress(cb: (p: import('./gemRank').GemRankProgress) => void): void
  /** fase 9: ranking de atributos pelo tier do mod (motor separado); level = teto do nível do mod */
  rankMods(level?: number, tracks?: import('./ascRank').SkillRef[]): Promise<Result<import('./modRank').ModRankResult>>
  /** fase 12a: montagem manual. Cada chamada muda a build do app e devolve o resultado novo */
  montarClasses(): Promise<Result<import('./montar').ClassList>>
  montarNova(classId: number, ascendClassId: number, level: number): Promise<Result<ImportResult>>
  montarNivel(level: number): Promise<Result<ImportResult>>
  /** E1: passa a build para a árvore mais nova do motor */
  montarConverterArvore(): Promise<Result<ImportResult>>
  montarGemas(): Promise<Result<import('./montar').GemGroups>>
  montarGrupo(group: number | null, gems: import('./montar').GemEdit[]): Promise<Result<ImportResult>>
  /** 0.1.91 (P3): equipa um único pelo texto do PoB (pacote do grafo) */
  montarEquiparRaw(raw: string, slot: string): Promise<Result<ImportResult>>
  montarTirarGrupo(group: number): Promise<Result<ImportResult>>
  montarEquipar(text: string, slot: string): Promise<Result<ImportResult>>
  montarArmaBase(types: string[], level: number): Promise<Result<{ name: string; build: ImportResult }>>
  montarTirarItem(slot: string): Promise<Result<ImportResult>>
  montarItens(): Promise<Result<import('./engine').EquippedSlot[]>>
  /** código de exportação do PoB da build atual; também vai para a área de transferência */
  montarExportar(): Promise<Result<string>>
  /** volta à última build importada (desfaz a montagem) */
  montarVoltar(): Promise<Result<ImportResult>>
  /** fase 12b: árvore passiva */
  montarArvore(): Promise<Result<import('./montar').TreeState>>
  montarArvoreGanhos(ids: number[], tracks: { group: number; active: number }[]): Promise<Result<import('./montar').TreeGains>>
  montarPegar(id: number, attr?: number): Promise<Result<ImportResult>>
  montarTirarNo(id: number): Promise<Result<ImportResult>>
  montarAtributo(id: number, attr: number): Promise<Result<ImportResult>>
  /** fase 15a: árvore automática (motor separado) e aplicar os passos na build */
  arvoreAuto(budget: number, tracks: { group: number; active: number }[], metas: import('./montar').TreeMetas, maxDist?: number, extra?: { ascBudget?: number; maxSwaps?: number; lock?: number[]; ascIds?: number[] }): Promise<Result<import('./treeAuto').TreeAutoResult & { before: Record<string, number>; beforeDps: (number | false)[]; metas: import('./montar').TreeMetas }>>
  cancelArvoreAuto(): Promise<void>
  onArvoreAutoProgress(cb: (p: { gastos: number; budget: number; passos: number; fase: string }) => void): void
  /** fase 15 (solver): a árvore inteira pelo HiGHS + o guloso com os mesmos pontos; aplicar = a árvore exata na build */
  arvoreSolver(params: { modo: 'livres' | 'zero'; livres: number; tracks: { group: number; active: number }[]; metas: import('./montar').TreeMetas; lock?: number[]; comparar?: boolean }): Promise<Result<ArvoreSolverResult>>
  cancelArvoreSolver(): Promise<void>
  onArvoreSolverProgress(cb: (p: { fase: string; rodada: number; rodadas: number }) => void): void
  aplicarArvoreSolver(nodes: { id: number; attr?: number }[]): Promise<Result<ImportResult>>
  /** fase 15d: suportes e mods de item automáticos (motor separado) e aplicar o resultado na build */
  autoItens(params: { tracks: { group: number; active: number }[]; metas: import('./itemAuto').AutoMetas; supports?: { slots: number; keep?: boolean; keepIds?: string[]; linhagem?: boolean; subirTier?: boolean }; items?: { slots: string[]; level?: number; range?: number }; buffs?: { on: boolean; keep?: boolean; maxSkills?: number; keepIds?: string[] }; uniques?: { slots: string[]; jewels?: boolean; level?: number; range?: number; keep?: boolean; modo?: import('./itemAuto').ModoUnicos; proibidos?: string[]; custo?: boolean } }): Promise<Result<import('./itemAuto').AutoResult & { before: Record<string, number>; beforeDps: (number | false)[]; metas: import('./itemAuto').AutoMetas }>>
  cancelAutoItens(): Promise<void>
  onAutoItensProgress(cb: (p: { fase: string; passos: number; total: number }) => void): void
  aplicarAutoItens(p: { group?: number; supports?: { id: string; level?: number }[]; molds?: { slot: string; mods: { list: 'prefixes' | 'suffixes'; modId: string; range?: number }[] }[]; uniques?: { slot: string; raw: string }[]; buffs?: { off: number[]; add: { id: string; level?: number; supports: { id: string; level?: number }[] }[] } }): Promise<Result<ImportResult>>
  /** fase 15e: peças-chave da referência (na etapa escolhida, com a habilidade X pelo nome) e trazer peças para a build */
  refPecas(sel: { spec?: number; itemSet?: number | string; skillSet?: number | string; configSet?: number | string }, skillName?: string): Promise<Result<import('./pecas').PecasResult & { skill?: string }>>
  trazerPecas(pecas: import('./pecas').Peca[], xGroup?: number): Promise<Result<{ build?: ImportResult; feitas: { id: string; ok: boolean; erro?: string }[] }>>
  /** fase 15c: build de referência */
  refCarregar(code: string): Promise<Result<{ sets: import('./montar').RefSets; profile: import('./montar').RefProfile }>>
  /** 0.1.77: abre o guia (um ou vários .build); level ausente = nível automático */
  refArquivoBuild(level?: number): Promise<Result<RefGuiaEtapa>>
  /** 0.1.77: monta outra etapa do guia já aberto */
  refEtapaGuia(idx: number, level?: number): Promise<Result<RefGuiaEtapa>>
  /** 0.1.76: o .build aberto na referência vira a build da pessoa (o Ctrl+C compara com ela) */
  refUsarComoMinha(): Promise<Result<ImportResult>>
  refEtapa(sel: { spec?: number; itemSet?: number | string; skillSet?: number | string; configSet?: number | string }): Promise<Result<import('./montar').RefProfile>>
  refMinha(): Promise<Result<import('./montar').RefProfile>>
  refRoteiro(skillName?: string): Promise<Result<import('./roteiro').RoteiroRef & { skill?: string }>>
  refFaltaConfig(sel: { spec?: number; itemSet?: number | string; skillSet?: number | string; configSet?: number | string }): Promise<Result<import('./conditions').FaltaConfigRow[]>>
  montarAplicarPassos(passos: { id: number; attr?: number; remove?: number; /** troca a escolha de um nó de atributo já pego */ trocaAttr?: boolean }[], asc?: number): Promise<Result<ImportResult>>
  /** 15g: ascensões da classe da build do app */
  montarAscensoes(): Promise<Result<{ current?: number; ascendancies: { id: number; name: string }[] }>>
  gemCatalog(): Promise<Result<import('./engine').GemCatalog>>
  /** fase 10: nós da ascensão atual para as skills X e Y (motor separado) */
  ascendGains(tracks: import('./ascRank').SkillRef[]): Promise<Result<import('./ascRank').AscGains>>
  cancelMods(): Promise<void>
  onModsProgress(cb: (p: import('./modRank').ModRankProgress) => void): void
  setMainSkill(group: number, active: number): Promise<Result<BuildSummary>>
  /** marca/desmarca uma skill para acompanhar nas análises; devolve a lista nova */
  trackSkill(name: string, on: boolean): Promise<string[]>
  /** liga/desliga o modo de mover e redimensionar a janela de análise no overlay */
  toggleOverlayEdit(): Promise<void>
  /** apaga os itens da janela de análise */
  clearOverlay(): Promise<void>
  /** null = usar a do código do PoB */
  setResistPenalty(value: number | null): Promise<Result<BuildSummary>>
  setEnemyType(value: EnemyType | null): Promise<Result<BuildSummary>>
  /** fase 4a: golpes do alvo aguentados, por tipo de dano */
  golpes(): Promise<Result<Golpes>>
  /** simplificação 24/12: dano, área e propagação da habilidade e os suportes medidos nessas saídas */
  /** fase 5: calibração com o jogo */
  calibracaoMedir(group?: number, active?: number): Promise<Result<import('./calibracao').CalibracaoRaw>>
  calibracaoLista(): Promise<Result<import('./calibracao').MedidaCal[]>>
  calibracaoSalvar(m: import('./calibracao').MedidaNova): Promise<Result<import('./calibracao').MedidaCal[]>>
  calibracaoApagar(id: string): Promise<Result<import('./calibracao').MedidaCal[]>>
  propagacao(tracks: { group: number; active: number }[], opt?: { pesoDano?: number; slots?: number; travados?: boolean }): Promise<Result<import('./propagacao').DapResult>>
  /** U3: arquivos de build mais novos na pasta padrão do PoB (PoE2) */
  pobRecentes(): Promise<{ pasta: string; existe: boolean; arquivos: { nome: string; caminho: string; quando: string }[] }>
  /** U3: carregar um desses arquivos (só dentro da pasta do PoB) */
  usarPobRecente(caminho: string): Promise<Result<ImportResult>>
  /** U3: abre a página oficial de downloads do Path of Building (PoE2) no navegador */
  abrirPaginaPob(): Promise<void>
  /** E5a: pacotes (escalonador + conversor) para as skills escolhidas */
  pacotes(tracks: { group: number; active: number }[]): Promise<Result<import('./pacotes').PacotesResult>>
  /** 0.1.91 (P3): pacotes do grafo (produz + consome), trava mínima de dano e sobrevivência em % (padrão 100/100) */
  pacotesGrafo(tracks: { group: number; active: number }[], minDano?: number, minDefesa?: number): Promise<Result<import('./pacotes').PacotesGrafoResult>>
  /** varredura por mecânica: únicos até o nível e nós da árvore que tocam as mecânicas da skill X, medidos no PoB */
  varredura(tracks: { group: number; active: number }[], level?: number): Promise<Result<import('./varredura').VarreduraResult>>
  /** E5b: nomes dos únicos que o app pode sugerir (para a lista de proibidos) */
  uniqueNames(): Promise<Result<string[]>>
  /** ganho de cada nó da árvore até maxDist pontos de distância */
  nodeGains(maxDist: number): Promise<Result<NodeGainRow[]>>
  /** "Por que esse número?": a conta do PoB e de onde vem cada parte; com item = com ele no slot */
  explain(stat: import('./engine').ExplainStat, item?: { raw: string; slot: string }): Promise<Result<import('./explain').ExplainView>>
  /** linhas da build que dependem de um estado (inativo, pode ligar, sem dado...) */
  conditions(): Promise<Result<import('./conditions').ConditionView>>
  /** liga/desliga as caixas que o app liga sozinho; devolve a lista nova e o resumo da build */
  setConditionsAuto(on: boolean): Promise<Result<{ view: import('./conditions').ConditionView; summary: BuildSummary }>>
  /** 0.1.80: chave "Como no painel do jogo" (estágios no máximo) para o app inteiro */
  setComoNoJogo(on: boolean): Promise<Result<BuildSummary>>
  setDanoNoAlvo(on: boolean): Promise<Result<BuildSummary>>
  setPotencial(on: boolean): Promise<Result<BuildSummary>>
  setBuildInteira(on: boolean): Promise<Result<BuildSummary>>
  setInimigoAndando(on: boolean): Promise<Result<BuildSummary>>
  setRajada(n: number): Promise<Result<BuildSummary>>
  /** 0.1.91 (P1): cadeia de interações da build (quem produz e quem consome cada estado) + tudo ligado x piso */
  potencialInfo(): Promise<Result<import('./engine').PotencialInfo>>
  setConditionsHonest(on: boolean): Promise<Result<{ view: import('./conditions').ConditionView; summary: BuildSummary }>>
  getSettings(): Promise<AppSettings>
  setSettings(s: AppSettings): Promise<AppSettings>
  onEvaluation(cb: (r: EvaluationRecord) => void): void
  /** a skill principal mudou pelo overlay: resumo novo da build */
  onSummary(cb: (s: BuildSummary) => void): void
  /** o personagem foi atualizado pela tecla no jogo */
  onRefreshed(cb: (r: ImportResult) => void): void
  evaluateText(text: string): Promise<void>
  /** 0.1.80: seguir o guia aberto em paralelo (você agora / guia / melhor variação) */
  paraleloSeguir(sel?: { spec?: number; itemSet?: number | string; skillSet?: number | string; configSet?: number | string }): Promise<Result<import('./paralelo').ParaleloEstado>>
  paraleloParar(): Promise<import('./paralelo').ParaleloEstado>
  paraleloEstado(): Promise<import('./paralelo').ParaleloEstado>
  /** fase 6a: tabela do câmbio oficial (atualizar = busca de novo se a hora virou) */
  cambio(atualizar?: boolean): Promise<CambioTela>
  /** fase 17: craft assistido (dados do jogo; plano que o overlay acompanha; preço do item pronto, um clique = uma consulta) */
  craftDados(): Promise<Result<import('./craft').CraftDados>>
  craftPlano(): Promise<import('./craft').PlanoCraft | undefined>
  craftSeguir(p?: import('./craft').PlanoCraft): Promise<Result<void>>
  craftPronto(a: import('./craft').AlvoCraft): Promise<Result<import('./tradeLink').TradeResultado & { fora: string[] }>>
  /** quanto cada runa (ou mod de joia) rende na sua build, na peça que você usa hoje */
  craftMedir(base: string): Promise<Result<import('./craft').MedidaCraft>>
  craftPararMedida(): Promise<void>
  onCraftProgresso(cb: (p: import('./modRank').ModRankProgress) => void): void
  /** fase 6b: abre a busca no site oficial do trade no navegador */
  abrirTrade(url: string): Promise<boolean>
  /** fase 6c: consulta o trade para um item avaliado (um clique = uma consulta) */
  consultarTrade(at: string): Promise<import('./tradeLink').TradeResultado>
  /** fase 11: busca no trade pelos pesos da build de referência e calcula cada anúncio no alvo e na sua build */
  compraBuscar(o: { slot: string; nivelDoPersonagem: boolean; atributosDoPersonagem: boolean; unicos: boolean; max: number }): Promise<Result<import('./compraAlvo').CompraResultado>>
  /** fase 11: de onde saem os pesos agora (guia em paralelo ou referência); ausente = sem referência */
  compraReferencia(): Promise<{ nome: string; guia: boolean } | undefined>
  /** fase 13: filtro de loot pela build importada ou pela referência */
  filtroGerar(o: { de: 'minha' | 'referencia'; mods: boolean; minMods: number; esconder: import('./filtroLoot').Esconder; importar?: string }): Promise<Result<import('./filtroLoot').FiltroResultado & { nome: string; nivel?: number; ms: number }>>
  filtroCancelar(): Promise<void>
  filtroCopiar(texto: string): Promise<void>
  /** abre a janela de salvar; salvo vazio = a pessoa desistiu */
  filtroSalvar(texto: string, nome: string): Promise<Result<{ salvo: string }>>
  onFiltroProgresso(cb: (p: import('./modRank').ModRankProgress) => void): void
  /** login opcional no site do trade: estado, entrar (janela do site oficial), sair (apaga a sessão) */
  tradeLoginEstado(): Promise<{ logado: boolean; expirou: boolean }>
  tradeEntrar(): Promise<{ logado: boolean; expirou: boolean }>
  tradeSair(): Promise<{ logado: boolean; expirou: boolean }>
  onCompraProgresso(cb: (p: import('./compraAlvo').CompraProgresso) => void): void
  /** habilidade comparada nas três colunas; vazio = a principal da lateral */
  paraleloSkill(nome?: string): Promise<import('./paralelo').ParaleloEstado>
  onParalelo(cb: (e: import('./paralelo').ParaleloEstado) => void): void
}

/** Selo perto do cursor (Fase 1). */
export interface SealPayload {
  /** posição do cursor relativa à janela do jogo */
  x: number
  y: number
  verdict: 'melhor' | 'pior' | 'misto' | 'igual' | 'sem-dado' | 'erro'
  /** título curto (ex.: slot comparado) */
  title?: string
  lines: string[]
  /** U5: veredito em palavras (só no selo de um item avaliado) e o tom da cor */
  palavra?: string
  tom?: 'agora' | 'futuro' | 'neutro' | 'pior'
  /** fase 7: o que fazer com o item da bolsa, e por quê */
  destino?: { tipo: import('./bolsa').Destino; texto: string }
  /** some sozinho depois disso (ms) */
  ttlMs: number
}

export interface OverlayApi {
  /** idioma dos termos do jogo ('en' ou 'pt') */
  gameTerms(): Promise<string | undefined>
  onSeal(cb: (p: SealPayload) => void): void
  onPanel(cb: (p: PanelPayload) => void): void
  /** onde a janela pega o clique (px da janela) e se um arrasto está em andamento; o app liga o clique pela posição do mouse */
  setHitAreas(rects: { x: number; y: number; w: number; h: number }[], dragging: boolean): void
  /** fase 18a: preços em cima das casas do baú */
  onBau(cb: (p: import('./bau').BauPayload) => void): void
  /** onde a barra do baú pega o clique */
  bauArea(rects: { x: number; y: number; w: number; h: number }[]): void
  bauAba(aba: string, sub?: string): void
  bauAcao(acao: 'fechar' | 'ajustar'): void
  /** posição/tamanho novos da janela de análise (fim do arrasto) */
  saveRect(r: PanelRect): void
  /** modo interativo: trocar a skill principal (o ranking é recalculado com ela) */
  setSkill(group: number, active: number): void
  /** marca/desmarca uma skill para acompanhar nas análises */
  trackSkill(name: string, on: boolean): void
  /** modo interativo: apagar os itens da janela */
  clear(): void
  /** fechar itens da lista (pelas chaves) */
  removeItems(keys: string[]): void
}

export type ArvoreSolverResult = import('./treeSolver').SolverResult & {
  guloso?: { depois: import('./treeSolver').Medida; passos: number; gastos: number; trocas: number; motivo: string }
  metas: import('./treeSolver').SolverOpts['metas']
}

/** 0.1.77: uma etapa do guia .build montada pelo PoB */
export interface RefGuiaEtapa {
  sets: import('./montar').RefSets
  profile: import('./montar').RefProfile
  nome: string
  etapas: string[]
  etapa: number
  faltam: string[]
  avisos: string[]
  nivelMinimo?: number
  nivel: number
  nivelAuto: boolean
  /** nós que o guia marca para depois (não se ligam à árvore desta etapa) */
  planejados: string[]
  /** habilidades com dano no PoB, da maior para a menor; principal = a que o app usa nas contas */
  papeis: { nome: string; dps: number; area: boolean; principal: boolean }[]
}
