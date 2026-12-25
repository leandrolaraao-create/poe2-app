<script setup lang="ts">
import { GAME_TERMS_LANGS, gameTermsLang } from '@shared/gameTerms'
import { FOCOS } from '@shared/foco'
import { gemPt } from '@shared/gemNames'
import type { PotencialInfo } from '@shared/engine'
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { lerLink, type LinkGuia } from '@shared/linkGuia'
import SemPersonagem from './SemPersonagem.vue'
import Inicio from './Inicio.vue'
import Paralelo from './Paralelo.vue'
import './theme/tokens.css'
import HotkeyInput from './HotkeyInput.vue'
import { hotKeyLabel } from '@shared/hotkeys'
import { NOTA_DEFESAS, RESIST_PENALTIES, type NodeGainRow, type AppSettings, type Diagnostics, type EngineStatus, type EvaluationRecord, type ImportResult, type Result } from '@shared/ipc'
import type { SkillList } from '@shared/engine'
import { formatSource, formatStat } from './format'
import { classeTxt } from '@shared/personagem'
import { gameNum, numCasas, setNumeroExato } from '@shared/numFormat'
import { danoPartesView } from '@shared/danoAlvo'
import EvaluationCard from './EvaluationCard.vue'
import SupportRanking from './SupportRanking.vue'
import GemRanking from './GemRanking.vue'
import ModRanking from './ModRanking.vue'
import Otimizador from './Otimizador.vue'
import Montar from './Montar.vue'
import { skillsPadrao, type SkillRef } from '@shared/ascRank'
import RankOrder from './RankOrder.vue'
import SlotCriteria from './SlotCriteria.vue'
import Conditions from './Conditions.vue'
import DanoDefesa from './DanoDefesa.vue'
import { alvoNome, ALVO_LABEL } from '@shared/danoDefesa'
import { OBJETIVOS, pesosDe } from '@shared/nota'
import { ENEMY_TYPES, type EnemyType } from '@shared/engine'
import ExplainDialog, { type ExplainRequest } from './ExplainDialog.vue'
import type { ExplainStat } from '@shared/engine'
import { provide } from 'vue'
import Pacotes from './Pacotes.vue'
import Propagacao from './Propagacao.vue'
import Calibracao from './Calibracao.vue'
import CriarPassos from './CriarPassos.vue'
import PrimeiraVez from './PrimeiraVez.vue'
import Varredura from './Varredura.vue'
import Precos from './Precos.vue'
import Historico from './Historico.vue'
import Patch from './Patch.vue'
import Craft from './Craft.vue'
import type { AlvoCraft } from '@shared/craft'
import FiltroLoot from './FiltroLoot.vue'
import { motivoPt } from '@shared/motivoPt'

const status = ref<EngineStatus>({ state: 'parado' })
const code = ref('')
const busy = ref(false)
const error = ref('')
const build = ref<ImportResult>()
const skills = ref<SkillList>()
const evaluations = ref<EvaluationRecord[]>([])
const settings = ref<AppSettings>()
const savedMsg = ref('')
const avisoPatch = ref('')
const itemText = ref('')
const diag = ref<Diagnostics>()
type Tab = 'inicio' | 'guiado' | 'personagem' | 'danodefesa' | 'itens' | 'gemas' | 'atributos' | 'otimizador' | 'montar' | 'arvore' | 'condicoes' | 'criterios' | 'config' | 'diag' | 'precos' | 'historico' | 'patch' | 'craft' | 'filtro' | 'calibracao'
// Usabilidade (Leandro 17/12, "que leigos usem o app"): três caminhos na frente (avaliar itens, criar build, seguir um guia)
// e as ferramentas finas num grupo "Avançado" que só abre quando a pessoa pede. Nenhuma aba saiu; só mudaram de lugar.
type Grupo = 'principal' | 'avancado' | 'sistema'
const TABS: { id: Tab; label: string; icon: string; grupo: Grupo }[] = [
  { id: 'inicio', label: 'Início', icon: '🏠', grupo: 'principal' }, { id: 'personagem', label: 'Meu personagem', icon: '👤', grupo: 'principal' },
  { id: 'itens', label: 'Avaliar itens', icon: '🛡', grupo: 'principal' }, { id: 'guiado', label: 'Criar build', icon: '🧙', grupo: 'principal' },
  { id: 'precos', label: 'Preços', icon: '💰', grupo: 'principal' },
  { id: 'danodefesa', label: 'Dano e defesa', icon: '⚔', grupo: 'avancado' }, { id: 'gemas', label: 'Gemas', icon: '💎', grupo: 'avancado' }, { id: 'atributos', label: 'Atributos', icon: '📊', grupo: 'avancado' },
  { id: 'otimizador', label: 'Otimizador', icon: '🧭', grupo: 'avancado' }, { id: 'montar', label: 'Montar build', icon: '🛠', grupo: 'avancado' }, { id: 'arvore', label: 'Árvore', icon: '✦', grupo: 'avancado' },
  { id: 'craft', label: 'Craft', icon: '🔨', grupo: 'avancado' }, { id: 'condicoes', label: 'Condições', icon: '🔗', grupo: 'avancado' }, { id: 'calibracao', label: 'Calibração', icon: '🎯', grupo: 'avancado' }, { id: 'patch', label: 'Patch do jogo', icon: '🩹', grupo: 'avancado' }, { id: 'criterios', label: 'Critérios', icon: '⚖', grupo: 'avancado' },
  { id: 'historico', label: 'Evolução', icon: '📈', grupo: 'avancado' }, { id: 'filtro', label: 'Filtro de loot', icon: '🧲', grupo: 'avancado' },
  { id: 'config', label: 'Configurações', icon: '⚙', grupo: 'sistema' }, { id: 'diag', label: 'Diagnóstico', icon: '🩺', grupo: 'sistema' }
]
const tab = ref<Tab>('inicio')
// fase 17: um molde de item (Montar build) vira o alvo do craft
const craftPedido = ref<AlvoCraft>()
provide('levarAoCraft', (a: AlvoCraft) => { craftPedido.value = { ...a }; tab.value = 'craft' })
const abaNome = (id: Tab): string => TABS.find((t) => t.id === id)?.label ?? id
/** U3: o assistente da primeira vez some depois de usado ou pulado */
const assistenteFeito = ref(localStorage.getItem('assistenteFeito') === '1')
watch(assistenteFeito, (v) => localStorage.setItem('assistenteFeito', v ? '1' : '0'))
const mostrarAvancado = ref(localStorage.getItem('mostrarAvancado') === '1')
watch(mostrarAvancado, (v) => { localStorage.setItem('mostrarAvancado', v ? '1' : '0'); setNumeroExato(v) }, { immediate: true })
const abaAvancada = computed(() => TABS.find((t) => t.id === tab.value)?.grupo === 'avancado')
// a barra de erro era de uma ação de outra aba e ficava em todas as abas: some ao trocar de aba
watch(tab, () => { error.value = ''; linkColado.value = undefined })
/** "Seguir um guia": o cartão da build de referência fica dentro de Montar build */
async function irParaGuia(): Promise<void> {
  tab.value = 'montar'
  await nextTick()
  const alvo = document.getElementById('referencia') ??
    Array.from(document.querySelectorAll('[data-aba="montar"] h3')).find((h) => /build de refer|seguir uma build/i.test(h.textContent ?? ''))?.closest('.card, section, div')
  alvo?.scrollIntoView({ behavior: 'smooth', block: 'start' })
}
/** montada a partir de (ou por cima de) um personagem importado: dá para voltar a ele */
const podeVoltar = computed(() => build.value?.source.kind !== 'montada' || build.value.source.importada === true)
const linkColado = ref<LinkGuia>()
/** fase 10: habilidades da build (uma por nome) e as escolhidas como X e Y */
const skillOptions = computed<SkillRef[]>(() => {
  const seen = new Set<string>()
  return (skills.value?.groups ?? []).filter((g) => g.enabled !== false).flatMap((g) => g.actives.filter((a) => a.name).map((a) => ({ group: g.index, active: a.index, name: a.name! })))
    .filter((s) => (seen.has(s.name) ? false : (seen.add(s.name), true)))
})
const otimSkills = ref<SkillRef[]>([])
watch(skills, (sk) => {
  const ok = otimSkills.value.length && otimSkills.value.every((s) => skillOptions.value.some((o) => o.group === s.group && o.active === s.active && o.name === s.name))
  if (!ok && sk) otimSkills.value = skillsPadrao(sk.groups, sk.mainGroup, build.value?.summary.mainSkill?.name)
})
const pesosAgora = computed(() => pesosDe(settings.value?.notaObjetivo ?? 'equilibrio', settings.value?.notaPesoDano ?? 50))
/** objetivo da nota, em texto (fase 9 mostra junto do ranking) */
const objetivoTxt = computed(() => {
  const st = settings.value
  if (!st) return 'sem dado'
  if (st.notaObjetivo === 'personalizado') return `personalizado: ${st.notaPesoDano}% dano, ${100 - st.notaPesoDano}% defesa`
  return (OBJETIVOS.find((o) => o.id === st.notaObjetivo)?.label ?? st.notaObjetivo).toLowerCase()
})
const explainReq = ref<ExplainRequest>()
function ask(stat: ExplainStat, item?: { raw: string; slot: string }, contexto?: string, mostrado?: number): void {
  explainReq.value = { stat, item, contexto, mostrado: mostrado ?? (stat === 'CombinedDPS' && !item ? build.value?.summary.stats.CombinedDPS : undefined) }
}
provide('ask', ask)
const condRef = ref<InstanceType<typeof Conditions>>()
const condCounts = ref<[number, number, number]>()
// build nova ou atualizada: confere as condições de novo (o resultado aparece no painel do personagem)
watch(() => build.value?.summary, (s) => { condCounts.value = undefined; if (s) void condRef.value?.run() })
/** abas que precisam do personagem importado */
const needsBuild = (t: Tab) => t === 'gemas' || t === 'arvore' || t === 'atributos' || t === 'otimizador'
/** nomes das habilidades da build, sem repetir (a mesma gema em dois grupos é uma linha só) */
const trackNames = computed(() => [...new Set((skills.value?.groups ?? []).flatMap((g) => g.actives.map((a) => a.name).filter((n): n is string => !!n)))])
/** slots do personagem (do PoB); sem personagem, os de sempre */
const BASE_SLOTS = ['Weapon 1', 'Weapon 2', 'Helmet', 'Body Armour', 'Gloves', 'Boots', 'Amulet', 'Ring 1', 'Ring 2', 'Belt']
const charSlots = computed(() => build.value?.summary.slots?.filter((x) => !/^Flask/.test(x)) ?? BASE_SLOTS)
const mainSel = computed(() => {
  const g = skills.value?.groups.find((x) => x.index === skills.value?.mainGroup)
  const a = g?.actives.find((x) => x.name === build.value?.summary.mainSkill?.name)
  return g && a ? g.index + '.' + a.index : ''
})
// 0.1.79: a habilidade principal com os números do painel de habilidade do jogo
const mainAtiva = computed(() => {
  const g = skills.value?.groups.find((x) => x.index === skills.value?.mainGroup)
  return g?.actives.find((x) => x.name === build.value?.summary.mainSkill?.name)
})
const estagiosLista = computed(() => {
  const e = build.value?.summary.estagios
  return Array.isArray(e) ? e : []
})
// 0.1.80 (Leandro 17/12): chave global; o padrão é o mínimo do PoB
async function setComoNoJogo(on: boolean): Promise<void> {
  const r = await window.app.setComoNoJogo(on)
  settings.value = await window.app.getSettings()
  if (r.ok && build.value) build.value = { ...build.value, summary: r.value }
}
// 0.1.85 (Leandro 18/12): dano no alvo, chave global; padrão ligado
async function setDanoNoAlvo(on: boolean): Promise<void> {
  const r = await window.app.setDanoNoAlvo(on)
  settings.value = await window.app.getSettings()
  if (r.ok && build.value) build.value = { ...build.value, summary: r.value }
}
const danoPartesLista = computed(() => danoPartesView(build.value?.summary.danoPartes))
// 0.1.91 (P1, Leandro 19/12): Potencial (teto, sem tempo ativo) e a cadeia de interações da build
async function setPotencial(on: boolean): Promise<void> {
  const r = await window.app.setPotencial(on)
  settings.value = await window.app.getSettings()
  if (r.ok && build.value) build.value = { ...build.value, summary: r.value }
  potInfo.value = null
}
async function setRajada(n: number): Promise<void> {
  const r = await window.app.setRajada(n)
  settings.value = await window.app.getSettings()
  if (r.ok && build.value) build.value = { ...build.value, summary: r.value }
}
async function setInimigoAndando(on: boolean): Promise<void> {
  const r = await window.app.setInimigoAndando(on)
  settings.value = await window.app.getSettings()
  if (r.ok && build.value) build.value = { ...build.value, summary: r.value }
}
async function setBuildInteira(on: boolean): Promise<void> {
  const r = await window.app.setBuildInteira(on)
  settings.value = await window.app.getSettings()
  if (r.ok && build.value) build.value = { ...build.value, summary: r.value }
}
const potInfo = ref<PotencialInfo | null>(null)
const potErro = ref('')
async function verInteracoes(): Promise<void> {
  potErro.value = ''
  const r = await window.app.potencialInfo()
  if (r.ok) potInfo.value = r.value
  else potErro.value = r.error
}
// estado do inimigo que também protege o personagem: texto do glossário do jogo (KeywordPopups 1.0.1), só informação
const DEFESA_ESTADO: Record<string, string> = {
  conditionEnemyPinned: 'inimigo preso não anda, não é movido e não esquiva, e leva Light Stun ao ser preso (dura 3 s).',
  conditionEnemyPacified: 'inimigo pacificado não causa dano.'
}
const potEstados = computed(() => (Array.isArray(potInfo.value?.estados) ? potInfo.value!.estados : []))
const lista = <T,>(x: T[] | Record<string, never> | undefined): T[] => (Array.isArray(x) ? x : [])
function openLogs(): void { void window.app.openLogs() }
async function loadDiag(): Promise<void> { diag.value = await window.app.getDiagnostics() }
// Leandro 13/12: exportar o estado. Lê cada campo de cada aba (também as escondidas) com o título da seção e o rótulo.
// Texto colado (itens, códigos) vai só com o tamanho.
const exportMsg = ref('')
function lerTela(): unknown[] {
  const out: unknown[] = []
  document.querySelectorAll('.pane').forEach((pane) => {
    const id = (pane as HTMLElement).dataset.aba
    const aba = TABS.find((t) => t.id === id)?.label ?? id ?? 'sem aba'
    pane.querySelectorAll('input, select, textarea').forEach((el) => {
      const e = el as HTMLInputElement
      if (e.type === 'password' || e.type === 'file') return
      const sec = e.closest('section, details, .campo, div')?.querySelector('h2, h3, h4, summary, b')?.textContent?.trim()
      const rot = (e.closest('label')?.textContent ?? e.getAttribute('placeholder') ?? '').trim().replace(/\s+/g, ' ').slice(0, 120)
      const valor = e.tagName === 'TEXTAREA' ? `(${e.value.length} caracteres)` : e.type === 'checkbox' || e.type === 'radio' ? e.checked : e.tagName === 'SELECT' ? ((e as unknown as HTMLSelectElement).selectedOptions[0]?.textContent ?? e.value) : e.value
      if ((e.type === 'radio') && !e.checked) return
      out.push({ aba, secao: sec?.slice(0, 80), rotulo: rot, tipo: e.type || e.tagName.toLowerCase(), valor, desligado: e.disabled || undefined })
    })
  })
  return out
}
async function exportarEstado(): Promise<void> {
  exportMsg.value = 'exportando…'
  const r = await window.app.exportarEstado({ abaAberta: tab.value, campos: lerTela() })
  exportMsg.value = r.ok ? (r.value.salvo ? `Salvo em ${r.value.salvo}` : 'cancelado') : `Erro: ${r.error}`
}
const mb = (v: number | undefined): string => (v !== undefined ? Math.round(v) + ' MB' : 'sem dado')

