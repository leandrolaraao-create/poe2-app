<script setup lang="ts">
// U3 (plano de usabilidade): assistente da primeira vez. Enquanto o login oficial da GGG (OAuth) estiver fechado para
// apps novos, o personagem entra pelo Path of Building (PoE2). Aqui os passos do PoB vêm um de cada vez, com "Pronto,
// próximo", e no fim o app procura sozinho os arquivos de build mais novos na pasta padrão do PoB.
import { onMounted, ref } from 'vue'
import type { ImportResult, Result } from '@shared/ipc'

const emit = defineEmits<{ (e: 'build', r: Result<ImportResult>): void; (e: 'fechar'): void; (e: 'colar'): void }>()

const PASSOS = [
  { t: 'Abra o Path of Building (PoE2)', d: 'Na primeira vez, crie uma build nova (botão "New"). Nas próximas, abra sempre a mesma.' },
  { t: 'Vá na aba Import/Export Build', d: 'Fica no alto, à esquerda.' },
  { t: 'Entre na sua conta da GGG', d: 'O PoB pede o login quando você clica em importar. Depois escolha a liga e o personagem.' },
  { t: 'Clique em "Passive Tree and Jewels" e depois em "Items and Skills"', d: 'Não pule: sem isso a build fica vazia, sem a árvore e os itens do seu personagem.' },
  { t: 'Salve com Ctrl+S', d: 'O arquivo vai para Documentos > Path of Building (PoE2) > Builds. É dele que o app lê o personagem.' }
] as const

const etapa = ref<'tem' | number | 'arquivo'>('tem')
const recentes = ref<{ pasta: string; existe: boolean; arquivos: { nome: string; caminho: string; quando: string }[] }>()
const busy = ref(false)
const erro = ref('')
const quando = (iso: string) => new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })

async function procurar(): Promise<void> { recentes.value = await window.app.pobRecentes() }
onMounted(procurar)

function proximo(): void {
  if (typeof etapa.value === 'number') etapa.value = etapa.value + 1 < PASSOS.length ? etapa.value + 1 : 'arquivo'
  if (etapa.value === 'arquivo') void procurar()
}
function baixar(): void { void window.app.abrirPaginaPob(); etapa.value = 0 }
async function usar(caminho: string): Promise<void> {
  busy.value = true
  erro.value = ''
  const r = await window.app.usarPobRecente(caminho)
  busy.value = false
  if (!r.ok) { erro.value = r.error; return }
  emit('build', r)
}
async function outro(): Promise<void> {
  busy.value = true
  erro.value = ''
  const r = await window.app.choosePobFile()
  busy.value = false
  if (!r) return
  if (!r.ok) { erro.value = r.error; return }
  emit('build', r)
}
</script>

<template>
  <section class="pv">
    <h2>Primeira vez? Vamos carregar o seu personagem</h2>
    <p class="muted mini">O app lê o personagem por um programa gratuito, o Path of Building (PoE2). São 5 passos, uma vez só; depois é só salvar de novo no PoB.
      <a href="#" @click.prevent="emit('fechar')">Pular</a></p>

    <div v-if="etapa === 'tem'" class="caixa">
      <p><b>Você já tem o Path of Building (PoE2) instalado?</b></p>
      <p class="botoes">
        <button class="pri" @click="etapa = recentes?.arquivos.length ? 'arquivo' : 0">Sim</button>
        <button @click="baixar">Não: abrir a página de download</button>
      </p>
      <p v-if="recentes?.arquivos.length" class="ok mini">Achei {{ recentes.arquivos.length }} build(s) salvas no PoB neste computador: "Sim" vai direto para elas.</p>
      <p class="muted mini">A página de download é a oficial do projeto, no GitHub. Baixe o instalador da versão mais nova (arquivo .exe).</p>
    </div>

    <div v-else-if="typeof etapa === 'number'" class="caixa">
      <p class="muted mini">Passo {{ etapa + 1 }} de {{ PASSOS.length }}</p>
      <p class="titulo">{{ PASSOS[etapa]!.t }}</p>
      <p>{{ PASSOS[etapa]!.d }}</p>
      <p class="botoes">
        <button :disabled="etapa === 0" @click="etapa = (etapa as number) - 1">← Voltar</button>
        <button class="pri" @click="proximo">Pronto, próximo →</button>
      </p>
    </div>

    <div v-else class="caixa">
      <p class="titulo">Escolha a build que você salvou</p>
      <template v-if="recentes?.arquivos.length">
        <p class="mini muted">As mais novas da pasta {{ recentes.pasta }}:</p>
        <div v-for="(a, i) in recentes.arquivos" :key="a.caminho" class="arq">
          <span><b>{{ a.nome }}</b> <span class="muted mini">salva {{ quando(a.quando) }}{{ i === 0 ? ' · a mais nova' : '' }}</span></span>
          <button :class="{ pri: i === 0 }" :disabled="busy" @click="usar(a.caminho)">Usar esta</button>
        </div>
      </template>
      <p v-else-if="recentes && !recentes.existe" class="aviso">Não achei a pasta {{ recentes.pasta }}. Salvou com Ctrl+S no PoB? Se salvou em outro lugar, escolha o arquivo.</p>
      <p v-else class="aviso">A pasta do PoB está vazia: salve a build com Ctrl+S no PoB e clique em "Procurar de novo".</p>
      <p class="botoes">
        <button :disabled="busy" @click="procurar">Procurar de novo</button>
        <button :disabled="busy" @click="outro">Escolher outro arquivo</button>
        <a href="#" class="mini" @click.prevent="emit('colar')">ou colar o código do PoB</a>
      </p>
      <p v-if="busy" class="muted">Carregando o personagem…</p>
      <p v-if="erro" class="erro">{{ erro }}</p>
    </div>
  </section>
</template>

<style scoped>
.pv { border: 1px solid var(--ouro); border-radius: var(--raio-borda); padding: 10px 16px 14px; margin-bottom: 14px; background: var(--pedra-2); }
.caixa { max-width: 640px; }
.titulo { font-size: 16px; font-weight: 600; color: var(--ouro-claro); margin: 4px 0; }
.botoes { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; }
.arq { display: flex; justify-content: space-between; align-items: center; gap: 10px; padding: 4px 0; border-bottom: 1px solid var(--bronze); }
.ok { color: var(--ganho); }
</style>
