<script setup lang="ts">
// Fase 3: todo o dano e a defesa que o PoB calcula, contra o alvo escolhido (vale para o app inteiro).
import { computed, inject, ref, watch } from 'vue'
import { ENEMY_TYPES, type BuildSummary, type EnemyType, type ExplainStat } from '@shared/engine'
import { ALVO_LABEL, alvoView, danoDefesaView, golpesView, type GolpesView } from '@shared/danoDefesa'
import { gemPt } from '@shared/gemNames'

const props = defineProps<{ summary: BuildSummary; escolhido: EnemyType | null; busy?: boolean; pobVersion?: string }>()
const emit = defineEmits<{ alvo: [value: EnemyType | null] }>()
type Ask = (stat: ExplainStat) => void
const ask = inject<Ask>('ask', () => undefined)

const secoes = computed(() => danoDefesaView(props.summary.stats))
const alvo = computed(() => alvoView(props.summary.alvo, props.summary.stats))
const skill = computed(() => props.summary.mainSkill?.name ? gemPt(props.summary.mainSkill.name) ?? `${props.summary.mainSkill.name} (en)` : undefined)

// fase 4a: golpes aguentados por tipo (o motor recalcula um tipo de cada vez); refaz quando a build ou o alvo mudam
const golpes = ref<GolpesView>()
const golpesErro = ref('')
async function carregarGolpes(): Promise<void> {
  const r = await window.app.golpes()
  if (r.ok) { golpes.value = golpesView(r.value); golpesErro.value = '' } else golpesErro.value = r.error
}
watch(() => props.summary, () => void carregarGolpes(), { immediate: true })

function onAlvo(v: string): void {
  emit('alvo', v === 'codigo' ? null : (v as EnemyType))
}
</script>

