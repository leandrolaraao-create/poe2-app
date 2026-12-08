<script setup lang="ts">
import { computed, ref } from 'vue'
import type { PanelPayload, PanelRect } from '@shared/ipc'
import { SLOT_PT } from '@shared/sealFormat'

// Janela de análise no overlay: itens avaliados na sessão, por slot, do 1 (melhor) ao pior.
// Uso normal: só desenha, não recebe clique nem foco; a tecla mostra/esconde.
// Modo de ajuste (tecla própria): arrastar pelo título e redimensionar pelas bordas e cantos, com o mouse.
// Mesmo nesse modo a janela não recebe foco, e fora dela o clique continua indo para o jogo.
const panel = ref<PanelPayload>({ visible: false, editing: false, groups: [], errors: [], markers: [], rect: { x: 76, y: 12, w: 22, h: 76 } })
/** retângulo durante o arrasto (antes de salvar) */
const live = ref<PanelRect>()
window.overlay.onPanel((p) => {
  panel.value = p
  if (!p.editing) { live.value = undefined; window.overlay.setInteractive(false) }
})
const rect = computed(() => live.value ?? panel.value.rect)

type Handle = 'move' | 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw'
const HANDLES: Handle[] = ['n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw']
let drag: { h: Handle; x0: number; y0: number; r0: PanelRect } | undefined

function enter(): void { if (panel.value.editing) window.overlay.setInteractive(true) }
function leave(): void { if (panel.value.editing && !drag) window.overlay.setInteractive(false) }

function start(h: Handle, ev: MouseEvent): void {
  if (!panel.value.editing) return
  ev.preventDefault()
  drag = { h, x0: ev.clientX, y0: ev.clientY, r0: { ...rect.value } }
  window.addEventListener('mousemove', move)
  window.addEventListener('mouseup', stop)
}

function move(ev: MouseEvent): void {
  if (!drag) return
  const dx = ((ev.clientX - drag.x0) / window.innerWidth) * 100
  const dy = ((ev.clientY - drag.y0) / window.innerHeight) * 100
  const r = { ...drag.r0 }
  const h = drag.h
  if (h === 'move') { r.x += dx; r.y += dy }
  if (h.includes('e')) r.w += dx
  if (h.includes('s')) r.h += dy
  if (h.includes('w')) { r.x += dx; r.w -= dx }
  if (h.includes('n')) { r.y += dy; r.h -= dy }
  // limites: tamanho mínimo legível e sempre dentro da tela do jogo (o app confere de novo ao salvar)
  r.w = Math.min(60, Math.max(10, r.w))
  r.h = Math.min(95, Math.max(15, r.h))
  r.x = Math.min(100 - r.w, Math.max(0, r.x))
  r.y = Math.min(100 - r.h, Math.max(0, r.y))
  live.value = r
}

function stop(): void {
  window.removeEventListener('mousemove', move)
  window.removeEventListener('mouseup', stop)
  drag = undefined
  if (live.value) window.overlay.saveRect({ ...live.value })
}
</script>

