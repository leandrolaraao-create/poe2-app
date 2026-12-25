<script setup lang="ts">
// "Por que esse número?" (fase 2): a conta do PoB e de onde vem cada parte. Nada calculado aqui.
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { gameNum } from '@shared/numFormat'
import type { ExplainStat } from '@shared/engine'
import type { ExplainView } from '@shared/explain'

export interface ExplainRequest { stat: ExplainStat; item?: { raw: string; slot: string }; contexto?: string; /** o número em que a pessoa clicou, quando pode ser outro (build inteira) */ mostrado?: number }
const props = defineProps<{ req?: ExplainRequest }>()
const emit = defineEmits<{ close: [] }>()
const view = ref<ExplainView>()
const error = ref('')
/** coluna do mod só quando a conta junta mais de um tipo de mod (ex.: dano, velocidade e crítico) */
const variosMods = computed(() => new Set(view.value?.grupos.flatMap((g) => g.linhas.map((l) => l.mod)) ?? []).size > 1)
const busy = ref(false)
const pf = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2, signDisplay: 'always' })
const sig = (v: number, pct: boolean) => pf.format(v).replace('-', '−') + (pct ? '%' : '')

// Esc fecha, como em qualquer janela por cima da tela
const tecla = (ev: KeyboardEvent): void => { if (ev.key === 'Escape' && props.req) emit('close') }
onMounted(() => window.addEventListener('keydown', tecla))
onBeforeUnmount(() => window.removeEventListener('keydown', tecla))
/** a conta é da habilidade principal; o número clicado pode somar as outras skills (chave "Build inteira") */
const outras = computed(() => {
  const [m, v] = [props.req?.mostrado, view.value?.valor]
  return m !== undefined && v !== undefined && m - v >= 0.5 ? m - v : undefined
})

watch(() => props.req, async (r) => {
  view.value = undefined
  error.value = ''
  if (!r) return
  busy.value = true
  const res = await window.app.explain(r.stat, r.item ? { raw: r.item.raw, slot: r.item.slot } : undefined)
  busy.value = false
  if (res.ok) view.value = res.value
  else error.value = res.error
}, { immediate: true })
</script>

