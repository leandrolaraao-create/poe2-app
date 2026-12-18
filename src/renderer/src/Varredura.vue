<script setup lang="ts">
// Varredura por mecânica (Leandro 18/12/2026): lista os únicos (nível exigido até o da etapa) e os nós da árvore que
// tocam as mecânicas da skill X, em 4 tipos, cada um medido no PoB contra a build de agora. Só leitura.
import { computed, ref, watch } from 'vue'
import type { SkillRef } from '@shared/ascRank'
import { nodePt } from '@shared/nodeNames'
import { gemPt } from '@shared/gemNames'
import {
  TIPOS, TIPO_EXPLICA, TIPO_PT, lista, mecanicaPt, medidaTxt, porTipo, type LinhaVarredura, type NoVarredura,
  type TipoVarredura, type UnicoVarredura, type VarreduraResult
} from '@shared/varredura'

const props = defineProps<{ skills: SkillRef[]; level?: number }>()
const busy = ref(false)
const error = ref('')
const result = ref<VarreduraResult>()
const nivel = ref<number | undefined>(props.level)
watch(() => props.level, (v) => { if (nivel.value === undefined) nivel.value = v })
const tipo = ref<TipoVarredura>(1)
const todos = ref(false)
const LIM = 12

const unicos = computed(() => (result.value ? porTipo(lista(result.value.unicos), tipo.value) : []))
const nos = computed(() => (result.value ? porTipo(lista(result.value.nos), tipo.value) : []))
const conta = (t: TipoVarredura) => (result.value ? porTipo(lista(result.value.unicos), t).length + porTipo(lista(result.value.nos), t).length : 0)
const mecs = computed(() => (result.value ? lista(result.value.mecanicas).map(mecanicaPt).join(', ') : ''))
const cls = (v: number | undefined, semDado: boolean) => (v === undefined || (semDado && Math.abs(v) < 0.05) ? 'muted' : v > 0.05 ? 'ganho' : v < -0.05 ? 'perda' : 'muted')
const TIPO_NO: Record<NoVarredura['tipoNo'], string> = { chave: 'chave', notavel: 'notável', pequeno: 'pequeno', ascensao: 'ascensão' }
const nomeNo = (n: NoVarredura) => nodePt(n.id, n.nome) ?? n.nome
const linhasDoTipo = (l: LinhaVarredura[] | Record<string, never>) => lista(l).filter((x) => lista(x.achados).some((a) => a.tipo === tipo.value))
const mecLinha = (x: LinhaVarredura) => [...new Set(lista(x.achados).filter((a) => a.tipo === tipo.value).map((a) => mecanicaPt(a.mec)))].join(', ')

async function run(): Promise<void> {
  busy.value = true
  error.value = ''
  const r = await window.app.varredura(props.skills.slice(0, 1).map((s) => ({ group: s.group, active: s.active })), nivel.value)
  busy.value = false
  if (!r.ok) { error.value = r.error; return }
  result.value = r.value
}
const cortar = <T,>(l: T[]) => (todos.value ? l : l.slice(0, LIM))
const unicoTxt = (u: UnicoVarredura) => `${u.nome}${u.nivel ? ` (nível ${u.nivel})` : ''}`
</script>

