<script setup lang="ts">
// Simplificação para leigos (24/12, desenho aprovado pelo Leandro): "Dano, área e propagação". Três números da
// habilidade que o PoB já calcula, um controle de prioridade (chefe x limpar mapa) e os suportes que cabem nela, cada um
// medido nas três. Regra nº 1: "acertos por uso" é teto (projéteis × (1 + encadeamentos)); quantos inimigos há na tela
// é sem dado; efeito de suporte que o PoB não calcula aparece com o texto do jogo e "sem dado".
import { computed, ref, watch } from 'vue'
import type { SkillRef } from '@shared/ascRank'
import { gemPt } from '@shared/gemNames'
import type { ImportResult } from '@shared/ipc'
import { areaM2, multiplicacao, notaDap, ordenar, pct, teto, type Dap, type DapCand, type DapResult } from '@shared/propagacao'

const props = defineProps<{ skills: SkillRef[] }>()
const emit = defineEmits<{ (e: 'build', r: ImportResult): void }>()

const escolhida = ref(0)
const pesoDano = ref(Number(localStorage.getItem('dapPesoDano') ?? 60))
watch(pesoDano, (v) => localStorage.setItem('dapPesoDano', String(v)))
const slots = ref(3)
const travados = ref(false)
const busy = ref(false)
const error = ref('')
const feito = ref('')
const result = ref<DapResult>()
const ver = ref<DapCand>()
const todos = ref(false)
const LIM = 8

const skill = computed(() => props.skills[escolhida.value] ?? props.skills[0])
watch(() => props.skills, () => { if (escolhida.value >= props.skills.length) escolhida.value = 0 })

const nf = (v: number | undefined, d = 0): string => (v === undefined ? 'sem dado' : new Intl.NumberFormat('pt-BR', { maximumFractionDigits: d }).format(v))
const pctTxt = (v?: number): string => (v === undefined ? 'sem dado' : Math.abs(v) < 0.5 ? '±0%' : `${v > 0 ? '+' : '−'}${nf(Math.abs(v), Math.abs(v) < 10 ? 1 : 0)}%`)
const cls = (v?: number): string => (v === undefined ? 'sd' : v > 0.5 ? 'ganho' : v < -0.5 ? 'perda' : 'muted')

async function run(): Promise<void> {
  if (!skill.value) return
  busy.value = true
  error.value = ''
  ver.value = undefined
  const r = await window.app.propagacao([{ group: skill.value.group, active: skill.value.active }], { pesoDano: pesoDano.value / 100, slots: slots.value, travados: travados.value })
  busy.value = false
  if (!r.ok) { error.value = r.error; return }
  if (r.value.erro) { error.value = r.value.erro; return }
  result.value = r.value
  slots.value = r.value.slots
}

const lista = computed(() => (result.value ? ordenar(result.value, pesoDano.value / 100) : []))
const mostrados = computed(() => (todos.value ? lista.value : lista.value.slice(0, LIM)))
const base = computed(() => result.value?.base)
const mult = computed(() => (base.value ? multiplicacao(base.value) : undefined))
const melhor = computed(() => lista.value.find((c) => !c.trava && !c.quebra && (c.nota ?? 0) > 0.5))

/** o que muda na propagação, em palavras curtas */
function propTxt(a: Dap, d: Dap): string[] {
  const t: string[] = []
  const muda = (rot: string, x?: number, y?: number) => { if ((x ?? 0) !== (y ?? 0)) t.push(`${rot} ${nf(x ?? 0, 1)} → ${nf(y ?? 0, 1)}`) }
  muda('projéteis', a.projeteis, d.projeteis)
  muda('encadeia', a.encadeia, d.encadeia)
  muda('perfura', a.perfura, d.perfura)
  if ((a.bifurca ?? 0) !== (d.bifurca ?? 0)) t.push(`bifurca: ${(d.bifurca ?? 0) > 0 ? 'sim' : 'não'}`)
  const ta = teto(a), td = teto(d)
  if (ta !== undefined && td !== undefined && ta !== td) t.push(`teto ${nf(ta, 1)} → ${nf(td, 1)}`)
  return t
}
function areaTxt(a: Dap, d: Dap): { txt: string; v?: number } {
  if (!a.temArea && !d.temArea) return { txt: '—' }
  const v = pct(areaM2(a), areaM2(d))
  if (v === undefined) return { txt: 'sem dado' }
  if (Math.abs(v) < 0.5) return { txt: '±0%', v: 0 }
  return { txt: `raio ${nf(a.area, 1)} → ${nf(d.area, 1)} m`, v }
}
const travaTxt = (c: DapCand): string => {
  const t = c.trava
  if (!t) return ''
  const p: string[] = []
  if (t.needLevel) p.push(`nível ${t.needLevel}`)
  if (t.needSupportGem) p.push(`gema de suporte tier ${t.needSupportGem}`)
  const m = t.missing ?? {}
  if (m.str) p.push(`+${m.str} Força`)
  if (m.dex) p.push(`+${m.dex} Destreza`)
  if (m.int) p.push(`+${m.int} Inteligência`)
  return `falta: ${p.join(' · ') || 'sem dado'}`
}

