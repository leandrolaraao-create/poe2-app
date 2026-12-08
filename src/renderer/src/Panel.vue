<script setup lang="ts">
import { ref } from 'vue'
import type { PanelPayload } from '@shared/ipc'
import { SLOT_PT } from '@shared/sealFormat'

// Janela de análise no overlay: itens avaliados na sessão, por slot, do 1 (melhor) ao pior.
// Só desenha. Não recebe clique nem foco (o clique passa para o jogo); a tecla mostra/esconde.
const panel = ref<PanelPayload>({ visible: false, groups: [], errors: [] })
window.overlay.onPanel((p) => (panel.value = p))
</script>

<template>
  <div v-if="panel.visible" class="panel">
    <div class="head">Análises da sessão</div>
    <div v-if="panel.groups.length === 0 && panel.errors.length === 0" class="empty">Nenhum item avaliado ainda.</div>
    <div v-for="g in panel.groups" :key="g.slot" class="group">
      <div class="slot">{{ SLOT_PT[g.slot] ?? g.slot }}</div>
      <div v-for="it in g.items" :key="it.key" class="entry" :class="it.verdict">
        <span class="rank">{{ it.rank }}º</span>
        <span class="name">{{ it.name }}</span>
        <div class="line">{{ it.seal.join(' · ') }}</div>
      </div>
    </div>
    <div v-if="panel.errors.length" class="group">
      <div class="slot">Sem avaliação</div>
      <div v-for="e in panel.errors" :key="e.at" class="entry erro">
        <span class="name">{{ e.name }}</span>
        <div class="line">{{ e.error }}</div>
      </div>
    </div>
  </div>
</template>

<style>
.panel {
  position: absolute; right: 12px; top: 12%; width: 340px; max-height: 76%; overflow: hidden; pointer-events: none;
  padding: 8px 10px; border-radius: 8px; background: rgba(24, 24, 30, 0.9); color: #fff; font: 13px system-ui, sans-serif;
}
.panel .head { font-weight: 700; margin-bottom: 6px; }
.panel .empty { opacity: 0.7; }
.panel .group { margin-bottom: 8px; }
.panel .slot { font-size: 11px; text-transform: uppercase; letter-spacing: 0.04em; opacity: 0.7; margin-bottom: 3px; }
.panel .entry { border-left: 4px solid #888; padding: 2px 8px; margin-bottom: 4px; }
.panel .rank { font-weight: 700; margin-right: 6px; }
.panel .name { font-weight: 600; }
.panel .line { opacity: 0.9; font-size: 12px; }
.panel .entry.melhor { border-left-color: #3ccf6e; }
.panel .entry.pior, .panel .entry.erro { border-left-color: #ff5a5a; }
</style>
