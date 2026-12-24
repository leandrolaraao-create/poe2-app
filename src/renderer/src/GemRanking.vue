<script setup lang="ts">
// Ranking de gemas pelo nível do personagem (fase 10 adiantada). Tudo calculado pelo PoB num motor separado.
import { gemPt } from '@shared/gemNames'
import { computed, ref } from 'vue'
import { gameNum } from '@shared/numFormat'
import { manaSim, type ManaSim } from '@shared/manaSim'
import type { GemRankMode, GemRankProgress, GemRankResult, GemRankRow } from '@shared/gemRank'

const mode = ref<GemRankMode>('rapido')
const slots = ref(3)
/** 0 = pelo nível do personagem */
const supLevel = ref(0)
const pairs = ref(true)
const busy = ref(false)
const cancelling = ref(false)
const error = ref('')
const result = ref<GemRankResult>()
const prog = ref<GemRankProgress>()
window.app.onGemsProgress((p) => { prog.value = p })

const nf = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 })
const pf = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1, signDisplay: 'always' })
const num = (v?: number) => gameNum(v)
const vs = (a?: number, b?: number) => (a === undefined || !b ? '' : pf.format(((a - b) / b) * 100).replace('-', '−') + '%')
const eta = (s?: number) => (s === undefined ? 'calculando o tempo…' : s < 60 ? `faltam ~${s} s` : `faltam ~${Math.round(s / 60)} min`)
const pp = (v?: number) => (v === undefined ? 'sem dado' : pf.format(v).replace('-', '−') + '%')
const best = (r: GemRankRow) => r.pairs?.[0]
const total = (r: GemRankRow) => best(r)?.dps ?? r.dps
const gain = (r: GemRankRow) => { const p = best(r); return p?.dps !== undefined && r.dps !== undefined ? p.dps - r.dps : undefined }
/** largura da parte marrom da barra: a habilidade com o suporte sobre o total do conjunto */
const share = (r: GemRankRow) => { const t = total(r); return t && r.dps ? Math.max(10, Math.min(100, (r.dps / t) * 100)) : 100 }
/** cartões na ordem do dano total do conjunto (com a melhor parceira), o que a pessoa vai montar */
const usable = computed(() => [...(result.value?.usable ?? [])].sort((a, b) => (total(b) ?? -1) - (total(a) ?? -1)))
/** soma do custo de um uso de cada habilidade do conjunto; falta um dos dois = sem dado */
const manaTotal = (r: GemRankRow) => { const p = best(r); return r.manaCost === undefined || p?.partnerManaCost === undefined ? 'sem dado' : num(r.manaCost + p.partnerManaCost) }
const sec = (v?: number) => (v === undefined ? 'sem dado' : v === Infinity ? 'sem parar' : v < 10 ? v.toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + ' s' : Math.round(v) + ' s')
const usos = (m: ManaSim) => (m.uses === undefined ? 'sem dado' : m.uses === Infinity ? 'a regeneração sustenta (não esgota)' : `${m.uses} ${m.uses === 1 ? 'uso' : 'usos'} seguidos (~${sec(m.seconds)})`)
/** mana em combate pelo PoB: com a parceira na build, mana livre e regeneração são as do conjunto */
function mana(r: GemRankRow) {
  const p = best(r)
  const pool = p?.manaFree ?? r.manaFree, regen = p?.manaRegen ?? r.manaRegen
  const lines: { label: string; cost?: number; m: ManaSim }[] = [{ label: gemPt(r.name) + (r.supports.length ? ' (com os suportes)' : ''), cost: r.manaCost, m: manaSim(pool, regen, [{ cost: r.manaCost, speed: r.speed }]) }]
  if (p) {
    lines.push({ label: gemPt(p.partner)!, cost: p.partnerManaCost, m: manaSim(pool, regen, [{ cost: p.partnerManaCost, speed: p.partnerSpeed }]) })
    lines.push({ label: 'As duas, alternando', cost: r.manaCost !== undefined && p.partnerManaCost !== undefined ? r.manaCost + p.partnerManaCost : undefined, m: manaSim(pool, regen, [{ cost: r.manaCost, speed: r.speed }, { cost: p.partnerManaCost, speed: p.partnerSpeed }]) })
  }
  return { pool, regen, lines, full: manaSim(pool, regen, [{ cost: 0 }]).regenFull }
}
const pct = computed(() => (prog.value && prog.value.total ? Math.min(100, (prog.value.done / prog.value.total) * 100) : 0))

