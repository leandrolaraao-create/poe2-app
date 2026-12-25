<script setup lang="ts">
// Simplificação para leigos (24/12): passo 3 de "Criar build". Os próximos nós ao alcance (até 3 pontos), cada um
// medido no PoB com o caminho inteiro, e um desenho do trecho da árvore com o que já foi pego (verde) e o caminho da
// opção escolhida (tracejado). As posições vêm dos dados da árvore do PoB (= árvore oficial do jogo), por isso o nó
// pequeno de nome repetido ("Damage") é achado pelo lugar no desenho, não pelo nome.
import { computed, ref } from 'vue'
import type { SkillRef } from '@shared/ascRank'
import type { ImportResult } from '@shared/ipc'
import type { TreeGain, TreeGains, TreeNode, TreeState } from '@shared/montar'
import { nodeLabel } from '@shared/treeRank'

const props = defineProps<{ skills: SkillRef[] }>()
const emit = defineEmits<{ (e: 'build', r: ImportResult): void }>()

const tree = ref<TreeState>()
const gains = ref<TreeGains>()
const busy = ref(false)
const error = ref('')
const escolhido = ref<number>()
const prioridade = ref<'dano' | 'equilibrio' | 'defesa'>('equilibrio')
const PESO = { dano: 0.8, equilibrio: 0.5, defesa: 0.2 } as const
const LETRAS = 'ABCDEFGH'

// pontos que o nível dá (conta do PoB, com as missões), não o teto do jogo: no nível 12 aparecia "112 livres"
const livres = computed(() => (tree.value ? Math.max(0, tree.value.points.levelMax - tree.value.points.used) : undefined))
const porId = computed(() => new Map((tree.value?.nodes ?? []).map((n) => [n.id, n])))
const pct = (a?: number, b?: number) => (typeof a === 'number' && typeof b === 'number' && a > 0 ? ((b - a) / a) * 100 : undefined)
const pctTxt = (v?: number) => (v === undefined ? 'sem dado' : Math.abs(v) < 0.05 ? '±0%' : `${v > 0 ? '+' : '−'}${Math.abs(v).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`)
const cls = (v?: number) => (v === undefined ? 'sd' : v > 0.05 ? 'ganho' : v < -0.05 ? 'perda' : 'muted')

async function medir(): Promise<void> {
  busy.value = true
  error.value = ''
  escolhido.value = undefined
  try {
    const t = await window.app.montarArvore()
    if (!t.ok) { error.value = t.error; return }
    tree.value = t.value
    // candidatos: nós comuns e notáveis ao alcance (até 3 pontos), fora ascensão e atributo (o de atributo tem 3 escolhas:
    // a árvore automática já escolhe pelo que falta); notáveis primeiro, depois os mais perto
    const cands = t.value.nodes.filter((n) => !n.alloc && !n.ascendancy && !n.attribute && n.dist !== undefined && n.dist <= 3 && n.x !== undefined)
      .sort((a, b) => Number(b.type === 'Notable' || b.type === 'Keystone') - Number(a.type === 'Notable' || a.type === 'Keystone') || (a.dist ?? 9) - (b.dist ?? 9))
      .slice(0, 40)
    const tracks = props.skills.slice(0, 1).map((s) => ({ group: s.group, active: s.active }))
    const g = await window.app.montarArvoreGanhos(cands.map((n) => n.id), tracks)
    if (!g.ok) { error.value = g.error; return }
    gains.value = g.value
  } finally { busy.value = false }
}

interface Opcao { g: TreeGain; n: TreeNode; dano?: number; defesa?: number; nota?: number; letra?: string }
const opcoes = computed<Opcao[]>(() => {
  const gg = gains.value
  if (!gg || !Array.isArray(gg.nodes)) return []
  const d0 = typeof gg.beforeDps[0] === 'number' ? gg.beforeDps[0] : undefined
  const w = PESO[prioridade.value]
  const lista = gg.nodes.filter((g) => g.op === 'add' && porId.value.has(g.id)).map((g) => {
    const dano = pct(d0, typeof g.dps[0] === 'number' ? g.dps[0] : undefined)
    const defesa = pct(gg.before.Defesa ?? gg.before.TotalEHP, g.after.Defesa ?? g.after.TotalEHP)
    const partes = [dano === undefined ? undefined : w * dano, defesa === undefined ? undefined : (1 - w) * defesa].filter((x): x is number => x !== undefined)
    const nota = partes.length ? partes.reduce((a, b) => a + b, 0) / Math.max(1, g.cost ?? 1) : undefined
    return { g, n: porId.value.get(g.id)!, dano, defesa, nota }
  })
  lista.sort((a, b) => (b.nota ?? -Infinity) - (a.nota ?? -Infinity))
  return lista.slice(0, 8).map((o, i) => ({ ...o, letra: LETRAS[i] }))
})
const sel = computed(() => opcoes.value.find((o) => o.g.id === escolhido.value) ?? opcoes.value[0])

