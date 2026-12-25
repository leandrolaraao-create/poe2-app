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
import Paralelo from './Paralelo.vue'
import type { ImportResult, RefGuiaEtapa } from '@shared/ipc'
import type { FaltaConfigRow } from '@shared/conditions'

const props = defineProps<{ skills: SkillRef[]; versao: number; hasBuild?: boolean; temPersonagem?: boolean }>()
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
  guia.value = undefined // o código abriu: toma o lugar do guia .build
  sets.value = r.sets
  sel.value = { ...r.sets.active }
  perfil.value = r.profile
  await atualizarMinha()
}
// 0.1.77: guia .build (Mobalytics) inteiro, uma etapa por arquivo; nível automático (o menor em que a árvore cabe)
const guia = ref<RefGuiaEtapa>()
const nivelGuia = ref<number>()
function aplicarGuia(r: RefGuiaEtapa): void {
  guia.value = r
  nivelGuia.value = r.nivel
  sets.value = r.sets
  sel.value = { ...r.sets.active }
  perfil.value = r.profile
  falta.value = undefined
}
async function abrirArquivo(): Promise<void> {
  const r = await run(window.app.refArquivoBuild())
  if (!r) { if (erro.value === 'cancelado') erro.value = ''; return }
  aplicarGuia(r)
  await atualizarMinha()
}
async function trocarEtapa(idx: number, nivel?: number): Promise<void> {
  const r = await run(window.app.refEtapaGuia(idx, nivel))
  if (!r) return
  aplicarGuia(r)
  await atualizarMinha()
}
const chefe = computed(() => guia.value?.papeis.find((x) => x.principal))
const limpar = computed(() => guia.value?.papeis.filter((x) => !x.principal && x.area) ?? [])
const outras = computed(() => guia.value?.papeis.filter((x) => !x.principal && !x.area) ?? [])
const nomeSk = (n: string) => gemPt(n) ?? n
async function usarComoMinha(): Promise<void> {
  const r = await run(window.app.refUsarComoMinha())
  if (r) { emit('build', r); seguindo.value = true }
}
const seguindo = ref(false)
// 0.1.80: seguir o guia em paralelo com o personagem; sem personagem, o guia vira a build antes
async function seguirParalelo(): Promise<void> {
  if (!props.temPersonagem && guia.value) {
    const r = await run(window.app.refUsarComoMinha())
    if (!r) return
    emit('build', r)
    seguindo.value = true
  }
  await run(window.app.paraleloSeguir({ ...sel.value }))
}
// a build do app mudou: a comparação acompanha sozinha (sem botão "Atualizar a minha build")
watch(() => props.versao, () => { if (perfil.value && props.hasBuild) void atualizarMinha() })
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
  <div id="referencia" class="card">
    <h3>Seguir uma build de guia</h3>
    <p class="muted mini">Abra o guia do Mobalytics (arquivo .build; dá para escolher todos os arquivos do guia de uma vez, um por etapa) ou cole o código do PoB de uma build. O app monta a build com o PoB e mostra o que falta para chegar nela.</p>
    <div class="opts">
      <button :disabled="busy" @click="abrirArquivo">{{ busy && !perfil ? 'Abrindo…' : 'Abrir o guia (.build)' }}</button>
    </div>
    <details class="mini">
      <summary>Tenho o código do PoB</summary>
      <textarea v-model="code" rows="2" placeholder="Código do PoB da build de referência" :disabled="busy"></textarea>
      <div class="opts"><button :disabled="busy || !code.trim()" @click="carregar">Carregar código</button></div>
    </details>
    <p v-if="erro" class="erro">{{ erro }}</p>
    <div v-if="guia" class="guia">
      <div class="opts">
        <b v-if="guia.etapas.length === 1">{{ guia.nome }}</b>
        <label v-if="guia.etapas.length > 1">Etapa
          <select :value="guia.etapa" :disabled="busy" @change="trocarEtapa(Number(($event.target as HTMLSelectElement).value))">
            <option v-for="(e, i) in guia.etapas" :key="e" :value="i">{{ e }}</option>
          </select></label>
        <label>Nível <input v-model.number="nivelGuia" type="number" min="1" max="100" class="num1" :disabled="busy" /></label>
        <button v-if="nivelGuia !== guia.nivel" class="mini" :disabled="busy" @click="trocarEtapa(guia.etapa, nivelGuia)">Usar este nível</button>
        <button v-if="!guia.nivelAuto" class="mini" :disabled="busy" @click="trocarEtapa(guia.etapa)">Nível automático</button>
        <span class="muted mini">{{ guia.nivelAuto ? 'automático: o menor nível em que a árvore desta etapa cabe' : 'escolhido por você' }}</span>
      </div>
      <p v-if="chefe" class="mini">
        Chefes: <b>{{ nomeSk(chefe.nome) }}</b> ({{ gameNum(chefe.dps) }} de dano por segundo, a maior do guia no PoB).
        <template v-if="limpar.length"><br />Limpar mapa: {{ limpar.map((x) => nomeSk(x.nome)).join(', ') }} (habilidades de área).</template>
        <template v-if="outras.length"><br />Outras com dano: {{ outras.map((x) => nomeSk(x.nome)).join(', ') }}.</template>
      </p>
      <div class="opts">
        <button class="primario" :disabled="busy" @click="seguirParalelo">{{ props.temPersonagem ? 'Seguir este guia' : 'Seguir esta build' }}</button>
        <span class="muted mini">{{ props.temPersonagem
          ? 'O seu personagem continua como a sua build. O app monta a etapa do guia que cabe no seu nível, procura trocas que superam o guia e o Ctrl+C dá a nota contra você, contra o guia e contra a melhor variação.'
          : 'Ela vira a sua build no app e o app procura trocas que superam o guia. Carregue o seu personagem depois para comparar com ele.' }}</span>
      </div>
      <div v-if="props.temPersonagem" class="opts mini">
        <button class="mini" :disabled="busy" @click="usarComoMinha">Usar o guia como a minha build</button>
        <span class="muted">{{ seguindo ? 'Feito: o guia é a sua build no app.' : 'Troca o personagem pela build do guia (o Ctrl+C compara com ela).' }}</span>
      </div>
      <details class="mini">
        <summary>Detalhes{{ guia.faltam.length ? ` (${guia.faltam.length} sem dado)` : '' }}</summary>
        <p>Montada no nível {{ guia.nivel }}, só com as gemas e os itens que o guia marca para esse nível. Itens raros têm as linhas do guia.</p>
        <p v-if="guia.faltam.length" class="erro">Sem dado no PoB: {{ guia.faltam.join('; ') }}</p>
        <p v-else>O PoB reconheceu todas as gemas e itens.</p>
        <p v-for="a in guia.avisos" :key="a" class="muted">{{ a }}</p>
        <p v-if="guia.planejados.length" class="muted">O guia marca {{ guia.planejados.length }} nó(s) para depois (ainda não se ligam à árvore desta etapa): {{ guia.planejados.join(', ') }}.</p>
      </details>
    </div>
    <Paralelo />
    <template v-if="sets && perfil">
      <div v-if="!guia" class="opts">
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
      <p v-if="!props.hasBuild" class="muted mini">Ainda não há build no app para comparar. Com um guia aberto, "Seguir esta build" põe a build do guia no app.</p>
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
.primario { font-size: 1.1em; padding: 0.5em 1.4em; font-weight: 600; }
.guia { margin: 0.6em 0; }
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
