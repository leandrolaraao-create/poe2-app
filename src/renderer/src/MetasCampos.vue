<script setup lang="ts">
// E5b (Leandro, 13/12/2026: "deixe o usuário ter liberdade para configurar esses objetivos"): as metas das funções
// automáticas num lugar só. Cada meta vazia fica desligada; o peso diz quanto a falta dela pesa na escolha (padrão 1).
// Os números vêm do PoB: tempo de sobrevivência = EHPSurvivalTime, spirit livre = SpiritUnreserved.
import { computed, ref } from 'vue'
import type { MetaKey, ResKey, TreeMetas } from '@shared/montar'

const props = defineProps<{ busy?: boolean; skillNome?: string; /** a função não usa a meta de dano (o solver da árvore) */ semDps?: boolean }>()
const metas = defineModel<TreeMetas>({ required: true })

const RES: { k: ResKey; pt: string }[] = [{ k: 'Fire', pt: 'fogo' }, { k: 'Cold', pt: 'frio' }, { k: 'Lightning', pt: 'raio' }, { k: 'Chaos', pt: 'caos' }]
const campo = (k: 'life' | 'mana' | 'es' | 'dps' | 'tempo' | 'spirit' | 'manaSeg') => computed({
  get: () => metas.value[k],
  set: (v: number | string | undefined) => { metas.value = { ...metas.value, [k]: typeof v === 'number' && Number.isFinite(v) ? v : undefined } }
})
const life = campo('life'), mana = campo('mana'), es = campo('es'), dps = campo('dps'), tempo = campo('tempo'), spirit = campo('spirit'), manaSeg = campo('manaSeg')
const res = computed({ get: () => metas.value.res ?? [], set: (v: ResKey[]) => { metas.value = { ...metas.value, res: v } } })
const verPesos = ref(!!metas.value.pesos && Object.keys(metas.value.pesos).length > 0)
const ROTULO: Record<MetaKey, string> = { res: 'Resistências', life: 'Vida', mana: 'Mana', es: 'Escudo de energia', dps: 'Dano por segundo', tempo: 'Tempo de sobrevivência', spirit: 'Spirit livre', manaSeg: 'Segundos de mana' }
const ligadas = computed(() => (Object.keys(ROTULO) as MetaKey[]).filter((k) => (k === 'res' ? (metas.value.res ?? []).length > 0 : k === 'spirit' ? metas.value.spirit !== undefined : !!metas.value[k]) && !(k === 'dps' && props.semDps)))
const peso = (k: MetaKey) => metas.value.pesos?.[k] ?? 1
function setPeso(k: MetaKey, v: number): void {
  const p = { ...(metas.value.pesos ?? {}) }
  if (Number.isFinite(v) && v >= 0 && v !== 1) p[k] = Math.min(10, v)
  else delete p[k]
  metas.value = { ...metas.value, pesos: p }
}
</script>

<template>
  <div class="opts">
    <span>Resistência no limite:</span>
    <label v-for="x in RES" :key="x.k"><input v-model="res" type="checkbox" :value="x.k" :disabled="props.busy" /> {{ x.pt }}</label>
  </div>
  <div class="opts">
    <label>Vida mínima <input v-model.number="life" type="number" min="0" class="num2" :disabled="props.busy" /></label>
    <label>Mana mínima <input v-model.number="mana" type="number" min="0" class="num2" :disabled="props.busy" /></label>
    <label>Escudo de energia mínimo <input v-model.number="es" type="number" min="0" class="num2" :disabled="props.busy" /></label>
    <label v-if="!props.semDps">Dano por segundo mínimo de {{ props.skillNome || 'X' }} <input v-model.number="dps" type="number" min="0" class="num2" :disabled="props.busy" /></label>
  </div>
  <div class="opts">
    <label title="Tempo de sobrevivência do PoB: golpes do alvo aguentados × tempo de ataque do alvo ÷ velocidade de ação dele">Tempo de sobrevivência mínimo (s) <input v-model.number="tempo" type="number" min="0" step="0.1" class="num2" :disabled="props.busy" /></label>
    <label title="Quantos segundos você lança a skill principal sem parar até a mana acabar: mana ÷ (custo por segundo − regeneração), números do PoB. Frasco e mana ao matar não entram (sem dado).">Segundos de mana mínimos <input v-model.number="manaSeg" type="number" min="0" step="1" class="num2" :disabled="props.busy" /></label>
    <label title="Vazio = sem meta. 0 = o spirit nunca fica negativo">Spirit livre mínimo <input v-model.number="spirit" type="number" min="0" class="num2" :disabled="props.busy" /></label>
    <label v-if="ligadas.length"><input v-model="verPesos" type="checkbox" :disabled="props.busy" /> Pesos das metas</label>
  </div>
  <div v-if="verPesos && ligadas.length" class="opts">
    <span class="muted mini">Peso de cada meta (1 = normal, 0 = só mostra, até 10):</span>
    <label v-for="k in ligadas" :key="k">{{ ROTULO[k] }} <input :value="peso(k)" type="number" min="0" max="10" step="0.5" class="num1" :disabled="props.busy" @change="setPeso(k, Number(($event.target as HTMLInputElement).value))" /></label>
  </div>
</template>

<style scoped>
.opts { display: flex; gap: 0.8rem; align-items: center; flex-wrap: wrap; margin: 0.4rem 0; }
.num2 { width: 6em; }
.num1 { width: 4em; }
</style>