async function aplicar(c: DapCand): Promise<boolean> {
  const r = result.value
  if (!r || c.trava || c.quebra) return false
  const atuais = r.atuais.filter((a) => !(c.modo === 'troca' && a.id === c.sai?.id)).map((a) => ({ id: a.id, ...(a.nivel ? { level: a.nivel } : {}) }))
  const ap = await window.app.aplicarAutoItens({ group: r.group, supports: [...atuais, { id: c.id, ...(c.nivel ? { level: c.nivel } : {}) }] })
  if (!ap.ok) { error.value = ap.error; return false }
  emit('build', ap.value)
  return true
}
async function porUm(c: DapCand): Promise<void> {
  busy.value = true
  feito.value = ''
  try {
    if (await aplicar(c)) feito.value = c.modo === 'troca' ? `${gemPt(c.nome) ?? c.nome} entrou no lugar de ${gemPt(c.sai!.nome) ?? c.sai!.nome}.` : `${gemPt(c.nome) ?? c.nome} entrou no encaixe livre.`
  } finally { busy.value = false }
  await run()
}
/** combinação para o peso escolhido: põe/troca o melhor, mede de novo e repete enquanto melhora (até 5 passos) */
async function combinacao(): Promise<void> {
  const passos: string[] = []
  feito.value = ''
  for (let i = 0; i < 5; i++) {
    await run()
    const c = melhor.value
    if (!c) break
    busy.value = true
    const ok = await aplicar(c).finally(() => { busy.value = false })
    if (!ok) break
    passos.push(c.modo === 'troca' ? `${gemPt(c.nome) ?? c.nome} no lugar de ${gemPt(c.sai!.nome) ?? c.sai!.nome}` : `${gemPt(c.nome) ?? c.nome}`)
  }
  await run()
  feito.value = passos.length ? `Combinação para ${pesoDano.value}% chefe / ${100 - pesoDano.value}% limpar: ${passos.join(', ')}. Para desfazer, use "Voltar" em Montar build ou reimporte.` : 'Nenhum suporte melhora a nota neste peso: a combinação de agora já é a melhor que o app acha.'
}

/** prévia em esquema: linhas = projéteis, tracejado = encadear, ponta dupla = bifurca, círculo = área */
function esquema(d: Dap, x0: number): { linhas: string[]; cadeias: string[]; forks: string[]; raio?: number } {
  const n = Math.min(12, Math.max(1, Math.round(d.temProjetil ? d.projeteis ?? 1 : 1)))
  const enc = Math.min(4, Math.round(d.encadeia ?? 0))
  const linhas: string[] = [], cadeias: string[] = [], forks: string[] = []
  for (let i = 0; i < n; i++) {
    const ang = n === 1 ? 0 : (-0.9 + (1.8 * i) / (n - 1))
    const x1 = x0 + 150 * Math.cos(ang), y1 = 110 + 95 * Math.sin(ang)
    linhas.push(`${x0},110 ${x1.toFixed(0)},${y1.toFixed(0)}`)
    if (enc > 0) {
      let px = x1, py = y1
      const pts = [`${px.toFixed(0)},${py.toFixed(0)}`]
      for (let k = 0; k < enc; k++) { px += 28; py += (k % 2 ? 1 : -1) * 12; pts.push(`${px.toFixed(0)},${py.toFixed(0)}`) }
      cadeias.push(pts.join(' '))
    }
    if ((d.bifurca ?? 0) > 0) forks.push(`${x1.toFixed(0)},${y1.toFixed(0)} ${(x1 + 22).toFixed(0)},${(y1 - 10).toFixed(0)} M${x1.toFixed(0)},${y1.toFixed(0)} ${(x1 + 22).toFixed(0)},${(y1 + 10).toFixed(0)}`)
  }
  return { linhas, cadeias, forks, raio: d.temArea && d.area ? Math.min(90, d.area * 22) : undefined }
}
const depoisPrevia = computed(() => ver.value?.depois ?? melhor.value?.depois)
const nomePrevia = computed(() => { const c = ver.value ?? melhor.value; return c ? gemPt(c.nome) ?? c.nome : '' })
const notaCand = (c: DapCand & { nota?: number }) => c.nota
const sem = (d?: Dap) => (d && base.value ? notaDap(d, base.value, pesoDano.value / 100) : undefined)
</script>

