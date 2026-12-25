<script setup lang="ts">
// Fase 10: otimizador para as skills X e Y (escopo do Leandro, 10/12/2026: ascensão atual + skills X e Y).
// Ascensão: pegar, tirar e trocar nós, tudo calculado pelo PoB num motor separado.
import { ascensaoDe } from '@shared/personagem'
import { computed, ref, watch } from 'vue'
import { ascRows, type AscGains, type AscRow, type SkillRef } from '@shared/ascRank'
import { pctTxt, type Pesos } from '@shared/nota'
import { nodePt } from '@shared/nodeNames'
import { gemPt } from '@shared/gemNames'

const props = defineProps<{
  options: SkillRef[]
  modelValue: SkillRef[]
  objetivo: string
  pesos: Pesos
  alvo: string
}>()
const emit = defineEmits<{ (e: 'update:modelValue', v: SkillRef[]): void; (e: 'tab', t: string): void }>()

const key = (s?: SkillRef) => (s ? `${s.group}.${s.active}` : '')
const selX = ref(key(props.modelValue[0]))
const selY = ref(key(props.modelValue[1]))
watch(() => props.modelValue, (v) => { selX.value = key(v[0]); selY.value = key(v[1]) })
function pick(): void {
  const x = props.options.find((o) => key(o) === selX.value)
  const y = props.options.find((o) => key(o) === selY.value && key(o) !== selX.value)
  emit('update:modelValue', [x, y].filter((s): s is SkillRef => !!s))
}

const busy = ref(false)
const error = ref('')
const result = ref<AscGains>()
/** skills usadas na última conta (a tela mostra os nomes delas, mesmo se a escolha mudar depois) */
const usadas = ref<SkillRef[]>([])
const by = ref(0)
const TOP = 10

const skillPt = (s?: SkillRef) => (s ? gemPt(s.name) ?? s.name : '')
const pp = (v?: number) => (v === undefined ? 'sem dado' : pctTxt(v))
const cls = (v?: number) => (v === undefined ? 'muted' : v > 0.05 ? 'ganho' : v < -0.05 ? 'perda' : 'muted')
const rows = computed(() => (result.value ? ascRows(result.value, props.pesos, by.value) : undefined))
/** nome do nó em pt, quando o trade oficial lista o nó; senão o nome do jogo em inglês com "(en)" */
const ids = computed(() => new Map([...(result.value?.add ?? []), ...(result.value?.remove ?? [])].map((n) => [n.name, n.id])))
const noPt = (name: string) => nodePt(ids.value.get(name) ?? '', name) ?? `${name} (en)`

async function run(): Promise<void> {
  busy.value = true
  error.value = ''
  // cópia simples: objeto reativo do Vue não passa para o app (contextBridge)
  const plain = props.modelValue.map((s) => ({ group: s.group, active: s.active, name: s.name }))
  usadas.value = plain
  try {
    const r = await window.app.ascendGains(plain.map((x) => ({ ...x })))
    if (r.ok) { result.value = r.value; by.value = 0 }
    else error.value = r.error
  } catch (e) {
    error.value = (e as Error).message
  } finally {
    busy.value = false
  }
}
function pts(r: AscRow): string {
  const arv = r.treePoints ? ` + ${r.treePoints} da árvore` : ''
  if (r.kind === 'trocar') return (r.points === 0 ? 'mesmos pontos' : r.points > 0 ? `gasta mais ${r.points}` : `sobram ${-r.points}`) + (arv ? ` (devolve ${r.treePoints} da árvore)` : '')
  if (r.kind === 'tirar') return `devolve ${r.points}${arv}`
  return `${r.points} ponto(s)`
}
</script>

