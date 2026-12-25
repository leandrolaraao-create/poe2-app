<script setup lang="ts">
// Fase 5: PoB e jogo lado a lado. A pessoa digita o que o jogo mostra; o app testa cada suspeita no PoB e diz qual leva
// o número do app ao do jogo. É a mesma tela na aba Calibração e no passo "Conferir no jogo" de Criar build.
import { computed, ref, watch } from 'vue'
import type { BuildSummary } from '@shared/engine'
import type { SkillRef } from '@shared/ascRank'
import { calibrar, filaDeRegras, medidaDe, naoLidasPara, relatorio, CAMPOS, type CalibracaoRaw, type ChaveCal, type LinhaCal, type LinhaNaoLida, type MedidaCal } from '@shared/calibracao'
import SemPersonagem from './SemPersonagem.vue'
import { gemPt } from '@shared/gemNames'
import { classeTxt } from '@shared/personagem'
import { motivoPt } from '@shared/motivoPt'

const props = defineProps<{ ativo: boolean; summary?: BuildSummary; skills: SkillRef[]; mainSel?: string; passo?: boolean }>()
const emit = defineEmits<{ (e: 'penalidade', v: number): void; (e: 'ir', tab: string): void }>()

const raw = ref<CalibracaoRaw>()
const erro = ref('')
const medindo = ref(false)
const msg = ref('')
const jogo = ref<Partial<Record<ChaveCal, string>>>({})
const medidas = ref<MedidaCal[]>([])
const escolhida = ref('')
const sel = computed(() => (props.skills.some((s) => `${s.group}.${s.active}` === escolhida.value) ? escolhida.value : props.mainSel ?? ''))

let pedido = 0
async function medir(): Promise<void> {
  if (!props.summary) return
  const eu = ++pedido
  const [g, a] = sel.value.split('.').map(Number)
  medindo.value = true
  const r = await window.app.calibracaoMedir(g || undefined, a || undefined)
  if (eu !== pedido) return
  medindo.value = false
  raw.value = r.ok ? r.value : undefined
  erro.value = r.ok ? '' : r.error
}
// mede de novo quando a build muda, mas só com a tela aberta
watch(() => [props.ativo, props.summary, sel.value] as const, ([on]) => { if (on) void medir() }, { immediate: true })
watch(() => props.ativo, async (on) => { if (on) { const r = await window.app.calibracaoLista(); if (r.ok) medidas.value = r.value } }, { immediate: true })
watch(sel, () => { for (const c of CAMPOS) if (c.grupo === 'habilidade') delete jogo.value[c.chave] })

const view = computed(() => (raw.value ? calibrar(raw.value, jogo.value) : undefined))
const grupos = computed(() => [
  { id: 'habilidade' as const, titulo: 'Painel da habilidade', dica: 'no jogo, abra o painel de habilidades e passe o mouse na habilidade' },
  { id: 'personagem' as const, titulo: 'Painel do personagem', dica: 'no jogo, tecla C' }
].map((g) => ({ ...g, linhas: (view.value?.linhas ?? []).filter((l) => l.campo.grupo === g.id && (l.app !== undefined || l.estado !== 'vazio')) })).filter((g) => g.linhas.length))
const naoLidas = computed(() => (raw.value && view.value ? naoLidasPara(raw.value, view.value.semExplicacao) : { citam: [], outras: [] }))
const fila = computed(() => filaDeRegras(medidas.value))
const num = (v: number | undefined, l: LinhaCal): string => (v === undefined ? 'sem dado' : v.toLocaleString('pt-BR', { maximumFractionDigits: l.campo.casas }) + (l.campo.unidade ?? ''))
const nomes = (cs: ChaveCal[]): string => cs.map((c) => CAMPOS.find((x) => x.chave === c)?.nome ?? c).join(', ')
const de = (n: LinhaNaoLida): string => (n.tipo === 'gema' ? `gema ${gemPt(n.onde ?? '') ?? n.onde}` : n.tipo === 'no' ? `nó ${n.onde}` : n.onde ?? 'item')

