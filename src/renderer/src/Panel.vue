<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import type { PanelPayload, PanelRect } from '@shared/ipc'
import { SLOT_PT } from '@shared/sealFormat'
import { panelRows } from '@shared/ranking'

// Janela de análise no overlay: itens avaliados na sessão, por slot, do 1 (melhor) ao pior.
// Uso normal: só desenha, não recebe clique nem foco; a tecla mostra/esconde.
// Modo de ajuste (tecla própria): arrastar pelo título e redimensionar pelas bordas e cantos, com o mouse.
// Mesmo nesse modo a janela não recebe foco, e fora dela o clique continua indo para o jogo.
const panel = ref<PanelPayload>({ visible: false, editing: false, groups: [], errors: [], markers: [], rect: { x: 76, y: 12, w: 22, h: 76 }, skills: [] })
/** retângulo durante o arrasto (antes de salvar) */
const live = ref<PanelRect>()
window.overlay.onPanel((p) => {
  panel.value = p
  if (!p.editing) { live.value = undefined; window.overlay.setInteractive(false) }
})
const rect = computed(() => live.value ?? panel.value.rect)

// Slots escondidos pela pessoa (só nesta sessão). Os botões aparecem só para os slots já analisados.
const hidden = ref(new Set<string>())
function toggleSlot(slot: string): void {
  const h = new Set(hidden.value)
  if (h.has(slot)) h.delete(slot)
  else h.add(slot)
  hidden.value = h
}
const shownGroups = computed(() => panel.value.groups
  .filter((g) => !hidden.value.has(g.slot))
  .map((g) => ({ slot: g.slot, rows: panelRows(g.items) })))
const slotName = (s: string) => SLOT_PT[s] ?? s
// Fora do modo de ajuste, só a área dos botões pega o mouse, e só enquanto ele está em cima.
function btnEnter(): void { if (!panel.value.editing) window.overlay.setInteractive(true) }
function btnLeave(): void { if (!panel.value.editing) window.overlay.setInteractive(false) }

// Rolar sem o modo de ajuste: botões ▲ ▼ (a roda do mouse só no modo de ajuste, para não prender o clique do jogo).
const canScroll = computed(() => more.value || (list.value?.scrollTop ?? 0) > 0)
function scrollBy(dir: number): void {
  const el = list.value
  if (!el) return
  el.scrollTop += dir * el.clientHeight * 0.8
  measure()
}

// Limpar pede dois cliques (o segundo em até 3 s), para um clique sem querer não apagar a sessão.
const confirmClear = ref(false)
let clearTimer: ReturnType<typeof setTimeout> | undefined
function clearClick(): void {
  if (!confirmClear.value) {
    confirmClear.value = true
    clearTimer = setTimeout(() => (confirmClear.value = false), 3000)
    return
  }
  clearTimeout(clearTimer)
  confirmClear.value = false
  hidden.value = new Set()
  window.overlay.clear()
}
function chooseSkill(sk: { group: number; active: number; selected: boolean }): void {
  if (!sk.selected && !panel.value.busy) window.overlay.setSkill(sk.group, sk.active)
}

// "de X para Y" do DPS: número do PoB, em formato curto (12,3 mil)
const compact = new Intl.NumberFormat('pt-BR', { notation: 'compact', maximumFractionDigits: 1 })
const fmt = (n: number | undefined) => (n === undefined ? 'sem dado' : compact.format(n))
const mainSkill = computed(() => panel.value.skills.find((s) => s.selected)?.name)