<template>
  <section class="dap">
    <h2>Dano, área e propagação</h2>
    <p class="muted">
      Os três números que decidem se a habilidade mata o chefe ou limpa a tela, todos do PoB. Embaixo, cada suporte que cabe
      nela medido nos três. Nada muda na build até você clicar em Pôr ou Trocar.
    </p>
    <div class="ctl">
      <label>Habilidade
        <select v-model.number="escolhida" :disabled="busy">
          <option v-for="(s, i) in skills" :key="s.group + ':' + s.active" :value="i">{{ gemPt(s.name) ?? s.name }}</option>
        </select>
      </label>
      <label>Encaixes de suporte
        <select v-model.number="slots" :disabled="busy"><option v-for="n in 5" :key="n" :value="n">{{ n }}</option></select>
      </label>
      <label class="prio">Chefe <input v-model.number="pesoDano" type="range" min="0" max="100" step="10" /> Limpar mapa
        <span class="muted mini">({{ pesoDano }} / {{ 100 - pesoDano }})</span></label>
      <label class="mini"><input v-model="travados" type="checkbox" /> incluir os que ainda não posso usar</label>
      <button :disabled="busy || !skill" @click="run">{{ busy ? 'Medindo no PoB…' : result ? 'Medir de novo' : 'Medir' }}</button>
    </div>
    <p v-if="!skills.length" class="muted">Sem habilidade com dano na build.</p>
    <p v-if="error" class="erro">{{ error }}</p>
    <p v-if="feito" class="ok">{{ feito }}</p>

    <template v-if="result && base">
      <div class="tres">
        <div class="met">
          <div class="tit">Dano</div>
          <div class="grande">{{ nf(base.dps) }}<small>/s</small></div>
          <div class="mini muted">dano por segundo da habilidade (PoB)</div>
        </div>
        <div class="met" :class="{ na: !base.temArea }">
          <div class="tit">Área</div>
          <div class="grande">{{ base.temArea ? `raio ${nf(base.area, 1)} m` : 'não se aplica' }}</div>
          <div class="mini muted">{{ base.temArea ? `cobre ${nf(areaM2(base), 1)} m² por acerto` : 'esta habilidade não tem área no jogo; o peso de limpar vai para a propagação' }}</div>
        </div>
        <div class="met">
          <div class="tit">Propagação</div>
          <div class="grande">{{ base.temProjetil ? `${nf(base.projeteis, 1)} projéteis` : (base.encadeia ?? 0) > 0 ? `encadeia ${nf(base.encadeia, 1)}` : 'não se aplica' }}</div>
          <div class="mini">encadeia {{ nf(base.encadeia ?? 0, 1) }} · perfura {{ nf(base.perfura ?? 0, 1) }} · bifurca: {{ (base.bifurca ?? 0) > 0 ? 'sim' : 'não' }}</div>
          <div v-if="teto(base) !== undefined" class="mini">acertos por uso (teto): <b>{{ nf(teto(base), 1) }}</b></div>
        </div>
      </div>

      <div v-if="mult" class="mult">
        <div class="muted mini">EFEITOS QUE SE MULTIPLICAM</div>
        <div class="eq">{{ nf(mult.projeteis, 1) }} projéteis × (1 + {{ nf(mult.encadeia, 1) }} encadeamentos) = até {{ nf(mult.total, 1) }} acertos</div>
        Cada projétil encadeia: mais projéteis e mais encadeamentos se multiplicam, não se somam.
        <span class="muted">É o teto, se houver inimigos para todos os saltos. Quantos inimigos há na tela é <b>sem dado</b>.
          Perfurar e bifurcar ficam fora desta conta: a ordem em que o jogo aplica os três não está nos dados.</span>
      </div>

      <div class="duas">
        <div>
          <h3>Suportes de agora</h3>
          <p v-if="result.deItem" class="muted">Esta habilidade vem de um item: os suportes mudam no item.</p>
          <p v-else-if="!result.atuais.length" class="muted">Nenhum suporte posto.</p>
          <div v-for="a in result.atuais" :key="a.id" class="linha">
            <b>{{ gemPt(a.nome) ?? a.nome }}</b>
            <span v-if="a.quebra" class="mini perda"> sem ele a habilidade desliga</span>
            <span v-else-if="a.sem" class="mini"> vale <span :class="cls(sem(a.sem))">{{ pctTxt(sem(a.sem)) }}</span> no peso escolhido
              (dano {{ pctTxt(pct(a.sem.dps, base.dps)) }})</span>
            <span v-if="a.semMapa" class="tag fora" :title="(a.semMapaStats ?? []).join('\n')">fora da conta: {{ a.semMapa }} efeito(s) que o PoB não calcula</span>
          </div>

          <h3>Suportes que cabem em {{ gemPt(result.skill ?? '') ?? result.skill }} <span class="muted mini">({{ lista.length }}, do melhor para o pior no peso escolhido)</span></h3>
          <p v-if="result.parcial" class="aviso">O tempo acabou antes de medir todos: a lista está incompleta.</p>
          <div class="troca cab"><span></span><span>dano</span><span>área</span><span>propagação</span><span></span></div>
          <div v-for="c in mostrados" :key="c.id" class="troca" :class="{ sel: ver?.id === c.id, trav: c.trava }" @click="ver = c">
            <span>
              <b>{{ gemPt(c.nome) ?? c.nome }}</b><template v-if="c.modo === 'troca'"> no lugar de {{ gemPt(c.sai!.nome) ?? c.sai!.nome }}</template>
              <div v-if="c.descricao" class="jogo">"{{ c.descricao }}"</div>
              <span v-if="c.semMapa" class="tag fora" :title="(c.semMapaStats ?? []).join('\n')">fora da conta: {{ c.semMapa }} efeito(s) do texto que o PoB não calcula (sem dado)</span>
              <span v-if="c.trava" class="tag trava">{{ travaTxt(c) }}</span>
              <span v-if="c.quebra" class="tag trava">desliga a habilidade</span>
            </span>
            <template v-if="c.depois">
              <span :class="cls(pct(base.dps, c.depois.dps))">{{ pctTxt(pct(base.dps, c.depois.dps)) }}</span>
              <span :class="cls(areaTxt(base, c.depois).v)">{{ areaTxt(base, c.depois).txt }}</span>
              <span class="mini"><div v-for="(t, i) in propTxt(base, c.depois)" :key="i">{{ t }}</div><span v-if="!propTxt(base, c.depois).length" class="muted">—</span></span>
            </template>
            <template v-else><span class="sd">sem dado</span><span></span><span></span></template>
            <span class="acao">
              <span :class="cls(notaCand(c))" class="mini">{{ c.depois ? pctTxt(notaCand(c)) : '' }}</span>
              <button v-if="!c.trava && !c.quebra" :disabled="busy" @click.stop="porUm(c)">{{ c.modo === 'troca' ? 'Trocar' : 'Pôr' }}</button>
            </span>
          </div>
          <p v-if="lista.length > LIM"><button @click="todos = !todos">{{ todos ? `Mostrar só os ${LIM} primeiros` : `Mostrar todos (${lista.length})` }}</button></p>
          <p class="muted mini">
            A nota à direita junta dano e limpar no peso escolhido. Limpar = média do que a habilidade tem entre área
            (m² do raio) e teto de acertos. Sem encaixe livre, cada suporte aparece na troca que mais rende. Mexer no
            controle reordena na hora; "Medir de novo" refaz as trocas no peso novo.
          </p>
        </div>
        <div>
          <h3>Combinação para {{ pesoDano }}% chefe / {{ 100 - pesoDano }}% limpar</h3>
          <p class="mini">
            O app põe o suporte que mais rende, mede de novo e repete até nada melhorar, porque o valor de um suporte muda
            com os outros.
          </p>
          <button :disabled="busy || result.deItem" @click="combinacao">Montar a combinação</button>
          <p v-if="melhor" class="mini">Primeiro passo: <b>{{ gemPt(melhor.nome) ?? melhor.nome }}</b><template v-if="melhor.modo === 'troca'"> no lugar de {{ gemPt(melhor.sai!.nome) ?? melhor.sai!.nome }}</template> ({{ pctTxt(melhor.nota) }}).</p>
          <p v-else class="mini muted">Nenhum suporte melhora a nota neste peso.</p>

          <h3>Prévia: antes e depois{{ nomePrevia ? ` (${nomePrevia})` : '' }}</h3>
          <svg viewBox="0 0 620 220" class="previa">
            <text x="10" y="16">antes</text>
            <template v-for="(e, k) in [esquema(base, 40)]" :key="'a' + k">
              <circle v-if="e.raio" cx="190" cy="110" :r="e.raio" class="area" />
              <polyline v-for="(l, i) in e.linhas" :key="'la' + i" :points="l" class="proj" />
              <polyline v-for="(l, i) in e.cadeias" :key="'ca' + i" :points="l" class="cad" />
              <path v-for="(l, i) in e.forks" :key="'fa' + i" :d="'M' + l" class="cad" />
            </template>
            <circle cx="40" cy="110" r="7" class="pt" />
            <template v-if="depoisPrevia">
              <text x="330" y="16">depois</text>
              <template v-for="(e, k) in [esquema(depoisPrevia, 340)]" :key="'d' + k">
                <circle v-if="e.raio" cx="490" cy="110" :r="e.raio" class="area" />
                <polyline v-for="(l, i) in e.linhas" :key="'ld' + i" :points="l" class="proj" />
                <polyline v-for="(l, i) in e.cadeias" :key="'cd' + i" :points="l" class="cad" />
                <path v-for="(l, i) in e.forks" :key="'fd' + i" :d="'M' + l" class="cad" />
              </template>
              <circle cx="340" cy="110" r="7" class="pt" />
            </template>
          </svg>
          <p class="muted mini">Esquema, não o jogo: mostra a contagem (linhas = projéteis, tracejado = encadear, ponta dupla =
            bifurca, círculo = área), não o ângulo nem a distância reais. Clique num suporte da lista para ver o dele.</p>
        </div>
      </div>
    </template>
  </section>
