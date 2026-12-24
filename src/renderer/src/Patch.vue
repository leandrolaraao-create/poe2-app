<script setup lang="ts">
// Fase 14: aba Patch do jogo. O que a versão nova do jogo mudou nas peças desta build, com o antes, o depois e a fonte.
import { computed, ref, watch } from 'vue'
import type { ImportResult } from '@shared/ipc'
import type { FonteMudanca, Impacto, ImpactoMotor, Lugar, PatchVisao } from '@shared/patch'
import { gameNum } from '@shared/numFormat'

const props = defineProps<{ build?: ImportResult; aberta: boolean }>()
const emit = defineEmits<{ (e: 'aviso', texto: string): void }>()

const v = ref<PatchVisao>()
const erro = ref('')
const qual = ref(0)
const motor = ref<ImpactoMotor>()
const motorErro = ref('')
const medindo = ref(false)
let pedido = 0

const p = computed(() => v.value?.patches[qual.value])
const GRUPOS: { id: Lugar; titulo: string }[] = [
  { id: 'habilidade', titulo: 'Habilidades' }, { id: 'suporte', titulo: 'Suportes' }, { id: 'no', titulo: 'Árvore e ascensão' }, { id: 'item', titulo: 'Itens' }, { id: 'glossario', titulo: 'Regras do jogo citadas na sua build' }
]
const de = (f: FonteMudanca): Impacto[] => (p.value?.impactos ?? []).filter((i) => i.fonte === f)
const doJogo = computed(() => GRUPOS.map((g) => ({ ...g, linhas: de('jogo').filter((i) => i.lugar === g.id) })).filter((g) => g.linhas.length))
const pecas = (l: Impacto[]): number => new Set(l.map((i) => `${i.lugar}|${i.peca}`)).size
const nJogo = computed(() => pecas(de('jogo')))
const outros = computed(() => [
  { id: 'texto', titulo: 'Só o texto mudou', nota: 'Os números no jogo são os mesmos. Leia a frase nova: às vezes ela explica melhor a regra.', linhas: de('texto') },
  { id: 'pob', titulo: 'Correções do PoB (não são do patch)', nota: 'O Path of Building corrigiu ou completou o dado. No jogo, a peça continua igual.', linhas: de('pob') }
].filter((g) => g.linhas.length))
const sin = computed(() => [
  { titulo: 'Com peças que você já usa', linhas: (p.value?.sinergias ?? []).filter((s) => s.naBuild) },
  { titulo: 'Peças que combinam com a sua build', linhas: (p.value?.sinergias ?? []).filter((s) => !s.naBuild) }
].filter((g) => g.linhas.length))
/** único com variantes traz centenas de linhas: mostra as primeiras e diz quantas faltam */
const MAX = 8
const corta = (l: string[]): string[] => (l.length > MAX ? [...l.slice(0, MAX), `e mais ${l.length - MAX} linhas parecidas`] : l)
const pct = (a?: number, b?: number): string => {
  if (a === undefined || b === undefined || !a) return ''
  const x = (b / a - 1) * 100
  return Math.abs(x) < 0.05 ? 'igual' : `${x > 0 ? '+' : '−'}${Math.abs(x).toFixed(1).replace('.', ',')}%`
}
const linhasMotor = computed(() => (motor.value?.linhas ?? []).filter((l) => l.antes !== l.depois))

function avisar(): void {
  const novo = v.value?.patches[0]
  const n = novo ? pecas(novo.impactos.filter((i) => i.fonte === 'jogo')) : 0
  emit('aviso', novo && n && v.value!.visto !== novo.para.jogo ? `O patch ${novo.para.jogo} mudou ${n} ${n === 1 ? 'peça' : 'peças'} da sua build.` : '')
}
async function carregar(): Promise<void> {
  const meu = ++pedido
  if (!props.build) { v.value = undefined; emit('aviso', ''); return }
  const r = await window.app.patchVer()
  if (meu !== pedido) return
  erro.value = r.ok ? '' : r.error
  v.value = r.ok ? r.value : undefined
  avisar()
}
async function visto(): Promise<void> {
  const r = await window.app.patchVisto()
  if (!r.ok) { erro.value = r.error; return }
  await carregar()
}
async function medir(): Promise<void> {
  medindo.value = true
  motorErro.value = ''
  const r = await window.app.patchMotor()
  medindo.value = false
  if (!r.ok) { motorErro.value = r.error; return }
  motor.value = r.value
  if (!r.value) motorErro.value = 'O histórico ainda não tem uma foto desta build medida com outra versão do motor. A comparação aparece depois da próxima troca.'
}
watch(() => props.build, () => { motor.value = undefined; motorErro.value = ''; void carregar() }, { immediate: true })
</script>

