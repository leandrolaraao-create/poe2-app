<script setup lang="ts">
// Grafo de condições: linhas da build que dependem de um estado (congelado, inflamado...) e se algo na build aplica esse estado.
import { computed, ref } from 'vue'
import { gameNum } from '@shared/numFormat'
import type { ConditionRow, ConditionView } from '@shared/conditions'
import type { ConditionStatus } from '@shared/engine'

const emit = defineEmits<{ counts: [inativo: number, podeLigar: number, semFonte: number] }>()
const view = ref<ConditionView>()
const busy = ref(false)
const error = ref('')

const GROUPS: { status: ConditionStatus; title: string; help: string; cls: string }[] = [
  { status: 'inativo', title: 'Não rendem nada na sua build', cls: 'perda',
    help: 'Nada que você tem (habilidades, suportes, árvore, itens) aplica esse estado no inimigo ou em você. Os pontos ou o mod estão parados.' },
  { status: 'pode-ligar', title: 'A build aplica, mas o PoB só conta com a caixa ligada', cls: 'ouro',
    help: 'Algo na sua build aplica o estado e o PoB tem uma caixa na aba Configuration para isso. Desligada, o número do app não conta esse bônus.' },
  { status: 'fonte-sem-caixa', title: 'A build aplica, mas o PoB não tem caixa para isso', cls: '',
    help: 'O PoB calcula a linha, mas não tem uma caixa simples para ligar o estado. O número fica como o PoB deixou.' },
  { status: 'sem-dado', title: 'O PoB não calcula (sem dado)', cls: 'semdado',
    help: 'Linha que o motor do PoB ignora. O app não inventa o valor: o bônus não está em nenhum número da tela.' },
  { status: 'ativo', title: 'Já contadas pelo PoB', cls: 'ganho', help: 'A condição já vale no cálculo (sozinha ou por caixa ligada).' }
]
const pf = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 })
const pct = (v: number, signed = true) => (signed && v > 0 ? '+' : '') + pf.format(v).replace('-', '−') + '%'
const by = (s: ConditionStatus): ConditionRow[] => view.value?.rows.filter((r) => r.status === s) ?? []
const total = computed(() => view.value?.rows.length ?? 0)

function done(v: ConditionView): void {
  view.value = v
  emit('counts', v.counts.inativo, v.counts['pode-ligar'], v.semFonte.length)
}

async function run(): Promise<void> {
  busy.value = true
  error.value = ''
  const r = await window.app.conditions()
  busy.value = false
  if (r.ok) done(r.value)
  else error.value = r.error
}

async function setHonesta(on: boolean): Promise<void> {
  busy.value = true
  error.value = ''
  const r = await window.app.setConditionsHonest(on)
  busy.value = false
  if (r.ok) done(r.value.view)
  else error.value = r.error
}
async function setAuto(on: boolean): Promise<void> {
  busy.value = true
  error.value = ''
  const r = await window.app.setConditionsAuto(on)
  busy.value = false
  if (r.ok) done(r.value.view)
  else error.value = r.error
}
defineExpose({ run })
</script>