<template>
  <section>
    <h2>Varredura por mecânica da skill</h2>
    <p class="muted">
      O app lê as mecânicas da skill X no PoB (tipos de dano, estados como veneno e ignição, projétil, área…) e lista todos
      os únicos com nível exigido até o nível escolhido e os nós da árvore que mexem nelas, em 4 tipos. Cada peça é medida no
      PoB contra a build de agora. Linha que o PoB não lê aparece como <b>sem dado</b>, em vez de sumir. Não muda a build.
      A árvore automática já usa esta lista: notáveis que tocam a mecânica entram na conta até 10 pontos de distância.
    </p>
    <label class="mini">Nível da etapa <input v-model.number="nivel" type="number" min="1" max="100" style="width: 4.5em" /></label>
    <button :disabled="busy || !skills.length" @click="run">{{ busy ? 'Varrendo…' : 'Varrer únicos e árvore' }}</button>
    <span v-if="skills.length" class="muted mini"> skill X: {{ gemPt(skills[0]!.name) ?? skills[0]!.name }}</span>
    <p v-if="error" class="erro">{{ error }}</p>
    <template v-if="result">
      <p class="mini">
        Mecânicas da skill hoje: <b>{{ mecs || 'nenhuma' }}</b> (conta quando passa de 5% do dano ou da chance).
        Únicos até o nível {{ result.nivel }}, nós até {{ result.maxCusto }} pontos. {{ result.calculos }} cálculo(s) no PoB<template v-if="result.limite">; parou no limite de cálculos, o resto ficou sem medida</template>.
      </p>
      <div class="abas-mini">
        <button v-for="t in TIPOS" :key="t" :class="{ ativo: tipo === t }" :title="TIPO_EXPLICA[t]" @click="tipo = t">{{ t }}. {{ TIPO_PT[t] }} ({{ conta(t) }})</button>
      </div>
      <p class="muted mini">{{ TIPO_PT[tipo] }}: {{ TIPO_EXPLICA[tipo] }}.</p>
      <h3>Únicos ({{ unicos.length }})</h3>
      <p v-if="!unicos.length" class="muted">Nenhum único deste tipo até o nível {{ result.nivel }}.</p>
      <table v-else class="res">
        <tr><th>Único</th><th>Parte</th><th>Por quê</th><th>Dano</th><th>Defesa</th></tr>
        <tr v-for="u in cortar(unicos)" :key="u.nome">
          <td>{{ unicoTxt(u) }}</td>
          <td class="mini">{{ u.parte ?? '—' }}</td>
          <td class="mini"><div v-for="(l, i) in linhasDoTipo(u.linhas)" :key="i">{{ l.linha }} <span class="muted">({{ mecLinha(l) }}{{ l.lida ? '' : '; o PoB não lê: sem dado' }})</span></div></td>
          <td :class="cls(u.dano, u.semDado)">{{ medidaTxt(u.dano, u) }}</td>
          <td :class="cls(u.defesa, u.semDado)">{{ medidaTxt(u.defesa, u) }}</td>
        </tr>
      </table>
      <h3>Nós da árvore ({{ nos.length }})</h3>
      <p v-if="!nos.length" class="muted">Nenhum nó deste tipo até {{ result.maxCusto }} pontos.</p>
      <table v-else class="res">
        <tr><th>Nó</th><th>Pontos</th><th>Por quê</th><th>Dano</th><th>Defesa</th></tr>
        <tr v-for="n in cortar(nos)" :key="n.id">
          <td>{{ nomeNo(n) }} <span class="muted mini">({{ TIPO_NO[n.tipoNo] }})</span></td>
          <td>{{ n.custo }}</td>
          <td class="mini"><div v-for="(l, i) in linhasDoTipo(n.linhas)" :key="i">{{ l.linha }} <span class="muted">({{ mecLinha(l) }}{{ l.lida ? '' : '; o PoB não lê: sem dado' }})</span></div></td>
          <td :class="cls(n.dano, n.semDado)">{{ medidaTxt(n.dano, n) }}</td>
          <td :class="cls(n.defesa, n.semDado)">{{ medidaTxt(n.defesa, n) }}</td>
        </tr>
      </table>
      <p v-if="unicos.length > LIM || nos.length > LIM"><button @click="todos = !todos">{{ todos ? `Mostrar só os ${LIM} primeiros` : 'Mostrar todos' }}</button></p>
      <p class="muted mini">Dano e defesa dos nós contam o caminho inteiro até o nó. A medida é de cada peça sozinha; peças que se multiplicam juntas aparecem nos pacotes.</p>
    </template>
  </section>
</template>

<style scoped>
.abas-mini { display: flex; flex-wrap: wrap; gap: 0.3em; margin: 0.4em 0; }
.abas-mini .ativo { font-weight: bold; outline: 2px solid currentColor; }
</style>