// Fora do modo interativo a lista não rola (o mouse vai para o jogo): avisa quando tem mais itens escondidos embaixo.
const list = ref<HTMLElement>()
const more = ref(false)
function measure(): void {
  const el = list.value
  more.value = !!el && el.scrollHeight - el.scrollTop - el.clientHeight > 4
}
watch([panel, rect, hidden], () => void nextTick(measure), { deep: true })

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
    <div class="head" @mousedown="start('move', $event)">Análises da sessão<span v-if="mainSkill" class="skillname"> · {{ mainSkill }}</span></div>
    <template v-if="panel.editing">
      <div class="hint">Arraste pelo título para mover; puxe as bordas ou os cantos para mudar o tamanho; role a lista com a roda do mouse. Aperte a tecla de novo para terminar.</div>
      <div v-for="h in HANDLES" :key="h" class="handle" :class="h" @mousedown.stop="start(h, $event)"></div>
    </template>
    <!-- Botões: pegam o clique só enquanto o mouse está em cima deles (o resto da janela deixa o clique ir para o jogo). -->
    <div class="tools" @mouseenter="btnEnter" @mouseleave="btnLeave">
      <div v-if="panel.groups.length || panel.errors.length" class="chips">
        <button class="chip clear" :class="{ confirm: confirmClear }" @click="clearClick">{{ confirmClear ? 'Clique de novo para apagar tudo' : 'Limpar janela' }}</button>
        <button v-if="canScroll" class="chip" title="Rolar para cima" @click="scrollBy(-1)">▲</button>
        <button v-if="canScroll" class="chip" title="Rolar para baixo" @click="scrollBy(1)">▼</button>
      </div>
      <div v-if="panel.groups.length > 1" class="chips">
        <span class="label">Slots:</span>
        <button v-for="g in panel.groups" :key="g.slot" class="chip" :class="{ on: !hidden.has(g.slot) }" @click="toggleSlot(g.slot)">{{ slotName(g.slot) }}</button>
      </div>
      <div v-if="panel.skills.length > 1" class="chips">
        <span class="label">Skill:</span>
        <button v-for="sk in panel.skills" :key="sk.group + '.' + sk.active" class="chip" :class="{ on: sk.selected }" :disabled="!!panel.busy" @click="chooseSkill(sk)">{{ sk.name }}</button>
      </div>
    </div>
    <div v-if="panel.busy" class="busy">{{ panel.busy }}</div>
    <div ref="list" class="list" @scroll="measure">
      <div v-if="panel.groups.length === 0 && panel.errors.length === 0" class="empty">Nenhum item avaliado ainda.</div>
      <div v-for="g in shownGroups" :key="g.slot" class="group">
        <div class="slot">{{ slotName(g.slot) }}</div>
        <template v-for="(row, ri) in g.rows" :key="row.kind === 'item' ? row.item.key : row.kind + ri">
          <div v-if="row.kind === 'sub'" class="sub">{{ row.label }}</div>
          <div v-else-if="row.kind === 'item'" class="entry" :class="[row.item.verdict, row.item.sub]">
            <span class="rank">{{ row.item.rank }}º</span>
            <span class="name">{{ row.item.name }}</span>
            <div v-if="row.item.useNote" class="line use">🔒 {{ row.item.useNote }}</div>
            <div class="line">{{ row.item.seal.join(' · ') }}</div>
            <div v-if="row.item.dpsBefore !== undefined && row.item.dpsAfter !== undefined && row.item.dpsBefore !== row.item.dpsAfter" class="line dps">
              dano: {{ fmt(row.item.dpsBefore) }} → {{ fmt(row.item.dpsAfter) }}
            </div>
          </div>
          <div v-else class="entry unchanged" :title="row.names.join(', ')">
            <span class="rank">{{ row.from === row.to ? row.from + 'º' : row.from + 'º–' + row.to + 'º' }}</span>
            <span class="name">sem mudança ({{ row.names.length }} {{ row.names.length === 1 ? 'item' : 'itens' }})</span>
            <div v-if="panel.editing" class="line">{{ row.names.join(' · ') }}</div>
          </div>
        </template>
      </div>
      <div v-if="hidden.size && shownGroups.length === 0 && panel.groups.length" class="empty">Todos os slots estão desmarcados.</div>
      <div v-if="panel.errors.length" class="group">
        <div class="slot">Sem avaliação</div>
        <div v-for="e in panel.errors" :key="e.at" class="entry erro">
          <span class="name">{{ e.name }}</span>
          <div class="line">{{ e.error }}</div>
        </div>
      </div>
    </div>
    <div v-if="more && !panel.editing" class="more">▼ mais itens abaixo: use o botão ▼ lá em cima</div>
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
  position: absolute; box-sizing: border-box; overflow: hidden; pointer-events: none; display: flex; flex-direction: column;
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
.panel .skillname { font-weight: 400; opacity: 0.8; }
.panel .list { flex: 1 1 auto; min-height: 0; overflow: hidden; }
.panel.editing .list { overflow-y: auto; scrollbar-width: thin; scrollbar-color: #e0b84c rgba(255, 255, 255, 0.08); }
.panel .list::-webkit-scrollbar { width: 8px; }
.panel .list::-webkit-scrollbar-thumb { background: #e0b84c; border-radius: 4px; }
.panel .list::-webkit-scrollbar-track { background: rgba(255, 255, 255, 0.08); }
.panel .tools { pointer-events: auto; align-self: flex-start; max-width: 100%; }
.panel .chips { display: flex; flex-wrap: wrap; gap: 4px; align-items: center; margin-bottom: 6px; }
.panel .chips .label { font-size: 11px; opacity: 0.7; margin-right: 2px; }
.panel .chip { font: 11px system-ui, sans-serif; color: #ccc; background: rgba(255, 255, 255, 0.06); border: 1px solid rgba(255, 255, 255, 0.25); border-radius: 10px; padding: 1px 8px; cursor: pointer; }
.panel .chip.on { color: #fff; background: rgba(224, 184, 76, 0.35); border-color: #e0b84c; }
.panel .chip.clear { color: #ffb0b0; border-color: rgba(255, 90, 90, 0.6); }
.panel .chip.clear.confirm { color: #fff; background: rgba(190, 60, 60, 0.8); border-color: #ff5a5a; }
.panel .chip:disabled { opacity: 0.5; cursor: wait; }
.panel .busy { font-size: 12px; color: #e0b84c; margin-bottom: 4px; }
.panel .more { font-size: 11px; opacity: 0.75; padding-top: 4px; border-top: 1px solid rgba(255, 255, 255, 0.15); }
.panel .line.dps { opacity: 0.75; }
.panel .sub { font-size: 11px; font-weight: 700; color: #e0b84c; margin: 4px 0 3px; }
.panel .entry.depois { opacity: 0.85; }
.panel .line.use { color: #e0b84c; }
.panel .entry.unchanged { border-left-color: #555; opacity: 0.75; }
.panel .group { margin-bottom: 8px; }
.panel .slot { font-size: 11px; text-transform: uppercase; letter-spacing: 0.04em; opacity: 0.7; margin-bottom: 3px; }
.panel .entry { border-left: 4px solid #888; padding: 2px 8px; margin-bottom: 4px; }
.panel .rank { font-weight: 700; margin-right: 6px; }
.panel .name { font-weight: 600; }
.panel .line { opacity: 0.9; font-size: 12px; }
.panel .entry.melhor { border-left-color: #3ccf6e; }
.panel .entry.pior, .panel .entry.erro { border-left-color: #ff5a5a; }
</style>
