<script setup lang="ts">
import { gemPt } from '@shared/gemNames'
import { onMounted, ref, watch } from 'vue'
import HotkeyInput from './HotkeyInput.vue'
import { hotKeyLabel } from '@shared/hotkeys'
import { RESIST_PENALTIES, type NodeGainRow, type AppSettings, type Diagnostics, type EngineStatus, type EvaluationRecord, type ImportResult, type Result } from '@shared/ipc'
import type { SkillList } from '@shared/engine'
import { formatSource, formatStat } from './format'
import EvaluationCard from './EvaluationCard.vue'
import SupportRanking from './SupportRanking.vue'
import GemRanking from './GemRanking.vue'
import RankOrder from './RankOrder.vue'

const status = ref<EngineStatus>({ state: 'parado' })
const code = ref('')
const busy = ref(false)
const error = ref('')
const build = ref<ImportResult>()
const skills = ref<SkillList>()
const evaluations = ref<EvaluationRecord[]>([])
const settings = ref<AppSettings>()
const savedMsg = ref('')
const itemText = ref('')
const diag = ref<Diagnostics>()
function openLogs(): void { void window.app.openLogs() }
async function loadDiag(): Promise<void> { diag.value = await window.app.getDiagnostics() }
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

async function importCode(): Promise<void> {
  busy.value = true
  error.value = ''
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
  if (r.ok) { const s = await window.app.getSkills(); skills.value = s.ok ? s.value : undefined }
  else if (!r.ok) error.value = r.error
}

const nodeDist = ref(1)
const nodeBusy = ref(false)
const nodeRows = ref<NodeGainRow[]>()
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
  settings.value = await window.app.setSettings(JSON.parse(JSON.stringify(settings.value)))
  savedMsg.value = 'salvo'
  setTimeout(() => (savedMsg.value = ''), 1500)
}

onMounted(async () => {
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
    evaluations.value = [r, ...evaluations.value].slice(0, 30)
  })
})
</script>

