<script setup lang="ts">
import { onBeforeUnmount, ref } from 'vue'
import { hotKeyLabel, hotKeyProblem, type HotKey } from '@shared/hotkeys'

// Campo de atalho: clicou, o app espera a próxima tecla (ou combinação com Ctrl/Alt/Shift) e grava.
// Esc cancela. Teclas de copiar do jogo e teclas repetidas são recusadas com o motivo.
const props = defineProps<{ modelValue: HotKey | null; others: (HotKey | null)[] }>()
const emit = defineEmits<{ 'update:modelValue': [HotKey | null] }>()

const waiting = ref(false)
const problem = ref<string>()
const MODIFIERS = ['ControlLeft', 'ControlRight', 'AltLeft', 'AltRight', 'ShiftLeft', 'ShiftRight', 'MetaLeft', 'MetaRight']

function onKey(ev: KeyboardEvent): void {
  ev.preventDefault()
  ev.stopPropagation()
  if (MODIFIERS.includes(ev.code)) return // espera a tecla junto com o modificador
  if (ev.code === 'Escape') return finish()
  const k: HotKey = { code: ev.code, ctrl: ev.ctrlKey, alt: ev.altKey, shift: ev.shiftKey }
  const why = hotKeyProblem(k, props.others)
  if (why) { problem.value = `${hotKeyLabel(k)}: ${why}`; return }
  problem.value = undefined
  emit('update:modelValue', k)
  finish()
}

function startWaiting(): void {
  problem.value = undefined
  waiting.value = true
  window.addEventListener('keydown', onKey, true)
}

function finish(): void {
  waiting.value = false
  window.removeEventListener('keydown', onKey, true)
}

onBeforeUnmount(finish)
</script>

<template>
  <span class="hotkey">
    <button :class="{ waiting }" @click="waiting ? finish() : startWaiting()">
      {{ waiting ? 'Aperte a tecla… (Esc cancela)' : hotKeyLabel(modelValue) }}
    </button>
    <button v-if="modelValue && !waiting" class="off" title="Desligar este atalho" @click="emit('update:modelValue', null)">desligar</button>
    <span v-if="problem" class="erro"> {{ problem }}</span>
  </span>
</template>

<style>
.hotkey button { min-width: 7rem; }
.hotkey button.waiting { outline: 2px solid #e0b84c; }
.hotkey button.off { min-width: 0; margin-left: 4px; }
</style>
