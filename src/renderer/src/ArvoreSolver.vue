<script setup lang="ts">
import { focoMenor, focoNome } from '@shared/foco'
// Fase 15 (solver; escolha do Leandro 10/12/2026: "bancada e app na mesma versão"). A árvore inteira de uma vez pelo
// HiGHS, com o PoB medindo cada nó; a árvore escolhida é medida de verdade e o modelo é refeito em volta dela. Ao lado,
// a árvore automática (guloso) com os mesmos pontos, para comparar. Nada entra na build sem "Aplicar".
import { computed, ref, watch } from 'vue'
import type { TreeMetas, TreeState } from '@shared/montar'
import type { SkillRef } from '@shared/ascRank'
import type { ArvoreSolverResult, ImportResult } from '@shared/ipc'
import type { Medida } from '@shared/treeSolver'
import { nodeLabel } from '@shared/treeRank'
import { pctDe } from '@shared/modRank'
import { pctTxt } from '@shared/nota'
import { gameNum } from '@shared/numFormat'
import { gemPt } from '@shared/gemNames'

const props = defineProps<{ foco?: string; tree: TreeState; skills: SkillRef[]; metasRef?: { metas: TreeMetas; n: number }; lock?: number[] }>()
const emit = defineEmits<{ (e: 'build', r: ImportResult): void }>()

const livres = computed(() => Math.max(0, props.tree.points.levelMax - props.tree.points.used))
const modo = ref<'livres' | 'zero'>('livres')
const RES = [{ k: 'Fire', pt: 'fogo' }, { k: 'Cold', pt: 'frio' }, { k: 'Lightning', pt: 'raio' }, { k: 'Chaos', pt: 'caos' }] as const
const res = ref<string[]>(['Fire', 'Cold', 'Lightning'])
const life = ref<number>()
const mana = ref<number>()
const es = ref<number>()
const comparar = ref(true)
watch(() => props.metasRef?.n, () => {
  const m = props.metasRef?.metas
  if (!m) return
  res.value = [...(m.res ?? [])]
  life.value = m.life; mana.value = m.mana; es.value = m.es
})
const busy = ref(false)
const erro = ref('')
const prog = ref<{ fase: string; rodada: number; rodadas: number }>()
const result = ref<ArvoreSolverResult>()
window.app.onArvoreSolverProgress((p) => (prog.value = p))

