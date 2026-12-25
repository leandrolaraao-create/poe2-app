<script setup lang="ts">
// Usabilidade (Leandro 17/12): tela de entrada para quem nunca usou o app. Três caminhos, cada um com o que precisa e
// um botão. Nenhuma conta nova: cada botão leva à aba que já faz o trabalho.
const props = defineProps<{ temPersonagem: boolean; personagem?: string; motor: string; teclaJanela?: string; ctrlC: boolean; reabrindo?: boolean }>()
const emit = defineEmits<{ (e: 'ir', tab: string): void; (e: 'guia'): void }>()
</script>

<template>
  <section class="inicio">
    <h2>O que você quer fazer?</h2>
    <p class="estado">
      <span v-if="props.motor === 'erro'" class="erro">O motor de cálculo não abriu: feche e abra o app. Se continuar, mande o arquivo app.log (Diagnóstico › Abrir pasta do registro).</span>
      <span v-else-if="props.motor !== 'pronto'" class="muted">⏳ O motor de cálculo está {{ props.motor }}. Espere ele ficar pronto (rodapé à direita).</span>
      <span v-else-if="props.reabrindo" class="muted">⏳ Abrindo a build da última vez…</span>
      <span v-else-if="props.temPersonagem">✓ Personagem carregado: <b>{{ props.personagem }}</b>. <a href="#" @click.prevent="emit('ir', 'personagem')">trocar</a></span>
      <span v-else>Nenhum personagem carregado ainda.</span>
    </p>
    <div class="cartoes">
      <div class="cartao">
        <h3>🛡 Avaliar itens do jogo</h3>
        <p>Para quem já joga: passe o mouse num item, aperte Ctrl+C e o app diz se ele é melhor que o que você usa.</p>
        <ol>
          <li :class="{ feito: props.temPersonagem }">{{ props.temPersonagem ? '✓' : '' }} Carregar o seu personagem (uma vez; depois só atualizar)</li>
          <li>No jogo: mouse no item + <b>Ctrl+C</b><span v-if="!props.ctrlC" class="erro"> (desligado em Configurações)</span></li>
          <li>Ver o selo ao lado do mouse ou a janela de análise ({{ props.teclaJanela ?? 'tecla em Configurações' }})</li>
        </ol>
        <button class="pri" @click="emit('ir', props.temPersonagem ? 'itens' : 'personagem')">{{ props.temPersonagem ? 'Avaliar itens' : 'Carregar o meu personagem' }}</button>
      </div>
      <div class="cartao">
        <h3>🧙 Criar uma build</h3>
        <p>Escolha a classe, a habilidade principal e se quer mais dano ou mais defesa. O app escolhe os suportes e os pontos da árvore e diz por quê.</p>
        <ol>
          <li>Começar um personagem novo ou usar o carregado</li>
          <li>Escolher a habilidade e a prioridade</li>
          <li>Apertar <b>Montar</b></li>
        </ol>
        <button class="pri" @click="emit('ir', 'guiado')">Criar build</button>
      </div>
      <div class="cartao">
        <h3>📜 Seguir um guia</h3>
        <p>Tem a build de um criador de conteúdo? O app compara com a sua e mostra o que falta para chegar lá.</p>
        <ol>
          <li>Mobalytics: na página do guia, <b>Download Build File</b> (arquivo .build)</li>
          <li>Ou o código do PoB que o criador publicou</li>
          <li><b>Abrir o guia (.build)</b> e depois <b>Seguir este guia</b></li>
        </ol>
        <button class="pri" @click="emit('guia')">Seguir um guia</button>
      </div>
    </div>
    <p class="muted mini">As ferramentas finas (ranking de gemas, otimizador da ascensão, árvore nó a nó, critérios do ranking, condições) ficam em <b>▸ Avançado</b>, no topo.</p>
  </section>
</template>

<style scoped>
.estado { margin: 4px 0 12px; }
.cartoes { display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 12px; }
.cartao { border: 1px solid var(--bronze); border-radius: var(--raio-borda); padding: 10px 14px 14px; display: flex; flex-direction: column; background: var(--pedra-2); }
.cartao h3 { margin-top: 4px; }
.cartao p { margin: 0 0 6px; }
.cartao ol { margin: 0 0 12px 1.1rem; padding: 0; line-height: 1.6; flex: 1; }
.cartao button { align-self: flex-start; font-size: 14px; padding: 7px 16px; }
.feito { color: var(--ganho); }
</style>