<template>
  <section class="dd">
    <h2>Dano e defesa</h2>
    <p class="muted">
      Todos os números que o PoB calcula para a sua build, contra o alvo abaixo. Clique num número sublinhado para ver a conta.
      Números que o PoB não calcula para a build não aparecem.
    </p>

    <div class="card alvo">
      <h3>Alvo das contas</h3>
      <label class="sel">
        <select :value="escolhido ?? 'codigo'" :disabled="busy" @change="onAlvo(($event.target as HTMLSelectElement).value)">
          <option value="codigo">o do código do PoB ({{ alvo.nome }})</option>
          <option v-for="t in ENEMY_TYPES" :key="t" :value="t">{{ ALVO_LABEL[t].pt }} ({{ ALVO_LABEL[t].pob }})</option>
        </select>
      </label>
      <span v-if="busy" class="muted"> recalculando…</span>
      <p class="muted mini">
        Vale para o app inteiro: painel do personagem, selo, janela de análise, gemas e árvore. São as 4 opções da caixa
        "Is the enemy a Boss?" do PoB. O PoB não tem um tipo "raro": por isso ele não aparece aqui.
      </p>
      <div class="grade">
        <div><span class="k">Alvo agora</span> <b>{{ alvo.nome }}</b><span v-if="alvo.pob" class="muted"> ({{ alvo.pob }})</span></div>
        <div><span class="k">Nível do inimigo</span> {{ alvo.nivel }}</div>
        <div v-for="v in alvo.valores" :key="v.rotulo"><span class="k">{{ v.rotulo }}</span> {{ v.valor }} <span class="muted mini">{{ v.origem }}</span></div>
      </div>
      <div v-if="alvo.dano.length" class="danoin">
        <span class="k">Dano do inimigo por golpe (o PoB usa na vida efetiva):</span>
        <span v-for="d in alvo.dano" :key="d.rotulo" class="par">{{ d.rotulo }} {{ d.valor }}</span>
        <span v-if="alvo.critico" class="par">chance de crítico do inimigo {{ alvo.critico }}</span>
      </div>
    </div>

    <div class="card golpes">
      <h3>Golpes do alvo que você aguenta</h3>
      <p class="muted mini">
        Quantos golpes do alvo acima você aguenta até cair, sem recuperação no meio. Conta do PoB (a mesma da vida efetiva).
        Por tipo: o app zera o dano dos outros tipos na Configuração do PoB e recalcula, como você faria no PoB.
        É um alerta, não garantia: mods de raros, habilidades de chefe e vários monstros juntos ficam de fora.
      </p>
      <p v-if="golpesErro" class="erro">{{ golpesErro }}</p>
      <table v-if="golpes">
        <tr class="cab"><th>Golpe</th><td>Aguenta</td><td>sem evitar nenhum</td><td>Dano do alvo por golpe</td><td>Você toma por golpe</td></tr>
        <tr>
          <th>Todos os tipos juntos</th>
          <td :class="{ perda: golpes.misto.umGolpe }"><span class="why" title="por que esse número?" @click="ask('TotalNumberOfHits')">{{ golpes.misto.golpes }}</span><span v-if="golpes.misto.umGolpe"> ⚠ um golpe derruba</span></td>
          <td>{{ golpes.misto.semEvitar }}</td><td class="muted">um golpe com todos os tipos abaixo</td><td></td>
        </tr>
        <tr v-for="t in golpes.tipos" :key="t.tipo">
          <th>{{ t.tipo }}</th>
          <td :class="{ perda: t.umGolpe }">{{ t.golpes }}<span v-if="t.umGolpe"> ⚠ um golpe derruba</span></td>
          <td>{{ t.semEvitar }}</td><td>{{ t.dano }}</td><td>{{ t.tomado }}</td>
        </tr>
      </table>
      <p class="muted mini">"Aguenta" já conta evasão, bloqueio e deflexão (média); "sem evitar nenhum" é se todo golpe pegar. Tempo até cair contra o alvo: {{ golpes?.misto.tempo ?? 'sem dado' }}.</p>
    </div>

    <div class="cols">
      <div v-for="s in secoes" :key="s.titulo" class="card">
        <h3>{{ s.titulo }}<span v-if="s.titulo.startsWith('Dano da') && skill" class="muted">: {{ skill }}</span></h3>
        <p v-if="s.nota" class="muted mini">{{ s.nota }}</p>
        <table>
          <tr v-for="l in s.linhas" :key="l.stat">
            <th>{{ l.rotulo }}</th>
            <td>
              <span v-if="l.explica" class="why" title="por que esse número?" @click="ask(l.stat as ExplainStat)">{{ l.valor }}</span>
              <span v-else>{{ l.valor }}</span>
            </td>
          </tr>
        </table>
      </div>
    </div>
    <p class="muted mini">Rótulos em português são escolha do app (o PoB é em inglês). Tudo calculado pelo PoB {{ pobVersion ?? '' }}.</p>
  </section>
</template>

<style scoped>
.card { border: 1px solid var(--bronze); border-radius: var(--raio-borda); padding: 8px 12px; margin: 10px 0; background: var(--pedra-1); }
.card.alvo { border-color: var(--ouro); }
h3 { margin: 4px 0 6px; color: var(--ouro-claro); font-size: 14px; }
.cols { display: grid; grid-template-columns: repeat(auto-fill, minmax(330px, 1fr)); gap: 0 12px; }
table { width: 100%; border-collapse: collapse; font-size: 13px; }
th { text-align: left; font-weight: 400; color: var(--cinza); padding: 3px 4px; border-bottom: 1px solid var(--pedra-2); }
td { text-align: right; padding: 3px 4px; border-bottom: 1px solid var(--pedra-2); white-space: nowrap; }
.grade { display: grid; grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); gap: 4px 16px; margin: 8px 0 4px; font-size: 13px; }
.k { color: var(--cinza); }
.danoin { font-size: 13px; margin-top: 4px; }
.par { margin-left: 10px; }
.mini { font-size: 12px; }
.golpes td { text-align: right; }
.golpes tr.cab td { color: var(--cinza); font-size: 12px; }
.perda { color: var(--perda); }
</style>
