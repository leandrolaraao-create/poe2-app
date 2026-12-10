<script setup lang="ts">
// Fase 9: ranking de atributos pelo tier do mod. Tudo calculado pelo PoB num motor separado.
import { computed, ref } from 'vue'
import { faixas, juntarSlots, semEfeito, sortRows, type ModRankProgress, type ModRankResult, type ModRow } from '@shared/modRank'
import { notaDe, pctTxt, type Pesos } from '@shared/nota'
import { SLOT_PT } from '@shared/sealFormat'
import { slotIcon } from './icons'
import type { SkillRef } from '@shared/ascRank'
import { gemPt } from '@shared/gemNames'

const props = defineProps<{ objetivo: string; pesos: Pesos; alvo: string; level?: number; skills?: SkillRef[] }>()

/** 0 = pelo nível do personagem */
const level = ref(0)
const busy = ref(false)
const cancelling = ref(false)
const error = ref('')
const result = ref<ModRankResult>()
const prog = ref<ModRankProgress>()
/** 'todos' = melhores de todos os slots */
const view = ref('todos')
const showNone = ref(false)
/** fase 10: skills X e Y da última conta; by = de qual delas vem o dano da nota */
const usadas = ref<SkillRef[]>([])
const by = ref(0)
const skillPt = (s?: SkillRef) => (s ? gemPt(s.name) ?? s.name : '')
window.app.onModsProgress((p) => { prog.value = p })

const pct = computed(() => (prog.value && prog.value.total ? Math.min(100, (prog.value.done / prog.value.total) * 100) : 0))
const eta = (s?: number) => (s === undefined ? 'calculando o tempo…' : s < 60 ? `faltam ~${s} s` : `faltam ~${Math.round(s / 60)} min`)
const slotPt = (s: string) => SLOT_PT[s] ?? s
const pp = (v?: number) => (v === undefined ? 'sem dado' : pctTxt(v))
const cls = (v?: number) => (v === undefined ? 'muted' : v > 0.05 ? 'ganho' : v < -0.05 ? 'perda' : 'muted')
const TOP = 25

/** a nota segue o objetivo de agora (aba Critérios), sem calcular de novo: dano e golpes já vieram do PoB */
const danoDe = (r: ModRow) => (r.dpsSkills?.length ? r.dpsSkills[by.value] : r.dps)
const renota = (r: ModRow): ModRow => { const d = danoDe(r); return { ...r, dps: d, nota: notaDe({ key: 'CombinedDPS', pct: d }, { key: 'TotalNumberOfHits', pct: r.golpes }, props.pesos) } }
const bySlot = computed(() => new Map((result.value?.slots ?? []).map((s) => [s.slot, sortRows(s.rows.map(renota))])))
const allRows = computed(() => [...bySlot.value.values()].flat())
const rows = computed<(ModRow & { onde?: string[] })[]>(() => {
  if (view.value !== 'todos') return (bySlot.value.get(view.value) ?? []).filter((x) => !semEfeito(x))
  return juntarSlots(sortRows(allRows.value.filter((x) => !semEfeito(x)))).slice(0, TOP)
})
const none = computed<ModRow[]>(() => (view.value === 'todos' ? [] : (bySlot.value.get(view.value) ?? []).filter(semEfeito)))
const slotInfo = computed(() => result.value?.slots.find((s) => s.slot === view.value))
/** maior nota da lista, para a largura das barras */
const maxNota = computed(() => Math.max(0.0001, ...rows.value.map((r) => Math.abs(r.nota.valor ?? 0))))
const barW = (r: ModRow) => Math.max(2, (Math.abs(r.nota.valor ?? 0) / maxNota.value) * 100)
const tipo = (r: ModRow) => (r.type === 'Prefix' ? 'prefixo' : 'sufixo')

async function run(): Promise<void> {
  busy.value = true
  cancelling.value = false
  error.value = ''
  prog.value = undefined
  // cópia simples: objeto reativo do Vue não passa para o app (contextBridge)
  const plain = (props.skills ?? []).map((s) => ({ group: s.group, active: s.active, name: s.name }))
  usadas.value = plain
  by.value = 0
  try {
    const r = await window.app.rankMods(level.value || undefined, plain.length ? plain : undefined)
    if (r.ok) result.value = r.value
    else error.value = r.error
  } catch (e) {
    error.value = (e as Error).message
  } finally {
    busy.value = false
  }
}
async function cancel(): Promise<void> {
  cancelling.value = true
  await window.app.cancelMods()
}
</script>

