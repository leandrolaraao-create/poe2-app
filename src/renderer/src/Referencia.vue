<script setup lang="ts">
import { enTag, gameTermsEn } from '@shared/gameTerms'
// Fase 15c (pedido do Leandro, 10/12/2026): build de referência lado a lado. A referência roda num motor separado e
// não muda a build do app. As etapas são as do PoB (árvores, itens, gemas e configuração com o título do autor).
import { computed, ref, watch } from 'vue'
import type { RefProfile, RefSets, TreeMetas } from '@shared/montar'
import type { SkillRef } from '@shared/ascRank'
import { metasDaRef, PCT_REF_PADRAO, refRows } from '@shared/refProfile'
import { gameNum } from '@shared/numFormat'
import { gemPt } from '@shared/gemNames'
import PecasChave, { type Travas } from './PecasChave.vue'
import Roteiro from './Roteiro.vue'
import type { ImportResult } from '@shared/ipc'
import type { FaltaConfigRow } from '@shared/conditions'

const props = defineProps<{ skills: SkillRef[]; versao: number; hasBuild?: boolean }>()
const emit = defineEmits<{ (e: 'metas', m: TreeMetas): void; (e: 'build', r: ImportResult): void; (e: 'travas', t: Travas): void }>()

const code = ref('')
const busy = ref(false)
const erro = ref('')
const aviso = ref('')
const sets = ref<RefSets>()
const sel = ref<{ spec?: number; itemSet?: number | string; skillSet?: number | string; configSet?: number | string }>({})
const perfil = ref<RefProfile>()
const minha = ref<RefProfile>()
const versaoMinha = ref(-1)

async function run<T>(p: Promise<{ ok: true; value: T } | { ok: false; error: string }>): Promise<T | undefined> {
  busy.value = true
  erro.value = ''
  try {
    const r = await p
    if (!r.ok) { erro.value = r.error; return undefined }
    return r.value
  } catch (e) { erro.value = (e as Error).message; return undefined } finally { busy.value = false }
}
async function atualizarMinha(): Promise<void> {
  // 0.1.76: sem build no app (só o .build aberto) não há o que comparar
  if (!props.hasBuild) return
  const m = await run(window.app.refMinha())
  if (m) { minha.value = m; versaoMinha.value = props.versao }
}
async function carregar(): Promise<void> {
  const r = await run(window.app.refCarregar(code.value))
  if (!r) return
  sets.value = r.sets
  sel.value = { ...r.sets.active }
  perfil.value = r.profile
  await atualizarMinha()
}
// arquivo .build do planejador (guias do Mobalytics): o app monta a build do PoB no nível escolhido
const nivelArq = ref(100)
const arqInfo = ref<{ nome: string; faltam: string[]; avisos: string[]; nivelMinimo?: number; nivel: number }>()
async function abrirArquivo(): Promise<void> {
  const r = await run(window.app.refArquivoBuild(nivelArq.value))
  if (!r) { if (erro.value === 'cancelado') erro.value = ''; return }
  arqInfo.value = { nome: r.nome, faltam: r.faltam, avisos: r.avisos, nivelMinimo: r.nivelMinimo, nivel: r.nivel }
  sets.value = r.sets
  sel.value = { ...r.sets.active }
  perfil.value = r.profile
  await atualizarMinha()
}
async function usarComoMinha(): Promise<void> {
  const r = await run(window.app.refUsarComoMinha())
  if (r) emit('build', r)
}
// a build chegou depois da referência (ex.: "Usar como a minha build"): já mostra a comparação
watch(() => props.hasBuild, (v) => { if (v && perfil.value) void atualizarMinha() })
async function etapa(): Promise<void> {
  const p = await run(window.app.refEtapa({ ...sel.value }))
  if (p) perfil.value = p
  falta.value = undefined
}
// Peça 4: caixas da Configuração que a referência liga e o que a sua build tem para sustentar cada uma
const falta = ref<FaltaConfigRow[]>()
async function verFalta(): Promise<void> {
  const r = await run(window.app.refFaltaConfig({ ...sel.value }))
  if (r) falta.value = r
}
const STATUS_FALTA = { falta: 'falta na sua build', tem: 'a sua build já aplica', 'ref-sem-fonte': 'nem a referência aplica' } as const
const desatualizada = computed(() => !!minha.value && versaoMinha.value !== props.versao)
const linhas = computed(() => (perfil.value && minha.value ? refRows(perfil.value, minha.value) : []))
const fmt = (v: number | undefined, unit?: string) => (v === undefined ? 'sem dado' : gameNum(v) + (unit ?? ''))
function dif(r: (typeof linhas.value)[number]): string {
  if (r.kind !== 'mais' || r.ref === undefined || r.mine === undefined) return ''
  const d = r.mine - r.ref
  if (d >= 0) return d === 0 ? 'igual' : `superou (+${gameNum(d)}${r.unit ?? ''})`
  return `falta ${gameNum(-d)}${r.unit ?? ''}`
}
const nomeLinha = (r: (typeof linhas.value)[number]) => (r.key.startsWith('dps:') ? `Dano por segundo de ${gemPt(r.label) ?? r.label}` : r.label)
const titulo = (t: string, extra?: string) => (t === 'Default' ? 'Padrão' : t) + (extra ? ` (${extra})` : '')
// E5b: quanto da referência vira meta (a pessoa escolhe; 0 = sem meta)
const pctDps = ref<number>(PCT_REF_PADRAO.dps)
const pctTempo = ref<number>(PCT_REF_PADRAO.tempo)
function usarMetas(): void {
  if (!perfil.value) return
  const x = props.skills[0]?.name
  const { metas, semDano } = metasDaRef(perfil.value, x, { dps: pctDps.value, tempo: pctTempo.value })
  aviso.value = semDano ? `A referência não usa ${gemPt(semDano) ?? semDano}: o dano mínimo ficou vazio (outra habilidade não serve de comparação).` : ''
  emit('metas', metas)
}
</script>

