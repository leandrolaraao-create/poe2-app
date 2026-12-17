<script setup lang="ts">
// Usabilidade (Leandro 17/12): aviso único para as abas que precisam de um personagem, com os dois caminhos em botão
// (antes: "Importe o seu personagem na aba Personagem primeiro", e não existia aba com esse nome).
defineProps<{ motivo?: string }>()
const emit = defineEmits<{ (e: 'ir', tab: string): void }>()
</script>

<template>
  <div class="sem-personagem">
    <b>Esta parte precisa de um personagem carregado.</b>
    <span v-if="motivo" class="muted"> {{ motivo }}</span>
    <div class="botoes">
      <button class="pri" @click="emit('ir', 'personagem')">👤 Carregar o meu personagem</button>
      <button @click="emit('ir', 'guiado')">🧙 Criar uma build do zero</button>
    </div>
  </div>
</template>

<style scoped>
.sem-personagem { border: 1px dashed var(--bronze); border-radius: var(--raio-borda); padding: 10px 12px; margin: 8px 0 12px; }
.botoes { display: flex; gap: 8px; margin-top: 8px; flex-wrap: wrap; }
</style>