</template>

<style scoped>
.dap, .dap * { box-sizing: border-box; }
.dap { max-width: 100%; overflow-x: hidden; }
.ctl { display: flex; flex-wrap: wrap; gap: 0.8em; align-items: center; margin: 0.4em 0 0.8em; }
.prio input { width: 160px; vertical-align: middle; }
.tres { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 10px; margin-bottom: 10px; }
.met { background: var(--pedra-2); border: 1px solid var(--bronze); border-radius: 6px; padding: 8px 12px; }
.met .tit { font-family: var(--fonte-titulo); color: var(--ouro-claro); }
.met .grande { font-size: 20px; font-weight: 700; margin: 2px 0; }
.met .grande small { font-size: 12px; color: var(--cinza); }
.met.na { opacity: 0.7; }
.mult { background: rgba(201, 164, 92, 0.1); border: 1px solid var(--ouro); border-radius: 6px; padding: 8px 12px; margin: 8px 0; font-size: 13px; }
.mult .eq { font-size: 16px; font-weight: 700; color: var(--ouro-claro); margin: 3px 0; }
.duas { display: grid; grid-template-columns: 1fr; gap: 14px; }
.duas > div:last-child { max-width: 720px; order: -1; }
.linha { margin: 3px 0; }
.troca { display: grid; grid-template-columns: minmax(0, 1fr) 70px 120px 150px 90px; gap: 8px; align-items: center; background: var(--pedra-2); border: 1px solid var(--bronze); border-radius: 4px; padding: 6px 10px; margin-bottom: 5px; font-size: 12.5px; cursor: pointer; }
.troca.cab { background: none; border: none; color: var(--cinza); font-size: 11px; padding: 0 10px; cursor: default; }
.troca.sel { border-color: var(--ouro); }
.troca.trav { opacity: 0.75; }
.acao { display: flex; flex-direction: column; align-items: flex-end; gap: 3px; }
.jogo { font-size: 11.5px; color: var(--cinza); font-style: italic; margin: 2px 0; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
.tag { display: inline-block; font-size: 11px; padding: 0 6px; border-radius: 9px; margin: 2px 4px 0 0; border: 1px solid var(--bronze); }
.tag.fora { border-color: #8a7a50; color: var(--ouro-claro); }
.tag.trava { border-color: #8a4b3a; color: var(--perda); }
.ganho { color: var(--ganho); font-weight: 600; }
.perda { color: var(--perda); font-weight: 600; }
.sd { color: var(--sem-dado); }
.ok { color: var(--ganho); }
.previa { width: 100%; background: var(--pedra-0); border: 1px solid var(--bronze); border-radius: 4px; }
.previa text { fill: var(--cinza); font-size: 12px; }
.previa .proj { stroke: var(--raio); stroke-width: 2; fill: none; }
.previa .cad { stroke: var(--ganho); stroke-width: 1.6; stroke-dasharray: 4 3; fill: none; }
.previa .area { fill: rgba(233, 207, 78, 0.12); stroke: var(--raio); stroke-dasharray: 3 3; }
.previa .pt { fill: var(--raio); }
</style>
