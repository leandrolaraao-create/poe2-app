<script setup lang="ts">
// Fase 8: a linha de um número ao longo das fotos. Um número por gráfico, cada um com a sua escala. Foto sem o número
// deixa um buraco na linha (sem dado); ponto vazado = medido com outras contas.
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'

export interface Ponto { id: number; valor?: number; nivel?: number; quando: string; outrasContas: boolean }
const props = defineProps<{ titulo: string; pontos: Ponto[]; alvo?: { valor: number; nome: string }; destaque?: number; casas?: number }>()
const emit = defineEmits<{ (e: 'destaque', i: number | undefined): void; (e: 'escolher', id: number): void }>()

const caixa = ref<HTMLElement>()
const L = ref(400)
const A = 170
const M = { e: 58, d: 14, c: 16, b: 24 }
let ro: ResizeObserver | undefined
onMounted(() => { ro = new ResizeObserver((e) => { const w = e[0]?.contentRect.width; if (w) L.value = Math.round(w) }); if (caixa.value) ro.observe(caixa.value) })
onBeforeUnmount(() => ro?.disconnect())

const fmt = (v: number): string => v.toLocaleString('pt-BR', { maximumFractionDigits: props.casas ?? 0 })
const curto = (v: number): string => v.toLocaleString('pt-BR', Math.abs(v) >= 10000 ? { notation: 'compact', maximumFractionDigits: 1 } : { maximumFractionDigits: 2 })
const comValor = computed(() => props.pontos.filter((p) => p.valor !== undefined))
/** marcas redondas do eixo, começando em zero */
const marcas = computed(() => {
  const max = Math.max(0, ...comValor.value.map((p) => p.valor!), props.alvo?.valor ?? 0)
  if (max <= 0) return [0, 1]
  const cru = max / 3
  const pot = 10 ** Math.floor(Math.log10(cru))
  const passo = [1, 2, 2.5, 5, 10].map((x) => x * pot).find((x) => x >= cru)!
  return Array.from({ length: Math.ceil(max / passo - 1e-9) + 1 }, (_, i) => i * passo)
})
const y = (v: number): number => A - M.b - (v / marcas.value.at(-1)!) * (A - M.b - M.c)
const x = (i: number): number => props.pontos.length < 2 ? (M.e + L.value - M.d) / 2 : M.e + 8 + (i * (L.value - M.d - M.e - 16)) / (props.pontos.length - 1)
const trechos = computed(() => {
  const out: string[] = []
  let t: string[] = []
  props.pontos.forEach((p, i) => { if (p.valor === undefined) { if (t.length > 1) out.push(t.join(' ')); t = [] } else t.push(`${x(i)},${y(p.valor)}`) })
  if (t.length > 1) out.push(t.join(' '))
  return out
})
const ultimo = computed(() => comValor.value.at(-1))
const foco = computed(() => (props.destaque === undefined ? undefined : props.pontos[props.destaque]))
function mover(ev: PointerEvent): void {
  const r = (ev.currentTarget as SVGElement).getBoundingClientRect()
  const px = ev.clientX - r.left
  let m = 0
  props.pontos.forEach((_, i) => { if (Math.abs(x(i) - px) < Math.abs(x(m) - px)) m = i })
  emit('destaque', m)
}
function tecla(ev: KeyboardEvent): void {
  const n = props.pontos.length
  const i = props.destaque ?? n
  if (ev.key === 'ArrowLeft') emit('destaque', Math.max(0, i - 1))
  else if (ev.key === 'ArrowRight') emit('destaque', Math.min(n - 1, i + 1))
  else if (ev.key === 'Enter' && foco.value) emit('escolher', foco.value.id)
  else return
  ev.preventDefault()
}
const rotulo = (p: Ponto): string => (p.nivel !== undefined ? `nível ${p.nivel}` : p.quando)
</script>

<template>
  <div ref="caixa" class="graf">
    <div class="cab"><b>{{ titulo }}</b>
      <span v-if="foco"><i>{{ foco.nivel !== undefined ? `nível ${foco.nivel} · ` : '' }}{{ foco.quando }}{{ foco.outrasContas ? ' · outras contas' : '' }}</i> {{ foco.valor === undefined ? 'sem dado' : fmt(foco.valor) }}</span>
      <span v-else>{{ ultimo ? fmt(ultimo.valor!) : 'sem dado' }}</span></div>
    <svg v-if="pontos.length" :width="L" :height="A" tabindex="0" role="img" :aria-label="`${titulo}: ${pontos.length} fotos. Os valores estão na tabela abaixo.`"
      @pointermove="mover" @pointerleave="emit('destaque', undefined)" @blur="emit('destaque', undefined)" @keydown="tecla" @click="foco && emit('escolher', foco.id)">
      <g v-for="m in marcas" :key="m">
        <line :x1="M.e" :x2="L - M.d" :y1="y(m)" :y2="y(m)" class="grade" />
        <text :x="M.e - 8" :y="y(m) + 4" text-anchor="end">{{ curto(m) }}</text>
      </g>
      <template v-if="alvo">
        <line :x1="M.e" :x2="L - M.d" :y1="y(alvo.valor)" :y2="y(alvo.valor)" class="alvo" />
        <text :x="M.e + 4" :y="y(alvo.valor) - 5 < 10 ? y(alvo.valor) + 13 : y(alvo.valor) - 5">{{ alvo.nome }} {{ fmt(alvo.valor) }}</text>
      </template>
      <line v-if="destaque !== undefined" :x1="x(destaque)" :x2="x(destaque)" :y1="M.c" :y2="A - M.b" class="mira" />
      <polyline v-for="(t, i) in trechos" :key="i" :points="t" class="linha" />
      <template v-for="(p, i) in pontos" :key="p.id">
        <circle v-if="p.valor !== undefined" :cx="x(i)" :cy="y(p.valor)" :r="i === destaque ? 6 : 4" class="ponto" :class="{ oco: p.outrasContas }" />
      </template>
      <text :x="pontos.length < 2 ? x(0) : M.e" :y="A - 6" :text-anchor="pontos.length < 2 ? 'middle' : 'start'">{{ rotulo(pontos[0]!) }}</text>
      <text v-if="pontos.length > 1" :x="L - M.d" :y="A - 6" text-anchor="end">{{ rotulo(pontos.at(-1)!) }}</text>
    </svg>
  </div>
</template>

<style scoped>
.graf { position: relative; border: 1px solid var(--bronze); border-radius: var(--raio-borda); background: var(--pedra-1); padding: 8px 0 2px; min-width: 0; overflow: hidden; }
.cab { display: flex; justify-content: space-between; gap: 10px; white-space: nowrap; padding: 0 14px 2px 12px; }
.cab span { font-weight: 600; }
.cab i { font-style: normal; font-weight: 400; font-size: 11.5px; color: var(--cinza); }
svg { display: block; cursor: pointer; }
svg:focus-visible { outline: 1px solid var(--ouro); outline-offset: -2px; }
text { fill: var(--cinza); font: 11px var(--fonte-corpo); }
.grade { stroke: var(--bronze); stroke-opacity: 0.55; }
.alvo { stroke: var(--cinza); stroke-width: 1.5; stroke-dasharray: 6 4; }
.mira { stroke: var(--cinza); }
.linha { fill: none; stroke: var(--ouro); stroke-width: 2; stroke-linejoin: round; stroke-linecap: round; }
.ponto { fill: var(--ouro); stroke: var(--pedra-1); stroke-width: 2; }
.ponto.oco { fill: var(--pedra-1); stroke: var(--ouro); }
</style>