<template>
  <section class="cond">
    <h2>Condições da build</h2>
    <p class="muted">
      Muitas linhas da árvore e dos itens só valem com um estado: "contra inimigos congelados", "enquanto em choque" e assim por diante.
      O app olha cada linha assim que você tem e diz se algo na sua build aplica esse estado. Só entram linhas testadas no PoB;
      as que o PoB ignora aparecem como "sem dado".
    </p>
    <button :disabled="busy" @click="run">{{ busy ? 'Calculando…' : view ? 'Verificar de novo' : 'Verificar a build' }}</button>
    <p v-if="error" class="erro">{{ error }}</p>

    <template v-if="view">
      <p v-if="!total" class="muted">Nenhuma linha da sua build depende de um estado que o catálogo conhece.</p>
      <div class="resumo">
        <span v-for="g in GROUPS" :key="g.status" class="chip" :class="g.cls">{{ view.counts[g.status] }} · {{ g.title.charAt(0).toLowerCase() + g.title.slice(1) }}</span>
      </div>

      <div class="card">
        <h3>Configuração honesta</h3>
        <p class="muted">
          Com a opção ligada, o app desliga as caixas da aba Configuration que estão ligadas na sua build sem nada nela que aplique o
          estado (só estados que o app conferiu no PoB; caixa fora do catálogo fica como veio). Vale para o app inteiro e para as
          funções automáticas, e é refeita quando a build muda. A build de referência fica com a Configuração do autor: ela é o alvo.
        </p>
        <label><input type="checkbox" :checked="view.honesta" :disabled="busy" @change="setHonesta(($event.target as HTMLInputElement).checked)" />
          Configuração honesta</label>
        <div v-if="view.desligadas.length" class="ligadas">
          <div v-for="c in view.desligadas" :key="c.var" class="line">✗ <strong>{{ c.rotulo }}</strong> <span class="muted">({{ c.estados.join(', ') }}): desligada, nada na build aplica</span></div>
          <p class="muted">Para desfazer, desmarque a opção: as caixas voltam a ficar ligadas como vieram na sua build.</p>
        </div>
        <p v-else-if="view.honesta" class="muted">Nenhuma caixa sem fonte na sua build.</p>
      </div>

      <div v-if="view.semFonte.length" class="card alerta">
        <h3>⚠ Caixas ligadas no PoB sem nada que aplique o estado</h3>
        <p class="muted">Na aba Configuration do seu PoB estas caixas estão ligadas, mas nada na build aplica o estado. O dano do app (e do PoB) está maior do que no jogo.</p>
        <div v-for="c in view.semFonte" :key="c.var" class="line"><strong>{{ c.rotulo }}</strong> <span class="muted">({{ c.estados.join(', ') }})</span></div>
      </div>

      <div v-if="view.counts['pode-ligar'] || view.ligadas.length" class="card auto">
        <h3>Ligar sozinho as caixas certas</h3>
        <p class="muted">
          Quando a build aplica o estado e o PoB tem a caixa, o app pode ligá-la para você. Atenção: o PoB conta o estado
          o tempo todo (100%), sem simular quanto tempo o inimigo fica nele. No jogo o ganho real é menor.
        </p>
        <table v-if="view.ganhos.length" class="ctab ganhos">
          <thead><tr><th>Caixa do PoB</th><th>Estado</th><th class="n">Ganho no PoB (100% do tempo)</th><th class="n">Tempo ativo</th><th class="n">Ganho ajustado</th></tr></thead>
          <tbody>
            <tr v-for="g in view.ganhos" :key="g.var">
              <td>{{ g.rotulo }}</td><td class="estado">{{ g.estadoPt }}</td>
              <td class="n">{{ g.ganhoPob === undefined ? 'sem dado' : gameNum(g.ganhoPob, true) }}<span v-if="g.pctPob !== undefined" class="muted"> ({{ pct(g.pctPob) }})</span></td>
              <td class="n">{{ g.tempoAtivo === undefined ? 'sem dado' : pct(g.tempoAtivo * 100, false) }}</td>
              <td class="n">{{ g.ganhoAjustado === undefined ? 'sem dado' : gameNum(g.ganhoAjustado, true) }}</td>
            </tr>
            <tr v-for="g in view.ganhos" :key="'n' + g.var" class="nota"><td colspan="5">{{ g.rotulo }}: {{ g.nota }}</td></tr>
          </tbody>
        </table>
        <p v-if="view.ganhos.length" class="muted">
          Tempo ativo = chance de o alvo estar com o estado num instante qualquer, usando a habilidade que mais aplica, sozinha e sem parar,
          contra um alvo, com todo uso acertando (escolhas do app). Conta: 1 − (1 − chance)^acertos dentro da duração.
          Ganho ajustado = ganho do PoB × tempo ativo. O jogo pode dar diferente: o PoB não simula tempo.
        </p>
        <label><input type="checkbox" :checked="view.auto" :disabled="busy" @change="setAuto(($event.target as HTMLInputElement).checked)" />
          ligar sozinho (vale para as avaliações de item, gemas e árvore)</label>
        <div v-if="view.ligadas.length" class="ligadas">
          <div v-for="c in view.ligadas" :key="c.var" class="line">
            ✓ <strong>{{ c.rotulo }}</strong> <span class="muted">({{ c.estados.join(', ') }})</span>
            <div class="sub">por causa de: {{ c.linha }}</div>
            <div v-for="p in c.por" :key="p" class="sub">aplica: {{ p }}</div>
          </div>
          <p class="muted">Para desfazer, desmarque a opção acima: as caixas voltam ao que veio na sua build.</p>
        </div>
      </div>

      <template v-for="g in GROUPS" :key="'g' + g.status">
        <details v-if="by(g.status).length" class="card" :open="g.status !== 'ativo'">
          <summary><span class="chip" :class="g.cls">{{ by(g.status).length }}</span> {{ g.title }}</summary>
          <p class="muted">{{ g.help }}</p>
          <table class="ctab">
            <thead><tr><th>Linha</th><th>Estado</th><th>De onde vem</th><th>Quem aplica na sua build / caixa do PoB</th></tr></thead>
            <tbody>
              <tr v-for="(r, i) in by(g.status)" :key="i">
                <td>{{ r.texto }}</td>
                <td class="estado">{{ r.estadoPt }}</td>
                <td class="muted">{{ r.de }}</td>
                <td>
                  <div v-if="!r.por.length" class="sub perdatxt">nada na build aplica {{ r.estadoPt }}</div>
                  <div v-for="p in r.por" :key="p" class="sub">{{ p }}</div>
                  <div v-for="c in r.caixas" :key="c.var" class="sub">caixa "{{ c.rotulo }}": {{ c.ligada ? 'ligada' : 'desligada' }}</div>
                </td>
              </tr>
            </tbody>
          </table>
        </details>
      </template>
      <p class="muted">Textos em português pela lista oficial do trade; linha sem par fica em inglês, marcada "(en)". Os nomes das caixas ficam em inglês, como no PoB.</p>
    </template>
  </section>
