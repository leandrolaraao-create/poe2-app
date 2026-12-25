<script setup lang="ts">
import { gemPt } from '@shared/gemNames'
import { computed, nextTick, ref, watch } from 'vue'
import type { PanelPayload, PanelRect } from '@shared/ipc'
import { SLOT_PT } from '@shared/sealFormat'
import { panelRows } from '@shared/ranking'
import { lineIcon, lineTone, slotIcon, STAT_ICON } from './icons'
import { groupChanges, type ChangeGroup } from '@shared/changeGroups'
import { isDpsLine, type SkillDps } from '@shared/evaluate'
import Bolsa from './Bolsa.vue'
import './theme/tokens.css'

const GROUP_ICON: Record<ChangeGroup, string> = { ataque: STAT_ICON.dps!, defesa: STAT_ICON.armadura!, resist: STAT_ICON.resist!, atributos: STAT_ICON.atributo! }

// Janela de análise no overlay: itens avaliados na sessão, por slot, do 1 (melhor) ao pior.
// Uso normal: só desenha, não recebe clique nem foco; a tecla mostra/esconde.
// Modo de ajuste (tecla própria): arrastar pelo título e redimensionar pelas bordas e cantos, com o mouse.
// Mesmo nesse modo a janela não recebe foco, e fora dela o clique continua indo para o jogo.
const panel = ref<PanelPayload>({ visible: false, editing: false, groups: [], errors: [], markers: [], rect: { x: 76, y: 12, w: 22, h: 76 }, skills: [] })
/** retângulo durante o arrasto (antes de salvar) */
const live = ref<PanelRect>()
window.overlay.onPanel((p) => {
  panel.value = p
  if (!p.editing) live.value = undefined
  void nextTick(sendHitAreas)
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
  .map((g) => ({ slot: g.slot, slotLabels: g.slotLabels, rows: panelRows(g.items) })))
const slotName = (s: string) => SLOT_PT[s] ?? s
// Onde a janela pega o clique: fora do modo de ajuste, só a área dos botões; no modo de ajuste, a janela inteira.
// O app olha a posição do mouse e liga o clique só com ele em cima dessas áreas (o resto vai para o jogo).
type Handle = 'move' | 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw'
let drag: { h: Handle; x0: number; y0: number; r0: PanelRect } | undefined
let lastHit = ''
/** ✕ de um item: sai da lista (e o número dele some do jogo) */
function close(keys: string[]): void {
  window.overlay.removeItems(keys)
}
function sendHitAreas(): void {
  const els = panel.value.editing ? Array.from(document.querySelectorAll('.panel')) : Array.from(document.querySelectorAll('.panel .tools, .panel .close, .panel .teclas .x'))
  // botão ✕ fora da parte visível da lista (rolagem) não pega clique
  const box = document.querySelector('.panel .list')?.getBoundingClientRect()
  const rects = els.map((el) => ({ el, r: el.getBoundingClientRect() }))
    .filter(({ el, r }) => r.width > 0 && r.height > 0 && (!el.classList.contains('close') || !box || (r.top >= box.top && r.bottom <= box.bottom)))
    .map(({ r }) => r)
    .map((r) => ({ x: Math.floor(r.left) - 2, y: Math.floor(r.top) - 2, w: Math.ceil(r.width) + 4, h: Math.ceil(r.height) + 4 }))
  const key = JSON.stringify([rects, !!drag])
  if (key === lastHit) return
  lastHit = key
  window.overlay.setHitAreas(rects, !!drag)
}
// o tamanho dos botões muda com o texto, a lista e a janela: confere sempre (barato)
setInterval(sendHitAreas, 250)
window.addEventListener('resize', sendHitAreas)
function btnEnter(): void { /* o app decide pelo cursor */ }
function btnLeave(): void { /* o app decide pelo cursor */ }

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
function toggleTrack(sk: { name: string; tracked: boolean }): void {
  if (!panel.value.busy) window.overlay.trackSkill(sk.name, !sk.tracked)
}
function chooseSkill(sk: { group: number; active: number; selected: boolean }): void {
  if (!sk.selected && !panel.value.busy) window.overlay.setSkill(sk.group, sk.active)
}

// "de X para Y" do DPS: número do PoB, em formato curto (12,3 mil)
const compact = new Intl.NumberFormat('pt-BR', { notation: 'compact', maximumFractionDigits: 1 })
const fmt = (n: number | undefined) => (n === undefined ? 'sem dado' : compact.format(n))
const bandsOf = (lines: string[]) => groupChanges(lines.filter((l) => !isDpsLine(l)))
const pct = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1, signDisplay: 'always' })
function skillDelta(k: SkillDps): string {
  if (k.before === undefined || k.after === undefined) return 'sem dado'
  if (Math.abs(k.after - k.before) < 1e-6) return 'igual'
  return k.pct === undefined ? '' : pct.format(k.pct).replace('-', '−') + '%'
}
const dpsTone = (a?: number, b?: number) => (a === undefined || b === undefined ? '' : b > a ? 'ganho' : b < a ? 'perda' : '')
const mainSkill = computed(() => panel.value.skills.find((s) => s.selected)?.name)
// U5 (Leandro 17/12): por padrão a janela mostra só o veredito e 1 ou 2 motivos; a conta inteira e a escolha das
// habilidades ficam atrás de dois botões (lembrados entre sessões).
const detalhes = ref(localStorage.getItem('painelDetalhes') === '1')
const verSkills = ref(localStorage.getItem('painelSkills') === '1')
/** U5: faixa de teclas, à vista até a pessoa fechar */
const verTeclas = ref(localStorage.getItem('painelTeclas') !== '0')
watch(verTeclas, (v) => localStorage.setItem('painelTeclas', v ? '1' : '0'))
// fase 7: a mesma lista por destino (o que fazer com cada item da bolsa)
const verBolsa = ref(localStorage.getItem('painelBolsa') === '1')
watch(verBolsa, (v) => { localStorage.setItem('painelBolsa', v ? '1' : '0'); void nextTick(measure) })
watch(detalhes, (v) => { localStorage.setItem('painelDetalhes', v ? '1' : '0'); void nextTick(measure) })
watch(verSkills, (v) => { localStorage.setItem('painelSkills', v ? '1' : '0'); void nextTick(measure) })

