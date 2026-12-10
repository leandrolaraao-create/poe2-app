<script setup lang="ts">
// Ordem dos critérios do ranking da janela de análise (o usuário liga, desliga e ordena).
import { computed } from 'vue'
import { CRITERIA, CRITERION_GROUPS, DEFAULT_RANK_ORDER, type CriterionId } from '@shared/rankCriteria'

const order = defineModel<CriterionId[]>({ required: true })
const label = (id: CriterionId) => CRITERIA.find((c) => c.id === id)?.label ?? id
const help = (id: CriterionId) => CRITERIA.find((c) => c.id === id)?.help ?? ''
const rest = computed(() => CRITERIA.filter((c) => !order.value.includes(c.id)))

function move(i: number, d: number): void {
  const j = i + d
  if (j < 0 || j >= order.value.length) return
  const o = [...order.value]
  ;[o[i], o[j]] = [o[j]!, o[i]!]
  order.value = o
}
function remove(i: number): void {
  if (order.value.length <= 1) return
  order.value = order.value.filter((_, k) => k !== i)
}
function add(e: Event): void {
  const id = (e.target as HTMLSelectElement).value as CriterionId
  if (id) order.value = [...order.value, id]
  ;(e.target as HTMLSelectElement).value = ''
}
</script>

<template>
  <div class="ro">
        <p class="muted">
      O app compara os itens de um slot por um critério de cada vez, nesta ordem, e só passa ao próximo quando
      empata. Quem quebra algo da build fica sempre abaixo. Atenção: o 1º critério manda: qualquer ganho nele
      (ex.: +1% de velocidade) passa na frente de um ganho grande no 2º. Para pesar dano e defesa juntos, use o critério "Nota do item" (objetivo e pesos logo acima).
    </p>
    <ol>
      <li class="fixed">Não quebra nada da build <span class="muted">(sempre primeiro)</span></li>
      <li v-for="(id, i) in order" :key="id" :title="help(id)">
        <span class="name">{{ label(id) }}</span>
        <button :disabled="i === 0" title="Subir" @click="move(i, -1)">▲</button>
        <button :disabled="i === order.length - 1" title="Descer" @click="move(i, 1)">▼</button>
        <button :disabled="order.length <= 1" title="Tirar da ordem" @click="remove(i)">✕</button>
      </li>
    </ol>
    <div class="row">
      <select @change="add">
        <option value="">+ adicionar critério…</option>
        <optgroup v-for="g in CRITERION_GROUPS" :key="g" :label="g"><option v-for="c in CRITERIA.filter((c) => c.group === g && !order.includes(c.id))" :key="c.id" :value="c.id">{{ c.label }}</option></optgroup>
      </select>
      <button @click="order = [...DEFAULT_RANK_ORDER]">Voltar ao padrão (nota, dano por segundo, vida efetiva)</button>
    </div>
    <p class="muted">Tudo vem do PoB. Passe o mouse num critério para ver qual número é.</p>
  </div>
</template>

<style scoped>
.ro { border: 1px solid #4a3b2a; border-radius: 4px; padding: 0.5rem 0.75rem; margin: 0.6rem 0; max-width: 44rem; }
.ttl { font-weight: 600; color: #c9a45c; }
ol { margin: 0.4rem 0; padding-left: 1.6rem; }
li { padding: 2px 0; }
li .name { display: inline-block; min-width: 14rem; }
li button { margin-left: 4px; min-width: 1.8rem; }
.row { display: flex; gap: 0.5rem; align-items: center; }
</style>