<template>
  <section class="ot">
    <h2>Otimizador da build</h2>
    <p class="destaque">
      Para as duas habilidades que você escolher, o PoB mostra o que cada nó da sua ascensão rende, segundo o seu
      objetivo (<b>{{ props.objetivo }}</b>) e contra o alvo <b>{{ props.alvo }}</b>.
    </p>
    <div class="opts">
      <label>Habilidade X
        <select v-model="selX" :disabled="busy" @change="pick">
          <option v-for="o in props.options" :key="key(o)" :value="key(o)">{{ skillPt(o) }}</option>
        </select>
      </label>
      <label>Habilidade Y
        <select v-model="selY" :disabled="busy" @change="pick">
          <option value="">nenhuma</option>
          <option v-for="o in props.options.filter((x) => key(x) !== selX)" :key="key(o)" :value="key(o)">{{ skillPt(o) }}</option>
        </select>
      </label>
      <span class="muted">A escolha vale também para a aba <a href="#" @click.prevent="emit('tab', 'atributos')">Atributos</a>.</span>
    </div>

    <h3>Ascensão</h3>
    <div class="explica">
      <div class="tit">De onde vem cada número</div>
      <ul>
        <li><b>Pegar</b>: o nó com o caminho até ele (pontos = nós do caminho). <b>Tirar</b>: o nó e o que só se liga por ele (pontos devolvidos). A conta é a mesma da dica da árvore do PoB.</li>
        <li><b>Trocar</b>: tirar um nó e pegar outro de uma vez, só quando os pontos cabem e o caminho do novo continua ligado a um nó que fica. Aparecem só as trocas que aumentam a nota.</li>
        <li>Tirar um nó que segura nós da árvore normal (ex.: The Unseen Path) tira esses nós junto e devolve os pontos deles ("da árvore").</li>
        <li>O limite de 8 pontos é o do aviso do PoB. Cada habilidade é calculada como a principal. A nota é a mesma conta do selo.</li>
        <li>Nó que dá uma habilidade nova ou um efeito que o PoB não calcula pode mostrar ±0%: quer dizer "sem efeito no cálculo do PoB", não inútil.</li>
      </ul>
    </div>
    <div class="row">
      <button :disabled="busy || !props.modelValue.length" @click="run">{{ busy ? 'Calculando…' : result ? 'Calcular de novo' : 'Calcular' }}</button>
      <span class="muted">Roda num motor separado (alguns segundos): o Ctrl+C continua funcionando.</span>
    </div>
    <p v-if="error" class="erro">{{ error }}</p>

    <template v-if="result && rows && !busy">
      <p v-if="!ascensaoDe(result.ascendancy)" class="aviso">Este personagem não tem ascensão no PoB: sem dado.</p>
      <template v-else>
        <p class="muted">
          <b>{{ result.ascendancy }}</b> (en) · {{ result.pointsUsed ?? '?' }} de {{ result.pointsMax ?? 8 }} pontos usados
        </p>
        <nav v-if="usadas.length > 1" class="slots">
          <span class="muted">Ordenar pela nota de:</span>
          <button v-for="(s, i) in usadas" :key="key(s)" class="chip" :class="{ on: by === i }" @click="by = i">{{ i === 0 ? 'X' : 'Y' }}: {{ skillPt(s) }}</button>
        </nav>
        <template v-for="sec in ([['trocar', 'Melhores trocas'], ['pegar', 'Nós que você ainda não tem (ganho ao pegar)'], ['tirar', 'Nós que você tem (o que perde ao tirar)']] as const)" :key="sec[0]">
          <h4>{{ sec[1] }}</h4>
          <p v-if="!rows[sec[0]].length" class="muted">{{ sec[0] === 'trocar' ? 'Nenhuma troca aumenta a nota.' : 'Nenhum nó.' }}</p>
          <table v-else class="rank">
            <thead><tr><th></th><th>Nó</th><th>Pontos</th>
              <th v-for="(s, i) in usadas" :key="'d' + i" class="n">Dano {{ i === 0 ? 'X' : 'Y' }}</th>
              <th class="n">Golpes</th>
              <th v-for="(s, i) in usadas" :key="'n' + i" class="n">Nota {{ i === 0 ? 'X' : 'Y' }}</th></tr></thead>
            <tbody>
              <tr v-for="(r, i) in rows[sec[0]].slice(0, sec[0] === 'pegar' ? 99 : TOP)" :key="r.kind + r.name + (r.out ?? '')">
                <td class="pos">{{ i + 1 }}º</td>
                <td>
                  <div class="mod"><template v-if="r.out"><span class="perda">− {{ noPt(r.out) }}</span> <span class="ganho">+ {{ noPt(r.name) }}</span></template><template v-else>{{ noPt(r.name) }}</template></div>
                  <div class="sub">{{ r.stats.join(' · ') || 'sem efeito descrito' }}</div>
                  <div v-if="r.path?.length" class="sub">caminho: {{ r.path.map(noPt).join(' → ') }}</div>
                  <div v-if="r.dependents?.length" class="sub">sai junto: {{ r.dependents.map(noPt).join(', ') }}</div>
                </td>
                <td class="pts">{{ pts(r) }}<div v-if="r.kind === 'pegar' && r.fits === false" class="aviso mini">não cabe nos pontos livres</div></td>
                <td v-for="(d, j) in r.dps" :key="'d' + j" class="n" :class="cls(d)">{{ pp(d) }}</td>
                <td class="n" :class="cls(r.golpes)">{{ pp(r.golpes) }}</td>
                <td v-for="(n, j) in r.nota" :key="'n' + j" class="n nota" :class="[cls(n.valor), { forte: j === by }]">{{ pp(n.valor) }}</td>
              </tr>
            </tbody>
          </table>
        </template>
      </template>
    </template>
  </section>
</template>

<style scoped>
.destaque { border-left: 3px solid #c9a45c; padding-left: 0.6rem; }
.explica { border: 1px solid #5a4a30; border-left: 4px solid #c9a45c; background: #1f1b15; border-radius: 6px; padding: 8px 14px; margin: 10px 0 14px; }
.explica .tit { color: #c9a45c; text-transform: uppercase; letter-spacing: .08em; font-size: .8em; }
.explica b { color: #e8cd8e; }
.explica ul { margin: 4px 0 0; padding-left: 18px; }
.opts { display: flex; gap: 1rem; align-items: center; flex-wrap: wrap; margin: 0.4rem 0; }
.row { display: flex; gap: 0.8rem; align-items: center; }
.slots { display: flex; gap: 6px; flex-wrap: wrap; align-items: center; margin: 8px 0; }
h4 { color: #e8cd8e; margin: 14px 0 2px; }
.rank { border-collapse: collapse; margin: 0.3rem 0; width: 100%; }
.rank th { color: #9a9184; font-weight: 600; font-size: .85em; text-align: left; padding: 2px 10px 4px 0; border-bottom: 1px solid #3a3027; }
.rank td { padding: 5px 10px 5px 0; vertical-align: top; border-bottom: 1px solid #2a241e; }
.rank .n { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
.pos { color: #c9a45c; font-weight: 700; }
.mod { font-weight: 600; color: #f1e6cf; }
.sub { font-size: .85em; color: #9a9184; }
.pts { white-space: nowrap; font-size: .9em; }
.nota { font-weight: 600; }
.nota.forte { font-size: 1.1em; font-weight: 700; }
.ganho { color: #5fd3b5; }
.perda { color: #f2884b; }
.aviso { color: #e8cd8e; }
.mini { font-size: .85em; }
</style>