<template>
  <section class="mr">
    <h2>Ranking de atributos</h2>
    <p class="destaque">
      Quanto <b>cada mod de item</b> soma à sua build, em dano e em defesa, segundo o seu objetivo
      (<b>{{ props.objetivo }}</b>, aba Critérios) e contra o alvo <b>{{ props.alvo }}</b>.
    </p>
    <div class="explica">
      <div class="tit">De onde vem cada número</div>
      <ul>
        <li>Os mods vêm dos <b>dados do jogo que o PoB traz</b>: só prefixos e sufixos que nascem na base do item que você usa em cada parte do equipamento.</li>
        <li>De cada grupo de mod entra o <b>tier mais alto que cabe no nível escolhido</b>, no <b>topo da faixa</b> (ex.: +(13–16) vira +16). No jogo, o nível do mod depende do nível do item; o app usa o nível do personagem como teto.</li>
        <li>O PoB calcula o <b>seu item de hoje com a linha a mais</b>, no lugar, como no editor de itens dele. O jogo não deixa dois mods do mesmo grupo no item: se o seu já tem um, o ganho de verdade é a troca, não a soma.</li>
        <li><b>Nota</b> = a mesma conta do selo: peso do dano × variação do dano por segundo + peso da defesa × variação dos golpes do alvo aguentados.</li>
        <li>Linha que o PoB não entende fica como <b>sem dado</b>. Mod que não mexe em nenhum número do PoB vai para "sem efeito no cálculo", e não quer dizer inútil.</li>
      </ul>
    </div>
    <div class="opts">
      <label>Nível dos mods
        <select v-model.number="level" :disabled="busy">
          <option :value="0">pelo seu nível{{ props.level ? ` (${props.level})` : '' }}</option>
          <option v-for="n in [10, 20, 30, 40, 50, 60, 65, 70, 75, 80, 82]" :key="n" :value="n">até o nível {{ n }}</option>
        </select>
      </label>
      <button :disabled="busy" @click="run">{{ busy ? 'Calculando…' : result ? 'Calcular de novo' : 'Calcular' }}</button>
      <button v-if="busy" :disabled="cancelling" @click="cancel">{{ cancelling ? 'Cancelando…' : 'Cancelar' }}</button>
      <span class="muted">Roda num motor separado: o Ctrl+C continua funcionando.</span>
    </div>
    <div v-if="busy && prog" class="prog">
      <div class="bar"><div :style="{ width: pct + '%' }"></div></div>
      <div class="muted">{{ prog.phase }} · {{ prog.done }} de {{ prog.total }} mods · {{ eta(prog.etaSec) }}</div>
    </div>
    <p v-if="error" class="erro">{{ error }}</p>

    <template v-if="result && !busy">
      <p v-if="result.cancelled" class="aviso">Cancelado: a lista mostra só as partes do equipamento testadas até ali.</p>
      <p class="muted">
        Mods até o nível {{ result.level }} · {{ allRows.length }} mods testados em {{ result.slots.length }} partes do equipamento ·
        {{ result.seconds.toFixed(0) }} s · pesos da nota: dano {{ Math.round(props.pesos.dano * 100) }}%, defesa {{ Math.round(props.pesos.defesa * 100) }}%
      </p>
      <nav v-if="usadas.length" class="slots">
        <span class="muted">Dano da nota:</span>
        <button v-for="(s, i) in usadas" :key="s.group + '.' + s.active" class="chip" :class="{ on: by === i }" @click="by = i">{{ i === 0 ? 'X' : 'Y' }}: {{ skillPt(s) }}</button>
        <span class="muted">(escolha na aba Otimizador)</span>
      </nav>
      <nav class="slots">
        <button class="chip" :class="{ on: view === 'todos' }" @click="view = 'todos'">★ Melhores de todos</button>
        <button v-for="s in result.slots" :key="s.slot" class="chip" :class="{ on: view === s.slot }" @click="view = s.slot">
          <svg viewBox="0 0 24 24" class="ic"><path :d="slotIcon(s.slot)" /></svg> {{ slotPt(s.slot) }}
        </button>
      </nav>
      <p v-if="view === 'todos'" class="muted">Os {{ TOP }} mods com a maior nota, de qualquer parte do equipamento. O mesmo mod em mais de uma parte (ex.: os dois anéis) vira uma linha só, com a nota da parte onde rende mais (a primeira etiqueta).</p>
      <p v-else-if="slotInfo" class="muted">Base: <b>{{ slotInfo.baseName ?? 'sem dado' }}</b>{{ slotInfo.item && slotInfo.item !== slotInfo.baseName ? ` (${slotInfo.item})` : '' }}</p>

      <table class="rank">
        <thead><tr><th></th><th>Mod (tier mais alto no nível)</th><th class="n">Nota</th><th></th><th class="n">Dano/s{{ usadas.length ? (by === 0 ? ' X' : ' Y') : '' }}</th><th class="n">Golpes</th><th>Também muda</th></tr></thead>
        <tbody>
          <tr v-for="(r, i) in rows" :key="r.slot + r.id">
            <td class="pos">{{ i + 1 }}º</td>
            <td>
              <div class="mod">{{ (r.testPt ?? r.test).join(' · ') }}</div>
              <div class="sub">
                <span v-for="o in r.onde ?? []" :key="o" class="tag">{{ slotPt(o) }}</span>
                {{ tipo(r) }} · mod nível {{ r.level }}<template v-if="faixas(r.lines).length"> · faixa {{ faixas(r.lines).join(' / ') }}</template>
              </div>
              <div v-if="r.unsupported.length" class="aviso mini">o PoB não entende: {{ r.unsupported.join(' · ') }} (sem dado)</div>
              <div v-if="r.error" class="perda mini">erro no PoB: {{ r.error }}</div>
              <div v-if="r.nota.aviso && !r.unsupported.length" class="muted mini">{{ r.nota.aviso }}</div>
            </td>
            <td class="n nota" :class="cls(r.nota.valor)">{{ pp(r.nota.valor) }}</td>
            <td class="barc"><div v-if="r.nota.valor !== undefined" class="nbar" :class="(r.nota.valor ?? 0) < 0 ? 'neg' : ''" :style="{ width: barW(r) + '%' }"></div></td>
            <td class="n" :class="cls(r.dps)">{{ pp(r.dps) }}</td>
            <td class="n" :class="cls(r.golpes)">{{ pp(r.golpes) }}</td>
            <td class="extras">{{ r.extras.join(' · ') }}</td>
          </tr>
        </tbody>
      </table>
      <p v-if="!rows.length" class="muted">Nenhum mod desta parte muda os números do PoB.</p>
      <div v-if="none.length" class="none">
        <a href="#" @click.prevent="showNone = !showNone">{{ showNone ? '▾' : '▸' }} Calculados, mas sem mudança em nenhum número do PoB ({{ none.length }})</a>
        <p v-if="showNone" class="muted mini">O PoB calculou cada um e nada mudou na sua build: por exemplo, dano adicional a ataques numa build de magia, ou algo que o PoB não usa na conta. Não quer dizer inútil.</p>
        <ul v-if="showNone"><li v-for="r in none" :key="r.id">{{ (r.testPt ?? r.test).join(' · ') }} <span class="muted">· mod nível {{ r.level }}</span></li></ul>
      </div>
    </template>
  </section>