</template>

<style scoped>
.resumo { display: flex; flex-wrap: wrap; gap: 6px; margin: 10px 0; }
.chip { display: inline-block; padding: 2px 8px; border: 1px solid var(--bronze); border-radius: 10px; font-size: 12px; }
.chip.perda { color: var(--perda); border-color: var(--perda); }
.chip.ganho { color: var(--ganho); border-color: var(--ganho); }
.chip.ouro { color: var(--ouro-claro); border-color: var(--ouro); }
.chip.semdado { color: var(--sem-dado); }
.card { border: 1px solid var(--bronze); border-radius: var(--raio-borda); padding: 8px 12px; margin: 10px 0; background: var(--pedra-1); }
.card.alerta { border-color: var(--perda); }
.card.auto { border-color: var(--ouro); }
summary { cursor: pointer; color: var(--ouro-claro); font-weight: 600; }
h3 { margin: 4px 0; color: var(--ouro-claro); font-size: 14px; }
.ctab { width: 100%; border-collapse: collapse; font-size: 13px; }
.ctab th { text-align: left; color: var(--cinza); font-weight: 500; border-bottom: 1px solid var(--bronze); padding: 4px; }
.ctab td { border-bottom: 1px solid var(--pedra-2); padding: 4px; vertical-align: top; }
.estado { color: var(--ouro-claro); white-space: nowrap; }
.sub { font-size: 12px; color: var(--cinza); }
.line { margin: 6px 0; }
.ganhos { margin: 6px 0; }
.ganhos .n, .ctab th.n { text-align: right; white-space: nowrap; }
.ganhos tr.nota td { font-size: 12px; color: var(--cinza); border-bottom: none; padding: 1px 4px; }
.perdatxt { color: var(--perda); }
</style>