// Fora do modo interativo a lista não rola (o mouse vai para o jogo): avisa quando tem mais itens escondidos embaixo.
const list = ref<HTMLElement>()
const more = ref(false)
function measure(): void {
  const el = list.value
  more.value = !!el && el.scrollHeight - el.scrollTop - el.clientHeight > 4
}
watch([panel, rect, hidden], () => void nextTick(measure), { deep: true })

const HANDLES: Handle[] = ['n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw']

function enter(): void { /* o app decide pelo cursor */ }
function leave(): void { /* o app decide pelo cursor */ }

function start(h: Handle, ev: MouseEvent): void {
  if (!panel.value.editing) return
  ev.preventDefault()
  drag = { h, x0: ev.clientX, y0: ev.clientY, r0: { ...rect.value } }
  window.addEventListener('mousemove', move)
  window.addEventListener('mouseup', stop)
  sendHitAreas()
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
  sendHitAreas()
  if (live.value) window.overlay.saveRect({ ...live.value })
}
</script>
<template>
  <!-- Número do rank onde o mouse estava na tecla. Some com a tecla de limpar (o app não sabe se o item mudou de lugar). -->
  <div v-for="(m, i) in panel.markers" :key="i" class="marker" :class="[m.verdict, m.destino && 'd-' + m.destino]" :style="{ left: m.x - 22 + 'px', top: m.y - 22 + 'px' }">{{ m.label }}</div>
  <div
    v-if="panel.visible"
    class="panel"
    :class="{ editing: panel.editing }"
    :style="{ left: rect.x + '%', top: rect.y + '%', width: rect.w + '%', [panel.editing ? 'height' : 'maxHeight']: rect.h + '%' }"
    @mouseenter="enter"
    @mouseleave="leave"
  >
    <div class="head" @mousedown="start('move', $event)">
      <svg class="gem" viewBox="0 0 24 24"><path d="M12 2l7 4v9l-7 7-7-7V6z" fill="#8E1B13" stroke="#C9A45C" stroke-width="1.4" /><path d="M12 6l4 2.5v5L12 17l-4-3.5v-5z" fill="#D9503C" /></svg>
      <div class="titles">
        <div class="title">Análises da sessão</div>
        <div v-if="mainSkill" class="subtitle">Dano por segundo de <b>{{ gemPt(mainSkill) }}</b></div>
        <div v-if="detalhes && panel.order?.length" class="subtitle">ordem: não quebra › {{ panel.order.join(' › ') }}</div>
        <div v-if="detalhes && panel.alvo" class="subtitle">alvo: {{ panel.alvo }}</div>
      </div>
    </div>
    <!-- U5: faixa de teclas (some no ✕; volta em Detalhes) e dica do modo de mover e rolar -->
    <div v-if="panel.teclas?.length && (verTeclas || detalhes) && !panel.editing" class="teclas" @mouseenter="btnEnter" @mouseleave="btnLeave">
      <span v-for="t in panel.teclas" :key="t.nome"><kbd>{{ t.tecla }}</kbd> {{ t.nome }}</span>
      <button v-if="verTeclas" class="x" title="esconder as teclas (voltam com Detalhes)" @click="verTeclas = false">✕</button>
    </div>
    <template v-if="panel.editing">
      <div class="hint">Arraste pelo título para mover; puxe as bordas ou os cantos para mudar o tamanho; role com a roda do mouse. Aperte a tecla de novo para terminar.</div>
      <div v-for="h in HANDLES" :key="h" class="handle" :class="h" @mousedown.stop="start(h, $event)"></div>
    </template>
    <!-- Botões: pegam o clique só enquanto o mouse está em cima deles (o resto da janela deixa o clique ir para o jogo). -->
    <div class="tools" @mouseenter="btnEnter" @mouseleave="btnLeave">
      <div v-if="panel.groups.length > 1 && !verBolsa" class="chips">
        <button v-for="g in panel.groups" :key="g.slot" class="chip slotchip" :class="{ on: !hidden.has(g.slot) }" :title="slotName(g.slot)" @click="toggleSlot(g.slot)">
          <svg viewBox="0 0 24 24"><path :d="slotIcon(g.slot)" /></svg>{{ slotName(g.slot) }}
        </button>
      </div>
      <div v-if="panel.skills.length > 1 && (verSkills || panel.editing)" class="chips">
        <span class="rowlabel">Principal</span>
        <button v-for="sk in panel.skills" :key="sk.group + '.' + sk.active" class="chip" :class="{ on: sk.selected }" :disabled="!!panel.busy" @click="chooseSkill(sk)">
          <svg viewBox="0 0 24 24"><path :d="STAT_ICON.dps" /></svg>{{ gemPt(sk.name) }}
        </button>
      </div>
      <div v-if="panel.skills.length > 1 && (verSkills || panel.editing)" class="chips">
        <span class="rowlabel">Acompanhar</span>
        <button v-for="sk in panel.skills" :key="'t' + sk.group + '.' + sk.active" class="chip track" :class="{ on: sk.tracked || sk.selected }" :disabled="!!panel.busy || sk.selected" :title="sk.selected ? 'principal: sempre aparece' : ''" @click="toggleTrack(sk)">
          <span class="box">{{ sk.selected ? '★' : sk.tracked ? '✓' : '' }}</span>{{ gemPt(sk.name) }}
        </button>
      </div>
      <div v-if="panel.groups.length || panel.errors.length" class="chips actions">
        <button class="chip" :class="{ on: verBolsa }" title="mostra o que fazer com cada item: upgrade, base, vender ou jogar fora" @click="verBolsa = !verBolsa">⚖ Bolsa</button>
 <button class="chip" :class="{ on: detalhes }" title="mostra a conta inteira de cada item (ganha/perde, outros efeitos)" @click="detalhes = !detalhes">{{ detalhes ? '▾' : '▸' }} Detalhes</button>
        <button v-if="panel.skills.length > 1" class="chip" :class="{ on: verSkills }" title="trocar a habilidade principal ou acompanhar outras" @click="verSkills = !verSkills">{{ verSkills ? '▾' : '▸' }} Habilidades</button>
        <button class="chip clear" :class="{ confirm: confirmClear }" @click="clearClick">{{ confirmClear ? 'Clique de novo para apagar tudo' : 'Limpar' }}</button>
        <button v-if="canScroll" class="chip icon" title="Rolar para cima" @click="scrollBy(-1)">▲</button>
        <button v-if="canScroll" class="chip icon" title="Rolar para baixo" @click="scrollBy(1)">▼</button>
      </div>
    </div>
    <div v-if="panel.busy" class="busy">{{ panel.busy }}</div>
    <div ref="list" class="list" @scroll="measure">
      <div v-if="panel.groups.length === 0 && panel.errors.length === 0" class="empty">Nenhum item avaliado ainda. Aperte Ctrl+C num item no jogo.</div>
      <Bolsa v-if="verBolsa" :grupos="panel.bolsa ?? []" @fechar="close" />
      <template v-else>
      <section v-for="g in shownGroups" :key="g.slot" class="group">
        <header class="slot">
          <svg viewBox="0 0 24 24"><path :d="slotIcon(g.slot)" /></svg>
          <span>{{ slotName(g.slot) }}</span>
          <span v-if="g.slotLabels?.length" class="slotord" title="critério próprio deste slot (vem antes dos gerais)">› {{ g.slotLabels.join(' › ') }}</span>
        </header>
        <template v-for="(row, ri) in g.rows" :key="row.kind === 'item' ? row.item.key : row.kind + ri">
          <div v-if="row.kind === 'sub'" class="sub" :class="row.sub">
            <svg v-if="row.sub === 'futuro'" viewBox="0 0 24 24"><path :d="STAT_ICON.cadeado" /></svg>
            <svg v-else-if="row.sub === 'pior'" viewBox="0 0 24 24"><path :d="STAT_ICON.aviso" /></svg>
            <span v-else class="dot"></span>
            {{ row.label }}
          </div>
          <div v-else-if="row.kind === 'item'" class="entry" :class="[row.item.verdict, row.item.sub]">
            <div class="top">
              <span class="rank" :class="'r' + Math.min(row.item.rank, 3)">{{ row.item.rank }}</span>
              <span class="name">{{ row.item.name }}</span>
              <span v-if="row.item.nota" class="nota" :title="row.item.notaConta">{{ row.item.nota }}</span>
              <button class="close" title="Tirar este item da lista" @click="close([row.item.key])">✕</button>
            </div>
            <div class="veredito" :class="row.item.sub">
              <span class="vpal">{{ row.item.sub === 'agora' ? '▲' : row.item.sub === 'pior' ? '▼' : row.item.sub === 'futuro' ? '🔒' : '◆' }} {{ row.item.veredito }}</span>
              <span v-if="row.item.motivos.length" class="vmot">{{ row.item.motivos.join(' · ') }}</span>
            </div>
            <template v-if="detalhes">
            <div v-if="row.item.useNote" class="lock"><svg viewBox="0 0 24 24"><path :d="STAT_ICON.cadeado" /></svg>{{ row.item.useNote }}<span class="if"> · números "se pudesse usar"</span></div>
            <div v-if="row.item.skills.length" class="skills">
              <div v-for="k in row.item.skills" :key="k.name" class="skill" :class="[dpsTone(k.before, k.after), { main: k.main }]">
                <span class="sname">{{ gemPt(k.name) ?? 'habilidade principal' }}<span v-if="k.main" class="star" title="habilidade principal: o ranking usa esta">★</span></span>
                <span class="sval">{{ k.before !== undefined && k.before === k.after ? fmt(k.before) : fmt(k.before) + ' → ' + fmt(k.after) }}</span>
                <span class="spct">{{ skillDelta(k) }}</span>
              </div>
            </div>
            <template v-for="bs in [bandsOf(row.item.changes)]" :key="'b'">
              <div v-if="bs.length" class="bands" :class="{ one: !bs.some((x) => x.gains.length) || !bs.some((x) => x.losses.length) }">
                <div class="bandhead">
                  <span class="cathead">categoria</span>
                  <span v-if="bs.some((x) => x.gains.length)" class="g">▲ Ganha</span>
                  <span v-if="bs.some((x) => x.losses.length)" class="p">▼ Perde</span>
                </div>
                <div v-for="cg in bs" :key="cg.group" class="band" :class="cg.group">
                  <span class="cglabel" :title="cg.label"><svg viewBox="0 0 24 24"><path :d="GROUP_ICON[cg.group]" /></svg>{{ cg.label }}</span>
                  <span v-if="bs.some((x) => x.gains.length)" class="col">
                    <span v-for="(l, li) in cg.gains" :key="li" class="stat" :class="lineTone(l)"><svg viewBox="0 0 24 24"><path :d="lineIcon(l)" /></svg>{{ l }}</span>
                  </span>
                  <span v-if="bs.some((x) => x.losses.length)" class="col loss">
                    <span v-for="(l, li) in cg.losses" :key="li" class="stat" :class="lineTone(l)"><svg viewBox="0 0 24 24"><path :d="lineIcon(l)" /></svg>{{ l.replace(/^⚠\s*/, '') }}</span>
                  </span>
                </div>
              </div>
            </template>
            <div v-if="row.item.others.length" class="others">
              <div class="othead">Outros efeitos (fora das contas)</div>
              <div v-for="(o, oi) in row.item.others" :key="oi" class="other"><span class="mod">{{ o.split(' · ')[0] }}</span><span class="why">{{ o.split(' · ').slice(1).join(' · ') }}</span></div>
            </div>
            <div v-if="bandsOf(row.item.changes).length === 0 && !row.item.others.length" class="stats"><span class="stat">sem mudança</span></div>
            </template>
          </div>
          <div v-else class="entry unchanged" :title="row.names.join(', ')">
            <div class="top">
              <span class="rank">{{ row.from === row.to ? row.from : row.from + '–' + row.to }}</span>
              <span class="name muted">sem mudança · {{ row.names.length }} {{ row.names.length === 1 ? 'item' : 'itens' }}</span>
              <button class="close" :title="row.names.length === 1 ? 'Tirar este item da lista' : 'Tirar estes itens da lista'" @click="close(row.keys)">✕</button>
            </div>
            <div v-if="panel.editing" class="names">{{ row.names.join(' · ') }}</div>
          </div>
        </template>
      </section>
      <div v-if="hidden.size && shownGroups.length === 0 && panel.groups.length" class="empty">Todas as partes do equipamento estão desmarcadas.</div>
      <section v-if="panel.errors.length" class="group">
        <header class="slot"><svg viewBox="0 0 24 24"><path :d="STAT_ICON.aviso" /></svg><span>Sem avaliação</span></header>
        <div v-for="e in panel.errors" :key="e.at" class="entry erro">
          <div class="top"><span class="name">{{ e.name }}</span></div>
          <div class="stats"><span class="stat perda">{{ e.error }}</span></div>
        </div>
      </section>
      </template>
    </div>
    <div v-if="more && !panel.editing" class="more">▼ mais itens abaixo · use o botão ▼</div>
  </div>