// desenho: o que foi pego, as opções e os caminhos delas; a caixa de vista cobre o que entra
const desenho = computed(() => {
  const t = tree.value
  if (!t || !opcoes.value.length) return undefined
  const ids = new Set<number>()
  for (const o of opcoes.value) { ids.add(o.g.id); for (const p of o.g.path ?? []) ids.add(p) }
  const caminhos = new Set<number>(ids)
  // o que já foi pego perto das opções (raio de 2.500 unidades da árvore), para dar o "onde você está"
  const perto = (n: TreeNode) => opcoes.value.some((o) => o.n.x !== undefined && Math.hypot((n.x ?? 0) - o.n.x, (n.y ?? 0) - (o.n.y ?? 0)) < 2500)
  for (const n of t.nodes) if (n.alloc && !n.ascendancy && n.x !== undefined && perto(n)) ids.add(n.id)
  const nos = [...ids].map((i) => porId.value.get(i)!).filter((n) => n && n.x !== undefined)
  const xs = nos.map((n) => n.x!), ys = nos.map((n) => n.y!)
  const pad = 250
  const box = { x: Math.min(...xs) - pad, y: Math.min(...ys) - pad, w: Math.max(...xs) - Math.min(...xs) + 2 * pad, h: Math.max(...ys) - Math.min(...ys) + 2 * pad }
  const arestas: { a: TreeNode; b: TreeNode }[] = []
  for (const n of nos) for (const l of n.links ?? []) { const m = porId.value.get(l); if (m && ids.has(l) && m.x !== undefined) arestas.push({ a: n, b: m }) }
  const r = Math.max(box.w, box.h) / 90
  return { box, nos, arestas, caminhos, r }
})
const noCaminhoSel = (id: number) => !!sel.value && (sel.value.g.id === id || (sel.value.g.path ?? []).includes(id))
const letraDe = (id: number) => opcoes.value.find((o) => o.g.id === id)?.letra

async function pegar(o: Opcao): Promise<void> {
  busy.value = true
  error.value = ''
  try {
    const r = await window.app.montarPegar(o.g.id)
    if (!r.ok) { error.value = r.error; return }
    emit('build', r.value)
  } finally { busy.value = false }
  await medir()
}
</script>