<template>
  <div v-if="req" class="veu" @click.self="emit('close')">
    <section class="dlg">
      <header>
        <h2>Por que esse número?</h2>
        <button class="x" title="fechar" @click="emit('close')">✕</button>
      </header>
      <p v-if="busy" class="muted">Perguntando ao PoB…</p>
      <p v-if="error" class="erro">{{ error }}</p>
      <template v-if="view">
        <div class="topo">
          <span class="nome">{{ view.titulo }}</span>
          <span class="valor">{{ gameNum(view.valor) }}</span>
          <span v-if="view.skill" class="muted"> · habilidade principal: {{ view.skill }}</span>
          <div v-if="outras !== undefined" class="ctx">Você clicou em {{ gameNum(req.mostrado) }}: são {{ gameNum(view.valor) }} da habilidade principal, explicados aqui, mais {{ gameNum(outras) }} das outras skills que o app soma (chave "Build inteira", em Ajustes das contas).</div>
          <div v-if="req.contexto" class="ctx">{{ req.contexto }}</div>
        </div>

        <template v-if="view.danoPartes.length">
          <h3>Dano no alvo: as partes da habilidade</h3>
          <p class="muted">O PoB calcula cada parte da habilidade separada. O app soma as que acertam o mesmo alvo (chave "Dano no alvo"). Número do PoB, só a parte 1: {{ gameNum(view.valorPoB) }}.</p>
          <div class="conta">
            <div v-for="(p, i) in view.danoPartes" :key="'dp' + i" :class="{ muted: !p.conta }">
              {{ p.conta ? (i === 0 ? '' : '+ ') : '· ' }}{{ p.valor === undefined ? 'sem dado' : gameNum(p.valor) }} <span>{{ p.rotulo }}</span> <span class="muted">— {{ p.nota }}</span>
            </div>
            <div>= {{ gameNum(view.valor) }}</div>
          </div>
        </template>

        <h3>1. A conta do PoB</h3>
        <div v-if="view.partes.length" class="conta">
          <div v-for="(p, i) in view.partes" :key="'p' + i">{{ i === 0 ? '' : p.op + ' ' }}{{ gameNum(p.valor) }} <span class="muted">({{ p.nome }})</span></div>
          <div>= {{ gameNum(view.valorPoB ?? view.valor) }}</div>
          <p class="muted">Conta dos acertos:</p>
        </div>
        <div class="conta">
          <div v-for="(l, i) in view.conta" :key="i">{{ l }}</div>
          <div v-if="!view.conta.length" class="muted">O PoB não detalha a conta deste número (sem dado).</div>
        </div>

        <h3>2. De onde vem cada parte</h3>
        <p v-if="!view.grupos.length" class="muted">O PoB não guardou a origem (sem dado).</p>
        <div v-for="g in view.grupos" :key="g.tipo" class="grupo">
          <h4>{{ g.titulo }}<span v-if="g.total !== undefined" class="muted"> · total {{ sig(g.total, g.tipo !== 'BASE') }}</span></h4>
          <table>
            <tr v-for="(l, i) in g.linhas" :key="i">
              <td class="n">{{ sig(l.valor, g.tipo !== 'BASE') }}</td>
              <td v-if="variosMods" class="mod">{{ l.mod }}</td>
              <td>{{ l.de }}</td>
            </tr>
          </table>
        </div>
        <p v-if="variosMods && view.skill" class="muted">
          Só os mods que valem para a habilidade principal. Cada tipo de mod entra num ponto diferente da conta,
          então o app não soma as linhas.
        </p>

        <h3>3. O que mexe na conta e não está nos itens</h3>
        <div v-if="view.config.length">
          <h4>Caixas ligadas na Configuração do seu PoB</h4>
          <ul class="cfg"><li v-for="(c, i) in view.config" :key="i">{{ c.rotulo }} <strong>{{ c.valor }}</strong></li></ul>
        </div>
        <details v-if="view.missoes.length">
          <summary>Recompensas de missão marcadas no PoB ({{ view.missoes.length }})</summary>
          <ul class="cfg"><li v-for="(c, i) in view.missoes" :key="i">{{ c.rotulo }}: {{ c.valor }}</li></ul>
        </details>
        <div v-if="view.naoEntendidas.length">
          <h4>Linhas dos itens que o PoB não entende (fora de todas as contas)</h4>
          <ul class="cfg"><li v-for="(n, i) in view.naoEntendidas" :key="i">{{ n.linha }} <span class="muted">· {{ n.onde }}</span></li></ul>
        </div>
        <p class="muted pe">
          Tudo vem do PoB {{ view.pobVersion ?? '' }} (a mesma conta da aba Calcs do PoB). Os rótulos estão em português pelo glossário do app;
          o que não tem tradução fica em inglês, marcado "(en)", e os nomes das caixas ficam como no PoB.
        </p>
      </template>
    </section>
  </div>
</template>

<style scoped>
.veu { position: fixed; inset: 0; background: rgba(0, 0, 0, 0.6); display: flex; justify-content: center; align-items: flex-start; padding: 40px 20px; z-index: 50; overflow: auto; }
.dlg { background: var(--pedra-1); border: 1px solid var(--ouro); border-radius: var(--raio-borda); width: min(860px, 100%); padding: 12px 18px 16px; }
header { display: flex; justify-content: space-between; align-items: center; border-bottom: 1px solid var(--bronze); margin-bottom: 8px; }
header h2 { margin: 6px 0; }
.x { background: none; border: none; color: var(--cinza); font-size: 18px; cursor: pointer; }
.topo { margin: 6px 0 10px; }
.nome { color: var(--ouro-claro); font-weight: 600; margin-right: 8px; }
.valor { font-size: 20px; font-weight: 600; }
.ctx { font-size: 13px; color: var(--ouro-claro); margin-top: 2px; }
h3 { color: var(--ouro-claro); font-size: 14px; margin: 12px 0 4px; }
h4 { margin: 8px 0 2px; font-size: 13px; color: var(--pergaminho); }
.conta { font-family: ui-monospace, Consolas, monospace; font-size: 13px; background: var(--pedra-0); border: 1px solid var(--pedra-2); padding: 6px 10px; margin: 4px 0; }
.grupo table { border-collapse: collapse; font-size: 13px; }
.grupo td { padding: 1px 8px 1px 0; vertical-align: top; }
.grupo td.n { text-align: right; white-space: nowrap; min-width: 70px; font-variant-numeric: tabular-nums; }
.grupo td.mod { color: var(--cinza); white-space: nowrap; }
.cfg { margin: 2px 0; padding-left: 18px; font-size: 13px; }
summary { cursor: pointer; font-size: 13px; margin-top: 6px; }
.pe { margin-top: 12px; font-size: 12px; }
</style>
