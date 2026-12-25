import { contextBridge, ipcRenderer } from 'electron'
import type { AppApi, EvaluationRecord } from '../shared/ipc'

const api: AppApi = {
  getEngineStatus: () => ipcRenderer.invoke('engine:status'),
  getDiagnostics: () => ipcRenderer.invoke('diagnostics'),
  importPobCode: (code) => ipcRenderer.invoke('build:importPobCode', code),
  choosePobFile: () => ipcRenderer.invoke('build:choosePobFile'),
  reabrirBuild: () => ipcRenderer.invoke('build:reabrir'),
  refreshPobFile: () => ipcRenderer.invoke('build:refreshPobFile'),
  getSkills: () => ipcRenderer.invoke('build:skills'),
  historicoLista: () => ipcRenderer.invoke('historico:lista'),
  historicoComparar: (a, b) => ipcRenderer.invoke('historico:comparar', a, b),
  historicoGuardar: (tipo, de, personagem) => ipcRenderer.invoke('historico:guardar', tipo, de, personagem),
  historicoAnotar: (id, nota) => ipcRenderer.invoke('historico:anotar', id, nota),
  historicoApagar: (id) => ipcRenderer.invoke('historico:apagar', id),
  historicoCopiar: (id) => ipcRenderer.invoke('historico:copiar', id),
  historicoMedir: (chave) => ipcRenderer.invoke('historico:medir', chave),
  historicoVoltarMedidas: (chave) => ipcRenderer.invoke('historico:voltarMedidas', chave),
  onHistoricoMudou: (cb) => {
    ipcRenderer.on('historico:mudou', () => cb())
  },
  onHistoricoProgresso: (cb) => {
    ipcRenderer.on('historico:progresso', (_e, p) => cb(p))
  },
  patchVer: () => ipcRenderer.invoke('patch:ver'),
  patchVisto: () => ipcRenderer.invoke('patch:visto'),
  patchMotor: () => ipcRenderer.invoke('patch:motor'),
  supportRanking: () => ipcRenderer.invoke('build:supportRanking'),
  rankGems: (mode, slots, supportLevel, pairs) => ipcRenderer.invoke('gems:run', mode, slots, supportLevel, pairs),
  cancelGems: () => ipcRenderer.invoke('gems:cancel'),
  onGemsProgress: (cb) => {
    ipcRenderer.on('gems:progress', (_e, p) => cb(p))
  },
  rankMods: (level, tracks) => ipcRenderer.invoke('mods:run', level, tracks ? JSON.parse(JSON.stringify(tracks)) : undefined),
  ascendGains: (tracks) => ipcRenderer.invoke('asc:run', JSON.parse(JSON.stringify(tracks))),
  cancelMods: () => ipcRenderer.invoke('mods:cancel'),
  onModsProgress: (cb) => {
    ipcRenderer.on('mods:progress', (_e, p) => cb(p))
  },
  montarClasses: () => ipcRenderer.invoke('montar:classes'),
  montarNova: (classId, asc, level) => ipcRenderer.invoke('montar:nova', classId, asc, level),
  montarNivel: (level) => ipcRenderer.invoke('montar:nivel', level),
  montarConverterArvore: () => ipcRenderer.invoke('montar:converterArvore'),
  montarGemas: () => ipcRenderer.invoke('montar:gemas'),
  montarEquiparRaw: (raw, slot) => ipcRenderer.invoke('montar:equiparRaw', raw, slot),
  montarGrupo: (group, gems) => ipcRenderer.invoke('montar:grupo', group, JSON.parse(JSON.stringify(gems))),
  montarTirarGrupo: (group) => ipcRenderer.invoke('montar:tirarGrupo', group),
  montarEquipar: (text, slot) => ipcRenderer.invoke('montar:equipar', text, slot),
  montarArmaBase: (types, level) => ipcRenderer.invoke('montar:armaBase', [...types], level),
  montarTirarItem: (slot) => ipcRenderer.invoke('montar:tirarItem', slot),
  montarItens: () => ipcRenderer.invoke('montar:itens'),
  montarExportar: () => ipcRenderer.invoke('montar:exportar'),
  montarVoltar: () => ipcRenderer.invoke('montar:voltar'),
  montarArvore: () => ipcRenderer.invoke('montar:arvore'),
  montarArvoreGanhos: (ids, tracks) => ipcRenderer.invoke('montar:arvoreGanhos', JSON.parse(JSON.stringify(ids)), JSON.parse(JSON.stringify(tracks))),
  montarPegar: (id, attr) => ipcRenderer.invoke('montar:pegar', id, attr),
  montarTirarNo: (id) => ipcRenderer.invoke('montar:tirarNo', id),
  montarAtributo: (id, attr) => ipcRenderer.invoke('montar:atributo', id, attr),
  arvoreAuto: (budget, tracks, metas, maxDist, extra) => ipcRenderer.invoke('arvoreAuto:run', budget, JSON.parse(JSON.stringify(tracks)), JSON.parse(JSON.stringify(metas)), maxDist, extra ? JSON.parse(JSON.stringify(extra)) : undefined),
  cancelArvoreAuto: () => ipcRenderer.invoke('arvoreAuto:cancel'),
  onArvoreAutoProgress: (cb) => {
    ipcRenderer.on('arvoreAuto:progress', (_e, p) => cb(p))
  },
  arvoreSolver: (params) => ipcRenderer.invoke('arvoreSolver:run', JSON.parse(JSON.stringify(params))),
  cancelArvoreSolver: () => ipcRenderer.invoke('arvoreSolver:cancel'),
  onArvoreSolverProgress: (cb) => {
    ipcRenderer.on('arvoreSolver:progress', (_e, p) => cb(p))
  },
  aplicarArvoreSolver: (nodes) => ipcRenderer.invoke('arvoreSolver:aplicar', JSON.parse(JSON.stringify(nodes))),
  autoItens: (params) => ipcRenderer.invoke('autoItens:run', JSON.parse(JSON.stringify(params))),
  cancelAutoItens: () => ipcRenderer.invoke('autoItens:cancel'),
  onAutoItensProgress: (cb) => {
    ipcRenderer.on('autoItens:progress', (_e, p) => cb(p))
  },
  aplicarAutoItens: (p) => ipcRenderer.invoke('autoItens:aplicar', JSON.parse(JSON.stringify(p))),
  refPecas: (sel, skillName) => ipcRenderer.invoke('ref:pecas', JSON.parse(JSON.stringify(sel)), skillName),
  trazerPecas: (pecas, xGroup) => ipcRenderer.invoke('pecas:trazer', JSON.parse(JSON.stringify(pecas)), xGroup),
  refCarregar: (code) => ipcRenderer.invoke('ref:carregar', code),
  refArquivoBuild: (level) => ipcRenderer.invoke('ref:arquivoBuild', level),
  refUsarComoMinha: () => ipcRenderer.invoke('ref:usarComoMinha'),
  refEtapaGuia: (idx, level) => ipcRenderer.invoke('ref:etapaGuia', idx, level),
  refEtapa: (sel) => ipcRenderer.invoke('ref:etapa', JSON.parse(JSON.stringify(sel))),
  refMinha: () => ipcRenderer.invoke('ref:minha'),
  refRoteiro: (skillName) => ipcRenderer.invoke('ref:roteiro', skillName),
  refFaltaConfig: (sel) => ipcRenderer.invoke('ref:faltaConfig', JSON.parse(JSON.stringify(sel))),
  montarAplicarPassos: (passos, asc) => ipcRenderer.invoke('montar:aplicarPassos', JSON.parse(JSON.stringify(passos)), asc),
  montarAscensoes: () => ipcRenderer.invoke('montar:ascensoes'),
  gemCatalog: () => ipcRenderer.invoke('gems:catalog'),
  setMainSkill: (group, active) => ipcRenderer.invoke('build:setMainSkill', group, active),
  trackSkill: (name, on) => ipcRenderer.invoke('build:trackSkill', name, on),
  setResistPenalty: (value) => ipcRenderer.invoke('build:setResistPenalty', value),
  setEnemyType: (value) => ipcRenderer.invoke('build:setEnemyType', value),
  golpes: () => ipcRenderer.invoke('build:golpes'),
  calibracaoMedir: (group, active) => ipcRenderer.invoke('calibracao:medir', group, active),
  calibracaoLista: () => ipcRenderer.invoke('calibracao:lista'),
  calibracaoSalvar: (m) => ipcRenderer.invoke('calibracao:salvar', JSON.parse(JSON.stringify(m))),
  calibracaoApagar: (id) => ipcRenderer.invoke('calibracao:apagar', id),
  propagacao: (tracks, opt) => ipcRenderer.invoke('build:propagacao', JSON.parse(JSON.stringify(tracks)), JSON.parse(JSON.stringify(opt ?? {}))),
  pobRecentes: () => ipcRenderer.invoke('build:pobRecentes'),
  usarPobRecente: (caminho) => ipcRenderer.invoke('build:usarPobRecente', caminho),
  abrirPaginaPob: () => ipcRenderer.invoke('app:abrirPaginaPob'),
  pacotes: (tracks) => ipcRenderer.invoke('build:pacotes', JSON.parse(JSON.stringify(tracks))),
  pacotesGrafo: (tracks, minDano, minDefesa) => ipcRenderer.invoke('build:pacotesGrafo', JSON.parse(JSON.stringify(tracks)), minDano, minDefesa),
  varredura: (tracks, level) => ipcRenderer.invoke('build:varredura', JSON.parse(JSON.stringify(tracks)), level),
  uniqueNames: () => ipcRenderer.invoke('build:uniqueNames'),
  nodeGains: (maxDist) => ipcRenderer.invoke('build:nodeGains', maxDist),
  conditions: () => ipcRenderer.invoke('build:conditions'),
  explain: (stat, item) => ipcRenderer.invoke('build:explain', stat, item),
  setConditionsAuto: (on) => ipcRenderer.invoke('build:setConditionsAuto', on),
  setComoNoJogo: (on) => ipcRenderer.invoke('build:setComoNoJogo', on),
  setDanoNoAlvo: (on) => ipcRenderer.invoke('build:setDanoNoAlvo', on),
  setPotencial: (on) => ipcRenderer.invoke('build:setPotencial', on),
  setBuildInteira: (on) => ipcRenderer.invoke('build:setBuildInteira', on),
  setInimigoAndando: (on) => ipcRenderer.invoke('build:setInimigoAndando', on),
  setRajada: (n) => ipcRenderer.invoke('build:setRajada', n),
  potencialInfo: () => ipcRenderer.invoke('build:potencialInfo'),
  setConditionsHonest: (on) => ipcRenderer.invoke('build:setConditionsHonest', on),
  toggleOverlayEdit: () => ipcRenderer.invoke('overlay:toggleEdit'),
  clearOverlay: () => ipcRenderer.invoke('overlay:clear'),
  evaluateText: (text) => ipcRenderer.invoke('item:evaluateText', text),
  getSettings: () => ipcRenderer.invoke('settings:get'),
  openLogs: () => ipcRenderer.invoke('app:openLogs'),
  exportarEstado: (tela) => ipcRenderer.invoke('diag:exportar', JSON.parse(JSON.stringify(tela))),
  setSettings: (s) => ipcRenderer.invoke('settings:set', s),
  onRefreshed: (cb) => {
    ipcRenderer.on('build:refreshed', (_e, r) => cb(r))
  },
  onSummary: (cb) => {
    ipcRenderer.on('build:summary', (_e, s) => cb(s))
  },
  onEvaluation: (cb) => {
    ipcRenderer.on('evaluation', (_e, r: EvaluationRecord) => cb(r))
  },
  paraleloSeguir: (sel) => ipcRenderer.invoke('paralelo:seguir', JSON.parse(JSON.stringify(sel ?? {}))),
  paraleloParar: () => ipcRenderer.invoke('paralelo:parar'),
  paraleloEstado: () => ipcRenderer.invoke('paralelo:estado'),
  cambio: (atualizar) => ipcRenderer.invoke('cambio:tabela', !!atualizar),
  craftDados: () => ipcRenderer.invoke('craft:dados'),
  craftPlano: () => ipcRenderer.invoke('craft:plano'),
  craftSeguir: (p) => ipcRenderer.invoke('craft:seguir', p),
  craftPronto: (a) => ipcRenderer.invoke('craft:pronto', a),
  craftMedir: (b) => ipcRenderer.invoke('craft:medir', b),
  craftPararMedida: () => ipcRenderer.invoke('craft:pararMedida'),
  onCraftProgresso: (cb) => {
    ipcRenderer.removeAllListeners('craft:progresso')
    ipcRenderer.on('craft:progresso', (_e, p) => cb(p))
  },
  abrirTrade: (url) => ipcRenderer.invoke('trade:abrir', String(url)),
  consultarTrade: (at) => ipcRenderer.invoke('trade:consultar', String(at)),
  paraleloSkill: (nome) => ipcRenderer.invoke('paralelo:skill', nome ?? ''),
  compraBuscar: (o) => ipcRenderer.invoke('compra:buscar', JSON.parse(JSON.stringify(o ?? {}))),
  compraReferencia: () => ipcRenderer.invoke('compra:referencia'),
  filtroGerar: (o) => ipcRenderer.invoke('filtro:gerar', JSON.parse(JSON.stringify(o ?? {}))),
  filtroCancelar: () => ipcRenderer.invoke('filtro:cancelar'),
  filtroCopiar: (texto) => ipcRenderer.invoke('filtro:copiar', String(texto)),
  filtroSalvar: (texto, nome) => ipcRenderer.invoke('filtro:salvar', String(texto), String(nome)),
  onFiltroProgresso: (cb) => {
    ipcRenderer.removeAllListeners('filtro:progresso')
    ipcRenderer.on('filtro:progresso', (_e, p) => cb(p))
  },
  tradeLoginEstado: () => ipcRenderer.invoke('trade:loginEstado'),
  tradeEntrar: () => ipcRenderer.invoke('trade:entrar'),
  tradeSair: () => ipcRenderer.invoke('trade:sair'),
  onCompraProgresso: (cb) => {
    ipcRenderer.removeAllListeners('compra:progresso')
    ipcRenderer.on('compra:progresso', (_e, p) => cb(p))
  },
  onParalelo: (cb) => {
    ipcRenderer.on('paralelo', (_e, r) => cb(r))
  }
}

contextBridge.exposeInMainWorld('app', api)