<template>
  <!-- Número do rank onde o mouse estava na tecla. Some com a tecla de limpar (o app não sabe se o item mudou de lugar). -->
  <div v-for="(m, i) in panel.markers" :key="i" class="marker" :class="m.verdict" :style="{ left: m.x - 22 + 'px', top: m.y - 22 + 'px' }">{{ m.label }}</div>
  <div
    v-if="panel.visible"
    class="panel"
    :class="{ editing: panel.editing }"
    :style="{ left: rect.x + '%', top: rect.y + '%', width: rect.w + '%', [panel.editing ? 'height' : 'maxHeight']: rect.h + '%' }"
    @mouseenter="enter"
    @mouseleave="leave"
  >
    <div class="head" @mousedown="start('move', $event)">Análises da sessão</div>
    <div v-if="panel.editing" class="hint">Arraste pelo título para mover; puxe as bordas ou os cantos para mudar o tamanho. Aperte a tecla de ajuste de novo para terminar.</div>
    <template v-if="panel.editing">
      <div v-for="h in HANDLES" :key="h" class="handle" :class="h" @mousedown.stop="start(h, $event)"></div>
    </template>
    <div v-if="panel.groups.length === 0 && panel.errors.length === 0" class="empty">Nenhum item avaliado ainda.</div>
    <div v-for="g in panel.groups" :key="g.slot" class="group">
      <div class="slot">{{ SLOT_PT[g.slot] ?? g.slot }}</div>
      <div v-for="it in g.items" :key="it.key" class="entry" :class="it.verdict">
        <span class="rank">{{ it.rank }}º</span>
        <span class="name">{{ it.name }}</span>
        <div class="line">{{ it.seal.join(' · ') }}</div>
      </div>
    </div>
    <div v-if="panel.errors.length" class="group">
      <div class="slot">Sem avaliação</div>
      <div v-for="e in panel.errors" :key="e.at" class="entry erro">
        <span class="name">{{ e.name }}</span>
        <div class="line">{{ e.error }}</div>
      </div>
    </div>
  </div>
</template>

<style>
.marker {
  position: absolute; min-width: 18px; height: 18px; padding: 0 4px; border-radius: 9px; pointer-events: none; text-align: center;
  font: 700 12px/18px system-ui, sans-serif; color: #fff; background: rgba(60, 60, 68, 0.95); border: 1px solid rgba(255, 255, 255, 0.5);
}
.marker.melhor { background: rgba(40, 150, 80, 0.95); }
.marker.pior, .marker.erro { background: rgba(190, 60, 60, 0.95); }
.panel {
  position: absolute; box-sizing: border-box; overflow: hidden; pointer-events: none;
  padding: 8px 10px; border-radius: 8px; background: rgba(24, 24, 30, 0.9); color: #fff; font: 13px system-ui, sans-serif;
}
.panel .head { font-weight: 700; margin-bottom: 6px; }
.panel.editing { pointer-events: auto; outline: 2px dashed #e0b84c; }
.panel.editing .head { cursor: move; background: rgba(224, 184, 76, 0.25); padding: 2px 4px; border-radius: 4px; }
.panel .hint { font-size: 11px; color: #e0b84c; margin-bottom: 6px; }
.panel .handle { position: absolute; background: transparent; }
.panel .handle.n, .panel .handle.s { left: 8px; right: 8px; height: 8px; cursor: ns-resize; }
.panel .handle.e, .panel .handle.w { top: 8px; bottom: 8px; width: 8px; cursor: ew-resize; }
.panel .handle.n { top: 0; } .panel .handle.s { bottom: 0; } .panel .handle.e { right: 0; } .panel .handle.w { left: 0; }
.panel .handle.ne, .panel .handle.nw, .panel .handle.se, .panel .handle.sw { width: 14px; height: 14px; background: #e0b84c; border-radius: 3px; }
.panel .handle.ne { top: 0; right: 0; cursor: nesw-resize; } .panel .handle.sw { bottom: 0; left: 0; cursor: nesw-resize; }
.panel .handle.nw { top: 0; left: 0; cursor: nwse-resize; } .panel .handle.se { bottom: 0; right: 0; cursor: nwse-resize; }
.panel .empty { opacity: 0.7; }
.panel .group { margin-bottom: 8px; }
.panel .slot { font-size: 11px; text-transform: uppercase; letter-spacing: 0.04em; opacity: 0.7; margin-bottom: 3px; }
.panel .entry { border-left: 4px solid #888; padding: 2px 8px; margin-bottom: 4px; }
.panel .rank { font-weight: 700; margin-right: 6px; }
.panel .name { font-weight: 600; }
.panel .line { opacity: 0.9; font-size: 12px; }
.panel .entry.melhor { border-left-color: #3ccf6e; }
.panel .entry.pior, .panel .entry.erro { border-left-color: #ff5a5a; }
</style>
