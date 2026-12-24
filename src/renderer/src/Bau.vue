<script setup lang="ts">
// Fase 18a: preço de 1 unidade em cima de cada casa da aba especial do baú. Só desenha; o clique só pega na barra.
import { nextTick, ref } from 'vue'
import type { BauPayload } from '@shared/bau'

const b = ref<BauPayload>()
const barra = ref<HTMLElement>()
let ultima = ''
function area(): void {
  const r = b.value?.visivel ? barra.value?.getBoundingClientRect() : undefined
  const rects = r && r.width > 0 ? [{ x: Math.floor(r.left), y: Math.floor(r.top), w: Math.ceil(r.width), h: Math.ceil(r.height) }] : []
  const k = JSON.stringify(rects)
  if (k === ultima) return
  ultima = k
  window.overlay.bauArea(rects)
}
window.overlay.onBau((p) => { b.value = p; void nextTick(area) })
window.addEventListener('resize', area)
const acao = (a: 'fechar' | 'ajustar'): void => window.overlay.bauAcao(a)
const escolher = (aba: string, sub?: string): void => window.overlay.bauAba(aba, sub)
</script>

<template>
  <div v-if="b?.visivel" class="bau">
    <div v-for="(c, i) in b.casas" :key="i" class="casa" :class="[c.moeda ?? 'sem', { some: c.some }]" :style="{ left: c.x + 'px', top: c.y + 'px', width: c.l + 'px', height: c.a + 'px' }">
      <span :style="{ fontSize: Math.max(9, Math.min(15, c.a * 0.21)) + 'px' }">{{ c.texto }}</span>
    </div>
    <div ref="barra" class="barra">
      <div class="linha topo"><strong>Preços do baú</strong><button @click="acao('ajustar')">Ajustar posição</button><button @click="acao('fechar')">Fechar</button></div>
      <div class="linha">
        <button v-for="a in b.abas" :key="a.id" :class="{ on: a.id === b.aba }" @click="escolher(a.id)">{{ a.nome }}</button>
      </div>
      <div v-if="b.subs.length" class="linha">
        <button v-for="s in b.subs" :key="s.id" :class="{ on: s.id === b.sub }" @click="escolher(b.aba, s.id)">{{ s.nome }}</button>
      </div>
      <div v-if="b.ajuste" class="passo">
        <strong>Ajuste {{ b.ajuste.passo }} de 2.</strong> Abra no baú a aba marcada acima, pare o mouse no meio da casa de
        <strong>{{ b.ajuste.casa }}</strong> ({{ b.ajuste.onde }}) e aperte <strong>{{ b.ajuste.tecla }}</strong>.
      </div>
      <div v-if="b.aviso" class="aviso">{{ b.aviso }}</div>
      <div class="rodape">{{ b.rodape }}</div>
    </div>
  </div>
</template>

<style>
.bau .casa { position: absolute; box-sizing: border-box; display: flex; align-items: flex-end; justify-content: center; pointer-events: none; }
.bau .casa span { font: 700 12px/1.25 Inter, system-ui, sans-serif; white-space: nowrap; padding: 0 3px; border-radius: 3px; background: rgba(11, 10, 9, 0.88); color: #ECE3D0; }
.bau .casa.divine span { color: #0B0A09; background: #E8CD8E; }
.bau .casa.sem span { color: #A39886; }
.bau .casa.some span { opacity: 0.75; }
.bau .barra {
  position: absolute; left: 50%; top: 10px; transform: translateX(-50%); width: 27%; min-width: 320px; box-sizing: border-box; padding: 8px 10px;
  background: rgba(21, 18, 15, 0.96); border: 1px solid #4A3B2A; border-radius: 4px; color: #ECE3D0; font: 400 13px/1.4 Inter, system-ui, sans-serif;
}
.bau .linha { display: flex; flex-wrap: wrap; gap: 4px; margin-bottom: 6px; }
.bau .topo strong { flex: 1; color: #E8CD8E; }
.bau button { font: 500 12px Inter, system-ui, sans-serif; color: #ECE3D0; background: #201B17; border: 1px solid #4A3B2A; border-radius: 4px; padding: 3px 8px; cursor: pointer; }
.bau button:hover { border-color: #C9A45C; }
.bau button.on { background: #C9A45C; color: #0B0A09; border-color: #C9A45C; }
.bau .passo { border-left: 3px solid #C9A45C; padding: 2px 8px; margin-bottom: 6px; }
.bau .aviso { color: #F2884B; margin-bottom: 4px; }
.bau .rodape { color: #A39886; font-size: 11px; }
</style>