async function run(): Promise<void> {
  busy.value = true
  cancelling.value = false
  error.value = ''
  prog.value = undefined
  const r = await window.app.rankGems(mode.value, slots.value, supLevel.value || undefined, pairs.value)
  busy.value = false
  if (r.ok) result.value = r.value
  else error.value = r.error
}
async function cancel(): Promise<void> {
  cancelling.value = true
  await window.app.cancelGems()
}
</script>

<template>
  <section class="gr">
    <h2>Melhores gemas no seu nível</h2>
    <p class="destaque">
      Mostra o que é <b>possível no nível e nos atributos do seu personagem</b>, não as gemas que você tem (o app não
      sabe quais estão na sua bolsa ou baú).
    </p>
    <details class="como"><summary>Como o app conta?</summary>
<p class="muted">
      Entram só gemas que o seu personagem pode usar: habilidade cujo tier (I, III, V… na lapidação) cabe no maior nível de
      gema que o seu nível libera, e suporte cujo tier cabe no nível da gema de suporte bruta (o suporte não pede nível
      de personagem no jogo; o padrão usa o mesmo nível das gemas de habilidade, e você pode trocar).
      O PoB testa cada habilidade com os suportes que você pode usar e mostra a combinação que dá mais dano por segundo, com os seus itens
      e a sua árvore. Cenário: cada gema no maior nível que o seu personagem usa, qualidade 0. Gemas de linhagem e
      habilidades que vêm de item ficam de fora. Habilidades sem dano por segundo no PoB (auras, maldições) não entram. Roda num motor
      separado: o Ctrl+C continua funcionando enquanto calcula.
    </p>
    </details>
    <div class="opts">
      <label><input v-model="mode" type="radio" value="rapido" :disabled="busy" /> <b>Rápido</b> (menos de 1 minuto)</label>
      <label><input v-model="mode" type="radio" value="completo" :disabled="busy" /> <b>Completo</b> (alguns minutos)</label>
      <label>Suportes por habilidade
        <select v-model.number="slots" :disabled="busy"><option v-for="n in 5" :key="n" :value="n">{{ n }}</option></select>
      </label>
      <label><input v-model="pairs" type="checkbox" :disabled="busy" /> Testar pares de habilidades (ex.: Centelha + Parede de Fogo)</label>
      <label>Gema de suporte bruta
        <select v-model.number="supLevel" :disabled="busy">
          <option :value="0">pelo seu nível</option>
          <option v-for="n in 5" :key="n" :value="n">nível {{ n }}</option>
        </select>
      </label>
    </div>
    <p v-if="mode === 'rapido'" class="aviso">
      Rápido: escolhe um suporte de cada vez (o que mais aumenta o dano em cada passo). Pode não achar a melhor
      combinação absoluta, porque dois suportes juntos às vezes valem mais que o melhor sozinho.
    </p>
    <p v-else class="muted">
      Completo: testa todas as combinações entre os suportes que mais ajudam cada habilidade sozinhos (até 20; com 4 ou 5
      suportes por habilidade, menos, para caber em alguns minutos). Dá para cancelar e continuar usando o app.
    </p>
    <div class="row">
      <button :disabled="busy" @click="run">{{ busy ? 'Calculando…' : result ? 'Calcular de novo' : 'Calcular' }}</button>
      <button v-if="busy" :disabled="cancelling" @click="cancel">{{ cancelling ? 'Cancelando…' : 'Cancelar' }}</button>
    </div>
    <div v-if="busy && prog" class="prog">
      <div class="bar"><div :style="{ width: pct + '%' }"></div></div>
      <div class="muted">{{ prog.phase }} · {{ eta(prog.etaSec) }}</div>
    </div>
    <p v-if="error" class="erro">{{ error }}</p>
    <template v-if="result && !busy">
      <p v-if="result.cancelled" class="aviso">Cancelado: a lista mostra só as habilidades testadas até ali.</p>
      <p class="muted">
        Nível {{ result.level ?? 'sem dado' }} · gemas de habilidade até o nível {{ result.skillGemLevel ?? '?' }} ·
        suportes até o tier {{ result.supportLevel ?? '?' }}{{ result.supportLevel === result.autoSupportLevel ? ' (pelo seu nível)' : ' (escolhido)' }} ·
        {{ result.supportsTested }} suportes testados (o tier mais alto de cada um) ·
        modo {{ result.mode === 'rapido' ? 'rápido' : `completo (combinações entre os ${result.pool} melhores)` }}, {{ result.slots }} suporte(s) · {{ result.seconds.toFixed(0) }} s
      </p>
      <div class="explica">
        <div class="tit">Como ler esta tela</div>
        <ul>
          <li><b>Dano</b> = dano por segundo calculado pelo PoB com o seu personagem (classe, ascensão, árvore, itens e configuração).</li>
          <li><b>Suporte</b> = gema ligada na mesma habilidade. <b>Use junto</b> = outra habilidade na build ao mesmo tempo, que aumenta o dano desta.</li>
          <li><b>Barra</b>: a parte marrom é a habilidade já com o suporte; a parte verde é o que a outra habilidade soma em cima disso.</li>
          <li><b>Total</b> = o conjunto inteiro: dano final, quantas gemas ocupa e a mana de cada habilidade por uso (com o suporte), somada.</li>
          <li>Mostra o que dá para usar no seu nível e atributos, não as gemas que você tem.</li>
        </ul>
      </div>
      <h3>Pode usar agora</h3>
      <div v-for="(r, i) in usable" :key="r.name" class="card">
        <div class="topo">
          <div><span class="pos">{{ i + 1 }}º</span> <span class="nome">{{ gemPt(r.name) }}</span> <span class="muted">· gema nível {{ r.level ?? '?' }}</span>
            <span v-if="r.currentDps !== undefined" class="tag">você já usa</span></div>
          <div><span class="nome">{{ num(total(r)) }}</span> <span class="muted">de dano por segundo</span></div>
        </div>
        <div class="linha"><b>Monte assim:</b> <span class="chip">💎 {{ gemPt(r.name) }}</span>
          <template v-for="sp in r.supports" :key="sp"> + <span class="chip">🔗 {{ gemPt(sp) }}</span></template>
          <span v-if="!r.supports.length" class="muted">nenhum suporte aumenta o dano desta</span>
          <span v-else class="muted">({{ r.supports.length === 1 ? 'suporte ligado' : 'suportes ligados' }} na mesma gema)</span>
          <span class="custo">💧 {{ num(r.manaCost) }} de mana por uso</span></div>
        <template v-if="best(r)">
          <div class="linha"><b>E use junto:</b> <span class="chip">{{ gemPt(best(r)!.partner) }}</span> <span class="custo">💧 {{ num(best(r)!.partnerManaCost) }} de mana por uso</span> ·
            <span class="ganho">+{{ num(gain(r)) }} de dano ({{ pp(best(r)!.pct) }})</span>
            <span class="muted"> · {{ best(r)!.checks.length ? 'o PoB supõe sempre: ' + best(r)!.checks.join(' · ') + ' (en)' : 'efeito automático: o PoB aplica sempre que ela está na build' }}</span></div>
          <div v-for="b in best(r)!.breaks" :key="b" class="erro">⚠ {{ b }}</div>
        </template>
        <div v-else-if="result.pairsTested" class="muted">Nenhuma outra habilidade do seu nível aumenta o dano desta.</div>
        <div class="sbar">
          <div class="b1" :style="{ width: share(r) + '%' }">{{ gemPt(r.name) }}{{ r.supports.length ? ' + ' + r.supports.map(gemPt).join(' + ') : '' }}: {{ num(r.dps) }}</div>
          <div v-if="best(r)" class="b2" :style="{ width: 100 - share(r) + '%' }"><template v-if="share(r) <= 80">+ {{ gemPt(best(r)!.partner) }}: +{{ num(gain(r)) }} ({{ pp(best(r)!.pct) }})</template></div>
        </div>
        <div v-if="best(r)" class="leg">verde: {{ pp(best(r)!.pct) }} = quanto {{ gemPt(best(r)!.partner) }} soma em cima dos {{ num(r.dps) }} de {{ gemPt(r.name) }} com o suporte</div>
        <div v-for="b in r.breaks" :key="b" class="erro">⚠ {{ b }}</div>
        <div class="total">
          <span class="t">Total do conjunto</span>
          <span><b class="ganho">{{ num(total(r)) }}</b> de dano</span>
          <span>💎 {{ best(r) ? 2 : 1 }} {{ best(r) ? 'habilidades' : 'habilidade' }} + 🔗 {{ r.supports.length }} {{ r.supports.length === 1 ? 'suporte' : 'suportes' }}</span>
          <span>💧 mana por uso: {{ gemPt(r.name) }} {{ num(r.manaCost) }}<template v-if="best(r)"> + {{ gemPt(best(r)!.partner) }} {{ num(best(r)!.partnerManaCost) }} = <b>{{ manaTotal(r) }}</b></template></span>
          <span v-if="best(r)?.spiritFree !== undefined" :class="{ erro: best(r)!.spiritFree! < 0 }">{{ best(r)!.spiritFree! < 0 ? '⚠ espírito: faltam ' + num(-best(r)!.spiritFree!) + ' com as duas' : 'espírito livre com as duas: ' + num(best(r)!.spiritFree) }}</span>
          <span v-if="r.currentDps !== undefined" :class="(r.dps ?? 0) >= r.currentDps ? 'ganho' : 'perda'">hoje {{ num(r.currentDps) }} → {{ num(r.dps) }} ({{ vs(r.dps, r.currentDps) }})</span>
        </div>
        <details class="mana" open>
          <summary class="mtit">💧 Mana em combate <span class="muted">(mana livre {{ num(mana(r).pool) }} · regenera {{ num(mana(r).regen) }}/s · encher do zero: {{ sec(mana(r).full) }})</span></summary>
          <table>
            <tr><th></th><th>Custo por uso</th><th>Usando sem parar</th><th>Recupera 1 uso em</th></tr>
            <tr v-for="l in mana(r).lines" :key="l.label"><td>{{ l.label }}</td><td>{{ num(l.cost) }}</td><td>{{ usos(l.m) }}</td><td>{{ sec(l.m.regenOneUse) }}</td></tr>
          </table>
          <div class="muted mnota">Números do PoB com o seu personagem. Não conta frascos nem mana ganha por acerto ou abate.<template v-if="best(r)"> "As duas, alternando" = uma de cada por vez, cada uma na velocidade dela.</template></div>
        </details>
        <div v-if="(r.pairs ?? []).length > 1" class="outras">
          Outras que também ajudam:
          <span v-for="p in (r.pairs ?? []).slice(1)" :key="p.partner">{{ gemPt(p.partner) }} <span class="ganho">{{ pp(p.pct) }}</span>; </span>
        </div>
      </div>
      <h3>🔒 Melhoria futura</h3>
      <p class="muted">Habilidades que entrariam nesta lista mas que o seu personagem ainda não pode usar (dano por segundo calculado como se pudesse).</p>
      <p v-if="!result.future.length" class="muted">Nenhuma: no seu nível e atributos, as habilidades que mais dão dano já estão liberadas.</p>
      <table v-else class="rank">
        <thead><tr><th>Habilidade</th><th>Falta</th><th>Suportes</th><th class="n">Dano por segundo com suportes</th></tr></thead>
        <tbody>
          <tr v-for="r in result.future" :key="r.name">
            <td>{{ gemPt(r.name) }}</td><td class="aviso">{{ r.missing || 'sem dado' }}</td><td>{{ r.supports.map(gemPt).join(' + ') || 'nenhum ajuda' }}</td><td class="n">{{ num(r.dps) }}</td>
          </tr>
        </tbody>
      </table>
    </template>
  </section>
