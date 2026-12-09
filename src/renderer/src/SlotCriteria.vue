<script setup lang="ts">
// Critérios próprios de cada slot do personagem: vêm logo depois de "não quebra nada" e antes dos gerais.
import { CRITERIA, CRITERION_GROUPS, slotOrder, type CriterionId } from '@shared/rankCriteria'
import { SLOT_PT } from '@shared/sealFormat'

const props = defineProps<{ slots: string[]; general: CriterionId[] }>()
const bySlot = defineModel<Record<string, CriterionId[]>>({ required: true })
const label = (id: CriterionId) => CRITERIA.find((c) => c.id === id)?.label ?? id
const help = (id: CriterionId) => CRITERIA.find((c) => c.id === id)?.help ?? ''
const list = (slot: string) => bySlot.value[slot] ?? []
function set(slot: string, ids: CriterionId[]): void {
  const next = { ...bySlot.value }
  if (ids.length) next[slot] = ids
  else delete next[slot]
  bySlot.value = next
}
function move(slot: string, i: number, d: number): void {
  const o = [...list(slot)]
  const j = i + d
  if (j < 0 || j >= o.length) return
  ;[o[i], o[j]] = [o[j]!, o[i]!]
  set(slot, o)
}
function add(slot: string, e: Event): void {
  const el = e.target as HTMLSelectElement
  if (el.value) set(slot, [...list(slot), el.value as CriterionId])
  el.value = ''
}
const final = (slot: string) => ['Não quebra nada', ...slotOrder(props.general, list(slot)).map(label)].join(' › ')
</script>

<template>
  <div class="sc">
    <div v-for="slot in slots" :key="slot" class="linha" :class="{ propria: list(slot).length }">
      <div class="slotnome">{{ SLOT_PT[slot] ?? slot }}</div>
      <div class="meio">
        <div class="chips">
          <span v-for="(id, i) in list(slot)" :key="id" class="crit" :title="help(id)">
            {{ i + 1 }}. {{ label(id) }}
            <button :disabled="i === 0" title="Subir" @click="move(slot, i, -1)">▲</button>
            <button :disabled="i === list(slot).length - 1" title="Descer" @click="move(slot, i, 1)">▼</button>
            <button title="Tirar" @click="set(slot, list(slot).filter((x) => x !== id))">✕</button>
          </span>
          <select @change="add(slot, $event)">
            <option value="">{{ list(slot).length ? '+ outro critério…' : '+ critério próprio…' }}</option>
            <optgroup v-for="g in CRITERION_GROUPS" :key="g" :label="g"><option v-for="c in CRITERIA.filter((c) => c.group === g && !list(slot).includes(c.id))" :key="c.id" :value="c.id">{{ c.label }}</option></optgroup>
          </select>
          <span v-if="!list(slot).length" class="muted">usa só os gerais</span>
        </div>
        <div class="final muted">Ordem final: {{ final(slot) }}</div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.sc { display: flex; flex-direction: column; gap: 6px; }
.linha { display: flex; gap: 12px; align-items: flex-start; padding: 6px 10px; border: 1px solid var(--bronze); border-left: 3px solid var(--bronze); border-radius: var(--raio-borda); background: rgba(32, 27, 23, 0.85); }
.linha.propria { border-left-color: var(--ouro); }
.slotnome { width: 90px; flex: none; font: 600 13px var(--fonte-titulo); color: var(--ouro-claro); letter-spacing: 0.05em; padding-top: 4px; }
.meio { flex: 1; min-width: 0; }
.chips { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
.crit { display: inline-flex; align-items: center; gap: 3px; font-size: 13px; color: var(--ouro-claro); background: rgba(201, 164, 92, 0.16); border: 1px solid var(--ouro); border-radius: var(--raio-borda); padding: 2px 4px 2px 8px; }
.crit button { padding: 0 5px; font-size: 11px; }
.final { font-size: 12px; margin-top: 4px; }
</style>
