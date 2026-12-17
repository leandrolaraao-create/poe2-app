<script setup lang="ts">
// 0.1.80 (Leandro 17/12/2026): seguir o guia com melhorias em paralelo. Três colunas (você agora, o guia na etapa do
// seu nível e a melhor variação) e a lista "próximos passos" com os passos do guia e as melhorias juntos.
import { computed, onMounted, ref } from 'vue'
import type { Coluna, ParaleloEstado } from '@shared/paralelo'
import { gameNum } from '@shared/numFormat'
import { gemPt } from '@shared/gemNames'
import { pctTxt } from '@shared/nota'

const props = defineProps<{ compacto?: boolean }>()
const emit = defineEmits<{ (e: 'abrir'): void }>()
const e = ref<ParaleloEstado>()
onMounted(async () => {
  e.value = await window.app.paraleloEstado()
  window.app.onParalelo((x) => { e.value = x })
})
const ativo = computed(() => !!e.value && e.value.fase !== 'parado')
const ocupado = computed(() => ['montando o guia', 'procurando melhorias', 'medindo os passos do guia'].includes(e.value?.fase ?? ''))
async function parar(): Promise<void> { e.value = await window.app.paraleloParar() }
// REGRA (Leandro 17/12): a mesma habilidade nas três colunas; padrão = a principal da lateral, pode trocar aqui
const nomeSkill = (s?: string) => (s ? gemPt(s) ?? s : '')
async function escolher(ev: Event): Promise<void> { e.value = await window.app.paraleloSkill((ev.target as HTMLSelectElement).value) }
function danoDe(c?: Coluna): string {
  if (!c) return 'sem dado'
  const s = e.value?.skill
  if (!s) return `${n(c.dano)}${c.skill ? ` (${nomeSkill(c.skill)})` : ''}`
  if (!c.danos) return 'sem dado'
  return c.danos[s] === undefined ? 'não usa esta habilidade' : n(c.danos[s])
}

type Linha = { rotulo: string; v: (c?: Coluna) => string }
const n = (v?: number, u = '') => (v === undefined ? 'sem dado' : gameNum(v) + u)
const LINHAS: Linha[] = [
  { rotulo: 'Nível', v: (c) => (c?.nivel !== undefined ? String(c.nivel) : 'sem dado') },
  { rotulo: 'Dano por segundo', v: danoDe },
  { rotulo: 'Vida', v: (c) => n(c?.vida) },
  { rotulo: 'Escudo de energia', v: (c) => n(c?.escudo) },
  { rotulo: 'Mana', v: (c) => n(c?.mana) },
  { rotulo: 'Tempo de sobrevivência', v: (c) => n(c?.tempo, ' s') },
  { rotulo: 'Resistências (fogo / frio / raio / caos)', v: (c) => (c ? (['Fire', 'Cold', 'Lightning', 'Chaos'] as const).map((k) => n(c.res[k], '%')).join(' / ') : 'sem dado') }
]
const qtdMelhorias = computed(() => e.value?.melhorias.length ?? 0)
</script>

