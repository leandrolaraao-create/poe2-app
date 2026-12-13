<script setup lang="ts">
import { linhaFoco } from '@shared/foco'
// Fase 15a/15b (escopo do Leandro, 10/12/2026: parte dos pontos livres; metas de resistência, vida, mana, escudo e
// dano; 15b: trocar nós fracos e a ascensão com os pontos que a pessoa diz ter, porque os dados do PoB não trazem o
// nível de cada provação). Roda num motor separado; os passos só entram na build quando a pessoa aperta "Aplicar".
import { computed, ref, watch } from 'vue'
import type { TreeMetas, TreeState } from '@shared/montar'
import type { SkillRef } from '@shared/ascRank'
import type { ImportResult } from '@shared/ipc'
import type { TreeAutoResult } from '@shared/treeAuto'
import { nodeLabel } from '@shared/treeRank'
import { pctDe } from '@shared/modRank'
import { pctTxt } from '@shared/nota'
import { gameNum } from '@shared/numFormat'
import { gemPt } from '@shared/gemNames'

const props = defineProps<{ foco?: string; tree: TreeState; skills: SkillRef[]; metasRef?: { metas: TreeMetas; n: number }; lock?: number[] }>()
const emit = defineEmits<{ (e: 'build', r: ImportResult): void }>()

const livres = computed(() => Math.max(0, props.tree.points.levelMax - props.tree.points.used))
const budget = ref(livres.value)
watch(livres, (v) => (budget.value = v))
const RES = [{ k: 'Fire', pt: 'fogo' }, { k: 'Cold', pt: 'frio' }, { k: 'Lightning', pt: 'raio' }, { k: 'Chaos', pt: 'caos' }] as const
const res = ref<string[]>(['Fire', 'Cold', 'Lightning'])
const life = ref<number>()
const mana = ref<number>()
const es = ref<number>()
const dps = ref<number>()
const maxDist = ref(3)
// 15c: "Usar como metas" na build de referência preenche os campos (a pessoa ainda pode mudar antes de calcular)
const daRef = ref(false)
watch(() => props.metasRef?.n, () => {
  const m = props.metasRef?.metas
  if (!m) return
  res.value = [...(m.res ?? [])]
  life.value = m.life; mana.value = m.mana; es.value = m.es; dps.value = m.dps
  daRef.value = true
})
// pontos de ascensão que a pessoa tem (padrão: os que a build já usa); o app não sabe em que nível cada provação libera
const temAsc = computed(() => props.tree.nodes.some((n) => n.ascendancy))
const ascTem = ref(props.tree.points.ascUsed)
watch(() => props.tree.points.ascUsed, (v) => { if (ascTem.value < v) ascTem.value = v })
// 15g: refazer a ascensão do zero (nesta ou em todas as da classe); os nós de ascensão de hoje saem
const ascModo = ref<'livres' | 'zero' | 'todas'>('livres')
const ascs = ref<{ current?: number; ascendancies: { id: number; name: string }[] }>()
async function lerAscs(): Promise<void> { const r = await window.app.montarAscensoes(); if (r.ok) ascs.value = r.value }
watch(() => props.tree, () => void lerAscs(), { immediate: true })
const ascAtual = computed(() => ascs.value?.ascendancies.find((a) => a.id === ascs.value?.current))
const ascLivres = computed(() => (ascModo.value === 'livres' ? Math.max(0, ascTem.value - props.tree.points.ascUsed) : ascTem.value))
const ascIds = computed(() => ascModo.value === 'todas' ? (ascs.value?.ascendancies ?? []).map((a) => a.id) : ascModo.value === 'zero' && ascAtual.value ? [ascAtual.value.id] : [])
const trocar = ref(true)
const MAX_TROCAS = 10
const busy = ref(false)
const erro = ref('')
const prog = ref<{ gastos: number; budget: number; passos: number; fase: string }>()
const result = ref<TreeAutoResult & { before: Record<string, number>; beforeDps: (number | false)[]; metas: TreeMetas }>()
window.app.onArvoreAutoProgress((p) => (prog.value = p))

