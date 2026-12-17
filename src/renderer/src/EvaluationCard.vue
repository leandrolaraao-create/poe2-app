<script setup lang="ts">
import { notaConta, notaCurta } from '@shared/nota'
import { linhasParalelo } from '@shared/paralelo'
import { gameNum } from '@shared/numFormat'
import { gemPt } from '@shared/gemNames'
import type { EvaluationRecord } from '@shared/ipc'
import { describeBreak, ELEMENT_PT, useNote, type Delta } from '@shared/evaluate'
import { SLOT_PT } from '@shared/sealFormat'
import { inject } from 'vue'
import type { ExplainStat } from '@shared/engine'

const props = defineProps<{ record: EvaluationRecord }>()
type Ask = (stat: ExplainStat, item?: { raw: string; slot: string }, contexto?: string) => void
const ask = inject<Ask>('ask', () => undefined)
const EXPLAINABLE = new Set<string>(['CombinedDPS', 'Life', 'EnergyShield', 'Mana', 'Spirit', 'ManaRegenRecovery', 'FireResist', 'ColdResist', 'LightningResist', 'ChaosResist'])
function why(stat: string, slot: string): void {
  if (!props.record.pobRaw || !EXPLAINABLE.has(stat)) return
  ask(stat as ExplainStat, { raw: props.record.pobRaw, slot }, `com ${props.record.itemName ?? 'o item'} no lugar de ${SLOT_PT[slot] ?? slot}`)
}

