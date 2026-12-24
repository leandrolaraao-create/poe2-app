<script setup lang="ts">
// Fase 7: os itens avaliados na sessão por destino (upgrade, base, vender, sem dado, jogar fora). Só mostra; o ✕ tira da lista.
import { DESTINO_ICONE, valorTxt, type GrupoBolsa } from '@shared/bolsa'

defineProps<{ grupos: GrupoBolsa[] }>()
defineEmits<{ fechar: [keys: string[]] }>()
</script>

<template>
  <div v-if="!grupos.length" class="empty">Nenhum item na lista. Aperte Ctrl+C em cada item da bolsa.</div>
  <section v-for="g in grupos" :key="g.destino" class="group bolsa" :class="'d-' + g.destino">
    <header class="slot"><span class="ic">{{ DESTINO_ICONE[g.destino] }}</span><span>{{ g.label }} · {{ g.itens.length }}</span><span v-if="g.total" class="tot">{{ g.total }}</span></header>
    <div v-for="i in g.itens" :key="i.key" class="entry">
      <div class="top">
        <span class="name">{{ i.nome }}</span>
        <span v-if="i.preco !== undefined && i.moeda" class="nota">{{ valorTxt(i.preco, i.moeda) }}</span>
        <button class="close" title="Tirar este item da lista" @click="$emit('fechar', [i.key])">✕</button>
      </div>
      <div class="mot">{{ i.motivos.join(' · ') }}</div>
    </div>
  </section>
</template>

<style>
.panel .bolsa { --cor: var(--cinza); }
.panel .bolsa.d-upgrade { --cor: var(--ganho); }
.panel .bolsa.d-base { --cor: #7fb8e8; }
.panel .bolsa.d-vender { --cor: var(--ouro-claro); }
.panel .bolsa.d-lixo { --cor: var(--perda); }
.panel .bolsa .slot, .panel .bolsa .ic { color: var(--cor); }
.panel .bolsa .tot { margin-left: auto; font-weight: 600; }
.panel .bolsa .entry { border-left-color: var(--cor); }
.panel .bolsa .mot { margin-top: 2px; font-size: 11.5px; line-height: 1.35; color: #cfc5b2; }
</style>
