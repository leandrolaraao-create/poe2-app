<script setup lang="ts">
// Simplificação para leigos (24/12, escolha 1 da proposta): a aba "Criar build" vira um passo a passo de 6 etapas.
// Cada etapa usa o que o app já tem (montar automático, suportes medidos, árvore, itens); as etapas 5 e 6 são novas:
// o que falta de requisito, com as saídas do PoB, e a conferência com o painel do jogo, digitada pela pessoa.
import { computed, ref, watch } from 'vue'
import type { BuildSummary } from '@shared/engine'
import type { ImportResult } from '@shared/ipc'
import type { SkillRef } from '@shared/ascRank'
import { gameNum } from '@shared/numFormat'
import { conferir, requisitos, type LinhaConferir } from '@shared/criarPassos'
import Guiado from './Guiado.vue'
import Propagacao from './Propagacao.vue'
import TreeMapa from './TreeMapa.vue'
import TresCaminhos from './TresCaminhos.vue'

const props = defineProps<{ summary?: BuildSummary; level?: number; source?: string; skills: SkillRef[] }>()
const emit = defineEmits<{ (e: 'build', r: ImportResult): void; (e: 'ir', tab: string): void }>()

const PASSOS = ['Classe e habilidade', 'Suportes', 'Árvore e ascensão', 'Itens', 'Requisitos', 'Conferir no jogo'] as const
const passo = ref(Math.min(5, Math.max(0, Number(localStorage.getItem('criarPasso') ?? 0) || 0)))
watch(passo, (v) => localStorage.setItem('criarPasso', String(v)))
const temBuild = computed(() => !!props.summary)
// só o passo 1 tem como saber que acabou (há build com habilidade); os outros são para olhar e ajustar
const feito = (i: number) => i === 0 && temBuild.value && !!props.summary?.mainSkill

const reqs = computed(() => (props.summary ? requisitos(props.summary.stats) : []))
const faltas = computed(() => reqs.value.filter((r) => r.falta > 0))
const linhas = computed<LinhaConferir[]>(() => (props.summary ? conferir(props.summary) : []))
const jogo = ref<Record<string, string>>({})
const comparar = (l: LinhaConferir): { txt: string; cls: string } => {
  const raw = (jogo.value[l.chave] ?? '').replace(/\./g, '').replace(',', '.').replace('%', '').trim()
  if (!raw) return { txt: '', cls: '' }
  const v = Number(raw)
  if (!Number.isFinite(v)) return { txt: 'número?', cls: 'perda' }
  if (l.app === undefined) return { txt: 'o app não tem esse número', cls: 'muted' }
  const tol = Math.max(1, Math.abs(l.app) * 0.02)
  if (Math.abs(v - l.app) <= tol) return { txt: '✓ bate', cls: 'ganho' }
  return { txt: `≠ diferença de ${gameNum(v - l.app)}: ${l.seDiferente}`, cls: 'perda' }
}
</script>