</template>

<style scoped>
.destaque { border-left: 3px solid #c9a45c; padding-left: 0.6rem; }
.opts { display: flex; gap: 1.2rem; align-items: center; flex-wrap: wrap; margin: 0.4rem 0; }
.row { display: flex; gap: 0.5rem; }
.prog { margin: 0.6rem 0; max-width: 36rem; }
.bar { height: 8px; background: #2c241c; border-radius: 4px; overflow: hidden; }
.bar > div { height: 100%; background: #c9a45c; transition: width 0.3s; }
.rank { border-collapse: collapse; margin: 0.5rem 0; }
.rank td, .rank th { padding: 2px 12px 2px 0; text-align: left; vertical-align: top; }
.pair td { padding-top: 0; font-size: 0.92em; }
.pair b { color: #e8cd8e; }
.rank .n { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
.ganho { color: #5fd3b5; }
.explica { border: 1px solid #5a4a30; border-left: 4px solid #c9a45c; background: #1f1b15; border-radius: 6px; padding: 8px 14px; margin: 10px 0 14px; }
.explica .tit { color: #c9a45c; text-transform: uppercase; letter-spacing: .08em; font-size: .8em; }
.explica b { color: #e8cd8e; }
.explica ul { margin: 4px 0 0; padding-left: 18px; }
.card { border: 1px solid #3a3027; border-radius: 8px; padding: 10px 14px; margin: 10px 0; background: #1c1a1d; }
.topo { display: flex; justify-content: space-between; align-items: baseline; gap: 1rem; }
.pos { color: #c9a45c; font-size: 1.3em; font-weight: 700; }
.nome { font-size: 1.3em; font-weight: 700; }
.tag { border: 1px solid #6b5a3e; color: #e8cd8e; font-size: .75em; padding: 1px 6px; border-radius: 4px; text-transform: uppercase; letter-spacing: .06em; }
.linha { margin-top: 6px; }
.chip { display: inline-block; border: 1px solid #4a3b2a; background: #241f1a; border-radius: 999px; padding: 1px 10px; margin: 0 2px; }
.sbar { display: flex; height: 24px; border-radius: 5px; overflow: hidden; margin: 8px 0 3px; font-size: .85em; font-weight: 600; background: #2c241c; }
.sbar > div { display: flex; align-items: center; padding: 0 8px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.sbar .b1 { background: #6b5a3e; color: #f1e6cf; }
.sbar .b2 { background: #5fd3b5; color: #10201b; }
.leg { font-size: .85em; color: #9a9184; }
.total { display: flex; flex-wrap: wrap; gap: 6px 18px; align-items: center; border-top: 1px dashed #4a3b2a; margin-top: 8px; padding-top: 8px; }
.total .t { color: #9a9184; font-size: .75em; text-transform: uppercase; letter-spacing: .08em; }
.mana { margin-top: 6px; font-size: .92em; }
.mana { border: 1px solid #3a3027; border-radius: 6px; padding: 6px 10px; background: rgba(11, 10, 9, .35); }
.mtit { color: #e8cd8e; font-weight: 600; cursor: pointer; }
.mnota { font-size: .85em; }
.custo { color: #7cc4f0; font-size: .92em; margin-left: 6px; }
.mana table { border-collapse: collapse; margin: 4px 0; }
.mana td, .mana th { padding: 1px 14px 1px 0; text-align: left; }
.mana th { color: #9a9184; font-weight: 600; font-size: .9em; }
.outras { margin-top: 6px; font-size: .9em; color: #9a9184; }
.perda { color: #f2884b; }
.aviso { color: #e8cd8e; }
.como > summary { cursor: pointer; color: var(--frio); font-size: 12.5px; margin: 4px 0; }
</style>