const skillNome = (s?: SkillRef) => (s ? gemPt(s.name) ?? s.name : '')
const porId = computed(() => new Map(props.tree.nodes.map((n) => [n.id, n])))
const attrNome = (i?: number) => (i ? props.tree.attributes[i - 1]?.stats.join(' · ') : undefined)
function nome(id: number, attr?: number): string {
  const n = porId.value.get(id)
  if (!n) return 'sem dado'
  if (n.attribute) return `Atributo: ${attrNome(attr ?? n.attr) ?? 'sem dado'}`
  return nodeLabel(n, props.tree)
}
async function calcular(): Promise<void> {
  busy.value = true
  erro.value = ''
  result.value = undefined
  prog.value = undefined
  try {
    const r = await window.app.arvoreSolver({
      modo: modo.value, livres: livres.value, tracks: props.skills.slice(0, 1).map((s) => ({ group: s.group, active: s.active })),
      metas: { res: [...res.value] as TreeMetas['res'], life: life.value || undefined, mana: mana.value || undefined, es: es.value || undefined },
      lock: [...(props.lock ?? [])], comparar: comparar.value
    })
    if (r.ok) result.value = r.value
    else erro.value = r.error
  } catch (e) { erro.value = (e as Error).message } finally { busy.value = false }
}
const cancelar = () => window.app.cancelArvoreSolver()
async function aplicar(): Promise<void> {
  if (!result.value) return
  busy.value = true
  erro.value = ''
  try {
    const r = await window.app.aplicarArvoreSolver(result.value.arvore.map((e) => ({ id: e.id, ...(e.attr ? { attr: e.attr } : {}) })))
    if (r.ok) { emit('build', r.value); result.value = undefined }
    else erro.value = r.error
  } catch (e) { erro.value = (e as Error).message } finally { busy.value = false }
}
type Col = { v: string; muda?: string; bom?: boolean }
function col(a: Medida, d: Medida | undefined, k: string, pct: boolean, suf = ''): Col {
  if (!d) return { v: '—' }
  const x = d[k]
  if (typeof x !== 'number') return { v: 'sem dado' }
  if (!pct) return { v: `${gameNum(x)}${suf}` }
  const p = pctDe(a[k], x)
  const menor = k === 'Foco' && focoMenor(props.foco)
  return { v: gameNum(x), muda: p === undefined ? undefined : pctTxt(p), bom: menor ? (p ?? 0) < 0 : (p ?? 0) > 0 }
}
const linhas = computed(() => {
  const r = result.value
  if (!r) return []
  const g = r.guloso?.depois
  const out: { label: string; antes: string; solver: Col; guloso: Col }[] = []
  const add = (label: string, k: string, pct: boolean, suf = '') => {
    const a = r.antes[k]
    out.push({ label, antes: typeof a === 'number' ? `${gameNum(a)}${suf}` : 'sem dado', solver: col(r.antes, r.depois, k, pct, suf), guloso: col(r.antes, g, k, pct, suf) })
  }
  add(`Dano por segundo de ${skillNome(props.skills[0]) || 'X'}`, 'CombinedDPS', true)
  add('Golpes do alvo aguentados', 'TotalNumberOfHits', true)
  if (props.foco && props.foco !== 'CombinedDPS') add(`Foco: ${focoNome(props.foco)}`, 'Foco', true)
  add('Vida', 'Life', false)
  add('Mana', 'Mana', false)
  add('Escudo de energia', 'EnergyShield', false)
  for (const x of RES) add(`Resistência a ${x.pt}`, `${x.k}Resist`, false, '%')
  add('Pontos usados', 'used', false)
  return out
})
const notaTxt = (m?: Medida) => (m ? (typeof m.nota === 'number' ? pctTxt(m.nota) : 'sem dado') : '—')
const ganhou = computed(() => {
  const r = result.value
  if (!r?.guloso) return undefined
  const s = r.depois, g = r.guloso.depois
  if (s.falta < g.falta - 1e-9) return 'solver'
  if (g.falta < s.falta - 1e-9) return 'guloso'
  const d = (s.nota ?? -Infinity) - (g.nota ?? -Infinity)
  return Math.abs(d) < 1e-6 ? 'empate' : d > 0 ? 'solver' : 'guloso'
})
</script>