async function evaluatePasted(): Promise<void> {
  await window.app.evaluateText(itemText.value)
  itemText.value = ''
}

let polls = 0
async function refreshStatus(): Promise<void> {
  status.value = await window.app.getEngineStatus()
  const waiting = status.value.state === 'iniciando' || status.value.state === 'parado' || (status.value.state === 'pronto' && !status.value.update)
  // O resultado da procura por versão nova do PoB chega depois; para de perguntar depois de ~2 minutos.
  if (waiting && polls++ < 120) setTimeout(refreshStatus, 1000)
}

// a build de quando o app fechou volta sozinha; tela recarregada (idioma dos termos) mostra de novo a que o motor já tem
const reabrindo = ref(true)
watch(() => status.value.state, async (s) => {
  if (s === 'erro') reabrindo.value = false
  if (s !== 'pronto' || !reabrindo.value) return
  if (!build.value) {
    busy.value = true
    const r = await window.app.reabrirBuild()
    busy.value = false
    if (!r.ok) error.value = r.error
    else if (r.value && !build.value) await applyImport({ ok: true, value: r.value })
  }
  reabrindo.value = false
})
// quem já carregou ou montou uma build não é mais "primeira vez"
watch(build, (b) => { if (b) assistenteFeito.value = true })

async function voltarPersonagem(): Promise<void> {
  busy.value = true
  error.value = ''
  const r = await window.app.montarVoltar()
  busy.value = false
  await applyImport(r)
}

async function chooseFile(): Promise<void> {
  busy.value = true
  error.value = ''
  const r = await window.app.choosePobFile()
  busy.value = false
  if (!r) return
  settings.value = await window.app.getSettings()
  await applyImport(r)
}

async function refreshFile(): Promise<void> {
  busy.value = true
  error.value = ''
  const r = await window.app.refreshPobFile()
  busy.value = false
  await applyImport(r)
}

async function applyImport(r: Result<ImportResult>): Promise<void> {
  if (!r.ok) { error.value = r.error; return }
  build.value = r.value
  const s = await window.app.getSkills()
  skills.value = s.ok ? s.value : undefined
}

// E1: build salva numa árvore antiga (ex. 0.5) com o motor na 1.0
const arvoreVelha = computed(() => { const a = build.value?.summary.arvore; return !!a?.atual && !!a.ultima && a.atual !== a.ultima })
// PoB 0.28: o que o app fez com as recompensas de missão desta build (elas mudam vida, espírito e resistências)
const missoesTexto = computed(() => {
  const m = build.value?.summary.missoesConvertidas
  if (!m) return ''
  if (m.modo === 'nenhuma') return 'Esta build não tem recompensa de missão marcada na árvore do PoB (espírito, vida, resistências). O app mostra o mesmo que o PoB. Se o seu personagem já fez as missões, marque as recompensas na árvore do PoB e importe de novo.'
  const lista = (v: unknown): unknown[] => (Array.isArray(v) ? v : [])
  const n = lista(m.nos).length + lista(m.entradas).length + lista(m.linhas).length
  if (!n) return ''
  return build.value!.source.kind === 'montada' && build.value!.source.base === 'do zero'
    ? `O app contou ${n} recompensa(s) de missão que o nível desta build já alcança (nível da área de cada missão no jogo). Se você ainda não fez alguma, o jogo mostra menos.`
    : `Recompensas de missão: o app passou ${n} para o formato novo do PoB (0.28), com os mesmos efeitos de antes.`
})
const arvoreNome = (v?: string) => (v ?? '').replace('_', '.')
const perdidosConversao = ref<string[] | undefined>()
async function converterArvore(): Promise<void> {
  busy.value = true
  error.value = ''
  const r = await window.app.montarConverterArvore()
  busy.value = false
  if (r.ok) { const p = r.value.summary.conversao?.perdidos; perdidosConversao.value = Array.isArray(p) ? p.map((x) => x.name) : [] }
  await applyImport(r)
}

async function importCode(): Promise<void> {
  error.value = ''
  linkColado.value = lerLink(code.value)
  if (linkColado.value) return
  busy.value = true
  const r = await window.app.importPobCode(code.value)
  busy.value = false
  if (!r.ok) { error.value = r.error; return }
  build.value = r.value
  code.value = ''
  const s = await window.app.getSkills()
  skills.value = s.ok ? s.value : undefined
}

async function trackSkill(name: string, on: boolean): Promise<void> {
  const list = await window.app.trackSkill(name, on)
  if (settings.value) settings.value = { ...settings.value, trackedSkills: list }
}