</template>

<style>
.marker {
  position: absolute; min-width: 20px; height: 20px; padding: 0 5px; border-radius: 10px; pointer-events: none; text-align: center; box-sizing: border-box;
  font: 700 12px/18px var(--fonte-corpo); font-variant-numeric: tabular-nums; color: var(--pedra-0);
  background: var(--ouro); border: 1px solid var(--ouro-claro); box-shadow: 0 0 0 2px rgba(11, 10, 9, 0.7);
}
.marker.pior, .marker.erro { background: var(--perda); border-color: #ffc2a0; }
.marker.misto, .marker.igual, .marker.sem-dado { background: var(--cinza); border-color: var(--pergaminho); }
/* fase 7: a cor do destino vale mais que a do veredito */
.marker.d-upgrade { background: var(--ganho); border-color: #cfe8c4; }
.marker.d-base { background: #7fb8e8; border-color: #cfe6f8; }
.marker.d-vender { background: var(--ouro); border-color: var(--ouro-claro); }
.marker.d-lixo { background: var(--perda); border-color: #ffc2a0; }
.marker.d-sem-preco, .marker.d-sem-dado, .marker.d-pendente { background: var(--cinza); border-color: var(--pergaminho); }

.panel {
  position: absolute; box-sizing: border-box; overflow: hidden; pointer-events: none; display: flex; flex-direction: column;
  padding: 0 0 8px; border-radius: var(--raio-borda); color: var(--pergaminho); font: 13px var(--fonte-corpo); font-variant-numeric: tabular-nums;
  background: linear-gradient(180deg, rgba(32, 27, 23, 0.97) 0, var(--overlay-bg) 64px);
  border: 1px solid var(--bronze); border-top: 2px solid var(--ouro);
}
.panel svg { width: 14px; height: 14px; fill: none; stroke: currentColor; stroke-width: 1.6; stroke-linecap: round; stroke-linejoin: round; flex: none; }
.panel .head { display: flex; align-items: center; gap: 8px; padding: 8px 10px 6px; }
.panel .head .gem { width: 22px; height: 22px; stroke: none; }
.panel .head .gem path { stroke-width: 1.4; }
.panel .title { font: 700 14px var(--fonte-titulo); color: var(--ouro-claro); letter-spacing: 0.04em; }
.panel .subtitle { font-size: 11px; color: var(--cinza); }
.panel .subtitle b { color: var(--pergaminho); font-weight: 600; }
.panel.editing { pointer-events: auto; outline: 2px dashed var(--ouro); }
.panel.editing .head { cursor: move; background: rgba(201, 164, 92, 0.12); }
.panel .hint { font-size: 11px; color: var(--ouro); padding: 0 10px 6px; }
.panel .handle { position: absolute; background: transparent; }
.panel .handle.n, .panel .handle.s { left: 8px; right: 8px; height: 8px; cursor: ns-resize; }
.panel .handle.e, .panel .handle.w { top: 8px; bottom: 8px; width: 8px; cursor: ew-resize; }
.panel .handle.n { top: 0; } .panel .handle.s { bottom: 0; } .panel .handle.e { right: 0; } .panel .handle.w { left: 0; }
.panel .handle.ne, .panel .handle.nw, .panel .handle.se, .panel .handle.sw { width: 12px; height: 12px; background: var(--ouro); border-radius: 2px; }
.panel .handle.ne { top: 0; right: 0; cursor: nesw-resize; } .panel .handle.sw { bottom: 0; left: 0; cursor: nesw-resize; }
.panel .handle.nw { top: 0; left: 0; cursor: nwse-resize; } .panel .handle.se { bottom: 0; right: 0; cursor: nwse-resize; }

.panel .tools { pointer-events: auto; align-self: stretch; padding: 0 10px; }
.panel .chips { display: flex; flex-wrap: wrap; gap: 4px; align-items: center; margin-bottom: 5px; }
.panel .chip {
  display: inline-flex; align-items: center; gap: 4px; font: 500 11px var(--fonte-corpo); color: var(--cinza); cursor: pointer;
  background: var(--pedra-2); border: 1px solid var(--bronze); border-radius: var(--raio-borda); padding: 2px 7px;
}
.panel .chip:hover { color: var(--pergaminho); border-color: var(--ouro); }
.panel .chip.on { color: var(--ouro-claro); border-color: var(--ouro); background: rgba(201, 164, 92, 0.16); }
.panel .rowlabel { font-size: 9.5px; font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase; color: var(--cinza); width: 74px; }
.panel .chip.track .box { display: inline-flex; align-items: center; justify-content: center; width: 10px; height: 10px; border: 1px solid currentColor; border-radius: 2px; font-size: 9px; line-height: 1; }
.panel .chip.icon { padding: 2px 6px; }
.panel .chip.clear { color: #f3a98b; }
.panel .chip.clear.confirm { color: #fff; background: var(--sangue); border-color: #e2554c; }
.panel .chip:disabled { opacity: 0.5; cursor: wait; }
.panel .chip.track.on:disabled { opacity: 0.85; cursor: default; }
.panel .busy { font-size: 12px; color: var(--ouro); padding: 0 10px 4px; }

.panel .list { flex: 1 1 auto; min-height: 0; overflow: hidden; padding: 0 10px; }
.panel.editing .list { overflow-y: auto; scrollbar-width: thin; scrollbar-color: var(--ouro) rgba(255, 255, 255, 0.06); }
.panel .list::-webkit-scrollbar { width: 8px; }
.panel .list::-webkit-scrollbar-thumb { background: var(--ouro); border-radius: 4px; }
.panel .list::-webkit-scrollbar-track { background: rgba(255, 255, 255, 0.06); }
.panel .empty { color: var(--cinza); padding: 4px 0; }

.panel .group { margin: 4px 0 10px; }
.panel .slot {
  display: flex; align-items: center; gap: 6px; padding: 4px 0 3px; margin-bottom: 4px; border-bottom: 1px solid var(--bronze);
  font: 600 12px var(--fonte-titulo); color: var(--ouro-claro); letter-spacing: 0.06em; text-transform: uppercase;
}
.panel .slot .slotord { margin-left: auto; font: 500 10.5px var(--fonte-corpo); color: var(--ouro); text-transform: none; letter-spacing: 0; }
.panel .slot svg { color: var(--ouro); width: 16px; height: 16px; }
.panel .sub { display: flex; align-items: center; gap: 5px; font-size: 10.5px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.06em; margin: 6px 0 3px; }
.panel .sub svg { width: 12px; height: 12px; }
.panel .sub .dot { width: 7px; height: 7px; border-radius: 50%; background: var(--ganho); }
.panel .sub.neutro .dot { background: var(--cinza); }
.panel .veredito { display: flex; flex-wrap: wrap; align-items: baseline; gap: 2px 8px; margin: 3px 0 2px; }
.panel .veredito .vpal { font-weight: 700; font-size: 13.5px; text-transform: uppercase; letter-spacing: 0.04em; }
.panel .veredito.agora .vpal { color: var(--ganho); }
.panel .veredito.pior .vpal { color: var(--perda); }
.panel .veredito.futuro .vpal { color: var(--ouro-claro); }
.panel .veredito.neutro .vpal { color: var(--cinza); }
.panel .veredito .vmot { font-size: 12px; color: var(--pergaminho); }
.panel .sub.agora { color: var(--ganho); }
.panel .sub.futuro { color: var(--ouro); }
.panel .sub.pior { color: var(--perda); }
.panel .sub.neutro { color: var(--cinza); }

.panel .entry { position: relative; padding: 5px 8px 5px 10px; margin-bottom: 4px; border-radius: var(--raio-borda); background: rgba(32, 27, 23, 0.85); border-left: 3px solid var(--bronze); }
.panel .entry.agora.melhor { border-left-color: var(--ganho); }
.panel .entry.futuro { border-left-color: var(--ouro); }
.panel .entry.pior, .panel .entry.erro { border-left-color: var(--perda); }
.panel .entry .top { display: flex; align-items: baseline; gap: 6px; }
.panel .entry .top .name { flex: 1; min-width: 0; }
.panel .close {
  pointer-events: auto; flex: none; margin-left: auto; width: 18px; height: 18px; padding: 0; line-height: 16px; font-size: 11px;
  border: 1px solid transparent; border-radius: 4px; background: transparent; color: var(--texto-2, #9a8f80); cursor: pointer; opacity: 0.55;
}
.panel .close:hover { opacity: 1; color: #f2884b; border-color: #f2884b55; background: #f2884b14; }
.panel .rank {
  flex: none; min-width: 18px; height: 18px; padding: 0 4px; box-sizing: border-box; border-radius: 9px; text-align: center;
  font: 700 11px/16px var(--fonte-corpo); color: var(--pergaminho); background: var(--pedra-2); border: 1px solid var(--bronze);
}
.panel .rank.r1 { background: var(--ouro); color: var(--pedra-0); border-color: var(--ouro-claro); }
.panel .rank.r2 { border-color: var(--ouro); color: var(--ouro-claro); }
.panel .name { font-weight: 600; flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.panel .name.muted { color: var(--cinza); font-weight: 500; }
.panel .nota { flex: none; font-size: 12px; font-weight: 700; color: var(--ouro-claro); margin-right: 4px; }
.panel .dps { flex: none; font-size: 12px; font-weight: 600; color: var(--cinza); }
.panel .dps.ganho { color: var(--ganho); }
.panel .dps.perda { color: var(--perda); }
.panel .lock { display: flex; align-items: center; gap: 4px; margin-top: 3px; font-size: 11.5px; color: var(--ouro); }
.panel .lock .if { color: var(--cinza); }
.panel .stats { display: flex; flex-wrap: wrap; gap: 2px 10px; min-width: 0; }
.panel .skills { margin-top: 4px; padding: 3px 6px; border-radius: var(--raio-borda); background: rgba(11, 10, 9, 0.45); display: grid; grid-template-columns: 1fr auto auto; column-gap: 10px; row-gap: 1px; }
.panel .skill { display: contents; font-size: 12px; }
.panel .skill > * { display: inline-flex; align-items: center; gap: 4px; white-space: nowrap; }
.panel .skill .sname { color: var(--pergaminho); font-weight: 600; min-width: 0; }
.panel .skill:not(.main) .sname { font-weight: 500; color: #d6ccb8; }
.panel .skill .star { color: var(--ouro); margin-left: 3px; font-size: 10px; }
.panel .skill .sval { color: var(--cinza); justify-self: end; }
.panel .skill .spct { justify-self: end; color: var(--cinza); font-weight: 600; }
.panel .skill.ganho .spct { color: var(--ganho); }
.panel .skill.perda .spct { color: var(--perda); }
.panel .skill .sname::before { content: '⚡'; color: var(--ouro); font-size: 10px; margin-right: 2px; }
.panel .others { margin-top: 4px; padding-top: 3px; border-top: 1px dashed rgba(74, 59, 42, 0.8); }
.panel .othead { font-size: 9.5px; font-weight: 700; letter-spacing: 0.06em; text-transform: uppercase; color: var(--cinza); margin-bottom: 1px; }
.panel .other { font-size: 11.5px; line-height: 1.35; }
.panel .other .mod { color: #cfc5b2; }
.panel .other .why { color: var(--sem-dado); margin-left: 6px; font-size: 10.5px; }
.panel .bands { margin-top: 4px; display: grid; grid-template-columns: 80px 1fr 1fr; column-gap: 6px; }
.panel .bandhead, .panel .band { display: contents; }
.panel .bandhead span { font-size: 9.5px; font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase; padding-bottom: 2px; }
.panel .bandhead .g { color: var(--ganho); }
.panel .bandhead .cathead { color: var(--cinza); font-weight: 600; opacity: 0.7; } .panel .bandhead .p { color: var(--perda); }
.panel .band > span { padding: 3px 0; border-top: 1px solid rgba(74, 59, 42, 0.6); }
.panel .band .col { display: flex; flex-direction: column; gap: 1px; min-width: 0; }
.panel .bands:not(.one) .band .col.loss { padding-left: 6px; border-left: 1px solid rgba(74, 59, 42, 0.6); }
.panel .bands.one { grid-template-columns: 80px 1fr; }
.panel .cglabel { align-self: start; justify-self: start; display: inline-flex; align-items: center; gap: 4px; margin: 3px 0; padding: 1px 6px 1px 4px !important; border: 0 !important; border-radius: 3px; background: rgba(201, 164, 92, 0.12); font-size: 9.5px; font-weight: 700; letter-spacing: 0.05em; text-transform: uppercase; color: var(--ouro-claro); white-space: nowrap; }
.panel .cglabel svg { width: 11px; height: 11px; color: var(--ouro); margin-top: 1px; }
.panel .stat { display: inline-flex; align-items: center; gap: 4px; font-size: 12px; color: var(--pergaminho); }
.panel .stat svg { width: 12px; height: 12px; color: var(--cinza); }
.panel .stat.ganho { color: var(--ganho); } .panel .stat.ganho svg { color: var(--ganho); }
.panel .stat.perda { color: var(--perda); } .panel .stat.perda svg { color: var(--perda); }
.panel .stat.aviso { color: #ffb38a; } .panel .stat.aviso svg { color: #ffb38a; }
.panel .stat.extra { font-size: 11.5px; }
.panel .entry.unchanged { background: transparent; border-left-color: var(--pedra-2); padding-top: 2px; padding-bottom: 2px; }
.panel .names { font-size: 11px; color: var(--cinza); margin-top: 2px; }
.panel .more { font-size: 11px; color: var(--cinza); padding: 5px 10px 0; border-top: 1px solid var(--bronze); margin: 0 10px; }
.teclas { display: flex; flex-wrap: wrap; gap: 4px 10px; align-items: center; padding: 3px 10px 5px; font-size: 11px; color: var(--cinza, #A39886); border-bottom: 1px solid rgba(201, 164, 92, 0.25); }
.teclas kbd { font: inherit; font-weight: 600; color: var(--ouro-claro, #E8CD8E); border: 1px solid rgba(201, 164, 92, 0.5); border-radius: 3px; padding: 0 4px; }
.teclas .x { margin-left: auto; background: none; border: none; color: inherit; cursor: pointer; font-size: 11px; }
</style>