<template>
  <div class="auto">
    <h4>Árvore pelo solver</h4>
    <p class="muted mini">
      Em vez de um nó por vez, o app monta a árvore inteira de uma vez: o PoB mede o que cada nó muda sozinho, e o
      solver (HiGHS) escolhe o conjunto de nós ligados que dá a maior nota dentro dos pontos, com as metas na frente.
      Somar nós medidos sozinhos é uma aproximação (dois nós que se multiplicam, ou resistência passando do limite, não
      somam certo), por isso a árvore escolhida é medida de verdade no PoB e o modelo é refeito em volta dela. Ao
      refazer a árvore inteira, a 1ª rodada deixa tudo mudar e as outras trocam no máximo 12 nós por vez a partir da
      árvore de agora (perto da árvore medida a soma erra pouco), enquanto melhora. Fica a melhor medida, nunca pior que a de agora. A ascensão não muda. Leva de 1 a 5 minutos.
    </p>
    <div class="opts">
      <label><input v-model="modo" type="radio" value="livres" :disabled="busy" /> Só os {{ livres }} pontos livres (a árvore de agora fica)</label>
      <label><input v-model="modo" type="radio" value="zero" :disabled="busy" /> Refazer a árvore inteira com os mesmos pontos ({{ props.tree.points.used + livres }})</label>
    </div>
    <p v-if="modo === 'zero' && props.lock?.length" class="muted mini">🔒 {{ props.lock.length }} nó(s) travado(s) ficam na árvore.</p>
    <div class="opts">
      <span>Resistência no limite:</span>
      <label v-for="x in RES" :key="x.k"><input v-model="res" type="checkbox" :value="x.k" :disabled="busy" /> {{ x.pt }}</label>
    </div>
    <div class="opts">
      <label>Vida mínima <input v-model.number="life" type="number" min="0" class="num2" :disabled="busy" /></label>
      <label>Mana mínima <input v-model.number="mana" type="number" min="0" class="num2" :disabled="busy" /></label>
      <label>Escudo de energia mínimo <input v-model.number="es" type="number" min="0" class="num2" :disabled="busy" /></label>
      <span class="muted mini">Os requisitos de atributo das gemas e itens também entram como meta.</span>
    </div>
    <div class="opts">
      <label><input v-model="comparar" type="checkbox" :disabled="busy" /> Comparar com a árvore automática (um nó por vez) com os mesmos pontos<template v-if="modo === 'zero'"> e até 10 trocas de nós fracos</template></label>
    </div>
    <div class="opts">
      <button :disabled="busy || (modo === 'livres' && livres < 1)" @click="calcular">{{ busy && !result ? 'Calculando…' : 'Calcular' }}</button>
      <button v-if="busy && !result" @click="cancelar">Cancelar</button>
      <span v-if="busy && prog" class="muted mini">{{ prog.fase }}<template v-if="prog.rodada"> (rodada {{ prog.rodada }} de {{ prog.rodadas }})</template></span>
    </div>
    <p v-if="modo === 'livres' && livres < 1" class="muted mini">Sem pontos livres: use "Refazer a árvore inteira".</p>
    <p v-if="erro" class="erro">{{ erro }}</p>
    <template v-if="result">
      <p>
        <b v-if="result.melhorou">Árvore nova: {{ result.entrou.length }} nó(s) entram, {{ result.saiu.length }} saem<template v-if="result.trocouAttr.length">, {{ result.trocouAttr.length }} atributo(s) trocam</template>. Nota {{ notaTxt(result.depois) }}.</b>
        <b v-else>O solver não achou árvore melhor que a de agora (a de agora fica).</b>
        <span v-if="result.depois.falta > 1e-9" class="perda"> Alguma meta não foi batida só com a árvore.</span>
      </p>
      <p v-if="result.avisoCargas" class="perda mini">Atenção: {{ result.avisoCargas }}</p>
      <p v-if="result.passouTempo" class="perda mini">Em {{ result.passouTempo }} rodada(s) o solver passou do tempo e foi parado (a árvore é grande demais para ele nesse tempo). A árvore abaixo é a melhor das outras rodadas{{ result.melhorou ? '' : ' (nenhuma melhorou a sua: compare com a árvore automática na tabela)' }}.</p>
      <p v-if="result.soltos" class="perda mini">{{ result.soltos }} nó(s) da sua árvore não se ligam ao início da classe na árvore do PoB (a build pode ser de outra versão da árvore). O PoB conta os números deles; o solver não passa por eles e pode tirá-los.</p>
      <p v-if="result.guloso" class="mini">
        Comparação (mesmos pontos, mesma build de partida): solver {{ notaTxt(result.depois) }} × árvore automática {{ notaTxt(result.guloso.depois) }}
        <template v-if="result.guloso.trocas"> ({{ result.guloso.trocas }} troca(s))</template>.
        <b v-if="ganhou === 'solver'" class="ganho">O solver ganhou.</b>
        <b v-else-if="ganhou === 'guloso'" class="perda">A árvore automática ganhou desta vez.</b>
        <b v-else>Empate.</b>
        <template v-if="result.depois.falta !== result.guloso.depois.falta"> (quem bate mais metas vem primeiro)</template>
      </p>
      <table v-if="linhas.length" class="res">
        <tr><th></th><th>Antes</th><th>Solver</th><th></th><th v-if="result.guloso">Árvore automática</th><th v-if="result.guloso"></th></tr>
        <tr v-for="l in linhas" :key="l.label">
          <td>{{ l.label }}</td><td>{{ l.antes }}</td>
          <td>{{ l.solver.v }}</td><td :class="{ ganho: l.solver.bom, perda: l.solver.muda && !l.solver.bom }">{{ l.solver.muda }}</td>
          <template v-if="result.guloso"><td>{{ l.guloso.v }}</td><td :class="{ ganho: l.guloso.bom, perda: l.guloso.muda && !l.guloso.bom }">{{ l.guloso.muda }}</td></template>
        </tr>
      </table>
      <details class="mini">
        <summary>Rodadas do solver</summary>
        <ol>
          <li v-for="rd in result.rodadas" :key="rd.n">
            <template v-if="rd.real === undefined && rd.erro">{{ rd.erro }}</template>
            <template v-else>{{ rd.mudou }} nó(s) mudam<template v-if="rd.global"> (rodada livre: todos podem mudar)</template><template v-else-if="rd.maxSaem"> (até {{ rd.maxSaem }} saem)</template> · o modelo previa {{ pctTxt(rd.estimada) }} (soma dos nós sozinhos) · medido no PoB: {{ rd.real !== undefined ? pctTxt(rd.real) : 'sem dado' }}
              <span v-if="rd.melhorou" class="ganho">melhor até agora</span><span v-else-if="rd.erro" class="perda">{{ rd.erro }}</span></template>
            · {{ rd.metodo === 'exato' ? 'ligação exata' : 'ligação por camadas' }} · {{ rd.segundos.toFixed(0) }} s
          </li>
        </ol>
        <p class="muted">"Ligação por camadas": cada nó se liga por um vizinho mais perto do início; é sempre uma árvore válida, mas pode deixar de ver caminhos que dão volta. "Exata": todas as árvores ligadas.</p>
        <p v-if="result.semValor" class="muted">{{ result.semValor }} nó(s) sem nota (o PoB não deu número): entram só como caminho.</p>
      </details>
      <div v-if="result.melhorou" class="nos">
        <div v-if="result.entrou.length"><span class="ganho">Entram:</span> {{ result.entrou.map((e) => nome(e.id, e.attr)).join('; ') }}</div>
        <div v-if="result.saiu.length"><span class="perda">Saem:</span> {{ result.saiu.map((id) => nome(id)).join('; ') }}</div>
        <div v-if="result.trocouAttr.length">Trocam de atributo: {{ result.trocouAttr.map((e) => nome(e.id, e.attr)).join('; ') }}</div>
      </div>
      <div class="opts">
        <button :disabled="busy || !result.melhorou" @click="aplicar">Aplicar na build</button>
        <span class="muted mini">Troca a árvore da build do app por esta (vale no app inteiro; "Voltar à build importada" desfaz).</span>
      </div>
    </template>
  </div>
</template>

<style scoped>
.auto { border-top: 1px dashed #3a3027; margin-top: 10px; padding-top: 6px; }
h4 { margin: 4px 0; color: #e8cd8e; }
.opts { display: flex; gap: 0.8rem; align-items: center; flex-wrap: wrap; margin: 0.4rem 0; }
.num2 { width: 6em; }
.mini { font-size: .85em; }
.res td, .res th { padding: 2px 12px 2px 0; text-align: left; }
.nos div { margin: 3px 0; }
.ganho { color: #5fd3b5; }
.perda { color: #f2884b; }
</style>
