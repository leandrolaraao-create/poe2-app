<script setup lang="ts">
import type { EvaluationRecord } from '@shared/ipc'
import { describeBreak, ELEMENT_PT, type Delta } from '@shared/evaluate'
import { SLOT_PT } from '@shared/sealFormat'

defineProps<{ record: EvaluationRecord }>()

const nf = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 })
function fmt(d: Delta, suffix = ''): string {
  if (d.before === undefined || d.after === undefined) return 'sem dado'
  const diff = d.diff ?? 0
  const sign = diff > 0 ? '+' : diff < 0 ? '−' : '±'
  const pct = d.pct !== undefined && Math.abs(diff) > 0 ? ` (${sign}${nf.format(Math.abs(d.pct))}%)` : ''
  return `${nf.format(d.before)}${suffix} → ${nf.format(d.after)}${suffix}${pct}`
}
const PROP_PT: Record<string, string> = {
  armour: 'armadura', energyShield: 'escudo de energia', spirit: 'espírito', physMin: 'dano físico mín.', physMax: 'dano físico máx.',
  attackRate: 'ataques por segundo', critChance: 'chance de crítico'
}
</script>

<template>
  <article class="card">
    <h3>{{ record.itemName ?? 'Item' }} <span class="muted">{{ new Date(record.at).toLocaleTimeString('pt-BR') }}<template v-if="record.ms !== undefined"> · {{ record.ms }} ms</template></span></h3>
    <p v-if="!record.ok" class="erro">{{ record.error }}</p>
    <template v-if="record.evaluation">
      <div v-for="s in record.evaluation.slots" :key="s.slot" class="slot" :class="s.verdict">
        <h4>vs {{ SLOT_PT[s.slot] ?? s.slot }}<span v-if="s.current?.name" class="muted"> ({{ s.current.name }})</span></h4>
        <p v-for="b in s.breaks" :key="b.kind" class="erro">{{ describeBreak(b) }}</p>
        <table>
          <tr><th>DPS ({{ record.evaluation.mainSkill ?? 'skill principal' }})</th><td>{{ fmt(s.dps) }}</td></tr>
          <tr><th>Vida</th><td>{{ fmt(s.life) }}</td></tr>
          <tr><th>ES</th><td>{{ fmt(s.es) }}</td></tr>
          <tr v-for="r in s.resists" :key="r.element">
            <th>{{ ELEMENT_PT[r.element] }}</th>
            <td>{{ fmt(r, '%') }}<span v-if="r.missingAfter !== undefined">{{ r.missingAfter === 0 ? ' · no cap' : ` · faltam ${r.missingAfter}% para o cap` }}</span></td>
          </tr>
        </table>
        <p v-if="s.usability.canUse === false" class="erro">
          Ainda não pode usar<span v-if="s.usability.levelsToGo">: libera em {{ s.usability.levelsToGo }} nível(is)</span>
          <span v-for="m in s.usability.missingAttrs" :key="m.attr"> · falta {{ m.need - m.have }} de {{ m.attr }}</span>
        </p>
      </div>
    </template>
    <div v-if="record.mismatches.length" class="erro">
      O PoB e o jogo discordam neste item (tradução de base/mod errada ou mecânica que o PoB não conhece):
      <ul><li v-for="m in record.mismatches" :key="m.prop">{{ PROP_PT[m.prop] ?? m.prop }}: jogo {{ m.game }}, PoB {{ m.pob ?? 'sem dado' }}</li></ul>
    </div>
    <div v-if="record.skippedLines.length || record.pobUnsupported.length" class="muted">
      Linhas sem dado (não entraram na conta):
      <ul>
        <li v-for="l in record.skippedLines" :key="'t' + l">{{ l }} <em>(sem tradução segura)</em></li>
        <li v-for="l in record.pobUnsupported" :key="'p' + l">{{ l }} <em>(o PoB não entende)</em></li>
      </ul>
    </div>
  </article>
</template>

<style>
.card { border: 1px solid #333; border-radius: 6px; padding: 0.6rem 0.9rem; margin: 0.6rem 0; }
.card h3 { margin: 0 0 0.3rem; font-size: 1rem; }
.slot { border-left: 3px solid #666; padding-left: 0.6rem; margin: 0.4rem 0; }
.slot.melhor { border-left-color: #3ccf6e; }
.slot.pior { border-left-color: #ff5a5a; }
.slot h4 { margin: 0.2rem 0; font-size: 0.9rem; }
.slot th { text-align: left; font-weight: 400; color: #9a9aa5; padding-right: 1rem; }
</style>
