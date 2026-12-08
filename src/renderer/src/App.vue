<script setup lang="ts">
import { onMounted, ref } from 'vue'
import type { EngineStatus, ImportResult } from '@shared/ipc'
import { formatSource, formatStat } from './format'

const status = ref<EngineStatus>({ state: 'parado' })
const code = ref('')
const busy = ref(false)
const error = ref('')
const build = ref<ImportResult>()

async function refreshStatus(): Promise<void> {
  status.value = await window.app.getEngineStatus()
  if (status.value.state === 'iniciando' || status.value.state === 'parado') setTimeout(refreshStatus, 500)
}

async function importCode(): Promise<void> {
  busy.value = true
  error.value = ''
  const r = await window.app.importPobCode(code.value)
  busy.value = false
  if (r.ok) build.value = r.value
  else error.value = r.error
}

onMounted(refreshStatus)
</script>

<template>
  <main>
    <h1>PoE2 App</h1>
    <p class="muted">
      Motor de cálculo: {{ status.state }}<span v-if="status.pobVersion"> · Path of Building {{ status.pobVersion }}</span>
      <span v-if="status.message"> · {{ status.message }}</span>
    </p>

    <section>
      <h2>Importar build</h2>
      <p class="muted">Cole o código de exportação do Path of Building (PoE2).</p>
      <textarea v-model="code" rows="4" placeholder="eNrtfWl..."></textarea>
      <button :disabled="busy || !code.trim() || status.state !== 'pronto'" @click="importCode">Importar</button>
      <p v-if="error" class="erro">{{ error }}</p>
    </section>

    <section v-if="build">
      <h2>{{ build.summary.className }} {{ build.summary.ascendancy }} · nível {{ build.summary.level ?? 'sem dado' }}</h2>
      <p class="muted">Origem: {{ formatSource(build.source) }}</p>
      <p>Skill principal: {{ build.summary.mainSkill?.name ?? 'sem dado' }}</p>
      <ul>
        <li>DPS: {{ formatStat(build.summary.stats, 'CombinedDPS') }}</li>
        <li>Vida: {{ formatStat(build.summary.stats, 'Life') }}</li>
        <li>ES: {{ formatStat(build.summary.stats, 'EnergyShield') }}</li>
        <li>Fogo: {{ formatStat(build.summary.stats, 'FireResist') }}%</li>
        <li>Frio: {{ formatStat(build.summary.stats, 'ColdResist') }}%</li>
        <li>Raio: {{ formatStat(build.summary.stats, 'LightningResist') }}%</li>
        <li>Caos: {{ formatStat(build.summary.stats, 'ChaosResist') }}%</li>
      </ul>
    </section>
  </main>
</template>

<style>
body { font-family: system-ui, sans-serif; background: #15151a; color: #e6e6e6; margin: 2rem; }
textarea { width: 100%; background: #22222a; color: inherit; border: 1px solid #444; }
.muted { color: #9a9aa5; }
.erro { color: #ff7b7b; }
</style>