async function chooseSkill(ev: Event): Promise<void> {
  const [g, a] = (ev.target as HTMLSelectElement).value.split('.').map(Number)
  const r = await window.app.setMainSkill(g!, a!)
  if (r.ok && build.value) build.value = { ...build.value, summary: r.value }
  if (r.ok) {
    const s = await window.app.getSkills(); skills.value = s.ok ? s.value : undefined
    // correção 14: as funções automáticas (Otimizador, Montar, Pacotes) seguem a habilidade principal escolhida aqui
    if (s.ok) otimSkills.value = skillsPadrao(s.value.groups, s.value.mainGroup, r.value.mainSkill?.name)
  }
  else if (!r.ok) error.value = r.error
}

const nodeDist = ref(1)
const nodeBusy = ref(false)
const nodeRows = ref<NodeGainRow[]>()
const showParados = ref(false)
const nodeList = computed(() => (nodeRows.value ?? []).filter((r) => showParados.value || !r.parado))
const nParados = computed(() => (nodeRows.value ?? []).filter((r) => r.parado).length)
const COND_NODE: Record<string, string> = {
  inativo: 'parado: nada na sua build aplica', 'pode-ligar': 'o ganho não conta (caixa do PoB desligada):',
  'fonte-sem-caixa': 'o PoB não tem caixa para', 'sem-dado': 'o PoB não calcula a parte com', ativo: 'já conta'
}
// build, skill principal ou penalidade mudaram: a lista antiga não vale mais
watch(build, () => (nodeRows.value = undefined))
const signed = (v: number, digits = 0): string => (v > 0 ? '+' : '') + v.toLocaleString('pt-BR', { maximumFractionDigits: digits, minimumFractionDigits: digits })
async function loadNodeGains(): Promise<void> {
  nodeBusy.value = true
  const r = await window.app.nodeGains(nodeDist.value)
  nodeBusy.value = false
  if (r.ok) nodeRows.value = r.value
  else error.value = r.error
}

async function onPenalty(v: string): Promise<void> {
  const value = v === 'codigo' ? null : Number(v)
  const r = await window.app.setResistPenalty(value)
  if (r.ok && build.value) build.value = { ...build.value, summary: r.value }
  else if (!r.ok) error.value = r.error
  if (settings.value) settings.value = { ...settings.value, resistPenalty: value }
}

// fase 3: alvo das contas para o app inteiro
const alvoBusy = ref(false)
async function onAlvo(value: EnemyType | null): Promise<void> {
  alvoBusy.value = true
  const r = await window.app.setEnemyType(value)
  alvoBusy.value = false
  if (r.ok && build.value) build.value = { ...build.value, summary: r.value }
  else if (!r.ok) error.value = r.error
  if (settings.value) settings.value = { ...settings.value, enemyType: value }
}

const clearedMsg = ref('')
async function clearOverlay(): Promise<void> {
  await window.app.clearOverlay()
  clearedMsg.value = 'limpa'
  setTimeout(() => (clearedMsg.value = ''), 1500)
}

function adjustInGame(): void {
  void window.app.toggleOverlayEdit()
}

async function saveSettings(): Promise<void> {
  if (!settings.value) return
  const antes = gameTermsLang()
  settings.value = await window.app.setSettings(JSON.parse(JSON.stringify(settings.value)))
  // idioma dos termos do jogo mudou: a tela recarrega para todos os nomes saírem no idioma novo
  if (settings.value.gameTerms !== antes) { sessionStorage.setItem('abaAoRecarregar', tab.value); location.reload(); return }
  savedMsg.value = '✓ salvo'
  setTimeout(() => (savedMsg.value = ''), 1500)
}

// U4 (simplificação 24/12): Configurações e Critérios salvam sozinhos ao mudar (antes a troca se perdia sem "Salvar").
// Só o que a pessoa muda nessas abas: quando o app troca o objeto inteiro (resposta do motor), vira a nova base.
let salvoJson = ''
let salvarTimer: ReturnType<typeof setTimeout> | undefined
watch(settings, (v) => { salvoJson = JSON.stringify(v) })
watch(settings, (v) => {
  if (!v || (tab.value !== 'config' && tab.value !== 'criterios')) return
  const j = JSON.stringify(v)
  if (j === salvoJson) return
  clearTimeout(salvarTimer)
  salvarTimer = setTimeout(() => { salvoJson = j; void saveSettings() }, 600)
}, { deep: true })

onMounted(async () => {
  const aba = sessionStorage.getItem('abaAoRecarregar')
  sessionStorage.removeItem('abaAoRecarregar')
  if (aba && TABS.some((t) => t.id === aba)) tab.value = aba as Tab
  void refreshStatus()
  settings.value = await window.app.getSettings()
  // skill trocada pela janela de análise no jogo: atualiza o resumo e o seletor daqui
  window.app.onSummary(async (summary) => {
    if (build.value) build.value = { ...build.value, summary }
    const s = await window.app.getSkills()
    skills.value = s.ok ? s.value : undefined
  })
  // tecla de atualizar apertada no jogo
  window.app.onRefreshed((r) => void applyImport({ ok: true, value: r }))
  window.app.onEvaluation((r) => {
    evaluations.value = evaluations.value.some((x) => x.at === r.at) ? evaluations.value.map((x) => (x.at === r.at ? r : x)) : [r, ...evaluations.value].slice(0, 30)
  })
})
</script>