const atual = () => medidaDe(raw.value!, view.value!, { personagem: classeTxt(props.summary) || 'sem dado', nivel: props.summary?.level })
async function guardar(): Promise<void> {
  const r = await window.app.calibracaoSalvar(atual())
  if (r.ok) medidas.value = r.value
  msg.value = r.ok ? 'Medida guardada neste PC.' : r.error
}
async function copiar(m: Parameters<typeof relatorio>[0]): Promise<void> {
  await navigator.clipboard.writeText(relatorio(m))
  msg.value = 'Copiado. É só colar no chat.'
}
async function apagar(id: string): Promise<void> {
  const r = await window.app.calibracaoApagar(id)
  if (r.ok) medidas.value = r.value
}
</script>

<template>
  <section class="cal">
    <h2 v-if="!passo">Calibração com o jogo</h2>
    <h3 v-else>Conferir no jogo</h3>
    <p>Digite o que o jogo mostra, com o personagem parado na cidade. Preencha só o que quiser: o app compara e testa no PoB de onde vem cada diferença.</p>
    <SemPersonagem v-if="!summary" @ir="(t) => emit('ir', t)" />
    <template v-else>
      <p>
        <label>Habilidade
          <select :value="sel" @change="escolhida = ($event.target as HTMLSelectElement).value">
            <option v-for="s in skills" :key="`${s.group}.${s.active}`" :value="`${s.group}.${s.active}`">{{ gemPt(s.name) ?? s.name }}</option>
          </select>
        </label>
        <span v-if="medindo" class="muted mini"> testando as suspeitas no PoB…</span>
      </p>
      <p v-if="erro" class="perda">{{ erro }}</p>
      <template v-if="raw && view">
        <p v-if="raw.desligada" class="perda">Esta habilidade está desligada no PoB: {{ motivoPt(raw.desligada) }}</p>
        <p v-if="view.conferidas" class="resumo" :class="view.batem === view.conferidas ? 'ganho' : ''">
          <b>{{ view.batem }} de {{ view.conferidas }}</b> {{ view.conferidas === 1 ? 'número bate' : 'números batem' }} com o jogo.
        </p>
        <div v-if="view.primeira" class="primeira">
          <b>Primeira suspeita:</b> {{ view.primeira.titulo }}.
          <div class="mini">Com isso, o PoB chega ao número do jogo em: {{ nomes(view.primeira.explica) }}.
            <span v-if="view.primeira.estraga.length" class="perda">Mas deixa de bater: {{ nomes(view.primeira.estraga) }}.</span></div>
          <div class="mini">O que fazer: {{ view.primeira.fazer }}.
            <button v-if="view.primeira.h.tipo === 'penalidade'" @click="emit('penalidade', view.primeira.h.valor!)">Usar esta penalidade</button></div>
        </div>
        <div class="lado">
          <div v-for="g in grupos" :key="g.id">
            <h3>{{ g.titulo }} <span class="muted mini">({{ g.dica }})</span></h3>
            <table class="res">
              <tr><th></th><th>PoB</th><th>Jogo</th><th></th></tr>
              <tr v-for="l in g.linhas" :key="l.campo.chave">
                <td>{{ l.campo.nome }}</td>
                <td class="n">{{ num(l.app, l) }}</td>
                <td><input v-model="jogo[l.campo.chave]" type="text" class="num" inputmode="decimal" :aria-label="`${l.campo.nome} no jogo`" /></td>
                <td class="mini sit">
                  <span v-if="l.estado === 'bate'" class="ganho">✓ bate</span>
                  <span v-else-if="l.estado === 'invalido'" class="perda">não entendi o número</span>
                  <span v-else-if="l.estado === 'sem-dado'" class="muted">o PoB não calcula (sem dado)</span>
                  <template v-else-if="l.estado === 'difere'">
                    <span class="perda">≠ o jogo tem {{ num(Math.abs(l.diferenca!), l) }} {{ l.diferenca! > 0 ? 'a mais' : 'a menos' }}</span>
                    <div v-for="(s, i) in l.suspeitas" :key="i">{{ s.bate ? 'Suspeita' : 'Chega mais perto, sem fechar' }}: {{ s.titulo }} (daria {{ num(s.valor, l) }})</div>
                    <div v-if="!l.suspeitas.some((s) => s.bate)" class="muted">Nenhuma suspeita testada fecha: {{ l.campo.se }}.</div>
                  </template>
                </td>
              </tr>
            </table>
          </div>
        </div>
        <p class="muted mini">A coluna PoB segue o painel do jogo: sem o inimigo, sem dano contínuo, só a primeira parte da habilidade{{ raw.manaCheia ? ', com a mana cheia' : '' }}. A folga aceita é a do arredondamento (no dano por segundo, 1%).
          <template v-if="(raw.maos ?? 1) > 1"> Com duas armas, o menor e o maior dano são os da mão principal.</template>
          <template v-if="raw.parcial"> O tempo acabou antes de testar todas as suspeitas.</template>
          Suspeita não é prova: é a troca que faz a conta do PoB chegar no número do jogo.</p>

        <div v-if="view.semExplicacao.length && naoLidas.citam.length">
          <h3>Segunda suspeita: linhas que o PoB não lê</h3>
          <p class="mini">Elas falam dos números sem explicação ({{ nomes(view.semExplicacao.map((l) => l.campo.chave)) }}) e estão fora da conta:</p>
          <ul class="mini"><li v-for="(n, i) in naoLidas.citam" :key="i">{{ n.linha }} <span class="muted">· {{ de(n) }}</span></li></ul>
        </div>
        <details v-if="naoLidas.outras.length" class="mini">
          <summary>{{ naoLidas.citam.length ? 'Outras linhas' : 'Linhas' }} da build que o PoB não lê ({{ naoLidas.outras.length }})</summary>
          <ul><li v-for="(n, i) in naoLidas.outras" :key="i">{{ n.linha }} <span class="muted">· {{ de(n) }}</span></li></ul>
        </details>
        <p v-if="view.conferidas" class="btns">
          <button class="pri" @click="guardar">Guardar esta medida</button>
          <button @click="copiar(atual())">Copiar para o chat</button>
          <span class="muted mini"> {{ msg }}</span>
        </p>
      </template>

      <template v-if="!passo">
        <h3 v-if="fila.length">Fila de regras <span class="muted mini">(diferenças que nenhuma suspeita explicou)</span></h3>
        <table v-if="fila.length" class="res mini">
          <tr><th>Número</th><th>Habilidade</th><th>Medidas</th><th>Jogo ÷ PoB na última</th></tr>
          <tr v-for="i in fila" :key="i.chave + (i.skill ?? '')"><td>{{ i.nome }}</td><td>{{ i.skill ? gemPt(i.skill) ?? i.skill : '—' }}</td><td class="n">{{ i.vezes }}</td>
            <td class="n">{{ Number.isFinite(i.razao) ? i.razao.toLocaleString('pt-BR', { maximumFractionDigits: 3 }) : 'sem dado' }}</td></tr>
        </table>
        <details v-if="medidas.length">
          <summary>Medidas guardadas ({{ medidas.length }})</summary>
          <table class="res mini">
            <tr v-for="m in medidas" :key="m.id">
              <td>{{ new Date(m.quando).toLocaleString('pt-BR') }}</td><td>{{ m.personagem }}{{ m.nivel ? ` nível ${m.nivel}` : '' }}</td><td>{{ m.skill ? gemPt(m.skill) ?? m.skill : '' }}</td>
              <td>{{ m.linhas.filter((l) => l.bate).length }} de {{ m.linhas.length }} batem</td>
              <td><button @click="copiar(m)">Copiar</button> <button @click="apagar(m.id)">Apagar</button></td>
            </tr>
          </table>
        </details>
      </template>
    </template>
  </section>
</template>

<style scoped>
.lado { display: flex; flex-wrap: wrap; gap: 8px 32px; align-items: flex-start; }
.lado > div { flex: 1 1 380px; min-width: 0; }
.res td, .res th { padding: 3px 10px 3px 0; text-align: left; vertical-align: top; }
.res .n { text-align: right; white-space: nowrap; font-variant-numeric: tabular-nums; }
.num { width: 5.5rem; }
.btns { display: flex; gap: 8px; align-items: center; }
.sit { max-width: 360px; }
.primeira { border: 1px solid var(--ouro); border-radius: var(--raio-borda); padding: 8px 12px; margin: 8px 0; }
.resumo { font-size: 15px; }
.ganho { color: var(--ganho); }
.perda { color: var(--perda); }
</style>