</template>

<style scoped>
.destaque { border-left: 3px solid #c9a45c; padding-left: 0.6rem; }
.explica { border: 1px solid #5a4a30; border-left: 4px solid #c9a45c; background: #1f1b15; border-radius: 6px; padding: 8px 14px; margin: 10px 0 14px; }
.explica .tit { color: #c9a45c; text-transform: uppercase; letter-spacing: .08em; font-size: .8em; }
.explica b { color: #e8cd8e; }
.explica ul { margin: 4px 0 0; padding-left: 18px; }
.opts { display: flex; gap: 1rem; align-items: center; flex-wrap: wrap; margin: 0.4rem 0; }
.prog { margin: 0.6rem 0; max-width: 36rem; }
.bar { height: 8px; background: #2c241c; border-radius: 4px; overflow: hidden; }
.bar > div { height: 100%; background: #c9a45c; transition: width 0.3s; }
.slots { display: flex; gap: 4px; flex-wrap: wrap; margin: 8px 0; }
.chip { display: inline-flex; align-items: center; gap: 4px; }
.ic { width: 14px; height: 14px; fill: none; stroke: currentColor; stroke-width: 1.6; }
.rank { border-collapse: collapse; margin: 0.5rem 0; width: 100%; }
.rank th { color: #9a9184; font-weight: 600; font-size: .85em; text-align: left; padding: 2px 10px 4px 0; border-bottom: 1px solid #3a3027; }
.rank td { padding: 5px 10px 5px 0; vertical-align: top; border-bottom: 1px solid #2a241e; }
.rank .n { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
.pos { color: #c9a45c; font-weight: 700; }
.mod { font-weight: 600; color: #f1e6cf; }
.sub { font-size: .85em; color: #9a9184; }
.tag { border: 1px solid #6b5a3e; color: #e8cd8e; font-size: .8em; padding: 0 5px; border-radius: 4px; margin-right: 4px; }
.nota { font-size: 1.1em; font-weight: 700; }
.barc { width: 110px; }
.nbar { height: 8px; margin-top: 7px; border-radius: 4px; background: #5fd3b5; }
.nbar.neg { background: #f2884b; }
.extras { font-size: .88em; color: #c8bfae; }
.ganho { color: #5fd3b5; }
.perda { color: #f2884b; }
.aviso { color: #e8cd8e; }
.mini { font-size: .85em; }
.none { margin-top: 8px; }
.none ul { margin: 4px 0; padding-left: 18px; color: #9a9184; }
</style>
