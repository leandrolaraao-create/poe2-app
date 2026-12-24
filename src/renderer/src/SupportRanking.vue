<script setup lang="ts">
import { gameNum } from '@shared/numFormat'
// Ranking de skills e suportes (só as gemas que já estão na build; tudo calculado pelo PoB).
import { gemPt } from '@shared/gemNames'
import { motivoPt } from '@shared/motivoPt'
import { ref } from 'vue'
import type { SupportView } from '@shared/supportRanking'

const view = ref<SupportView>()
const busy = ref(false)
const error = ref('')
const nf = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 })
const pf = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1, signDisplay: 'always' })
const num = (v?: number) => gameNum(v)
const pct = (v?: number) => (v === undefined ? 'sem dado' : Math.abs(v) < 0.05 ? '0% (não muda o DPS)' : pf.format(v).replace('-', '−') + '%')
const tone = (v?: number) => (v === undefined ? '' : v > 0.05 ? 'ganho' : v < -0.05 ? 'perda' : '')

async function run(): Promise<void> {
  busy.value = true
  error.value = ''
  const r = await window.app.supportRanking()
  busy.value = false
  if (r.ok) view.value = r.value
  else error.value = r.error
}
</script>

<template>
  <section class="sr">
    <h2>Habilidades e suportes que dão mais dano</h2>
    <p class="muted">Enquanto calcula, a avaliação do Ctrl+C espera.</p>
    <details class="como"><summary>Como o app conta?</summary>
<p class="muted">
      O PoB testa só as gemas que já estão na sua build: o dano por segundo de cada habilidade, quanto cada suporte vale (o dano por segundo sem ele)
      e trocar um suporte por outro que está em outra habilidade (as duas gemas trocam de lugar). Gemas que você tem fora da
      build o app não conhece: sem dado. Leva alguns segundos.
    </p>
    </details>
    <button :disabled="busy" @click="run">{{ busy ? 'Calculando…' : view ? 'Calcular de novo' : 'Calcular ranking' }}</button>
    <p v-if="error" class="erro">{{ error }}</p>
    <template v-if="view">
      <p v-if="view.partial" class="aviso">O tempo acabou antes de testar todas as trocas: a lista está incompleta.</p>
      <table class="rank">
        <thead><tr><th>#</th><th>Habilidade</th><th class="n">Dano por segundo (PoB)</th></tr></thead>
        <tbody>
          <tr v-for="(k, i) in view.skills" :key="k.group"><td>{{ i + 1 }}º</td><td>{{ gemPt(k.name) }}<span v-if="k.disableReason" class="erro"> (desligada: {{ motivoPt(k.disableReason) }})</span></td><td class="n">{{ num(k.dps) }}</td></tr>
        </tbody>
      </table>
      <p v-if="view.noDps.length" class="muted">Sem dano por segundo no PoB (auras, maldições, gatilhos; o efeito delas já entra no dano por segundo das outras): {{ view.noDps.join(', ') }}.</p>
      <div v-for="k in view.skills" :key="'c' + k.group" class="card">
        <h3>{{ gemPt(k.name) }} <span class="muted">· {{ num(k.dps) }} dano por segundo</span></h3>
        <div class="cols">
          <div>
            <h4>Quanto cada suporte vale</h4>
            <p v-if="!k.supports.length" class="muted">Nenhum suporte ligado.</p>
            <div v-for="s in k.supports" :key="s.name" class="line">
              <span>{{ gemPt(s.name) }}</span>
              <span :class="tone(s.pct)">{{ pct(s.pct) }}</span>
            </div>
            <p v-if="k.supports.some((s) => (s.pct ?? 0) < -0.05)" class="aviso">Suporte com valor negativo: sem ele a habilidade dá MAIS dano.</p>
          </div>
          <div>
            <h4>Melhores trocas</h4>
            <p v-if="!k.swaps.length" class="muted">Nenhuma troca com as gemas da build aumenta o dano desta habilidade.</p>
            <div v-for="w in k.swaps" :key="w.out + w.in" class="swap">
              <div><b>{{ gemPt(w.out) }}</b> → <b>{{ gemPt(w.in) }}</b> <span class="muted">(vem de {{ gemPt(w.fromSkill) ?? '?' }})</span></div>
              <div><span class="muted">{{ gemPt(k.name) }}: {{ num(w.dpsBefore) }} → {{ num(w.dpsAfter) }}</span> <span :class="tone(w.pct)">{{ pct(w.pct) }}</span></div>
              <div class="muted">
                {{ gemPt(w.fromSkill) ?? 'outra habilidade' }} recebe {{ gemPt(w.out) }}:
                <span v-if="w.otherHasDps" :class="tone(w.otherPct)">{{ pct(w.otherPct) }}</span>
                <span v-else>sem dano por segundo no PoB (efeito dela não medido)</span>
              </div>
              <div v-for="b in w.breaks" :key="b" class="erro">⚠ {{ b }}</div>
            </div>
          </div>
        </div>
      </div>
    </template>
  </section>
</template>

<style scoped>
.rank { border-collapse: collapse; margin: 0.5rem 0; }
.rank td, .rank th { padding: 2px 10px 2px 0; text-align: left; }
.rank .n { text-align: right; font-variant-numeric: tabular-nums; }
.card { border: 1px solid #4a3b2a; border-radius: 4px; padding: 0.5rem 0.75rem; margin: 0.75rem 0; }
.card h3 { margin: 0 0 0.4rem; }
.card h4 { margin: 0.2rem 0 0.3rem; font-size: 0.85rem; color: #c9a45c; }
.cols { display: grid; grid-template-columns: 1fr 1.6fr; gap: 1.5rem; }
.line { display: flex; justify-content: space-between; max-width: 22rem; font-variant-numeric: tabular-nums; }
.swap { padding: 4px 0; border-top: 1px solid #2c241c; font-variant-numeric: tabular-nums; }
.ganho { color: #5fd3b5; }
.perda { color: #f2884b; }
.aviso { color: #e8cd8e; }
.como > summary { cursor: pointer; color: var(--frio); font-size: 12.5px; margin: 4px 0; }
</style>