const skillNome = (s?: SkillRef) => (s ? gemPt(s.name) ?? s.name : '')
const porId = computed(() => new Map(props.tree.nodes.map((n) => [n.id, n])))
const attrNome = (i?: number) => (i ? props.tree.attributes[i - 1]?.stats.join(' · ') : undefined)
function nome(id: number, attr?: number): string {
  const n = porId.value.get(id)
  // 15g: nó de outra ascensão (a build do app ainda não tem): o nome que o PoB deu no passo, em inglês
  if (!n) { const pn = result.value?.passos.find((x) => x.id === id)?.name; return pn ? `${pn} (en)` : 'sem dado' }
  if (n.attribute) return `Atributo: ${attrNome(attr) ?? 'sem dado'}`
  return nodeLabel(n, props.tree)
}
const plain = () => ({
  res: [...res.value] as TreeMetas['res'], life: life.value || undefined, mana: mana.value || undefined, es: es.value || undefined, dps: dps.value || undefined
})
async function calcular(): Promise<void> {
  busy.value = true
  erro.value = ''
  result.value = undefined
  prog.value = undefined
  try {
    const r = await window.app.arvoreAuto(budget.value, props.skills.map((s) => ({ group: s.group, active: s.active })), plain(), maxDist.value, { ascBudget: ascLivres.value, maxSwaps: trocar.value ? MAX_TROCAS : 0, lock: [...(props.lock ?? [])], ...(ascIds.value.length ? { ascIds: [...ascIds.value] } : {}) })
    if (r.ok) result.value = r.value
    else erro.value = r.error
  } catch (e) { erro.value = (e as Error).message } finally { busy.value = false }
}
const cancelar = () => window.app.cancelArvoreAuto()
async function aplicar(): Promise<void> {
  if (!result.value) return
  busy.value = true
  erro.value = ''
  try {
    const r = await window.app.montarAplicarPassos(result.value.passos.map((p) => ({ id: p.id, ...(p.attr ? { attr: p.attr } : {}), ...(p.remove !== undefined ? { remove: p.remove } : {}) })), result.value.ascEscolha?.escolhida)
    if (r.ok) { emit('build', r.value); result.value = undefined }
    else erro.value = r.error
  } catch (e) { erro.value = (e as Error).message } finally { busy.value = false }
}
const fim = computed(() => result.value?.passos.at(-1))
const nTrocas = computed(() => result.value?.passos.filter((p) => p.tipo === 'troca').length ?? 0)
const linhas = computed(() => {
  const r = result.value, f = fim.value
  if (!r || !f) return []
  const out: { label: string; antes: string; depois: string; muda?: string; bom?: boolean }[] = []
  props.skills.forEach((s, i) => {
    const b = r.beforeDps[i], a = f.dps[i]
    const p = typeof b === 'number' && typeof a === 'number' ? pctDe(b, a) : undefined
    out.push({ label: `Dano por segundo de ${skillNome(s)}`, antes: typeof b === 'number' ? gameNum(b) : 'sem dado', depois: typeof a === 'number' ? gameNum(a) : 'sem dado', muda: p === undefined ? undefined : pctTxt(p), bom: (p ?? 0) > 0 })
  })
  const g = pctDe(r.before.TotalNumberOfHits, f.after.TotalNumberOfHits)
  out.push({ label: 'Golpes do alvo aguentados', antes: gameNum(r.before.TotalNumberOfHits), depois: gameNum(f.after.TotalNumberOfHits), muda: g === undefined ? undefined : pctTxt(g), bom: (g ?? 0) > 0 })
  const lf = linhaFoco(props.foco, r.before.Foco, f.after.Foco, gameNum, pctTxt)
  if (lf) out.push(lf)
  for (const [k, l] of [['Life', 'Vida'], ['Mana', 'Mana'], ['EnergyShield', 'Escudo de energia']] as const) out.push({ label: l, antes: gameNum(r.before[k]), depois: gameNum(f.after[k]) })
  for (const x of RES) out.push({ label: `Resistência a ${x.pt}`, antes: `${gameNum(r.before[`${x.k}Resist`])}%`, depois: `${gameNum(f.after[`${x.k}Resist`])}%` })
  return out
})
</script>

