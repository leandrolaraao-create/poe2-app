<script setup lang="ts">
// Simplificação para leigos (24/12, tela 1 do desenho): "3 caminhos". Usa os pacotes do grafo de condições (P3, 0.1.91):
// cada pacote é um jeito de jogar a habilidade (até 3 peças que se reforçam: nó, suporte ou gema), medido no PoB na
// build carregada. O app mostra os 3 melhores de estados diferentes, lado a lado, e "Seguir este" põe as peças.
// Limite honesto: não é uma build inteira por estilo; ascensão, resto da árvore, suportes e itens vêm dos passos 2 a 4.
import { computed, ref } from 'vue'
import type { SkillRef } from '@shared/ascRank'
import type { ImportResult } from '@shared/ipc'
import type { BuildSummary } from '@shared/engine'
import type { PacoteGrafo, PacotesGrafoResult } from '@shared/pacotes'
import { gemPt } from '@shared/gemNames'
import { nodePt } from '@shared/nodeNames'
import { estadoNome } from '@shared/danoAlvo'
import { gameNum } from '@shared/numFormat'

const props = defineProps<{ skills: SkillRef[]; summary?: BuildSummary }>()
const emit = defineEmits<{ (e: 'build', r: ImportResult): void; (e: 'proximo'): void }>()

const busy = ref(false)
const error = ref('')
const feito = ref('')
const res = ref<PacotesGrafoResult>()

/** pontos livres da árvore no nível da build, na hora da procura */
const livres = ref<number>()
const cabe = (p: PacoteGrafo) => livres.value === undefined || p.pontos <= livres.value
/** a caixa do PoB vem como pergunta em inglês ("Is the enemy Frozen?"): vale o nome do estado */
const titulo = (p: PacoteGrafo) => (/\?\s*$/.test(p.rotulo) ? `Estado: ${estadoNome(p.estado) ?? p.rotulo}` : p.rotulo)

const caminhos = computed<PacoteGrafo[]>(() => {
  // só caminhos que melhoram a build de agora (dano ou defesa sobe e nenhum dos dois cai mais de 10%), pelo ganho por custo
  const sobe = (a?: number, b?: number) => (a && b !== undefined && a > 0 ? (b - a) / a : undefined)
  const l = (Array.isArray(res.value?.pacotes) ? [...res.value!.pacotes] : []).filter((p) => {
    const d = sobe(d0.value, p.real.dps), f = sobe(f0.value, p.real.defesa)
    if (d === undefined && f === undefined) return false
    return (d ?? 0) > -0.1 && (f ?? 0) > -0.1 && ((d ?? 0) > 0.005 || (f ?? 0) > 0.005)
  })
  // primeiro o que cabe nos pontos que o nível dá
  l.sort((a, b) => Number(cabe(b)) - Number(cabe(a)) || b.porCusto - a.porCusto)
  const vistos = new Set<string>()
  const out: PacoteGrafo[] = []
  for (const p of l) { if (vistos.has(p.estado)) continue; vistos.add(p.estado); out.push(p); if (out.length === 3) break }
  return out
})
const d0 = computed(() => props.summary?.stats.CombinedDPS)
const f0 = computed(() => (props.summary?.stats as Record<string, number | undefined> | undefined)?.Defesa)
const pct = (a?: number, b?: number) => (a && b !== undefined && a > 0 ? `${b >= a ? '+' : '−'}${Math.abs(Math.round(((b - a) / a) * 100))}%` : '')
const nomePeca = (x: PacoteGrafo['pecas'][number]) => (x.tipo === 'no' ? `${nodePt(x.id as number, x.nome) ?? x.nome} (árvore, ${x.custo ?? 1} ponto(s))` : `${gemPt(x.nome) ?? x.nome} (${x.tipo === 'suporte' ? 'suporte' : 'gema'})`)

async function buscar(): Promise<void> {
  busy.value = true
  error.value = ''
  feito.value = ''
  try {
    const r = await window.app.pacotesGrafo(props.skills.slice(0, 1).map((s) => ({ group: s.group, active: s.active })))
    if (!r.ok) { error.value = r.error; return }
    const t = await window.app.montarArvore()
    livres.value = t.ok ? Math.max(0, t.value.points.levelMax - t.value.points.used) : undefined
    res.value = r.value
  } finally { busy.value = false }
}