<template>
  <section class="patch">
    <h2>Patch do jogo</h2>
    <p v-if="erro" class="erro">{{ erro }}</p>
    <template v-if="v && p">
      <label v-if="v.patches.length > 1">Patch:
        <select v-model.number="qual"><option v-for="(x, i) in v.patches" :key="x.para.jogo" :value="i">{{ x.de.jogo }} → {{ x.para.jogo }}</option></select></label>
      <p class="res">
        <template v-if="nJogo"><b>A versão {{ p.para.jogo }} mudou {{ nJogo }} {{ nJogo === 1 ? 'peça' : 'peças' }} da sua build.</b> Compare o antes e o depois abaixo.</template>
        <template v-else><b>Nenhuma peça da sua build mudou na versão {{ p.para.jogo }}.</b></template>
        <span class="muted"> Comparação com a {{ p.de.jogo }}; o patch teve {{ p.total.jogo }} mudanças ao todo.</span>
      </p>
      <p v-if="v.motorEmDia === false" class="aviso">
        As contas do app ainda usam os dados da {{ v.patches[0]!.de.jogo }} (PoB {{ v.motor }}). O dano e a defesa que você vê aqui ainda não contam as mudanças abaixo.
      </p>
      <p v-else-if="v.motorEmDia === undefined" class="aviso">Sem dado da versão do motor: não dá para dizer se as contas já contam este patch.</p>

      <div v-for="g in doJogo" :key="g.id">
        <h3>{{ g.titulo }}</h3>
        <div v-for="(i, k) in g.linhas" :key="k" class="mud">
          <b>{{ i.peca }}</b> <span v-if="i.detalhe" class="muted">{{ i.detalhe }}</span>
          <div v-for="(l, j) in corta(i.menos)" :key="'a' + j" class="antes"><span class="rot">antes</span><span>{{ l }}</span></div>
          <div v-for="(l, j) in corta(i.mais)" :key="'d' + j" class="agora"><span class="rot">agora</span><span>{{ l }}</span></div>
          <div v-for="(l, j) in i.avisos" :key="'v' + j" class="muted mini">{{ l }}</div>
        </div>
      </div>
      <p v-if="nJogo && v.visto !== v.patches[0]!.para.jogo"><button @click="visto">Já vi, não avisar mais deste patch</button></p>

      <template v-if="v.motorEmDia !== false">
        <h3>Quanto isso mexeu nos seus números</h3>
        <p class="muted">O app mede de novo a última foto da sua build que foi medida com a versão anterior do motor (aba Evolução).
          A diferença junta o patch e as correções do PoB: não dá para separar os dois.</p>
        <button :disabled="medindo" @click="medir">{{ medindo ? 'Calculando…' : 'Comparar antes e depois' }}</button>
        <p v-if="motorErro" class="muted">{{ motorErro }}</p>
        <p v-if="motor?.aviso" class="aviso">Não dá para comparar: {{ motor.aviso }}.</p>
        <p v-else-if="motor && !linhasMotor.length">Nenhum número mudou do PoB {{ motor.de }} para o {{ motor.para }}.</p>
        <table v-else-if="motor" class="nums">
          <thead><tr><th></th><th>PoB {{ motor.de }}</th><th>PoB {{ motor.para }}</th><th>Diferença</th></tr></thead>
          <tbody><tr v-for="l in linhasMotor" :key="l.nome"><td>{{ l.nome }}</td><td>{{ l.antes === undefined ? 'sem dado' : gameNum(l.antes) }}</td><td>{{ l.depois === undefined ? 'sem dado' : gameNum(l.depois) }}</td><td>{{ pct(l.antes, l.depois) }}</td></tr></tbody>
        </table>
      </template>

      <template v-if="sin.length">
        <h3>Combinações entre peças</h3>
        <p class="muted">Ligações que entraram ou saíram dos dados entre as duas versões: uma peça causa um efeito que outra aproveita.</p>
        <details v-for="g in sin" :key="g.titulo" class="mud">
          <summary>{{ g.titulo }} ({{ g.linhas.length }})</summary>
          <div v-for="(s, k) in g.linhas" :key="k" class="mud">
            <b>{{ s.tipo === 'nova' ? 'Nova' : 'Acabou' }}: {{ s.estado }}</b>
            <span class="muted nota">{{ s.fonte === 'jogo' ? 'mudou no jogo' : 'só agora está nos dados do PoB' }}</span>
            <div>{{ s.texto }} <span class="muted">({{ s.peca }})</span></div>
            <div class="muted">{{ s.papel === 'aplica' ? 'Quem aproveita na sua build' : 'Quem causa na sua build' }}: {{ s.com.slice(0, 6).join(', ') }}{{ s.com.length > 6 ? ` e mais ${s.com.length - 6}` : '' }}</div>
          </div>
        </details>
      </template>

      <details v-for="g in outros" :key="g.id" class="mud">
        <summary>{{ g.titulo }} ({{ g.linhas.length }})</summary>
        <p class="muted">{{ g.nota }}</p>
        <div v-for="(i, k) in g.linhas" :key="k" class="mud">
          <b>{{ i.peca }}</b> <span v-if="i.detalhe" class="muted">{{ i.detalhe }}</span>
          <div v-for="(l, j) in corta(i.menos)" :key="'a' + j" class="antes"><span class="rot">antes</span><span>{{ l }}</span></div>
          <div v-for="(l, j) in corta(i.mais)" :key="'d' + j" class="agora"><span class="rot">agora</span><span>{{ l }}</span></div>
          <div v-for="(l, j) in i.avisos" :key="'v' + j" class="muted mini">{{ l }}</div>
        </div>
      </details>
      <p class="muted mini">Fonte: arquivos oficiais do jogo {{ p.de.jogo }} e {{ p.para.jogo }}, com os textos do Path of Building {{ p.de.pobVersao }} e {{ p.para.pobVersao }}.</p>
    </template>
  </section>
</template>

<style scoped>
.aviso { border-left: 3px solid var(--ouro); padding: 4px 10px; }
.mud { padding: 6px 0; border-top: 1px solid rgba(74, 59, 42, 0.5); }
.mud summary { cursor: pointer; }
.nota { margin-left: 8px; }
.antes { color: var(--cinza); }
.antes > :last-child, .agora > :last-child { flex: 1; min-width: 0; }
.rot { flex: none; width: 48px; line-height: 1.7; color: var(--cinza); font-size: 12px; }
.antes, .agora { display: flex; white-space: pre-line; }
.nums { border-collapse: collapse; }
.nums th { text-align: left; color: var(--cinza); font-size: 12px; }
.nums td, .nums th { padding: 4px 16px 4px 0; }
.nums tbody tr { border-top: 1px solid rgba(74, 59, 42, 0.5); }
</style>