<template>
  <div class="auto">
    <h4>Árvore automática</h4>
    <p class="muted mini">
      O app gasta os pontos livres um nó por vez (com o caminho até ele). Enquanto alguma meta falta, pega o nó que mais
      ajuda nela por ponto (se nenhum perto ajuda, olha até 6 pontos); com as metas batidas, o de maior nota por ponto (dano da habilidade {{ skillNome(props.skills[0]) || 'principal' }} e golpes
      aguentados, com os pesos da aba Critérios). Tudo calculado pelo PoB num motor separado. É uma estimativa: um nó por
      vez não garante a melhor árvore possível.
    </p>
    <div class="opts">
      <label>Pontos para gastar <input v-model.number="budget" type="number" min="0" max="130" class="num" :disabled="busy" /></label>
      <span class="muted mini">pelo nível: {{ props.tree.points.levelMax }} pontos (conta do PoB, com as missões até o ato {{ props.tree.points.act }} de {{ props.tree.points.maxActs }}); usados {{ props.tree.points.used }}</span>
    </div>
    <div v-if="temAsc || ascs?.ascendancies.length" class="opts">
      <label>Pontos de ascensão que você tem
        <select v-model.number="ascTem" :disabled="busy"><option v-for="n in [0, 2, 4, 6, 8]" :key="n" :value="n" :disabled="ascModo === 'livres' && n < props.tree.points.ascUsed">{{ n }}</option></select></label>
      <label>Ascensão
        <select v-model="ascModo" :disabled="busy">
          <option value="livres">só os pontos livres</option>
          <option value="zero" :disabled="!ascAtual">refazer do zero{{ ascAtual ? ` (${ascAtual.name})` : '' }}</option>
          <option value="todas" :disabled="!ascs?.ascendancies.length">testar todas as da classe do zero</option>
        </select></label>
      <span class="muted mini"><template v-if="ascModo === 'livres'">a build usa {{ props.tree.points.ascUsed }}; o app escolhe {{ ascLivres }} nó(s) de ascensão.</template><template v-else>os nós de ascensão de hoje saem; o app escolhe {{ ascLivres }} ponto(s)<template v-if="ascModo === 'todas'"> em cada uma ({{ (ascs?.ascendancies ?? []).map((a) => a.name).join(', ') }}) e fica a de melhor medida</template>.</template> Os dados do PoB não dizem em que nível cada provação libera os pontos, então quem diz é você.</span>
    </div>
    <div class="opts">
      <label><input v-model="trocar" type="checkbox" :disabled="busy" /> Depois, trocar nós fracos (até {{ MAX_TROCAS }} trocas: tira um nó que vale pouco e pega outro melhor com os pontos devolvidos)</label>
      <span v-if="props.lock?.length" class="muted mini">🔒 {{ props.lock.length }} nó(s) travado(s): as trocas não tiram.</span>
    </div>
    <p v-if="daRef" class="muted mini">Metas preenchidas pela build de referência.</p>
    <div class="opts">
      <span>Resistência no limite:</span>
      <label v-for="x in RES" :key="x.k"><input v-model="res" type="checkbox" :value="x.k" :disabled="busy" /> {{ x.pt }}</label>
    </div>
    <div class="opts">
      <label>Vida mínima <input v-model.number="life" type="number" min="0" class="num2" :disabled="busy" /></label>
      <label>Mana mínima <input v-model.number="mana" type="number" min="0" class="num2" :disabled="busy" /></label>
      <label>Escudo de energia mínimo <input v-model.number="es" type="number" min="0" class="num2" :disabled="busy" /></label>
      <label>Dano por segundo mínimo de {{ skillNome(props.skills[0]) || 'X' }} <input v-model.number="dps" type="number" min="0" class="num2" :disabled="busy" /></label>
    </div>
    <div class="opts">
      <label>Olhar até
        <select v-model.number="maxDist" :disabled="busy"><option :value="2">2 pontos</option><option :value="3">3 pontos</option><option :value="4">4 pontos (mais lento)</option></select>
        de distância a cada passo</label>
      <button :disabled="busy || (budget < 1 && !ascLivres && !trocar)" @click="calcular">{{ busy && !result ? 'Calculando…' : 'Calcular' }}</button>
      <button v-if="busy && !result" @click="cancelar">Cancelar</button>
      <span v-if="busy && prog" class="muted mini">{{ prog.fase }}, passo {{ prog.passos + 1 }}: {{ prog.gastos }} de {{ prog.budget }} {{ prog.fase === 'trocas' ? 'trocas' : 'pontos' }}</span>
    </div>
    <p v-if="erro" class="erro">{{ erro }}</p>
    <template v-if="result">
      <p>
        <b>{{ result.passos.length }} passo(s): {{ result.gastos }} de {{ result.budget }} pontos da árvore<template v-if="result.ascBudget">, {{ result.ascGastos }} de {{ result.ascBudget }} de ascensão</template><template v-if="nTrocas">, {{ nTrocas }} troca(s)</template><template v-if="result.devolvidos">, {{ result.devolvidosGastos }} de {{ result.devolvidos }} ponto(s) que as trocas devolveram</template>.</b>
        <span class="muted"> Árvore parou: {{ result.motivo }}.<template v-if="result.motivoAsc"> Ascensão: {{ result.motivoAsc }}.</template><template v-if="result.motivoTrocas"> Trocas: {{ result.motivoTrocas }}.</template></span>
        <span v-if="result.avisoCargas" class="perda"> Atenção: {{ result.avisoCargas }}</span>
        <span v-if="result.metaFalta" class="perda"> Alguma meta não foi batida só com a árvore.</span>
      </p>
      <template v-if="result.ascEscolha">
        <p><b>Ascensão escolhida: {{ result.ascEscolha.nome ?? result.ascEscolha.escolhida }}</b> <span class="muted mini">(cada uma refeita do zero com {{ result.ascBudget }} ponto(s), medida pelo PoB contra a build de partida, antes da árvore; fica a que bate mais metas e, empatadas, a de maior nota)</span></p>
        <table class="res">
          <tr><th>Ascensão</th><th>Nós escolhidos</th><th>Metas que faltam</th><th>Nota</th><th></th></tr>
          <tr v-for="t in result.ascEscolha.tentativas" :key="t.id" :class="{ ganho: t.id === result.ascEscolha.escolhida }"><td>{{ t.nome }}</td><td>{{ t.nos }}</td><td>{{ t.falta > 1e-9 ? gameNum(t.falta) : 'nenhuma' }}</td><td>{{ t.nota !== undefined ? pctTxt(t.nota) : 'sem dado' }}</td>
            <td class="mini muted"><template v-if="t.mantidos">{{ t.mantidos }} nó(s) de hoje ficaram (a árvore precisa deles para ficar ligada)</template><template v-if="t.perdidos"><span class="perda">a árvore perde {{ t.perdidos }} nó(s) que dependiam da ascensão de hoje</span></template></td></tr>
        </table>
      </template>
      <table v-if="linhas.length" class="res">
        <tr><th></th><th>Antes</th><th>Depois</th><th></th></tr>
        <tr v-for="l in linhas" :key="l.label"><td>{{ l.label }}</td><td>{{ l.antes }}</td><td>{{ l.depois }}</td><td :class="{ ganho: l.bom, perda: l.muda && !l.bom }">{{ l.muda }}</td></tr>
      </table>
      <ol class="passos">
        <li v-for="(p, i) in result.passos" :key="i">
          <template v-if="p.tipo === 'troca'"><span class="perda">tira</span> {{ nome(p.remove!) }}<template v-if="p.removed?.length"> (e {{ p.removed.map((id) => nome(id)).join('; ') }})</template>, devolve {{ p.refund }} · <span class="ganho">pega</span> <b>{{ nome(p.id, p.attr) }}</b> · {{ p.cost }} ponto(s) · nota {{ p.nota !== undefined ? pctTxt(p.nota) : 'sem dado' }}</template>
          <template v-else><span v-if="p.tipo === 'ascensao'" class="tag">ascensão</span>
          <b>{{ nome(p.id, p.attr) }}</b> · {{ p.cost }} ponto(s) · {{ p.modo === 'meta' ? (p.longe ? 'pela meta (olhou mais longe)' : 'pela meta') : p.semMetaPerto ? 'pela nota (nenhum nó ao alcance ajuda na meta)' : 'pela nota' }}</template>
          <div v-if="p.path.length" class="muted mini">caminho: {{ p.path.map((id) => nome(id, p.attr)).join('; ') }}</div>
        </li>
      </ol>
      <div class="opts">
        <button :disabled="busy || !result.passos.length" @click="aplicar">Aplicar na build</button>
        <span class="muted mini">Pega esses nós na build do app (vale no app inteiro; "Voltar à build importada" desfaz).</span>
      </div>
    </template>
  </div>
</template>

<style scoped>
.auto { border-top: 1px dashed #3a3027; margin-top: 10px; padding-top: 6px; }
h4 { margin: 4px 0; color: #e8cd8e; }
.opts { display: flex; gap: 0.8rem; align-items: center; flex-wrap: wrap; margin: 0.4rem 0; }
.num { width: 4em; }
.num2 { width: 6em; }
.mini { font-size: .85em; }
.res td, .res th { padding: 2px 12px 2px 0; text-align: left; }
.passos li { margin: 3px 0; }
.tag { border: 1px solid #6b5a3e; color: #e8cd8e; font-size: .75em; padding: 1px 6px; border-radius: 4px; text-transform: uppercase; letter-spacing: .06em; margin-right: 4px; }
.ganho { color: #5fd3b5; }
.perda { color: #f2884b; }
</style>