<template>
  <div class="card">
    <h3>Build de referência</h3>
    <p class="muted mini">
      Cole o código do PoB de uma build comprovada (de um guia ou de outro jogador). Escolha a etapa (as árvores e os
      conjuntos que o autor salvou no PoB, ex.: "Lvl 1-30") e compare com a build do app. Tudo calculado pelo PoB, num
      motor separado: a sua build não muda. A referência usa a configuração que veio no código dela.
    </p>
    <textarea v-model="code" rows="2" placeholder="Código do PoB da build de referência" :disabled="busy"></textarea>
    <div class="opts">
      <button :disabled="busy || !code.trim()" @click="carregar">{{ busy && !perfil ? 'Carregando…' : 'Carregar referência' }}</button>
      <span class="muted mini">ou</span>
      <button :disabled="busy" @click="abrirArquivo">Abrir arquivo .build (guia do Mobalytics)</button>
      <label class="mini">no nível <input v-model.number="nivelArq" type="number" min="1" max="100" class="num" :disabled="busy" /></label>
      <button v-if="perfil" :disabled="busy" @click="atualizarMinha">Atualizar a minha build{{ desatualizada ? ' (mudou)' : '' }}</button>
    </div>
    <p v-if="erro" class="erro">{{ erro }}</p>
    <p v-if="arqInfo" class="mini">Referência do arquivo: <b>{{ arqInfo.nome }}</b>, montada no nível {{ arqInfo.nivel }} (só as gemas e os itens que o guia marca para esse nível). Os itens raros viram itens com as linhas do guia.
      <template v-if="arqInfo.faltam.length"><br /><span class="erro">Sem dado no PoB ({{ arqInfo.faltam.length }}): {{ arqInfo.faltam.join('; ') }}</span></template>
      <template v-else> O PoB reconheceu todas as peças.</template>
      <template v-for="a in arqInfo.avisos" :key="a"><br /><span class="muted">{{ a }}</span></template>
      <br /><button class="mini" :disabled="busy" @click="usarComoMinha">Usar como a minha build</button>
      <span class="muted mini">o Ctrl+C passa a comparar os itens com a build do guia neste nível (no lugar do personagem importado)</span>
      <template v-if="arqInfo.nivelMinimo"><br /><button class="mini" :disabled="busy" @click="nivelArq = arqInfo.nivelMinimo!; abrirArquivo()">Escolher o arquivo de novo no nível {{ arqInfo.nivelMinimo }}</button></template></p>
    <template v-if="sets && perfil">
      <div class="opts">
        <label>Árvore
          <select v-model.number="sel.spec" :disabled="busy" @change="etapa">
            <option v-for="s in sets.specs" :key="s.id" :value="s.id">{{ titulo(s.title, `${s.points} pontos${s.ascPoints ? ` + ${s.ascPoints} de ascensão` : ''}`) }}</option>
          </select></label>
        <label v-if="sets.itemSets.length > 1">Itens
          <select v-model="sel.itemSet" :disabled="busy" @change="etapa"><option v-for="s in sets.itemSets" :key="s.id" :value="s.id">{{ titulo(s.title) }}</option></select></label>
        <label v-if="sets.skillSets.length > 1">Gemas
          <select v-model="sel.skillSet" :disabled="busy" @change="etapa"><option v-for="s in sets.skillSets" :key="s.id" :value="s.id">{{ titulo(s.title) }}</option></select></label>
        <label v-if="sets.configSets.length > 1">Configuração
          <select v-model="sel.configSet" :disabled="busy" @change="etapa"><option v-for="s in sets.configSets" :key="s.id" :value="s.id">{{ titulo(s.title) }}</option></select></label>
      </div>
      <p class="muted mini">Referência: {{ perfil.summary.className ?? 'sem dado' }}{{ perfil.summary.ascendancy && perfil.summary.ascendancy !== 'None' ? ` ${perfil.summary.ascendancy}` : '' }}{{ enTag() }}, nível {{ perfil.summary.level ?? 'sem dado' }} (o PoB guarda um nível só para todas as etapas da build). {{ gameTermsEn() ? '' : 'Nomes de habilidade em português pela lista oficial; ' }}Dano comparado só entre habilidades com o mesmo nome.</p>
      <p v-if="!props.hasBuild" class="muted mini">Ainda não há build no app para comparar. Com um arquivo .build, "Usar como a minha build" põe a build do guia no app.</p>
      <template v-if="props.hasBuild">
      <table class="cmp">
        <tr><th></th><th>Referência</th><th>Sua build</th><th></th></tr>
        <tr v-for="r in linhas" :key="r.key">
          <td>{{ nomeLinha(r) }}</td><td>{{ fmt(r.ref, r.unit) }}</td><td>{{ fmt(r.mine, r.unit) }}</td>
          <td :class="{ ganho: r.ok === true, perda: r.ok === false }">{{ dif(r) }}</td>
        </tr>
      </table>
      <div class="opts">
        <label>Dano: <input v-model.number="pctDps" type="number" min="0" max="200" class="num1" :disabled="busy" />% da referência</label>
        <label>Tempo de sobrevivência: <input v-model.number="pctTempo" type="number" min="0" max="200" class="num1" :disabled="busy" />% da referência</label>
        <button :disabled="busy" @click="usarMetas">Usar como metas das funções automáticas</button>
        <span class="muted mini">Vida, mana e escudo da referência; resistência no limite onde ela está no limite; dano mínimo da habilidade {{ gemPt(props.skills[0]?.name) ?? props.skills[0]?.name ?? 'X' }} (só se a referência usa a mesma) e tempo de sobrevivência na porcentagem escolhida (0 = sem meta). Depois dá para mudar cada meta e o peso dela na tela da função.</span>
      </div>
      <p v-if="aviso" class="muted mini">{{ aviso }}</p>
      <div class="faltaBox">
      <h4>O que falta para chegar lá (Configuração)</h4>
      <p class="muted mini">
        A referência é o alvo, então fica com a Configuração do autor. Aqui, cada caixa que ela liga (inimigo chocado,
        congelado...) e quem aplica o estado nela e na sua build, pelo grafo de condições. "Falta" diz o que a sua build ainda
        não tem; "nem a referência aplica" quer dizer que o número dela conta a caixa sem nada que aplique o estado.
      </p>
      <div class="opts"><button :disabled="busy" @click="verFalta">{{ falta ? 'Ver de novo' : 'Ver o que falta' }}</button></div>
      <p v-if="falta && !falta.length" class="muted mini">A referência não liga nenhuma caixa que o catálogo conhece.</p>
      <div v-for="f in falta ?? []" :key="f.var" class="falta mini">
        <b>{{ f.rotulo }}</b> <span class="muted">({{ f.estados.join(', ') }})</span> ·
        <span :class="{ perda: f.status === 'falta', ganho: f.status === 'tem', muted: f.status === 'ref-sem-fonte' }">{{ STATUS_FALTA[f.status] }}</span>
        <div v-for="p in f.refPor" :key="'r' + p" class="muted">na referência: {{ p }}</div>
        <div v-for="p in f.minhaPor" :key="'m' + p" class="muted">na sua: {{ p }}</div>
      </div>
      </div>
      <Roteiro :skills="props.skills" />
      <PecasChave :skills="props.skills" :sel="sel" :versao="props.versao" @build="(r) => emit('build', r)" @travas="(t) => emit('travas', t)" />
      </template>
    </template>
  </div>
</template>

<style scoped>
.num1 { width: 4.5em; }
.card { border: 1px solid #3a3027; border-radius: 8px; padding: 8px 14px 12px; margin: 12px 0; background: #1c1a1d; }
.card h3 { margin: 4px 0 8px; }
.opts { display: flex; gap: 0.8rem; align-items: center; flex-wrap: wrap; margin: 0.4rem 0; }
.mini { font-size: .85em; }
textarea { width: 100%; box-sizing: border-box; }
.cmp td, .cmp th { padding: 2px 14px 2px 0; text-align: left; }
.ganho { color: #5fd3b5; }
.perda { color: #f2884b; }
.falta { margin: 4px 0; padding-left: 8px; border-left: 2px solid #3a3027; }
h4 { margin: 10px 0 4px; color: #e8cd8e; }
</style>