async function seguir(c: PacoteGrafo): Promise<void> {
  busy.value = true
  error.value = ''
  let ultimo: ImportResult | undefined
  try {
    for (const x of c.pecas) {
      let r
      if (x.tipo === 'no') r = await window.app.montarPegar(x.id as number)
      else if (x.tipo === 'gema') r = await window.app.montarGrupo(null, [{ id: x.id as string, level: x.nivel ?? 1, quality: 0 }])
      else r = await window.app.aplicarAutoItens({ group: props.skills[0]!.group, supports: x.suportesDepois ?? [{ id: x.id as string, level: x.nivel }] })
      if (!r.ok) { error.value = `${x.nome}: ${r.error}`; break }
      ultimo = r.value
    }
  } finally { busy.value = false }
  if (ultimo) {
    emit('build', ultimo)
    feito.value = `Caminho "${titulo(c)}" posto na build. Agora ajuste os suportes, a árvore e os itens nos próximos passos.`
    res.value = undefined
  }
}
</script>

<template>
  <section class="tc">
    <h3>Ou escolha um caminho pronto</h3>
    <p class="muted mini">O app procura no grafo de condições os jeitos de jogar a sua habilidade (peças que se reforçam: um nó, um suporte, uma gema) e mede cada um no PoB.
      Aparecem os 3 melhores, de estilos diferentes. É o miolo da build, não ela inteira: o resto você completa nos passos seguintes.</p>
    <button :disabled="busy || !skills.length" @click="buscar">{{ busy ? 'Procurando e medindo no PoB…' : res ? 'Procurar de novo' : 'Mostrar 3 caminhos' }}</button>
    <p v-if="error" class="erro">{{ error }}</p>
    <p v-if="feito" class="ganho">{{ feito }} <button @click="emit('proximo')">Ir para os suportes →</button></p>
    <p v-if="res && !caminhos.length" class="muted">Nenhum caminho passou das metas para esta habilidade ({{ res.estadosOlhados }} estilo(s) olhados, {{ res.medidas }} medidas no PoB).</p>
    <div v-if="caminhos.length" class="tres">
      <div v-for="(c, i) in caminhos" :key="c.estado + c.var" class="cam" :class="{ sug: i === 0 }">
        <div class="estilo">{{ 'ABC'[i] }} · {{ titulo(c) }}</div>
        <ul><li v-for="x in c.pecas" :key="String(x.id)">{{ nomePeca(x) }}</li></ul>
        <div class="num">
          <span>Dano por segundo</span><b>{{ gameNum(c.real.dps) }} <small>{{ pct(d0, c.real.dps) }}</small></b>
          <span>Defesa (golpes)</span><b>{{ c.real.defesa === undefined ? 'sem dado' : gameNum(c.real.defesa) }} <small>{{ pct(f0, c.real.defesa) }}</small></b>
          <span>Custo</span><b>{{ c.pontos }} ponto(s) · {{ c.encaixes }} encaixe(s)</b>
        </div>
        <p v-if="c.tudoLigado?.dps !== undefined && c.tudoLigado.dps !== c.real.dps" class="mini muted">Com todas as condições ligadas: {{ gameNum(c.tudoLigado.dps) }}/s (depende de ligar o estado no jogo).</p>
        <p v-if="!cabe(c)" class="mini perda">Pede {{ c.pontos }} ponto(s) da árvore e o seu nível tem {{ livres }} livre(s): serve de rumo, ainda não dá para fazer inteiro no jogo.</p>
        <button :class="{ pri: i === 0 }" :disabled="busy" @click="seguir(c)">Seguir este</button>
      </div>
    </div>
    <p v-if="res" class="muted mini">{{ res.estadosOlhados }} estilo(s) olhados, {{ res.medidas }} medidas no PoB<template v-if="res.limiteMedidas">; parou no limite de medidas</template>. Números da build carregada, com as peças postas.</p>
  </section>
</template>

<style scoped>
.tc { margin-top: 18px; border-top: 1px solid var(--bronze); padding-top: 8px; max-width: 980px; }
.tres { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 10px; margin-top: 10px; }
.cam { background: var(--pedra-2); border: 1px solid var(--bronze); border-radius: 6px; padding: 10px 12px; display: flex; flex-direction: column; gap: 6px; }
.cam.sug { border-color: var(--ouro); }
.estilo { font-size: 15px; font-weight: 600; color: var(--ouro-claro); }
.cam ul { margin: 0 0 0 1rem; padding: 0; font-size: 12.5px; }
.num { display: grid; grid-template-columns: 1fr auto; font-size: 12.5px; line-height: 1.7; border-top: 1px solid var(--bronze); border-bottom: 1px solid var(--bronze); padding: 4px 0; }
.num b { text-align: right; }
.num small { color: var(--ganho); }
.cam button { align-self: flex-start; }
.ganho { color: var(--ganho); }
.perda { color: var(--perda); }
</style>