<template>
  <section class="tm">
    <h3>Árvore: próximos pontos a partir de onde você está</h3>
    <p class="ctl">
      <button :disabled="busy || !skills.length" @click="medir">{{ busy ? 'Medindo no PoB…' : tree ? 'Medir de novo' : 'Mostrar os próximos pontos' }}</button>
      <label><input v-model="prioridade" type="radio" value="dano" /> dano</label>
      <label><input v-model="prioridade" type="radio" value="equilibrio" /> equilíbrio</label>
      <label><input v-model="prioridade" type="radio" value="defesa" /> defesa</label>
      <span v-if="livres !== undefined" class="mini" :class="livres > 0 ? 'muted' : 'perda'">{{ livres > 0 ? `${livres} ponto(s) livre(s) no seu nível` : 'nenhum ponto livre no seu nível: o que você pegar aqui fica para os próximos' }}</span>
    </p>
    <p v-if="error" class="erro">{{ error }}</p>
    <div v-if="desenho" class="grade">
      <svg :viewBox="`${desenho.box.x} ${desenho.box.y} ${desenho.box.w} ${desenho.box.h}`" class="mapa">
        <line v-for="(e, i) in desenho.arestas" :key="'e' + i" :x1="e.a.x" :y1="e.a.y" :x2="e.b.x" :y2="e.b.y"
          :class="{ pego: e.a.alloc && e.b.alloc, sel: noCaminhoSel(e.a.id) && (noCaminhoSel(e.b.id) || e.b.alloc) || noCaminhoSel(e.b.id) && e.a.alloc }" :stroke-width="desenho.r / 2.5" />
        <g v-for="n in desenho.nos" :key="n.id" @click="letraDe(n.id) && (escolhido = n.id)">
          <circle :cx="n.x" :cy="n.y" :r="letraDe(n.id) ? desenho.r * 1.6 : n.type === 'Notable' || n.type === 'Keystone' ? desenho.r * 1.2 : desenho.r * 0.7"
            :class="{ pego: n.alloc, sel: noCaminhoSel(n.id), opc: !!letraDe(n.id) }" :stroke-width="desenho.r / 4" />
          <text v-if="letraDe(n.id)" :x="n.x" :y="n.y! + desenho.r * 0.55" :font-size="desenho.r * 1.6" text-anchor="middle" class="letra">{{ letraDe(n.id) }}</text>
        </g>
      </svg>
      <div class="lista">
        <div v-for="o in opcoes" :key="o.g.id" class="opc" :class="{ on: sel?.g.id === o.g.id }" @click="escolhido = o.g.id">
          <span class="letra">{{ o.letra }}</span>
          <span class="nome">
            <b>{{ nodeLabel(o.n, tree) }}</b>
            <span class="muted mini"> · {{ o.g.cost }} ponto{{ (o.g.cost ?? 1) > 1 ? 's' : '' }}{{ (o.g.path?.length ?? 0) ? ` (${o.g.path!.length} de caminho)` : '' }}</span>
            <span v-if="livres && (o.g.cost ?? 1) > livres" class="perda mini"> · passa dos pontos livres</span>
            <div v-if="o.n.type === 'Notable' || o.n.type === 'Keystone'" class="mini muted">{{ (o.n.statsPt?.length ? o.n.statsPt : o.n.stats).join(' · ') }}</div>
          </span>
          <span class="num"><span class="mini muted">dano</span> <span :class="cls(o.dano)">{{ pctTxt(o.dano) }}</span><br /><span class="mini muted">defesa</span> <span :class="cls(o.defesa)">{{ pctTxt(o.defesa) }}</span></span>
          <button :disabled="busy" @click.stop="pegar(o)">Pegar</button>
        </div>
        <p class="muted mini">Verde = já pego · tracejado dourado = caminho da opção escolhida (clique numa letra ou num cartão). A ordem é a do ganho
          por ponto na prioridade escolhida. Nó de atributo e de ascensão ficam fora daqui (a árvore automática e o otimizador cuidam deles).</p>
      </div>
    </div>
  </section>
</template>

<style scoped>
.ctl { display: flex; flex-wrap: wrap; gap: 10px; align-items: center; }
.grade { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.1fr); gap: 12px; }
.mapa { width: 100%; height: 420px; background: var(--pedra-0); border: 1px solid var(--bronze); border-radius: 4px; }
.mapa line { stroke: #3a332b; }
.mapa line.pego { stroke: var(--ganho); }
.mapa line.sel { stroke: var(--ouro); stroke-dasharray: 18 12; }
.mapa circle { fill: #241f1a; stroke: #6b5d48; cursor: default; }
.mapa circle.pego { fill: var(--ganho); stroke: var(--ganho); }
.mapa circle.opc { fill: #2a231d; stroke: var(--frio); cursor: pointer; }
.mapa circle.opc.sel { fill: var(--ouro); stroke: var(--ouro-claro); }
.mapa circle.sel:not(.opc) { stroke: var(--ouro); }
.mapa .letra { fill: var(--pergaminho); font-weight: 700; pointer-events: none; }
.opc { display: grid; grid-template-columns: 22px minmax(0, 1fr) 110px 70px; gap: 8px; align-items: center; padding: 6px 8px; border: 1px solid var(--bronze); border-radius: 4px; margin-bottom: 5px; background: var(--pedra-2); cursor: pointer; font-size: 13px; }
.opc.on { border-color: var(--ouro); }
.opc .letra { font-weight: 700; color: var(--frio); }
.num { text-align: right; font-size: 12.5px; }
.ganho { color: var(--ganho); font-weight: 600; }
.perda { color: var(--perda); font-weight: 600; }
.sd { color: var(--sem-dado); }
</style>