const nf = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 })
const nf2 = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 })
function fmt(d: Delta, suffix = ''): string {
  if (d.before === undefined || d.after === undefined) return 'sem dado'
  const diff = d.diff ?? 0
  const sign = diff > 0 ? '+' : diff < 0 ? '−' : '±'
  const pct = d.pct !== undefined && Math.abs(diff) > 0 ? ` (${sign}${nf.format(Math.abs(d.pct))}%)` : ''
  // modificador do PoB (ex.: velocidade de movimento 1,42 = 142%): mostra como multiplicador, sem arredondar para 1
  if (d.key === 'EffectiveMovementSpeedMod') return `×${nf2.format(d.before)} → ×${nf2.format(d.after)}${pct}`
  return `${gameNum(d.before)}${suffix} → ${gameNum(d.after)}${suffix}${pct}`
}
/** linha que não muda fica escondida (DPS sempre aparece; "sem dado" também, para não sumir em silêncio) */
const changed = (d: Delta) => d.before === undefined || d.after === undefined || Math.abs(d.diff ?? 0) > 1e-6
const COND_TXT: Record<string, string> = {
  ativo: 'já contado pelo PoB', inativo: 'parado, nada na sua build aplica esse estado',
  'pode-ligar': 'a build aplica, mas o número acima não conta (caixa do PoB desligada)',
  'fonte-sem-caixa': 'a build aplica, mas o PoB não tem caixa para isso', 'sem-dado': 'o PoB não calcula (sem dado)'
}
const COND_CLS: Record<string, string> = { ativo: 'ok', inativo: 'parado', 'pode-ligar': 'liga', 'fonte-sem-caixa': '', 'sem-dado': 'sd' }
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
        <h4>contra {{ SLOT_PT[s.slot] ?? s.slot }}<span v-if="s.current?.name" class="muted"> ({{ s.current.name }})</span></h4>
        <div v-if="s.nota" class="nota"><strong>{{ notaCurta(s.nota) }}</strong> <span class="muted">{{ notaConta(s.nota) }}</span></div>
        <p v-for="b in s.breaks" :key="b.kind" class="erro">{{ describeBreak(b) }}</p>
        <table>
          <tr><th>Dano por segundo ({{ gemPt(record.evaluation.mainSkill) ?? 'habilidade principal' }})</th><td :class="{ why: record.pobRaw }" @click="why('CombinedDPS', s.slot)">{{ fmt(s.dps) }}</td></tr>
          <tr v-if="changed(s.life)"><th>Vida</th><td :class="{ why: record.pobRaw }" @click="why('Life', s.slot)">{{ fmt(s.life) }}</td></tr>
          <tr v-if="changed(s.es)"><th>Escudo de energia</th><td :class="{ why: record.pobRaw }" @click="why('EnergyShield', s.slot)">{{ fmt(s.es) }}</td></tr>
          <tr v-for="x in s.extras ?? []" :key="x.key"><th>{{ x.label }}</th><td :class="{ why: record.pobRaw && EXPLAINABLE.has(x.key) }" @click="why(x.key, s.slot)">{{ fmt(x, x.unit === '%' ? '%' : '') }}</td></tr>
          <tr v-for="r in s.resists.filter(changed)" :key="r.element">
            <th>{{ ELEMENT_PT[r.element] }}</th>
            <td :class="{ why: record.pobRaw }" @click="why(r.element + 'Resist', s.slot)">{{ fmt(r, '%') }}<span v-if="r.missingAfter !== undefined">{{ r.missingAfter === 0 ? ' · no limite' : ` · faltam ${r.missingAfter}% para o limite` }}</span></td>
          </tr>
        </table>
        <p class="muted small">Linhas que não mudam ficam escondidas. Clique num número para ver a conta do PoB com este item.</p>
        <p v-if="s.usability.canUse === false" class="aviso">🔒 Ainda não pode usar: {{ useNote(s.usability) }} (os números acima são "se pudesse usar")</p>
      </div>
    </template>
    <div v-if="record.paralelo" class="paralelo">
      <b>Guia em paralelo</b>
      <div v-for="l in linhasParalelo(record.paralelo, (x) => SLOT_PT[x] ?? x)" :key="l">{{ l }}</div>
    </div>
    <div v-if="record.conditions?.length" class="cond">
      <strong>Mods que dependem de um estado</strong>
      <ul>
        <li v-for="(c, i) in record.conditions" :key="i" :class="COND_CLS[c.status]">
          {{ c.texto }} · <span class="est">{{ c.estadoPt }}</span>: {{ COND_TXT[c.status] }}
          <span v-if="c.status === 'pode-ligar' && c.caixas.length" class="muted"> (caixa "{{ c.caixas[0]!.rotulo }}")</span>
        </li>
      </ul>
    </div>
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
.why { cursor: pointer; border-bottom: 1px dotted var(--cinza); }
.why:hover { color: var(--ouro-claro); }
.cond { margin: 0.4rem 0; font-size: 13px; }
.cond ul { margin: 0.2rem 0; padding-left: 1.1rem; }
.cond .parado { color: var(--perda); }
.cond .ok { color: var(--ganho); }
.cond .liga { color: var(--ouro-claro); }
.cond .sd { color: var(--sem-dado); }
.cond .est { font-weight: 600; }
.card { border: 1px solid #333; border-radius: 6px; padding: 0.6rem 0.9rem; margin: 0.6rem 0; }
.card h3 { margin: 0 0 0.3rem; font-size: 1rem; }
.slot { border-left: 3px solid #666; padding-left: 0.6rem; margin: 0.4rem 0; }
.slot.melhor { border-left-color: #3ccf6e; }
.slot.pior { border-left-color: #ff5a5a; }
.slot h4 { margin: 0.2rem 0; font-size: 0.9rem; }
.aviso { color: #e0b84c; }
.small { font-size: 0.8rem; margin: 0.2rem 0; }
.slot th { text-align: left; font-weight: 400; color: #9a9aa5; padding-right: 1rem; }
.nota { margin: 2px 0 6px; font-size: 13px; }
.paralelo { margin: 6px 0; padding: 4px 8px; border-left: 2px solid var(--bronze, #6b5a3e); font-size: 13px; }
.nota strong { color: var(--ouro-claro); }
</style>
