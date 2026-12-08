<script setup lang="ts">
import { onMounted, ref } from 'vue'
import type { EngineStatus } from '@shared/ipc'

const status = ref<EngineStatus>({ state: 'parado' })
onMounted(async () => {
  status.value = await window.app.getEngineStatus()
})
</script>

<template>
  <main>
    <h1>PoE2 App</h1>
    <p>Motor de cálculo: {{ status.state }}</p>
    <p v-if="status.pobVersion">Versão do PoB: {{ status.pobVersion }}</p>
  </main>
</template>

<style>
body { font-family: system-ui, sans-serif; background: #15151a; color: #e6e6e6; margin: 2rem; }
</style>