<template>
  <main>
    <header class="top">
      <svg class="gem" viewBox="0 0 24 24"><path d="M12 2l7 4v9l-7 7-7-7V6z" fill="#8E1B13" stroke="#C9A45C" stroke-width="1.4" /><path d="M12 6l4 2.5v5L12 17l-4-3.5v-5z" fill="#D9503C" /></svg>
      <h1>PoE2 App</h1>
      <nav class="tabs">
        <button v-for="t in TABS.filter((x) => x.grupo === 'principal')" :key="t.id" class="chip" :class="{ on: tab === t.id }" @click="tab = t.id">{{ t.icon }} {{ t.label }}</button>
        <button class="chip" :class="{ on: tab === 'montar' && !mostrarAvancado }" title="abre o cartão Seguir uma build de guia (arquivo .build do Mobalytics ou código do PoB de um criador)" @click="irParaGuia">📜 Seguir um guia</button>
        <button class="chip avancado" :class="{ on: mostrarAvancado || abaAvancada }" @click="mostrarAvancado = !mostrarAvancado">{{ mostrarAvancado ? '▾' : '▸' }} Avançado</button>
        <span class="sistema">
          <button v-for="t in TABS.filter((x) => x.grupo === 'sistema')" :key="t.id" class="chip" :class="{ on: tab === t.id }" :title="t.label" @click="tab = t.id">{{ t.icon }} {{ t.label }}</button>
        </span>
      </nav>
      <nav v-if="mostrarAvancado || abaAvancada" class="tabs sub">
        <span class="muted mini">Ferramentas avançadas:</span>
        <button v-for="t in TABS.filter((x) => x.grupo === 'avancado')" :key="t.id" class="chip" :class="{ on: tab === t.id }" @click="tab = t.id">{{ t.icon }} {{ t.label }}</button>
      </nav>
    </header>
    <!-- U4: build montada no app × personagem importado, à vista em todas as abas -->
    <div v-if="build?.source.kind === 'montada'" class="selo-montada">
      🛠 Você está vendo uma <b>build montada no app</b><template v-if="podeVoltar">, não o personagem importado</template>: o Ctrl+C compara os itens com ela.
      <button v-if="podeVoltar" :disabled="busy" @click="voltarPersonagem">Voltar ao meu personagem</button>
      <button v-else @click="tab = 'personagem'">Carregar o meu personagem</button>
    </div>
    <p v-if="error" class="erro barra">{{ error }} <button class="x" @click="error = ''">✕</button></p>
    <div class="corpo">
    <div class="frame conteudo">
      <div v-show="tab === 'inicio'" class="pane" data-aba="inicio">
        <PrimeiraVez v-if="!build && !assistenteFeito && !reabrindo && status.state === 'pronto'" @build="(r) => { assistenteFeito = true; void applyImport(r) }" @fechar="assistenteFeito = true" @colar="tab = 'personagem'" />
        <Inicio :reabrindo="reabrindo" :tem-personagem="!!build" :personagem="build ? `${classeTxt(build.summary)} · nível ${build.summary.level ?? 'sem dado'}` : undefined"
          :motor="status.state" :tecla-janela="settings?.panelKey ? hotKeyLabel(settings.panelKey) : undefined" :ctrl-c="settings?.copyKeys.ctrlC !== false"
          @ir="(t) => (tab = t as Tab)" @guia="irParaGuia" />
        <Paralelo compacto @abrir="irParaGuia" />
      </div>
      <div v-show="tab === 'guiado'" class="pane" data-aba="guiado">
        <CriarPassos :summary="build?.summary" :level="build?.summary.level" :source="build ? formatSource(build.source) : undefined" :skills="skillOptions" :main-sel="mainSel" :pode-voltar="podeVoltar" :aberto="tab === 'guiado'" @build="(r) => applyImport({ ok: true, value: r })" @ir="(t) => (tab = t as Tab)" @penalidade="(v) => onPenalty(String(v))" />
      </div>
      <div v-show="tab === 'personagem'" class="pane" data-aba="personagem">
    <section>
      <h2>{{ build ? 'Reimportar personagem' : 'Importar personagem' }}</h2>
      <p>
        Aqui entram os dados do <strong>seu personagem</strong>: árvore, itens e habilidades. Quem busca esses dados no jogo é o
        Path of Building (PoE2), um programa gratuito. O app lê o que ele montou de um destes jeitos:
      </p>
      <p class="aviso-guia">
        Quer seguir a build de um guia ou de um criador de conteúdo (Mobalytics, código do PoB de outra pessoa)? Não é aqui:
        o que entra aqui passa a ser o <b>seu</b> personagem. Use <a href="#" @click.prevent="irParaGuia">📜 Seguir um guia</a>.
        Ainda não tem personagem? <a href="#" @click.prevent="tab = 'guiado'">🧙 Criar build</a> monta uma do zero.
      </p>
      <h3>Jeito 1 (recomendado): arquivo da build salvo no PoB</h3>
      <ol class="passos">
        <li>No PoB, importe o personagem (passos 2 a 4 do Jeito 2) e salve a build com <strong>Ctrl+S</strong>.</li>
        <li>Aqui, clique em <strong>Escolher arquivo da build</strong> e escolha esse arquivo (fica em Documentos &gt; Path of Building (PoE2) &gt; Builds).</li>
        <li>Trocou equipamento ou subiu de nível? No PoB, clique de novo em <strong>Passive Tree and Jewels</strong> e <strong>Items and Skills</strong>, salve (Ctrl+S) e aperte
          <strong>{{ settings ? hotKeyLabel(settings.refreshKey) : 'a tecla de atualizar' }}</strong> no jogo (ou o botão abaixo). Os itens da janela de análise são recalculados com o personagem novo.</li>
      </ol>
      <p>
        <button :disabled="busy || status.state !== 'pronto'" @click="chooseFile">Escolher arquivo da build</button>
        <button :disabled="busy || !settings?.pobBuildFile || status.state !== 'pronto'" @click="refreshFile">Atualizar personagem</button>
        <span class="muted"> {{ settings?.pobBuildFile || 'nenhum arquivo escolhido' }}</span>
      </p>
      <h3>Jeito 2: colar o código do PoB</h3>
      <ol class="passos">
        <li>Abra o <strong>Path of Building (PoE2)</strong> e crie uma build nova (só na primeira vez; depois, abra e salve sempre a mesma).</li>
        <li>Vá na aba <strong>Import/Export Build</strong>.</li>
        <li>Entre na sua conta da GGG quando ele pedir e escolha a <strong>liga</strong> e o <strong>personagem</strong>.</li>
        <li>Clique em <strong>Passive Tree and Jewels</strong> e depois em <strong>Items and Skills</strong>.
          <span class="erro">Não pule este passo:</span> sem ele o código sai vazio, sem os dados do seu personagem.</li>
        <li>Em "Build Sharing", clique em <strong>Generate</strong> e depois em <strong>Copy</strong>.</li>
        <li>Cole o código na caixa abaixo e clique em <strong>Importar</strong>.</li>
      </ol>
      <p class="muted">
        <span v-if="build">Trocou equipamento ou subiu de nível? Não precisa criar build nova: abra a mesma build no PoB e repita os passos 4 a 6. </span>
      </p>
      <textarea v-model="code" rows="3" placeholder="eNrtfWl..." @input="linkColado = undefined"></textarea>
      <div v-if="linkColado" class="caixa-link">
        <template v-if="linkColado.tipo === 'mobalytics'">
          <b>Isso é o link de um guia do Mobalytics.</b> O app não abre páginas da internet e o guia não é o seu personagem.
          Na página do guia, clique em <b>Download Build File</b> (vem um .zip com um arquivo .build por etapa) e abra o arquivo em
          <a href="#" @click.prevent="irParaGuia">📜 Seguir um guia</a>.
        </template>
        <template v-else-if="linkColado.tipo === 'pob'">
          <b>Isso é um link do {{ linkColado.site }}.</b> O app não abre páginas da internet. Na página, copie o <b>código do PoB</b>
          (o texto longo que começa com letras e números) e cole aqui. Se a build é de outra pessoa (um guia), cole o código em
          <a href="#" @click.prevent="irParaGuia">📜 Seguir um guia</a>, não aqui.
        </template>
        <template v-else>
          <b>Isso é um link ({{ linkColado.site }}).</b> O app não abre páginas da internet. Cole aqui o <b>código do PoB</b> do seu personagem
          (passos acima) ou escolha o arquivo salvo pelo PoB (Jeito 1).
        </template>
      </div>
      <button :disabled="busy || !code.trim() || status.state !== 'pronto'" @click="importCode">{{ busy ? 'Calculando…' : 'Importar' }}</button>
    </section>
    <section v-if="build">
      <p v-if="arvoreVelha" class="erro">
        Esta build usa a árvore da versão {{ arvoreNome(build.summary.arvore?.atual) }} do jogo, e o app já calcula com a {{ arvoreNome(build.summary.arvore?.ultima) }}.
        Os nós que mudaram de lugar ou deixaram de existir não batem com o jogo de agora.
        <button :disabled="busy" @click="converterArvore">Converter para a árvore {{ arvoreNome(build.summary.arvore?.ultima) }}</button>
        <span class="muted mini">(como o "Convert" do PoB: os nós que não existem mais saem, e o app mostra quais)</span>
      </p>
      <p v-if="perdidosConversao" class="muted">Árvore convertida. {{ perdidosConversao.length ? `Saíram ${perdidosConversao.length} nó(s): ${perdidosConversao.slice(0, 30).join(', ')}${perdidosConversao.length > 30 ? '…' : ''}.` : 'Nenhum nó saiu.' }}</p>
      <p v-if="missoesTexto" class="muted mini">{{ missoesTexto }}</p>
      <p v-if="build.summary.mainSkill?.disableReason" class="erro">A habilidade principal está desligada no PoB: {{ motivoPt(build.summary.mainSkill.disableReason) }}</p>
      <p v-if="build.summary.semArma && (build.summary.equippedItems ?? 0) > 0" class="erro">
        Este código veio sem arma na mão principal. Se no jogo você usa arma, ela ficou de fora e os números saem baixos.
        Um Path of Building antigo larga a arma que ele não conhece (a v0.25.0 não tem o Druidic Staff, por exemplo):
        atualize o PoB, importe o personagem de novo e cole o código novo.
      </p>
      <p v-if="build.summary.equippedItems === 0 && build.summary.skillGroups === 0" class="erro">
        Este código veio vazio (sem itens e sem habilidades): parece que foi gerado antes de trazer o personagem para o PoB.
        No PoB, escolha o personagem, clique em "Passive Tree and Jewels" e em "Items and Skills", depois em "Generate"
        e "Copy", e cole o código novo (passos 3 a 6 acima).
      </p>
    </section>
      </div>
      <div v-show="tab === 'itens'" class="pane" data-aba="itens">
    <section>
      <h2>Avaliar itens</h2>
      <SemPersonagem v-if="!build" motivo="O app compara cada item com o que o seu personagem usa agora; sem personagem não há com o que comparar." @ir="(t) => (tab = t as Tab)" />
      <ol class="passos">
        <li>Deixe o app aberto e entre no jogo.</li>
        <li>Passe o mouse num item e aperte <strong>Ctrl+C</strong><template v-if="settings?.copyKeys.ctrlAltC"> (ou Ctrl+Alt+C, que manda o texto com mais detalhes)</template>.
          <template v-if="settings && !settings.copyKeys.ctrlC"> <span class="erro">O Ctrl+C está desligado em Configurações.</span></template></li>
        <li>Ao lado do mouse aparece um <strong>selo</strong> com a nota do item contra o que você usa: borda verde = melhor, vermelha = pior, cinza = empata ou ganha numa coisa e perde em outra.</li>
        <li>Para ver todos os avaliados lado a lado, aperte <strong>{{ settings?.panelKey ? hotKeyLabel(settings.panelKey) : 'a tecla da janela de análise' }}</strong> no jogo (janela de análise). As mesmas contas aparecem aqui embaixo.</li>
        <li>Equipou o item? Aperte <strong>{{ settings?.equipKey ? hotKeyLabel(settings.equipKey) : 'a tecla "acabei de equipar"' }}</strong> para o app passar a comparar com ele.</li>
      </ol>
      <p class="muted">Sem o jogo aberto, dá para colar aqui o texto de um item (copiado com Ctrl+C):</p>
      <textarea v-model="itemText" rows="3" placeholder="Item Class: ... (cliente em inglês) ou Classe do Item: ... (cliente pt-BR)"></textarea>
      <button :disabled="!itemText.trim()" @click="evaluatePasted">Avaliar texto</button>
      <EvaluationCard v-for="r in evaluations" :key="r.at" :record="r" />
    </section>
      </div>
      <div v-show="tab === 'gemas'" class="pane" data-aba="gemas">
        <SemPersonagem v-if="!build" @ir="(t) => (tab = t as Tab)" />
    <Propagacao v-if="build" :skills="skillOptions" @build="(r) => applyImport({ ok: true, value: r })" />
    <SupportRanking v-if="build" />
    <GemRanking v-if="build" />
      </div>
      <div v-show="tab === 'atributos'" class="pane" data-aba="atributos">
        <SemPersonagem v-if="!build" @ir="(t) => (tab = t as Tab)" />
        <ModRanking v-if="build" :objetivo="objetivoTxt" :pesos="pesosAgora" :alvo="alvoNome(build.summary.alvo?.tipo)" :level="build.summary.level" :skills="otimSkills" />
      </div>
      <div v-show="tab === 'otimizador'" class="pane" data-aba="otimizador">
        <SemPersonagem v-if="!build" @ir="(t) => (tab = t as Tab)" />
        <Otimizador v-if="build" v-model="otimSkills" :options="skillOptions" :objetivo="objetivoTxt" :pesos="pesosAgora" :alvo="alvoNome(build.summary.alvo?.tipo)" @tab="(t) => (tab = t as Tab)" />
        <Pacotes v-if="build" :skills="otimSkills" />
        <Varredura v-if="build" :skills="otimSkills" :level="build.summary.level" />
      </div>
      <div v-show="tab === 'montar'" class="pane" data-aba="montar">
        <Montar :skills="otimSkills" :pesos="pesosAgora" :foco="settings?.notaFoco" :has-build="!!build" :level="build?.summary.level" :source="build ? formatSource(build.source) : undefined" :pode-voltar="podeVoltar" :tem-personagem="!!build && build.source.kind !== 'arquivo-build'" @build="(r) => applyImport({ ok: true, value: r })" />
      </div>
      <div v-show="tab === 'arvore'" class="pane" data-aba="arvore">
        <SemPersonagem v-if="!build" @ir="(t) => (tab = t as Tab)" />
    <section v-if="build">
      <h2>Ganho por nó da árvore</h2>
      <p class="muted">
        O PoB calcula quanto cada nó que você ainda não pegou muda o dano por segundo da habilidade principal, a vida e o escudo de energia, contando os
        pontos do caminho até ele. Nó de atributo aparece uma vez para cada escolha (Força, Destreza, Inteligência).
        No caminho de 2 ou 3 pontos, um nó de atributo no meio do caminho conta como ponto gasto, sem o bônus dele.
        Os efeitos e os nomes dos nós notáveis vêm em português pela lista oficial do trade do jogo; efeito sem par fica
        em inglês, marcado "(en)". Os nós pequenos não têm nome em português em nenhuma fonte que o app usa, então
        aparecem pelo efeito.
        Linhas que dependem de um estado ganham a marca 🔗 (aba Condições). Um nó com todo o efeito parado, porque nada
        na sua build aplica o estado, não é sugerido: vai para o fim e fica escondido.
      </p>
      <label>Até
        <select v-model.number="nodeDist"><option :value="1">1 ponto (vizinhos)</option><option :value="2">2 pontos</option><option :value="3">3 pontos</option></select>
        de distância <button :disabled="nodeBusy" @click="loadNodeGains">{{ nodeBusy ? 'Calculando…' : 'Calcular' }}</button>
      </label>
      <table v-if="nodeRows" class="nodes">
        <tr><th>#</th><th>Nó</th><th>Pontos</th><th>Dano por segundo</th><th>Dano por ponto</th><th>Vida</th><th>Escudo de energia</th></tr>
        <tr v-for="(r, i) in nodeList.slice(0, 30)" :key="i" :class="{ parado: r.parado }">
          <td>{{ i + 1 }}º</td>
          <td v-if="r.namePt"><strong>{{ r.namePt }}</strong><span v-if="r.count > 1" class="muted"> ×{{ r.count }}</span><div class="muted">{{ r.stats.join(' · ') }}</div>
            <div v-for="(c, j) in r.cond ?? []" :key="j" class="ncond" :class="c.status">🔗 {{ COND_NODE[c.status] }} {{ c.estadoPt }}</div></td>
          <td v-else><strong class="ef">{{ r.stats.join(' · ') || 'nó sem efeito listado' }}</strong><span v-if="r.count > 1" class="muted"> ×{{ r.count }}</span>
            <div v-for="(c, j) in r.cond ?? []" :key="j" class="ncond" :class="c.status">🔗 {{ COND_NODE[c.status] }} {{ c.estadoPt }}</div></td>
          <td>{{ r.dist }}</td>
          <td>{{ r.dps === undefined ? 'sem dado' : gameNum(r.dps, true) + (r.dpsPct !== undefined ? ' (' + signed(r.dpsPct, 1) + '%)' : '') }}</td>
          <td>{{ r.dpsPerPoint === undefined ? 'sem dado' : gameNum(r.dpsPerPoint, true) }}</td>
          <td>{{ r.life === undefined ? 'sem dado' : gameNum(r.life, true) }}</td>
          <td>{{ r.es === undefined ? 'sem dado' : gameNum(r.es, true) }}</td>
        </tr>
      </table>
      <p v-if="nodeList.length > 30" class="muted">Mostrando os 30 primeiros de {{ nodeList.length }}.</p>
      <label v-if="nParados"><input v-model="showParados" type="checkbox" /> mostrar também {{ nParados }} nó(s) com todo o efeito parado (nada na sua build aplica o estado; ficam no fim)</label>
    </section>
      </div>
      <div v-show="tab === 'danodefesa'" class="pane" data-aba="danodefesa">
        <SemPersonagem v-if="!build" @ir="(t) => (tab = t as Tab)" />
        <DanoDefesa v-else :summary="build.summary" :escolhido="settings?.enemyType ?? null" :busy="alvoBusy" :pob-version="status.pobVersion" @alvo="onAlvo" />
      </div>
      <div v-show="tab === 'calibracao'" class="pane" data-aba="calibracao">
        <Calibracao @ir="(t) => (tab = t as Tab)" :ativo="tab === 'calibracao'" :summary="build?.summary" :skills="skillOptions" :main-sel="mainSel" @penalidade="(v) => onPenalty(String(v))" />
      </div>
      <div v-show="tab === 'condicoes'" class="pane" data-aba="condicoes">
        <SemPersonagem v-if="!build" @ir="(t) => (tab = t as Tab)" />
        <Conditions v-show="build" ref="condRef" @counts="(a, b, c) => (condCounts = [a, b, c])" />
      </div>
      <div v-show="tab === 'criterios'" class="pane" data-aba="criterios">
    <section v-if="settings">
      <h2>Critérios do ranking da janela de análise</h2>
      <p class="muted">Quem quebra algo da build fica sempre abaixo. Depois, cada slot usa primeiro os critérios próprios dele (se tiver) e em seguida os gerais, na ordem. O app só passa ao próximo critério quando empata no anterior.</p>
      <h3>Nota do item</h3>
      <details class="como"><summary>Como o app conta?</summary>
