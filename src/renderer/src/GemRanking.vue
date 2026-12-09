<script setup lang="ts">
// Ranking de gemas pelo nível do personagem (fase 10 adiantada). Tudo calculado pelo PoB num motor separado.
import { gemPt } from '@shared/gemNames'
import { computed, ref } from 'vue'
import type { GemRankMode, GemRankProgress, GemRankResult } from '@shared/gemRank'

const mode = ref<GemRankMode>('rapido')
const slots = ref(3)
/** 0 = pelo nível do personagem */
const supLevel = ref(0)
const pairs = ref(true)
const busy = ref(false)
const cancelling = ref(false)
const error = ref('')
const result = ref<GemRankResult>()
const prog = ref<GemRankProgress>()
window.app.onGemsProgress((p) => { prog.value = p })

const nf = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 })
const pf = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1, signDisplay: 'always' })
const num = (v?: number) => (v === undefined ? 'sem dado' : nf.format(v))
const vs = (a?: number, b?: number) => (a === undefined || !b ? '' : pf.format(((a - b) / b) * 100).replace('-', '−') + '%')
const eta = (s?: number) => (s === undefined ? 'calculando o tempo…' : s < 60 ? `faltam ~${s} s` : `faltam ~${Math.round(s / 60)} min`)
const pct = computed(() => (prog.value && prog.value.total ? Math.min(100, (prog.value.done / prog.value.total) * 100) : 0))

async function run(): Promise<void> {
  busy.value = true
  cancelling.value = false
  error.value = ''
  prog.value = undefined
  const r = await window.app.rankGems(mode.value, slots.value, supLevel.value || undefined, pairs.value)
  busy.value = false
  if (r.ok) result.value = r.value
  else error.value = r.error
}
async function cancel(): Promise<void> {
  cancelling.value = true
  await window.app.cancelGems()
}
</script>