<template>
  <main>
    <header>
      <h1>PoE2 App</h1>
      <span v-if="status.appVersion" class="muted">versão {{ status.appVersion }}<span v-if="status.appCommit"> ({{ status.appCommit }})</span> ·</span>
      <span class="muted">
        Motor: {{ status.state }}<span v-if="status.pobVersion"> · Path of Building {{ status.pobVersion }}</span>
        <span v-if="status.message"> · {{ status.message }}</span>
        <span v-if="status.update"> · {{ status.update }}</span>
      </span>
    </header>

    <section>
      <h2>{{ build ? 'Reimportar build' : 'Importar build' }}</h2>
      <p>
        Aqui entram os dados do <strong>seu personagem</strong>: árvore, itens e habilidades. Quem busca esses dados no jogo é o
        Path of Building (PoE2), um programa gratuito. O app lê o que ele montou de um destes jeitos:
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
      <textarea v-model="code" rows="3" placeholder="eNrtfWl..."></textarea>
      <button :disabled="busy || !code.trim() || status.state !== 'pronto'" @click="importCode">{{ busy ? 'Calculando…' : 'Importar' }}</button>
      <p v-if="error" class="erro">{{ error }}</p>
    </section>

    <section v-if="build">
      <h2>{{ build.summary.className }} {{ build.summary.ascendancy }} · nível {{ build.summary.level ?? 'sem dado' }}</h2>
      <p class="muted">Origem: {{ formatSource(build.source) }} · Path of Building {{ status.pobVersion ?? 'sem dado' }}</p>
      <label>
        Habilidade principal (o dano por segundo do selo é desta habilidade):
        <select @change="chooseSkill">
          <template v-for="g in skills?.groups ?? []" :key="g.index">
            <option
              v-for="a in g.actives"
              :key="g.index + '.' + a.index"
              :value="g.index + '.' + a.index"
              :selected="build.summary.mainSkill?.name === a.name && skills?.mainGroup === g.index"
            >
              {{ gemPt(a.name) ?? '?' }} — dano por segundo {{ a.CombinedDPS !== undefined ? Math.round(a.CombinedDPS).toLocaleString('pt-BR') : 'sem dado' }}
              {{ a.disableReason ? '(desligada: ' + a.disableReason + ')' : '' }}
            </option>
          </template>
        </select>
      </label>
      <div class="track">
        <span>Acompanhar nas análises (cada habilidade marcada ganha a sua linha de dano por segundo em cada item; o ranking usa a principal):</span>
        <template v-for="g in skills?.groups ?? []" :key="'t' + g.index">
          <label v-for="a in g.actives.filter((x) => x.name)" :key="'t' + g.index + '.' + a.index" class="trackchip">
            <input type="checkbox" :checked="settings?.trackedSkills.includes(a.name!)" @change="trackSkill(a.name!, ($event.target as HTMLInputElement).checked)" />
            {{ gemPt(a.name) }}
          </label>
        </template>
      </div>
      <p v-if="build.summary.mainSkill?.disableReason" class="erro">A habilidade principal está desligada no PoB: {{ build.summary.mainSkill.disableReason }}</p>
      <p v-if="build.summary.equippedItems === 0 && build.summary.skillGroups === 0" class="erro">
        Este código veio vazio (sem itens e sem habilidades): parece que foi gerado antes de trazer o personagem para o PoB.
        No PoB, escolha o personagem, clique em "Passive Tree and Jewels" e em "Items and Skills", depois em "Generate"
        e "Copy", e cole o código novo (passos 3 a 6 acima).
      </p>
      <table class="stats">
        <tr><th>Dano por segundo</th><td>{{ formatStat(build.summary.stats, 'CombinedDPS') }}</td></tr>
        <tr><th>Vida</th><td>{{ formatStat(build.summary.stats, 'Life') }}</td></tr>
        <tr><th>Escudo de energia</th><td>{{ formatStat(build.summary.stats, 'EnergyShield') }}</td></tr>
        <tr><th>Fogo / Frio / Raio / Caos</th><td>
          {{ formatStat(build.summary.stats, 'FireResist') }}% / {{ formatStat(build.summary.stats, 'ColdResist') }}% /
          {{ formatStat(build.summary.stats, 'LightningResist') }}% / {{ formatStat(build.summary.stats, 'ChaosResist') }}%
        </td></tr>
        <tr><th>Penalidade de resistência</th><td>
          <select :value="settings?.resistPenalty ?? 'codigo'" @change="onPenalty(($event.target as HTMLSelectElement).value)">
            <option value="codigo">a do código do PoB ({{ build.summary.resistPenalty ?? -60 }}%)</option>
            <option v-for="p in RESIST_PENALTIES" :key="p.value" :value="p.value">{{ p.label }}</option>
          </select>
          <span class="muted"> o jogo aplica a do ato em que você está; o app não tem como saber qual é</span>
        </td></tr>
      </table>
      <p class="muted">Confira estes números com o painel de personagem do jogo.</p>
    </section>

    <SupportRanking v-if="build" />
    <GemRanking v-if="build" />

    <section v-if="build">
      <h2>Ganho por nó da árvore</h2>
      <p class="muted">
        O PoB calcula quanto cada nó que você ainda não pegou muda o dano por segundo da habilidade principal, a vida e o escudo de energia, contando os
        pontos do caminho até ele. Nó de atributo aparece uma vez para cada escolha (Força, Destreza, Inteligência).
        No caminho de 2 ou 3 pontos, um nó de atributo no meio do caminho conta como ponto gasto, sem o bônus dele.
        Os efeitos e os nomes dos nós notáveis vêm em português pela lista oficial do trade do jogo; efeito sem par fica
        em inglês, marcado "(en)". Os nós pequenos não têm nome em português em nenhuma fonte que o app usa, então
        aparecem pelo efeito.
      </p>
      <label>Até
        <select v-model.number="nodeDist"><option :value="1">1 ponto (vizinhos)</option><option :value="2">2 pontos</option><option :value="3">3 pontos</option></select>
        de distância <button :disabled="nodeBusy" @click="loadNodeGains">{{ nodeBusy ? 'Calculando…' : 'Calcular' }}</button>
      </label>
      <table v-if="nodeRows" class="nodes">
        <tr><th>#</th><th>Nó</th><th>Pontos</th><th>Dano por segundo</th><th>Dano por ponto</th><th>Vida</th><th>Escudo de energia</th></tr>
        <tr v-for="(r, i) in nodeRows.slice(0, 30)" :key="i">
          <td>{{ i + 1 }}º</td>
          <td v-if="r.namePt"><strong>{{ r.namePt }}</strong><span v-if="r.count > 1" class="muted"> ×{{ r.count }}</span><div class="muted">{{ r.stats.join(' · ') }}</div></td>
          <td v-else><strong>{{ r.stats.join(' · ') || 'nó sem efeito listado' }}</strong><span v-if="r.count > 1" class="muted"> ×{{ r.count }}</span></td>
          <td>{{ r.dist }}</td>
          <td>{{ r.dps === undefined ? 'sem dado' : signed(r.dps) + (r.dpsPct !== undefined ? ' (' + signed(r.dpsPct, 1) + '%)' : '') }}</td>
          <td>{{ r.dpsPerPoint === undefined ? 'sem dado' : signed(r.dpsPerPoint) }}</td>
          <td>{{ r.life === undefined ? 'sem dado' : signed(r.life) }}</td>
          <td>{{ r.es === undefined ? 'sem dado' : signed(r.es) }}</td>
        </tr>
      </table>
      <p v-if="nodeRows && nodeRows.length > 30" class="muted">Mostrando os 30 primeiros de {{ nodeRows.length }}.</p>
    </section>

    <section>
      <h2>Itens avaliados</h2>
      <p class="muted">Com o jogo aberto, passe o mouse num item e aperte Ctrl+C (ou Ctrl+Alt+C). Ou cole aqui o texto de um item:</p>
      <textarea v-model="itemText" rows="3" placeholder="Classe do Item: ..."></textarea>
      <button :disabled="!itemText.trim() || !build" @click="evaluatePasted">Avaliar texto</button>
      <EvaluationCard v-for="r in evaluations" :key="r.at" :record="r" />
    </section>

    <section v-if="settings">
      <h2>Configurações</h2>
      <p class="muted">O app só escuta estas teclas; quem copia o item é o próprio jogo.</p>
      <label><input v-model="settings.copyKeys.ctrlC" type="checkbox" /> Avaliar com Ctrl+C</label>
      <label><input v-model="settings.copyKeys.ctrlAltC" type="checkbox" /> Avaliar com Ctrl+Alt+C (modo avançado)</label>
      <label>Tempo do selo na tela (segundos): <input v-model.number="settings.sealSeconds" type="number" min="1" max="10" /></label>
      <label>Título da janela do jogo: <input v-model="settings.gameWindowTitle" type="text" /></label>
      <p class="muted">Para trocar um atalho, clique nele e aperte a tecla (pode ser com Ctrl, Alt ou Shift).</p>
      <label>Mostrar/esconder a janela de análise no jogo:
        <HotkeyInput v-model="settings.panelKey" :others="[settings.clearKey, settings.editKey, settings.refreshKey]" /></label>
      <label>Apagar os números de posição em cima dos itens:
        <HotkeyInput v-model="settings.clearKey" :others="[settings.panelKey, settings.editKey, settings.refreshKey]" /></label>
      <label><input v-model="settings.clearAlsoList" type="checkbox" /> Essa tecla também apaga a lista da janela de análise</label>
      <div class="opcao">Números de posição em cima dos itens:
        <label><input v-model="settings.markersStay" type="radio" :value="true" /> ficam até eu apertar a tecla de apagar</label>
        <label><input v-model="settings.markersStay" type="radio" :value="false" /> somem sozinhos depois de
          <input v-model.number="settings.markerSeconds" type="number" min="2" max="300" :disabled="settings.markersStay" style="width: 4.5em" /> segundos</label>
      </div>
      <p class="muted">Cada item da janela de análise tem um ✕ para tirar só ele da lista.</p>
      <RankOrder v-model="settings.rankOrder" />
      <label>Atualizar personagem (relê o arquivo da build salvo pelo PoB):
        <HotkeyInput v-model="settings.refreshKey" :others="[settings.panelKey, settings.clearKey, settings.editKey]" /></label>
      <label>Modo interativo da janela de análise (mover, redimensionar, rolar, escolher partes do equipamento e habilidade):
        <HotkeyInput v-model="settings.editKey" :others="[settings.panelKey, settings.clearKey, settings.refreshKey]" />
        <button @click="adjustInGame">ajustar agora</button></label>
      <p><button @click="clearOverlay">Limpar a janela de análise</button> <span class="muted">{{ clearedMsg }}</span></p>
      <p class="muted">
        No modo interativo, a janela aparece no jogo com bordas amarelas: arraste pelo título para mover, puxe as bordas
        ou os cantos para mudar o tamanho, role a lista com a roda do mouse, marque as partes do equipamento que quer ver e troque a habilidade
        (o ranking é recalculado com ela). Aperte a mesma tecla para terminar; a posição fica salva.
      </p>
      <p class="muted">Os números ficam onde o mouse estava na tecla. Se você mexer o item ou trocar de aba, apague com esta tecla.</p>
      <button @click="saveSettings">Salvar</button> <span class="muted">{{ savedMsg }}</span>
      <p class="muted">O título da janela vale a partir da próxima vez que o app abrir.</p>
    </section>

    <section>
      <h2>Diagnóstico</h2>
      <button @click="loadDiag">Medir agora</button>
      <button @click="openLogs">Abrir pasta do registro (logs)</button>
      <p class="muted">Se algo parar de funcionar, mande o arquivo app.log dessa pasta. Ele não guarda o texto dos itens nem o que você digita.</p>
      <table v-if="diag" class="stats">
        <tr><th>Sistema</th><td>{{ diag.platform }}</td></tr>
        <tr><th>Motor pronto em</th><td>{{ diag.engineBootMs !== undefined ? (diag.engineBootMs / 1000).toFixed(1) + ' s' : 'sem dado' }}</td></tr>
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
  </main>
</template>

<style>
body { font-family: system-ui, sans-serif; background: #15151a; color: #e6e6e6; margin: 1.5rem; }
header { display: flex; gap: 1rem; align-items: baseline; }
section { margin-top: 1.5rem; }
textarea, input[type='text'], input[type='number'], select { background: #22222a; color: inherit; border: 1px solid #444; }
textarea { width: 100%; }
label { display: block; margin: 0.3rem 0; }
.nodes td, .nodes th { text-align: left; padding: 2px 10px 2px 0; vertical-align: top; }
.rect { border: 1px solid #444; margin: 0.6rem 0; }
.rect input[type='range'] { width: 220px; vertical-align: middle; }
.passos { margin: 0.3rem 0 0.6rem; padding-left: 1.4rem; line-height: 1.6; }
.muted { color: #9a9aa5; }
.erro { color: #ff7b7b; }
.stats th { text-align: left; padding-right: 1rem; font-weight: 400; color: #9a9aa5; }
</style>