<p class="muted">
        Nota = peso do dano × variação % do dano por segundo + peso da defesa × variação % dos golpes do alvo aguentados (os dois números são do PoB,
        contra o alvo escolhido). Resistência abaixo do limite e arma já entram nesses números, sem peso a mais. Aparece no selo, na janela de análise
        e no card de cada item, com a conta. Para o ranking usar a nota, deixe "Nota do item" no topo dos critérios.
      </p>
    </details>
      <label>Objetivo:
        <select v-model="settings.notaObjetivo">
          <option v-for="o in OBJETIVOS" :key="o.id" :value="o.id">{{ o.label }}</option>
        </select></label>
      <label v-if="settings.notaObjetivo === 'personalizado'" class="peso">Peso do dano: <input v-model.number="settings.notaPesoDano" type="range" min="0" max="100" step="5" />
        <strong>{{ settings.notaPesoDano }}% dano · {{ 100 - settings.notaPesoDano }}% defesa</strong></label>
      <h3>Defesa da nota</h3>
      <p class="muted">
        O número que a parte "defesa" da nota usa, calculado pelo PoB contra o alvo escolhido. O tempo de sobrevivência é
        golpes aguentados × tempo de ataque do alvo ÷ velocidade de ação dele: conta também o que deixa o alvo mais lento
        (Temporal Chains, chill). Vale para a janela de análise e para as funções automáticas.
      </p>
      <label>Defesa:
        <select v-model="settings.notaDefesa">
          <option v-for="d in NOTA_DEFESAS" :key="d.id" :value="d.id">{{ d.label }}</option>
        </select></label>
      <h3>Foco do dano nas funções automáticas</h3>
      <p class="muted">
        A árvore automática, as trocas, o solver, os suportes e itens automáticos e as peças-chave usam na parte "dano" da nota
        o número escolhido aqui, calculado pelo PoB para a habilidade X. Se a build não tem esse número (ex.: veneno numa
        build sem veneno), a parte do dano fica "sem dado" e só a defesa conta. A janela de análise de itens continua com o total combinado.
        Calcinar, Fragilizar e Exaurir não aparecem: o PoB zera esses três e nada no PoE2 aplica.
      </p>
      <label>Foco:
        <select v-model="settings.notaFoco">
          <optgroup label="Dano por segundo"><option v-for="f in FOCOS.filter((x) => x.grupo === 'dano')" :key="f.id" :value="f.id">{{ f.nome }}{{ f.nota ? ` (${f.nota})` : '' }}</option></optgroup>
          <optgroup label="Efeitos (não são dano)"><option v-for="f in FOCOS.filter((x) => x.grupo === 'efeito')" :key="f.id" :value="f.id">{{ f.nome }}{{ f.nota ? ` (${f.nota})` : '' }}</option></optgroup>
        </select></label>
      <h3>1. Critérios gerais</h3>
      <RankOrder v-model="settings.rankOrder" />
      <h3>2. Critérios por slot</h3>
      <p class="muted">Um para cada slot do seu personagem{{ build ? '' : ' (importe o personagem para ver os slots dele)' }}. Ex.: Botas com "Velocidade de movimento" ficam: não quebra › velocidade › gerais.</p>
      <SlotCriteria v-model="settings.rankOrderBySlot" :slots="charSlots" :general="settings.rankOrder" />
      <p class="muted">As mudanças são salvas sozinhas. <span class="ganho">{{ savedMsg }}</span></p>
    </section>
      </div>
      <div v-show="tab === 'craft'" class="pane" data-aba="craft">
        <Craft :pedido="craftPedido" />
      </div>
      <div v-show="tab === 'precos'" class="pane" data-aba="precos">
        <Precos :settings="settings" @salvar="saveSettings" />
      </div>
      <div v-show="tab === 'historico'" class="pane" data-aba="historico">
        <Historico :aberta="tab === 'historico'" :tem-build="!!build" @ir="(t) => (tab = t as Tab)" @guia="irParaGuia" />
      </div>
      <div v-show="tab === 'patch'" class="pane" data-aba="patch">
        <SemPersonagem v-if="!build" @ir="(t) => (tab = t as Tab)" />
        <Patch v-show="build" :build="build" :aberta="tab === 'patch'" @aviso="(a) => (avisoPatch = a)" />
      </div>
      <div v-show="tab === 'filtro'" class="pane" data-aba="filtro">
        <FiltroLoot :ativa="tab === 'filtro'" />
      </div>
      <div v-show="tab === 'config'" class="pane" data-aba="config">
    <section v-if="settings">
      <h2>Configurações</h2>
      <label>Termos do jogo (itens, mods, gemas, nós, ascensões):
        <select v-model="settings.gameTerms">
          <option v-for="l in GAME_TERMS_LANGS" :key="l.id" :value="l.id">{{ l.label }}</option>
        </select></label>
      <p class="muted">Use o mesmo idioma do seu jogo. O app lê o Ctrl+C nos dois idiomas; botões e explicações ficam em português.</p>
      <p class="muted">O app só escuta estas teclas; quem copia o item é o próprio jogo.</p>
      <label><input v-model="settings.copyKeys.ctrlC" type="checkbox" /> Avaliar com Ctrl+C</label>
      <label><input v-model="settings.copyKeys.ctrlAltC" type="checkbox" /> Avaliar com Ctrl+Alt+C (modo avançado)</label>
      <label>Tempo do selo na tela (segundos): <input v-model.number="settings.sealSeconds" type="number" min="1" max="10" /></label>
      <label>Título da janela do jogo: <input v-model="settings.gameWindowTitle" type="text" /></label>
      <p class="muted">Para trocar um atalho, clique nele e aperte a tecla (pode ser com Ctrl, Alt ou Shift).</p>
      <label>Mostrar/esconder a janela de análise no jogo:
        <HotkeyInput v-model="settings.panelKey" :others="[settings.clearKey, settings.editKey, settings.refreshKey, settings.equipKey, settings.bauKey]" /></label>
      <label>Apagar os números de posição em cima dos itens:
        <HotkeyInput v-model="settings.clearKey" :others="[settings.panelKey, settings.editKey, settings.refreshKey, settings.equipKey, settings.bauKey]" /></label>
      <label><input v-model="settings.clearAlsoList" type="checkbox" /> Essa tecla também apaga a lista da janela de análise</label>
      <div class="opcao">Números de posição em cima dos itens:
        <label><input v-model="settings.markersStay" type="radio" :value="true" /> ficam até eu apertar a tecla de apagar</label>
        <label><input v-model="settings.markersStay" type="radio" :value="false" /> somem sozinhos depois de
          <input v-model.number="settings.markerSeconds" type="number" min="2" max="300" :disabled="settings.markersStay" style="width: 4.5em" /> segundos</label>
      </div>
      <p class="muted">Cada item da janela de análise tem um ✕ para tirar só ele da lista.</p>
      <label>Atualizar personagem (relê o arquivo da build salvo pelo PoB):
        <HotkeyInput v-model="settings.refreshKey" :others="[settings.panelKey, settings.clearKey, settings.editKey, settings.equipKey, settings.bauKey]" /></label>
      <label>Acabei de equipar (o último item avaliado passa a ser o equipado no app, no slot em que fica melhor, até a próxima importação):
        <HotkeyInput v-model="settings.equipKey" :others="[settings.panelKey, settings.clearKey, settings.editKey, settings.refreshKey, settings.bauKey]" /></label>
      <label>Mostrar/esconder o preço em cima de cada casa das abas especiais do baú:
        <HotkeyInput v-model="settings.bauKey" :others="[settings.panelKey, settings.clearKey, settings.editKey, settings.refreshKey, settings.equipKey]" /></label>
      <label>Modo interativo da janela de análise (mover, redimensionar, rolar, escolher partes do equipamento e habilidade):
        <HotkeyInput v-model="settings.editKey" :others="[settings.panelKey, settings.clearKey, settings.refreshKey, settings.equipKey, settings.bauKey]" />
        <button @click="adjustInGame">ajustar agora</button></label>
      <p><button @click="clearOverlay">Limpar a janela de análise</button> <span class="muted">{{ clearedMsg }}</span></p>
      <p class="muted">
        No modo interativo, a janela aparece no jogo com bordas amarelas: arraste pelo título para mover, puxe as bordas
        ou os cantos para mudar o tamanho, role a lista com a roda do mouse, marque as partes do equipamento que quer ver e troque a habilidade
        (o ranking é recalculado com ela). Aperte a mesma tecla para terminar; a posição fica salva.
      </p>
      <p class="muted">Os números ficam onde o mouse estava na tecla. Se você mexer o item ou trocar de aba, apague com esta tecla.</p>
      <p class="muted">As mudanças são salvas sozinhas. <span class="ganho">{{ savedMsg }}</span></p>
      <p class="muted">O título da janela vale a partir da próxima vez que o app abrir.</p>
    </section>
      </div>
      <div v-show="tab === 'diag'" class="pane" data-aba="diag">
    <section>
      <h2>Diagnóstico</h2>
      <button @click="loadDiag">Medir agora</button>
      <button @click="openLogs">Abrir pasta do registro (logs)</button>
      <button @click="exportarEstado">Exportar o estado do app</button> <span class="muted mini">{{ exportMsg }}</span>
      <p class="muted">"Exportar" salva um arquivo com tudo o que está ativo: versão, configurações, a build carregada (código do PoB, habilidade principal, alvo, gemas, itens) e cada campo e marcação de cada aba. Mande o arquivo para a gente conferir como você está usando.</p>
      <p class="muted">Se algo parar de funcionar, mande o arquivo app.log dessa pasta. Ele não guarda o texto dos itens nem o que você digita.</p>
      <table v-if="diag" class="stats">
        <tr><th>Sistema</th><td>{{ diag.platform }}</td></tr>
        <tr><th>Motor pronto em</th><td>{{ diag.engineBootMs !== undefined ? numCasas(diag.engineBootMs / 1000, 1) + ' s' : 'sem dado' }}</td></tr>
        <tr><th>Memória do motor (conjunto de trabalho)</th><td>{{ mb(diag.engineRamMB) }}</td></tr>
        <tr><th>Memória do motor (privada)</th><td>{{ mb(diag.enginePrivateMB) }}</td></tr>
        <tr><th>Memória do app (conjunto de trabalho, soma)</th><td>{{ mb(diag.electronRamMB) }}</td></tr>
        <tr><th>Memória do app (privada, soma)</th><td>{{ mb(diag.electronPrivateMB) }}</td></tr>
        <tr v-for="(v, k) in diag.electronByType ?? {}" :key="k"><th>· processo {{ k }}</th><td>{{ mb(v) }}</td></tr>
        <tr><th>Última avaliação</th><td>{{ diag.lastEvaluationMs !== undefined ? diag.lastEvaluationMs + ' ms' : 'sem dado' }}</td></tr>
        <tr><th>Janela do jogo encontrada</th><td>{{ diag.gameAttached ? 'sim' : 'não' }}</td></tr>
        <tr><th>Jogo em tela cheia exclusiva</th><td>{{ diag.gameFullscreen === undefined ? 'sem dado' : diag.gameFullscreen ? 'sim' : 'não' }}</td></tr>
        <tr><th>Escuta do teclado</th><td>{{ diag.keyboardHook ? 'ligada' : 'desligada' }}</td></tr>
        <tr v-if="diag.hookProblem"><th>Teclas do app</th><td class="erro">{{ diag.hookProblem }}</td></tr>
        <tr v-if="diag.overlayError"><th>Erro ao ligar janela sobre o jogo/teclado</th><td class="erro">{{ diag.overlayError }}</td></tr>
        <tr><th>Teclas recebidas pela escuta (com o jogo em foco)</th><td>{{ diag.keysSeen ? `${diag.keysSeen.total} (${diag.keysSeen.withGameFocus})` : 'sem dado' }}</td></tr>
        <tr><th>Última tecla de copiar</th><td>{{ diag.lastCopyKey ? `${diag.lastCopyKey.key} às ${new Date(diag.lastCopyKey.at).toLocaleTimeString()}: ${diag.lastCopyKey.outcome}` : 'nenhuma desde que o app abriu' }}</td></tr>
        <tr><th>Teclas de copiar ignoradas (jogo sem foco)</th><td>{{ diag.lastCopyKey?.ignoredNoFocus ?? 0 }}</td></tr>
      </table>
    </section>
      </div>
    </div>
    <aside class="frame side">
      <div class="sidehead">Seu personagem</div>
      <template v-if="build">
        <div class="cz nomep">{{ classeTxt(build.summary) }} · nível {{ build.summary.level ?? 'sem dado' }}</div>
        <div class="muted mini">{{ formatSource(build.source) }}</div>
        <div class="kvs">
          <div class="kv"><span class="k">Dano/s</span><span class="v why" title="por que esse número?" @click="ask('CombinedDPS')">{{ formatStat(build.summary.stats, 'CombinedDPS') }}</span></div>
          <div class="kv"><span class="k">Vida</span><span class="v why" title="por que esse número?" @click="ask('Life')">{{ formatStat(build.summary.stats, 'Life') }}</span></div>
          <div v-if="build.summary.mana" class="kv" title="Lançando a skill principal sem parar: mana ÷ (custo por segundo − regeneração), números do PoB. Frasco e mana ao matar não entram."><span class="k">Mana sem parar</span><span class="v">{{ build.summary.mana.sustenta ? 'sustenta' : numCasas(build.summary.mana.segundos ?? 0, 1) + ' s' }}</span></div>
          <div class="kv"><span class="k">Escudo</span><span class="v why" title="por que esse número?" @click="ask('EnergyShield')">{{ formatStat(build.summary.stats, 'EnergyShield') }}</span></div>
          <div class="kv"><span class="k">Mana</span><span class="v why" title="por que esse número?" @click="ask('Mana')">{{ formatStat(build.summary.stats, 'Mana') }}</span><span class="muted mini">livre {{ formatStat(build.summary.stats, 'ManaUnreserved') }}</span></div>
          <div class="kv" title="ManaRegenRecovery do PoB: o PoB não separa regeneração dentro e fora de combate"><span class="k">Regen. mana</span><span class="v why" title="por que esse número?" @click="ask('ManaRegenRecovery')">{{ formatStat(build.summary.stats, 'ManaRegenRecovery') }}/s</span></div>
          <div class="kv"><span class="k">Resist.</span><span class="v"><span class="fogo why" title="por que esse número?" @click="ask('FireResist')">{{ formatStat(build.summary.stats, 'FireResist') }}</span> / <span class="frio why" title="por que esse número?" @click="ask('ColdResist')">{{ formatStat(build.summary.stats, 'ColdResist') }}</span> / <span class="raio why" title="por que esse número?" @click="ask('LightningResist')">{{ formatStat(build.summary.stats, 'LightningResist') }}</span> / <span class="caos why" title="por que esse número?" @click="ask('ChaosResist')">{{ formatStat(build.summary.stats, 'ChaosResist') }}</span></span></div>
          <div class="kv" title="quantos golpes do alvo escolhido você aguenta, todos os tipos juntos (conta do PoB); por tipo na aba Dano e defesa"><span class="k">Golpes</span><span class="v why" title="por que esse número?" @click="ask('TotalNumberOfHits')">{{ formatStat(build.summary.stats, 'TotalNumberOfHits') }}</span><span class="muted mini">do alvo ({{ alvoNome(build.summary.alvo?.tipo).toLowerCase() }})</span></div>
        </div>
        <div class="muted mini"><a href="#" @click.prevent="tab = 'calibracao'">Confira com o painel do jogo</a>. Clique num número para ver a conta.</div>
        <p v-if="avisoPatch" class="aviso-patch">🩹 {{ avisoPatch }} <a href="#" @click.prevent="tab = 'patch'">Ver o que mudou</a></p>
      <div class="lbl">Habilidade principal</div>
      <label class="sel">
        <select :value="mainSel" @change="chooseSkill">
          <template v-for="g in skills?.groups ?? []" :key="g.index">
            <option
              v-for="a in g.actives"
              :key="g.index + '.' + a.index"
              :value="g.index + '.' + a.index"
            >
              {{ gemPt(a.name) ?? '?' }} · {{ gameNum(a.CombinedDPS === undefined ? undefined : Math.round(a.CombinedDPS)) }}{{ a.golpe ? ' por golpe' : '/s' }}
              {{ a.disableReason ? '(desligada: ' + motivoPt(a.disableReason) + ')' : '' }}
            </option>
          </template>
        </select>
      </label>
      <div v-if="mainAtiva" class="muted mini painel">
        <template v-if="mainAtiva.painel">Como no painel de habilidade do jogo: <b>{{ mainAtiva.painel.dps !== undefined ? gameNum(Math.round(mainAtiva.painel.dps)) + ' por segundo' : 'sem dano por segundo' }}</b>, {{ gameNum(Math.round(mainAtiva.painel.golpe * 10) / 10) }} por golpe.
          O jogo não conta o inimigo nem o dano contínuo (sangramento, veneno, queimadura); o app conta os dois{{ mainAtiva.TotalDotDPS ? ` (${gameNum(Math.round(mainAtiva.TotalDotDPS))}/s contínuo)` : '' }}.</template>
        <template v-else>Só dano contínuo: o painel do jogo não mostra golpe para ela.</template>
        <template v-for="e in estagiosLista" :key="e.nome"><br />{{ gemPt(e.nome) ?? e.nome }}: contada com {{ e.estagios }} estágios (canalização cheia), como o painel do jogo.</template>
        <template v-if="build.summary.manaCheia"><br />Contada com a mana cheia, como o painel do jogo (conta o que pede mana acima de 90%, como o Zênite).</template>
      </div>
      <!-- U4: escolhas de especialista recolhidas para quem chega; abertas com "Avançado" ligado -->
      <details class="ajustes" :open="mostrarAvancado || undefined">
        <summary class="lbl">Ajustes das contas</summary>
      <label class="mini comojogo" title="Desligado: o mínimo do PoB (1 estágio, sem tempo de canalização, mana cheia só se marcada no PoB). Ligado: habilidades com estágios no máximo e mana cheia, como o painel do jogo, para comparar os números com o jogo. Caixa de mana cheia marcada ou desmarcada no PoB é respeitada. Vale para o app inteiro.">
        <input type="checkbox" :checked="settings?.comoNoJogo === true" @change="setComoNoJogo(($event.target as HTMLInputElement).checked)" />
        Como no painel do jogo (estágios no máximo, mana cheia)
      </label>
      <label class="mini comojogo" title="Ligado: o dano da habilidade soma as partes que acertam o mesmo alvo (projétil e explosão, vinhas...), pela tabela revisada de cada habilidade. Desligado: só a primeira parte, o número que o PoB mostra. Vale para o app inteiro.">
        <input type="checkbox" :checked="settings?.danoNoAlvo !== false" @change="setDanoNoAlvo(($event.target as HTMLInputElement).checked)" />
        Dano no alvo (somar as partes da habilidade)
      </label>
      <label class="mini comojogo" title="Ligado: a conta liga as caixas de estado que uma build pode sustentar (crítico há pouco, disparou skill há pouco, Arcane Surge, preso, chocado, armadura quebrada, matou há pouco fora de chefe...), pela própria caixa do PoB. É o teto: o app não sabe quanto tempo o estado fica ativo no jogo, então não inventa tempo. Caixa que você marcou ou desmarcou no PoB é respeitada. Desligado: o PoB como está (o piso). Vale para o app inteiro.">
        <input type="checkbox" :checked="settings?.potencial !== false" @change="setPotencial(($event.target as HTMLInputElement).checked)" />
        Potencial (ligar os estados que a build pode sustentar; o piso aparece ao lado)
      </label>
      <label class="mini comojogo" title="Ligado: o dano soma, com a skill principal, cada skill que não divide o seu tempo com ela: disparada (Cast on Crit, Cast on Elemental Ailment...), de lacaio, de totem e persistente. Cada uma calculada pelo PoB como principal. Skill de uso à mão aparece com o dano dela, fora da soma, porque o app não sabe quanto do seu tempo vai nela. Se você marcou 'incluir no DPS total' no PoB, valem as suas marcas. Vale para o app inteiro.">
        <input type="checkbox" :checked="settings?.buildInteira !== false" @change="setBuildInteira(($event.target as HTMLInputElement).checked)" />
        Build inteira (somar as skills disparadas, de lacaio e persistentes)
      </label>
      <label class="mini comojogo" title="Ligado: a conta supõe o inimigo andando (no PoB, o sangramento dá +100% com o alvo andando). Fora do padrão porque chefe parado é o caso comum. Caixa que você marcou no PoB é respeitada.">
        <input type="checkbox" :checked="settings?.inimigoAndando === true" @change="setInimigoAndando(($event.target as HTMLInputElement).checked)" />
        Inimigo andando (sangramento dobra)
      </label>
      <div v-if="build?.summary?.rajada" class="mini" title="Skill de segurar e soltar: cada projétil solto em sequência dá mais dano que o anterior (dado da gema; o PoB não aplica). Quantos você solta por rajada é escolha sua; 0 = o máximo da gema.">
        Lançamentos por rajada: <input type="number" min="0" :max="build.summary.rajada.maximo" :value="settings?.rajada || 0" style="width: 4em" @change="setRajada(Number(($event.target as HTMLInputElement).value))" />
        (máximo {{ build.summary.rajada.maximo }}; +{{ build.summary.rajada.bonusPorAnterior }}% por projétil anterior; média ×{{ numCasas(build.summary.rajada.fator, 3) }})
      </div>
      <div v-if="build?.summary?.mediaPorSegundo && !build.summary.mediaPorSegundo.comoMedia && build.summary.mediaPorSegundo.usosPorSeg" class="mini" title="O jogo marca esta skill para mostrar o golpe médio. Como ela é usada de novo e de novo, sem recarga, o app conta dano por segundo, como as outras.">
        {{ build.summary.mediaPorSegundo.nome }}: golpe médio {{ gameNum(Math.round(build.summary.mediaPorSegundo.golpe || 0)) }} × {{ numCasas(build.summary.mediaPorSegundo.usosPorSeg, 2) }} usos/s, contado como dano por segundo
      </div>
      <div v-else-if="build?.summary?.mediaPorSegundo?.comoMedia" class="mini muted">Esta skill tem {{ build.summary.mediaPorSegundo.motivo }}: o dano mostrado é o de um golpe, não por segundo.</div>
      <div v-if="build?.summary?.lacaio" class="mini">Dano dos lacaios: <b>{{ gameNum(Math.round(build.summary.lacaio.total)) }}/s</b> = {{ gameNum(Math.round(build.summary.lacaio.porLacaio)) }} por lacaio × {{ build.summary.lacaio.lacaios }} ativos (o teto: todos no alvo)</div>
      <div v-if="build?.summary?.buildInteira" class="mini">Dano da build inteira: <b>{{ gameNum(Math.round(build.summary.buildInteira.total)) }}/s</b>
        = <span v-for="(p, i) in build.summary.buildInteira.partes" :key="i"><template v-if="i > 0"> · </template><span :class="{ muted: !p.principal && !p.soma }" :title="p.motivo || ''">{{ p.nome }} {{ gameNum(Math.round(p.dps)) }}{{ !p.principal && !p.soma ? ' (fora da soma)' : '' }}</span></span>
      </div>
      <div class="mini">
        <button class="mini" @click="verInteracoes">Ver interações da build</button>
        <span v-if="potErro" class="muted"> {{ potErro }}</span>
      </div>
      <div v-if="potInfo" class="mini interacoes">
        <div>Tudo ligado: <b>{{ potInfo.dpsTudoLigado !== undefined ? gameNum(Math.round(potInfo.dpsTudoLigado)) + '/s' : 'sem dado' }}</b> · piso (sem esses estados): <b>{{ potInfo.dpsPiso !== undefined ? gameNum(Math.round(potInfo.dpsPiso)) + '/s' : 'sem dado' }}</b>{{ potInfo.contraChefe ? ' · contra chefe: "matou há pouco" fica fora' : '' }}</div>
        <div v-if="build?.summary?.empalamento">Empalamento (regra do glossário do jogo, já no total):
          <b>{{ build.summary.empalamento.dps > 0 ? gameNum(Math.round(build.summary.empalamento.dps)) + '/s' : '0' }}</b>
          <span v-if="build.summary.empalamento.dps > 0"> · {{ numCasas(build.summary.empalamento.extracoesPorSeg ?? 0, 2) }} extrações/s
            ({{ (build.summary.empalamento.produtores || []).map((p: any) => p.nome + ': ' + p.motivo).join('; ') }} → {{ (build.summary.empalamento.extratores || []).map((x: any) => x.nome).join(', ') }})</span>
          <span v-else> · {{ build.summary.empalamento.motivo }}</span>
        </div>
        <div v-for="x in potEstados" :key="x.var" class="interacao">
          <b>{{ x.rotulo }}</b>{{ x.caixaDaPessoa !== undefined ? (x.caixaDaPessoa ? ' (marcada por você)' : ' (desmarcada por você)') : '' }}:
          <template v-if="lista(x.consumidores).length">depende disso: {{ lista(x.consumidores).map((c) => c.nome).join(', ') }}.</template>
          <template v-else>nada na build depende disso.</template>
          <template v-if="lista(x.fontes).length"> Fonte na build: {{ [...new Set(lista(x.fontes).map((f) => f.nome))].join(', ') }}.</template>
          <template v-else> <span class="aviso">Sem fonte na build</span>: o número com Potencial conta, mas falta uma peça que produza isso.</template>
        </div>
        <div v-for="x in potEstados.filter((y) => DEFESA_ESTADO[y.var] && lista(y.fontes).length)" :key="'def' + x.var" class="interacao muted">
          Também protege ({{ x.rotulo }}): {{ DEFESA_ESTADO[x.var] }} O PoB não conta isso na defesa, então a nota não muda.
        </div>
      </div>
      <div v-if="danoPartesLista.length" class="mini muted">
        <div v-for="(p, i) in danoPartesLista" :key="'dpl' + i">{{ p.conta ? '✓' : '·' }} {{ p.rotulo }}: {{ p.valor === undefined ? 'sem dado' : gameNum(Math.round(p.valor)) + '/s' }} — {{ p.nota }}</div>
        <div v-if="danoPartesLista.filter((p) => p.conta).length > 1">O painel do jogo mostra só a parte 1 (conferido no Emaranhar: 138 = só as fissuras). As outras partes com ✓ o app soma a mais, por isso o número de cima passa o do jogo.</div>
      </div>
      <div class="lbl" title="cada habilidade marcada ganha a sua linha de dano por segundo em cada item; o ranking usa a principal">Acompanhar nas análises</div>
      <div class="track">
          <label v-for="n in trackNames" :key="n" class="trackchip">
            <input type="checkbox" :checked="settings?.trackedSkills.includes(n)" @change="trackSkill(n, ($event.target as HTMLInputElement).checked)" />
            {{ gemPt(n) }}
          </label>
      </div>
        <div v-if="condCounts && (condCounts[0] || condCounts[1] || condCounts[2])" class="condside">
          <a href="#" @click.prevent="tab = 'condicoes'">🔗 Condições:
            <span v-if="condCounts[0]" class="perda">{{ condCounts[0] }} sem render</span><span v-if="condCounts[0] && condCounts[1]"> · </span>
            <span v-if="condCounts[1]" class="ouro">{{ condCounts[1] }} para ligar</span>
            <div v-if="condCounts[2]" class="perda">⚠ {{ condCounts[2] }} caixa(s) do PoB ligada(s) sem fonte</div></a>
        </div>
        <div class="lbl">Alvo das contas</div>
          <select :value="settings?.enemyType ?? 'codigo'" :disabled="alvoBusy" @change="onAlvo((($event.target as HTMLSelectElement).value === 'codigo' ? null : ($event.target as HTMLSelectElement).value) as EnemyType | null)">
            <option value="codigo">o do código do PoB ({{ alvoNome(build.summary.alvo?.tipo) }})</option>
            <option v-for="t in ENEMY_TYPES" :key="t" :value="t">{{ ALVO_LABEL[t].pt }}</option>
          </select>
          <div class="muted mini">vale para todos os números do app; detalhes na aba <a href="#" @click.prevent="tab = 'danodefesa'">Dano e defesa</a></div>
        <div class="lbl">Penalidade de resistência</div>
          <select :value="settings?.resistPenalty ?? 'codigo'" @change="onPenalty(($event.target as HTMLSelectElement).value)">
            <option value="codigo">a do código do PoB ({{ build.summary.resistPenalty ?? -60 }}%)</option>
            <option v-for="p in RESIST_PENALTIES" :key="p.value" :value="p.value">{{ p.label }}</option>
          </select>
          <div class="muted mini">o jogo aplica a do ato em que você está; o app não tem como saber qual é</div>
      </details>
        <button class="full" :disabled="busy || !settings?.pobBuildFile || status.state !== 'pronto'" @click="refreshFile">⟳ Atualizar personagem</button>
      </template>
      <p v-else class="muted">Nenhum personagem ainda. <a href="#" @click.prevent="tab = 'personagem'">Carregar o meu</a> ou <a href="#" @click.prevent="tab = 'guiado'">criar uma build</a>.</p>
      <div class="muted mini rodape">
        {{ status.appVersion ? 'versão ' + status.appVersion : '' }}<span v-if="status.appCommit"> ({{ status.appCommit }})</span> · motor {{ status.state }}<span v-if="status.pobVersion"> · PoB {{ status.pobVersion }}</span>
        <span v-if="status.message"> · {{ status.message }}</span><span v-if="status.update"> · {{ status.update }}</span>
        <div class="nao-afiliado" title="This product isn't affiliated with or endorsed by Grinding Gear Games in any way.">Este app não é afiliado nem endossado pela Grinding Gear Games de nenhuma forma.</div>
      </div>
    </aside>
    </div>
  </main>
  <ExplainDialog :req="explainReq" @close="explainReq = undefined" />