<template>
  <div class="criar">
    <h2>Criar build</h2>
    <nav class="passos">
      <button v-for="(p, i) in PASSOS" :key="p" :class="{ on: passo === i, ok: feito(i) && passo !== i }" @click="passo = i">
        {{ feito(i) && passo !== i ? '✓' : i + 1 }} {{ p }}
      </button>
    </nav>

    <section v-show="passo === 0">
      <Guiado :has-build="temBuild" :level="level" :source="source" @build="(r) => emit('build', r)" @avancado="emit('ir', 'montar')" />
      <TresCaminhos v-if="temBuild && skills.length" :skills="skills" :summary="summary" @build="(r) => emit('build', r)" @proximo="passo = 1" />
    </section>

    <section v-show="passo === 1">
      <p v-if="!temBuild" class="muted">Primeiro o passo 1: escolha a classe e a habilidade.</p>
      <Propagacao v-else :skills="skills" @build="(r) => emit('build', r)" />
    </section>

    <section v-show="passo === 2">
      <p v-if="!temBuild" class="muted">Primeiro o passo 1: escolha a classe e a habilidade.</p>
      <TreeMapa v-else :skills="skills" @build="(r) => emit('build', r)" />
      <h3>Ascensão</h3>
      <p class="botoes">
        <button @click="emit('ir', 'otimizador')">Ascensão em ordem (otimizador)</button>
        <button @click="emit('ir', 'arvore')">Árvore completa, nó a nó</button>
      </p>
      <p class="muted mini">O PoB não diz em que nível cada provação libera os pontos de ascensão: isso fica com você.</p>
    </section>

    <section v-show="passo === 3">
      <h3>Itens</h3>
      <p>Dois jeitos, conforme o que você tem:</p>
      <ul>
        <li><b>Achou um item no jogo?</b> Passe o mouse e aperte Ctrl+C: o selo diz se equipa ou não.
          <button class="link" @click="emit('ir', 'itens')">Como avaliar itens</button></li>
        <li><b>Quer saber o que procurar?</b> Os únicos que valem no seu nível e as linhas de raro que mais rendem, por parte do equipamento.
          <button class="link" @click="emit('ir', 'montar')">Itens automáticos (Montar build)</button></li>
        <li><b>Quanto custa?</b> <button class="link" @click="emit('ir', 'precos')">Preços</button></li>
      </ul>
    </section>

    <section v-show="passo === 4">
      <h3>Requisitos: o que falta para tudo funcionar</h3>
      <p v-if="!temBuild" class="muted">Sem build ainda.</p>
      <template v-else>
        <p v-if="!faltas.length" class="ganho">Nada falta: atributos, resistências, espírito e mana fecham, pelas contas do PoB.</p>
        <table class="res">
          <tr><th>O quê</th><th>Você tem</th><th>Precisa</th><th>Situação</th><th>Como resolver</th></tr>
          <tr v-for="r in reqs" :key="r.chave" :class="{ falta: r.falta > 0 }">
            <td>{{ r.nome }}</td>
            <td>{{ r.tem === undefined ? 'sem dado' : gameNum(r.tem) }}{{ r.unidade }}</td>
            <td>{{ r.precisa === undefined ? '—' : gameNum(r.precisa) + r.unidade }}</td>
            <td :class="r.falta > 0 ? 'perda' : 'ganho'">{{ r.falta > 0 ? `falta ${gameNum(r.falta)}${r.unidade}` : 'ok' }}</td>
            <td class="mini">{{ r.falta > 0 ? r.como : '' }}</td>
          </tr>
        </table>
        <p class="muted mini">Resistência: o limite comum do jogo é 75%; o PoB já desconta a penalidade do ato escolhida na lateral. Atributo: gema com requisito que falta cai de nível no jogo.</p>
      </template>
    </section>

    <section v-show="passo === 5">
      <h3>Conferir no jogo</h3>
      <p>Abra o painel do personagem no jogo (tecla C) e digite o que ele mostra. Se bater, a build do app é a mesma do jogo.</p>
      <p v-if="!temBuild" class="muted">Sem build ainda.</p>
      <table v-else class="res">
        <tr><th>Onde olhar no jogo</th><th>O app diz</th><th>O jogo mostra</th><th></th></tr>
        <tr v-for="l in linhas" :key="l.chave">
          <td>{{ l.nome }} <span class="muted mini">({{ l.onde }})</span></td>
          <td>{{ l.app === undefined ? 'sem dado' : gameNum(l.app) + (l.unidade ?? '') }}</td>
          <td><input v-model="jogo[l.chave]" class="num" inputmode="decimal" /></td>
          <td :class="comparar(l).cls" class="mini">{{ comparar(l).txt }}</td>
        </tr>
      </table>
      <p class="muted mini">O dano é o "como no painel do jogo" (liga a chave na lateral para comparar). Diferença pequena, até 2%, conta como igual.</p>
    </section>

    <p class="nav">
      <button :disabled="passo === 0" @click="passo--">← Voltar</button>
      <button v-if="passo < PASSOS.length - 1" class="pri" @click="passo++">Próximo: {{ PASSOS[passo + 1] }} →</button>
    </p>
  </div>
</template>

<style scoped>
.passos { display: flex; flex-wrap: wrap; gap: 6px; margin: 6px 0 12px; }
.passos button { border-radius: 14px; padding: 4px 12px; font-size: 12.5px; }
.passos .on { background: var(--ouro); color: var(--pedra-0); font-weight: 600; }
.passos .ok { color: var(--ganho); border-color: var(--ganho); }
.botoes { display: flex; gap: 8px; flex-wrap: wrap; }
.link { background: none; border: none; color: var(--frio); text-decoration: underline; padding: 0 4px; cursor: pointer; }
.res td, .res th { padding: 4px 10px 4px 0; text-align: left; }
.falta td:first-child { color: var(--perda); }
.num { width: 6rem; }
.ganho { color: var(--ganho); }
.perda { color: var(--perda); }
.nav { display: flex; justify-content: space-between; max-width: 760px; margin-top: 16px; }
</style>
