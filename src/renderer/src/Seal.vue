<script setup lang="ts">
import { ref } from 'vue'
import type { SealPayload } from '@shared/ipc'
import { DESTINO_ICONE } from '@shared/bolsa'

const seal = ref<SealPayload>()
let timer: ReturnType<typeof setTimeout> | undefined

window.overlay.onSeal((p) => {
  seal.value = p
  if (timer) clearTimeout(timer)
  timer = setTimeout(() => (seal.value = undefined), p.ttlMs)
})
</script>

<template>
  <div v-if="seal" class="seal" :class="seal.verdict" :style="{ left: seal.x + 18 + 'px', top: seal.y + 18 + 'px' }">
    <div v-if="seal.title" class="title">{{ seal.title }}</div>
    <!-- U5 (Leandro 17/12): a cor da borda sozinha não diz nada para um leigo (nem para quem é daltônico) -->
    <div v-if="seal.palavra" class="palavra" :class="seal.tom">{{ seal.palavra }}</div>
    <!-- fase 7: o que fazer com o item da bolsa -->
    <div v-if="seal.destino" class="destino" :class="seal.destino.tipo">{{ DESTINO_ICONE[seal.destino.tipo] }} {{ seal.destino.texto }}</div>
    <div v-for="(l, i) in seal.lines" :key="i">{{ l }}</div>
  </div>
</template>

<style>
.seal {
  position: absolute; padding: 6px 10px; border-radius: 6px; font: 600 14px system-ui, sans-serif;
  color: #fff; background: rgba(40, 40, 46, 0.92); border-left: 4px solid #888; pointer-events: none; max-width: 360px;
}
.seal .title { font-weight: 400; font-size: 12px; opacity: 0.8; }
.seal .palavra { font-weight: 800; letter-spacing: 0.03em; }
.seal .palavra.agora { color: #3ccf6e; }
.seal .palavra.pior { color: #ff5a5a; }
.seal .palavra.futuro { color: #e8c77a; }
.seal .palavra.neutro { color: #c9c9d1; }
.seal .destino { margin: 2px 0; padding: 2px 6px; border-radius: 4px; font-weight: 700; background: rgba(154, 154, 165, 0.18); }
.seal .destino.upgrade { color: #3ccf6e; background: rgba(60, 207, 110, 0.14); }
.seal .destino.base { color: #7fb8e8; background: rgba(127, 184, 232, 0.14); }
.seal .destino.vender { color: #e8c77a; background: rgba(232, 199, 122, 0.14); }
.seal .destino.lixo { color: #ff8a7a; background: rgba(255, 90, 90, 0.12); }
.seal.melhor { border-left-color: #3ccf6e; }
.seal.pior, .seal.erro { border-left-color: #ff5a5a; }
.seal.misto, .seal.igual, .seal.sem-dado { border-left-color: #9a9aa5; }
</style>