<template>
  <section class="gr">
    <h2>Melhores gemas no seu nível</h2>
    <p class="destaque">
      Mostra o que é <b>possível no nível e nos atributos do seu personagem</b>, não as gemas que você tem (o app não
      sabe quais estão na sua bolsa ou baú).
    </p>
    <p class="muted">
      Entram só gemas que o seu personagem pode usar: habilidade cujo tier (I, III, V… na lapidação) cabe no maior nível de
      gema que o seu nível libera, e suporte cujo tier cabe no nível da gema de suporte bruta (o suporte não pede nível
      de personagem no jogo; o padrão usa o mesmo nível das gemas de habilidade, e você pode trocar).
      O PoB testa cada habilidade com os suportes que você pode usar e mostra a combinação que dá mais dano por segundo, com os seus itens
      e a sua árvore. Cenário: cada gema no maior nível que o seu personagem usa, qualidade 0. Gemas de linhagem e
      habilidades que vêm de item ficam de fora. Habilidades sem dano por segundo no PoB (auras, maldições) não entram. Roda num motor
      separado: o Ctrl+C continua funcionando enquanto calcula.
    </p>
    <div class="opts">
      <label><input v-model="mode" type="radio" value="rapido" :disabled="busy" /> <b>Rápido</b> (menos de 1 minuto)</label>
      <label><input v-model="mode" type="radio" value="completo" :disabled="busy" /> <b>Completo</b> (alguns minutos)</label>
      <label>Suportes por habilidade
        <select v-model.number="slots" :disabled="busy"><option v-for="n in 5" :key="n" :value="n">{{ n }}</option></select>
      </label>
      <label><input v-model="pairs" type="checkbox" :disabled="busy" /> Testar pares de habilidades (ex.: Centelha + Parede de Fogo)</label>
      <label>Gema de suporte bruta
        <select v-model.number="supLevel" :disabled="busy">
          <option :value="0">pelo seu nível</option>
          <option v-for="n in 5" :key="n" :value="n">nível {{ n }}</option>
        </select>
      </label>
    </div>
    <p v-if="mode === 'rapido'" class="aviso">
      Rápido: escolhe um suporte de cada vez (o que mais aumenta o dano em cada passo). Pode não achar a melhor
      combinação absoluta, porque dois suportes juntos às vezes valem mais que o melhor sozinho.
    </p>
    <p v-else class="muted">
      Completo: testa todas as combinações entre os suportes que mais ajudam cada habilidade sozinhos (até 20; com 4 ou 5
      suportes por habilidade, menos, para caber em alguns minutos). Dá para cancelar e continuar usando o app.
    </p>
    <div class="row">
      <button :disabled="busy" @click="run">{{ busy ? 'Calculando…' : result ? 'Calcular de novo' : 'Calcular' }}</button>
      <button v-if="busy" :disabled="cancelling" @click="cancel">{{ cancelling ? 'Cancelando…' : 'Cancelar' }}</button>
    </div>
    <div v-if="busy && prog" class="prog">
      <div class="bar"><div :style="{ width: pct + '%' }"></div></div>
      <div class="muted">{{ prog.phase }} · {{ eta(prog.etaSec) }}</div>
    </div>
    <p v-if="error" class="erro">{{ error }}</p>
    <template v-if="result && !busy">
      <p v-if="result.cancelled" class="aviso">Cancelado: a lista mostra só as habilidades testadas até ali.</p>
      <p class="muted">
        Nível {{ result.level ?? 'sem dado' }} · gemas de habilidade até o nível {{ result.skillGemLevel ?? '?' }} ·
        suportes até o tier {{ result.supportLevel ?? '?' }}{{ result.supportLevel === result.autoSupportLevel ? ' (pelo seu nível)' : ' (escolhido)' }} ·
        {{ result.supportsTested }} suportes testados (o tier mais alto de cada um) ·
        modo {{ result.mode === 'rapido' ? 'rápido' : `completo (combinações entre os ${result.pool} melhores)` }}, {{ result.slots }} suporte(s) · {{ result.seconds.toFixed(0) }} s
      </p>
      <h3>Pode usar agora</h3>
      <p v-if="result.pairsTested" class="muted">
        Pares de habilidades: abaixo de cada habilidade, as outras habilidades que você pode usar e que, na build junto, aumentam o dano por segundo
        dela no PoB ({{ result.pairsTested }} pares testados; as 3 que mais ajudam). Quando a interação depende de uma caixa da
        Configuração do PoB, ela é ligada e aparece escrita: é uma suposição (ex.: todo projétil atravessa a Parede de Fogo).
        Interação que o PoB não modela não aparece (sem dado).
      </p>
      <p class="muted">"Hoje na build" é a mesma habilidade como está na sua build (com o nível, a qualidade e os suportes que você usa).</p>
      <table class="rank">
        <thead><tr><th>#</th><th>Habilidade</th><th>Suportes</th><th class="n">Dano por segundo sozinha</th><th class="n">Dano por segundo com suportes</th><th class="n">Hoje na build</th></tr></thead>
        <tbody>
          <template v-for="(r, i) in result.usable" :key="r.name">
            <tr>
              <td>{{ i + 1 }}º</td>
              <td>{{ gemPt(r.name) }} <span class="muted">gema nv {{ r.level ?? '?' }}</span></td>
              <td>{{ r.supports.map(gemPt).join(' + ') || 'nenhum ajuda' }}</td>
              <td class="n">{{ num(r.baseDps) }}</td>
              <td class="n"><b>{{ num(r.dps) }}</b></td>
              <td class="n">
                <template v-if="r.currentDps !== undefined">{{ num(r.currentDps) }} <span :class="(r.dps ?? 0) >= r.currentDps ? 'ganho' : 'perda'">{{ vs(r.dps, r.currentDps) }}</span></template>
                <span v-else class="muted">não está</span>
              </td>
            </tr>
            <tr v-for="b in r.breaks" :key="r.name + b"><td></td><td colspan="5" class="erro">⚠ {{ b }}</td></tr>
            <tr v-for="p in r.pairs ?? []" :key="r.name + '+' + p.partner" class="pair">
              <td></td>
              <td colspan="2">
                + <b>{{ gemPt(p.partner) }}</b> <span class="muted">gema nv {{ p.level ?? '?' }}, na build junto</span>
                <div class="muted">
                  {{ p.checks.length ? 'O PoB supõe sempre: ' + p.checks.join(' · ') + ' (en)' : 'Sem caixa na Configuração: o PoB aplica o efeito sempre que a habilidade está na build.' }}
                  Custo: ocupa um espaço de gema{{ p.partnerManaCost !== undefined ? ', ' + num(p.partnerManaCost) + ' de mana por uso' : '' }}{{ p.spiritFree !== undefined ? '; espírito livre com as duas: ' + num(p.spiritFree) : '' }}.
                </div>
                <div v-for="b in p.breaks" :key="b" class="erro">⚠ {{ b }}</div>
              </td>
              <td></td>
              <td class="n"><b>{{ num(p.dps) }}</b> <span class="ganho">{{ pf.format(p.pct ?? 0).replace('-', '−') }}%</span></td>
              <td></td>
            </tr>
          </template>
        </tbody>
      </table>
      <h3>🔒 Melhoria futura</h3>
      <p class="muted">Habilidades que entrariam nesta lista mas que o seu personagem ainda não pode usar (dano por segundo calculado como se pudesse).</p>
      <p v-if="!result.future.length" class="muted">Nenhuma: no seu nível e atributos, as habilidades que mais dão dano já estão liberadas.</p>
      <table v-else class="rank">
        <thead><tr><th>Habilidade</th><th>Falta</th><th>Suportes</th><th class="n">Dano por segundo com suportes</th></tr></thead>
        <tbody>
          <tr v-for="r in result.future" :key="r.name">
            <td>{{ gemPt(r.name) }}</td><td class="aviso">{{ r.missing || 'sem dado' }}</td><td>{{ r.supports.map(gemPt).join(' + ') || 'nenhum ajuda' }}</td><td class="n">{{ num(r.dps) }}</td>
          </tr>
        </tbody>
      </table>
    </template>
  </section>
</template>

<style scoped>
.destaque { border-left: 3px solid #c9a45c; padding-left: 0.6rem; }
.opts { display: flex; gap: 1.2rem; align-items: center; flex-wrap: wrap; margin: 0.4rem 0; }
.row { display: flex; gap: 0.5rem; }
.prog { margin: 0.6rem 0; max-width: 36rem; }
.bar { height: 8px; background: #2c241c; border-radius: 4px; overflow: hidden; }
.bar > div { height: 100%; background: #c9a45c; transition: width 0.3s; }
.rank { border-collapse: collapse; margin: 0.5rem 0; }
.rank td, .rank th { padding: 2px 12px 2px 0; text-align: left; vertical-align: top; }
.pair td { padding-top: 0; font-size: 0.92em; }
.pair b { color: #e8cd8e; }
.rank .n { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
.ganho { color: #5fd3b5; }
.perda { color: #f2884b; }
.aviso { color: #e8cd8e; }
</style>