<template>
  <div v-if="ativo && e" class="paralelo" :class="{ compacto: props.compacto }">
    <h3>Guia em paralelo: {{ e.guia?.nome ?? 'guia' }}</h3>
    <p class="muted mini">
      <template v-if="e.guia">Etapa <b>{{ e.guia.etapa }}</b>, nível {{ e.guia.nivel }}{{ e.guia.etapaAuto ? ' (a última etapa cuja árvore cabe nos pontos do seu nível)' : '' }}. </template>
      <span v-if="ocupado">⏳ {{ e.fase }}{{ e.motivos.length && e.fase === 'procurando melhorias' ? `: ${e.motivos[0]}` : '' }}…</span>
      <span v-else-if="e.fase === 'erro'" class="erro">{{ e.erro }}</span>
      <span v-else-if="e.fase === 'pronto'">✓ {{ qtdMelhorias ? `${qtdMelhorias} melhoria(s) sobre o guia` : 'nenhuma troca supera o guia agora' }}<template v-if="e.ms"> · {{ Math.round(e.ms / 1000) }} s</template>. Refaz sozinho quando você importa, atualiza ou sobe de nível.</span>
    </p>
    <template v-if="props.compacto">
      <button class="mini" @click="emit('abrir')">Ver o guia em paralelo</button>
    </template>
    <template v-else>
      <table class="cols">
        <tr><th></th><th>Você agora</th><th>Guia</th><th>Melhor variação</th></tr>
        <tr v-if="e.skill">
          <td>Habilidade comparada</td>
          <td colspan="3">
            <select :value="e.skillEscolhida ?? ''" @change="escolher">
              <option value="">a principal da lateral{{ !e.skillEscolhida && e.skill ? ` (${nomeSkill(e.skill)})` : '' }}</option>
              <option v-for="s in e.skills ?? []" :key="s" :value="s">{{ nomeSkill(s) }}</option>
            </select>
            <span class="muted mini"> a mesma nas três colunas</span>
            <div v-if="e.avisoSkill" class="muted mini">{{ e.avisoSkill }}</div>
          </td>
        </tr>
        <tr v-for="l in LINHAS" :key="l.rotulo">
          <td>{{ l.rotulo }}</td>
          <td>{{ e.temPersonagem ? l.v(e.colunas?.voce) : 'sem personagem' }}</td>
          <td>{{ l.v(e.colunas?.guia) }}</td>
          <td>{{ e.fase === 'pronto' || e.colunas?.variacao ? l.v(e.colunas?.variacao) : '…' }}</td>
        </tr>
      </table>
      <p class="muted mini">
        Melhor variação = o guia com as trocas que, medidas no PoB, sobem a nota e mantêm as metas tiradas do guia (vida, mana e escudo dele,
        resistências no limite onde ele está no limite, {{ 80 }}% do dano e {{ 90 }}% do tempo de sobrevivência). As trocas testadas: os itens que você
        tem equipados, nós da árvore com os mesmos pontos, pontos que o guia ainda não usa no seu nível e os suportes da habilidade principal. O app não vê o seu baú.
      </p>
      <p v-if="!e.temPersonagem" class="muted mini">Sem personagem carregado: a coluna "Você agora" e os passos do guia aparecem quando você carregar o seu personagem (aba Meu personagem).</p>

      <h4>Próximos passos</h4>
      <p class="muted mini">📜 = passo do guia, medido na sua build (quantas metas do alvo ficam batidas e a nota sobre você agora). ✨ = melhoria que supera o guia. Ordem: primeiro o que mais aproxima das metas, depois a maior nota.</p>
      <p v-if="e.fase === 'pronto' && !e.proximos.length" class="muted mini">Nada a fazer agora: nenhum passo do guia aproxima das metas e nenhuma troca supera o guia.</p>
      <ol class="passos">
        <li v-for="p in e.proximos" :key="p.id">
          <span class="tag" :class="p.origem">{{ p.origem === 'guia' ? '📜 guia' : '✨ melhoria' }}</span>
          <b>{{ p.titulo }}</b> <span class="muted">· {{ p.quanto }}</span>
          <div v-if="p.detalhe.length" class="muted mini">{{ p.detalhe.join(' · ') }}</div>
        </li>
      </ol>
      <details v-if="e.melhorias.length || e.motivos.length" class="mini">
        <summary>Como a variação foi procurada</summary>
        <div v-for="m in e.melhorias" :key="m.id">✨ {{ m.titulo }}: nota {{ pctTxt(m.nota) }}<template v-if="m.dano !== undefined"> (dano {{ pctTxt(m.dano) }}, defesa {{ pctTxt(m.defesa ?? 0) }})</template></div>
        <div v-for="x in e.motivos" :key="x" class="muted">{{ x }}</div>
        <div v-for="x in e.guia?.avisos ?? []" :key="x" class="muted">{{ x }}</div>
      </details>
      <div class="opts"><button class="mini" @click="parar">Parar de seguir o guia</button></div>
    </template>
  </div>
</template>

<style scoped>
.paralelo { border: 1px solid #6b5a3e; border-radius: 8px; padding: 8px 14px 12px; margin: 12px 0; background: #201c1a; }
.paralelo.compacto { margin: 12px 0 0; }
h3 { margin: 4px 0 6px; }
h4 { margin: 12px 0 4px; color: #e8cd8e; }
.mini { font-size: .85em; }
.cols td, .cols th { padding: 2px 14px 2px 0; text-align: left; }
.cols th { color: #e8cd8e; }
.passos { margin: 4px 0 8px 1.2em; padding: 0; }
.passos li { margin: 4px 0; }
.tag { border: 1px solid #6b5a3e; font-size: .75em; padding: 0 5px; border-radius: 4px; margin-right: 6px; }
.tag.melhoria { color: #5fd3b5; border-color: #2f6b5c; }
.tag.guia { color: #e8cd8e; }
.opts { display: flex; gap: 0.8rem; align-items: center; margin-top: 6px; }
</style>