</template>

<style>
.como > summary { cursor: pointer; color: var(--frio); font-size: 12.5px; margin: 4px 0; }
.selo-montada { margin: 0 0 8px; padding: 5px 12px; border: 1px solid var(--ouro); border-radius: 4px; background: rgba(201, 164, 92, 0.12); font-size: 13px; }
.selo-montada button { margin-left: 10px; }
.ajustes > summary { cursor: pointer; }
.ajustes { margin: 6px 0 8px; }
body { margin: 0; background: var(--pedra-0); color: var(--pergaminho); font: 14px var(--fonte-corpo); font-variant-numeric: tabular-nums; }
main { padding: 12px 18px 24px; }
h1, h2, h3, .cz, .sidehead { font-family: var(--fonte-titulo); color: var(--ouro-claro); letter-spacing: 0.04em; }
h1 { font-size: 20px; margin: 0; }
h2 { font-size: 16px; margin: 4px 0 8px; padding-bottom: 4px; border-bottom: 1px solid var(--bronze); text-transform: uppercase; letter-spacing: 0.06em; }
h3 { font-size: 14px; margin: 14px 0 6px; }
.top { display: flex; align-items: center; gap: 10px; margin-bottom: 10px; flex-wrap: wrap; }
.top .gem { width: 26px; height: 26px; }
.tabs { display: flex; gap: 4px; margin-left: 14px; flex-wrap: wrap; }
.tabs.sub { flex-basis: 100%; margin-left: 40px; align-items: center; padding-top: 2px; }
.tabs .sistema { display: inline-flex; gap: 4px; margin-left: 12px; }
.chip.avancado { border-style: dashed; }
.aviso-guia { border-left: 3px solid var(--ouro); padding: 4px 10px; }
.caixa-link { border: 1px solid var(--ouro); border-radius: var(--raio-borda); padding: 8px 12px; margin: 6px 0; background: rgba(201, 164, 92, 0.08); }
.chip { display: inline-flex; align-items: center; gap: 5px; font: 500 13px var(--fonte-corpo); color: var(--cinza); cursor: pointer; background: var(--pedra-2); border: 1px solid var(--bronze); border-radius: var(--raio-borda); padding: 5px 12px; }
.chip:hover { color: var(--pergaminho); border-color: var(--ouro); }
.chip.on { color: var(--ouro-claro); border-color: var(--ouro); background: rgba(201, 164, 92, 0.16); }
.corpo { display: flex; gap: 12px; align-items: flex-start; }
.frame { background: linear-gradient(180deg, rgba(32, 27, 23, 0.97) 0, var(--pedra-1) 64px); border: 1px solid var(--bronze); border-top: 2px solid var(--ouro); border-radius: var(--raio-borda); }
.conteudo { flex: 1; min-width: 0; padding: 10px 16px 16px; }
.side { width: 270px; flex: none; padding: 10px 12px; position: sticky; top: 12px; }
.ncond { font-size: 12px; color: var(--cinza); }
.ncond.inativo { color: var(--perda); }
.ncond.pode-ligar { color: var(--ouro-claro); }
.ncond.ativo { color: var(--ganho); }
tr.parado td { opacity: 0.6; }
.why { cursor: pointer; border-bottom: 1px dotted var(--cinza); }
.why:hover { color: var(--ouro-claro); }
.condside { margin: 8px 0; font-size: 13px; }
.condside a { color: var(--pergaminho); text-decoration: none; }
.condside .perda { color: var(--perda); }
.condside .ouro { color: var(--ouro-claro); }
.side .sidehead { font-size: 13px; text-transform: uppercase; letter-spacing: 0.06em; padding-bottom: 4px; margin-bottom: 8px; border-bottom: 1px solid var(--bronze); }
.side .nomep { font-size: 15px; }
.side select { width: 100%; }
.side .painel { margin-top: 4px; line-height: 1.35; }
.side .rodape { margin-top: 12px; }
.kvs { display: flex; flex-direction: column; gap: 4px; margin: 8px 0 4px; }
.kv { display: flex; gap: 8px; align-items: baseline; }
.kv .k, .lbl { font-size: 10.5px; font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase; color: var(--cinza); }
.lbl { margin: 12px 0 4px; }
.kv .v { font-weight: 600; }
.fogo { color: var(--fogo); } .frio { color: var(--frio); } .raio { color: var(--raio); } .caos { color: var(--caos); }
.mini { font-size: 11.5px; }
.track { display: flex; flex-wrap: wrap; gap: 4px; max-height: 150px; overflow-y: auto; scrollbar-width: thin; scrollbar-color: var(--ouro) transparent; }
.trackchip { display: inline-flex !important; align-items: center; gap: 4px; margin: 0 !important; font-size: 12px; background: var(--pedra-2); border: 1px solid var(--bronze); border-radius: var(--raio-borda); padding: 2px 8px; }
section { margin-top: 1rem; }
a { color: var(--ouro); }
button { font: 600 13px var(--fonte-corpo); padding: 5px 12px; border-radius: var(--raio-borda); border: 1px solid var(--bronze); background: var(--pedra-2); color: var(--pergaminho); cursor: pointer; }
button:hover:not(:disabled) { border-color: var(--ouro); }
button:disabled { opacity: 0.5; cursor: default; }
button.pri { background: var(--ouro); color: var(--pedra-0); border-color: var(--ouro-claro); }
button.full { width: 100%; margin-top: 12px; }
button.x { padding: 0 6px; margin-left: 8px; }
.erro.barra { background: rgba(179, 38, 30, 0.2); border: 1px solid var(--sangue); border-radius: var(--raio-borda); padding: 6px 10px; }
textarea, input[type='text'], input[type='number'], select { background: var(--pedra-2); color: inherit; border: 1px solid var(--bronze); border-radius: var(--raio-borda); padding: 3px 6px; font: inherit; }
textarea { width: 100%; box-sizing: border-box; }
label { display: block; margin: 0.3rem 0; }
.nodes td, .nodes th { text-align: left; padding: 3px 12px 3px 0; vertical-align: top; }
.nodes th, .stats th { color: var(--cinza); font-weight: 600; font-size: 12px; }
.nodes tr + tr td { border-top: 1px solid rgba(74, 59, 42, 0.5); }
.passos { margin: 0.3rem 0 0.6rem; padding-left: 1.4rem; line-height: 1.6; }
.nodes strong.ef { color: var(--pergaminho); font-weight: 500; }
strong, b { color: var(--ouro-claro); }
.muted { color: var(--cinza); }
.erro { color: var(--perda); }
.stats th { text-align: left; padding-right: 1rem; }
.comojogo { display: block; margin: 4px 0 8px; }
.aviso-patch { border-left: 3px solid var(--ouro); padding: 4px 8px; margin: 8px 0; font-size: 13px; }
.interacoes { margin: 4px 0 8px; }
.interacao { margin: 2px 0; }
.interacoes .aviso { color: var(--warn, #c9a227); }
</style>
