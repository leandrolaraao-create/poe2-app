<script setup lang="ts">
// Roteiro rumo ao alvo (pedido do Leandro, 11-12/12/2026): a referência em ordem, etapa por etapa. A ordem dos nós é a
// que dá para pegar (ligados ao que já está pego), e entre os que dá, o de maior nota medida no PoB com a habilidade X.
import { computed, ref } from 'vue'
import type { SkillRef } from '@shared/ascRank'
import { avisosRoteiro, type RoteiroRef } from '@shared/roteiro'
import { gameNum } from '@shared/numFormat'
import { gemPt } from '@shared/gemNames'
import { nodePt } from '@shared/nodeNames'
import { pctTxt } from '@shared/nota'
import { SLOT_PT } from '@shared/sealFormat'

const props = defineProps<{ skills: SkillRef[] }>()
const busy = ref(false)
const erro = ref('')
const r = ref<RoteiroRef & { skill?: string }>()
const arr = <T,>(v: T[] | Record<string, never> | undefined): T[] => (Array.isArray(v) ? v : [])
async function montar(): Promise<void> {
  busy.value = true
  erro.value = ''
  try {
    const x = await window.app.refRoteiro(props.skills[0]?.name)
    if (x.ok) r.value = x.value
    else erro.value = x.error
  } catch (e) { erro.value = (e as Error).message } finally { busy.value = false }
}
const etapas = computed(() => arr(r.value?.etapas))
const avisos = computed(() => (r.value ? avisosRoteiro(r.value) : []))
const ativas = computed(() => arr(r.value?.gemas).filter((g) => !g.support).sort((a, b) => (a.libera ?? 999) - (b.libera ?? 999)))
const suportesDe = (grupo: number) => arr(r.value?.gemas).filter((g) => g.support && g.grupo === grupo)
const itens = computed(() => [...arr(r.value?.itens)].sort((a, b) => (a.nivel ?? 999) - (b.nivel ?? 999)))
const slotPt = (s: string) => SLOT_PT[s] ?? (s.startsWith('Jewel ') ? 'Encaixe de joia' : s)
const no = (id: number, en: string) => nodePt(id, en) ?? `${en} (en)`
</script>

<template>
  <div class="roteiro">
    <h4>Roteiro rumo ao alvo</h4>
    <p class="muted mini">
      As etapas que o autor salvou, em ordem. Em cada uma: os nós que entram, na ordem em que dá para pegar (ligados ao que
      já está pego; entre os que dá, primeiro o de maior nota, medida no PoB com a habilidade {{ gemPt(r?.skill ?? props.skills[0]?.name) ?? r?.skill ?? 'X' }}
      e o equipamento salvo), e os que saem num respec. Depois, as gemas e os itens com o nível que o jogo pede.
    </p>
    <div class="opts"><button :disabled="busy" @click="montar">{{ busy ? 'Montando…' : r ? 'Montar de novo' : 'Montar o roteiro' }}</button>
      <span v-if="r" class="muted mini">{{ r.calculos }} cálculos</span></div>
    <p v-if="erro" class="erro">{{ erro }}</p>
    <template v-if="r">
      <p v-for="a in avisos" :key="a" class="aviso mini">⚠ {{ a }}</p>
      <details v-for="(e, i) in etapas" :key="e.id" class="etapa" :open="i === 0">
        <summary>
          <b>{{ i + 1 }}. {{ e.title === 'Default' ? 'Padrão' : e.title }}</b>
          <span class="muted"> · {{ e.points }} pontos{{ e.ascPoints ? ` + ${e.ascPoints} de ascensão` : '' }} · +{{ arr(e.add).length }} nó(s)<template v-if="arr(e.remove).length">, −{{ arr(e.remove).length }} (respec)</template>
            · dano {{ e.stats.dps !== undefined ? gameNum(e.stats.dps) : 'sem dado' }} · vida {{ gameNum(e.stats.life) }}<template v-if="e.stats.es"> · escudo {{ gameNum(e.stats.es) }}</template></span>
        </summary>
        <p v-if="arr(e.remove).length" class="mini sai">Sai no respec: {{ arr(e.remove).map((x) => no(x.id, x.name)).join(', ') }}</p>
        <ol class="mini nos">
          <li v-for="a in arr(e.add)" :key="a.id">{{ no(a.id, a.name) }}<span v-if="a.asc" class="tag">ascensão</span>
            <span class="muted"> · nota {{ a.nota !== undefined && a.nota !== null ? pctTxt(a.nota) : 'sem dado' }}</span></li>
        </ol>
      </details>
      <h4>Gemas (o nível que o jogo pede)</h4>
      <p class="muted mini">Skill: nível de personagem que a gema pede no tier dela (dados do jogo no PoB). Suporte: o tier da gema. Quando o autor pôs cada uma: sem dado.</p>
      <div v-for="g in ativas" :key="g.grupo + g.name" class="mini gema">
        <b>{{ gemPt(g.name) ?? g.name }}</b>
        <span class="muted"> · {{ g.libera ? `a partir do nível ${g.libera}` : g.daItem ? 'vem de item' : (g.tier ?? 0) >= 1 ? 'sem requisito de nível' : 'não é gema comum (tier 0): nível sem dado' }} · o autor usa no nível de gema {{ g.level ?? 'sem dado' }}</span>
        <span v-if="suportesDe(g.grupo).length" class="muted"> · suportes: {{ suportesDe(g.grupo).map((s) => `${gemPt(s.name) ?? s.name}${s.tier ? ` (tier ${s.tier})` : ''}`).join(', ') }}</span>
      </div>
      <h4>Itens (o nível que o item pede)</h4>
      <div v-for="it in itens" :key="it.slot" class="mini gema">
        <b>{{ it.nivel ? `Nv ${it.nivel}` : 'nível: sem dado' }}</b> · {{ slotPt(it.slot) }}: {{ it.name }}
      </div>
    </template>
  </div>
</template>

<style scoped>
h4 { margin: 10px 0 4px; color: #e8cd8e; }
.opts { display: flex; gap: 0.8rem; align-items: center; flex-wrap: wrap; margin: 0.4rem 0; }
.mini { font-size: .85em; }
.etapa { margin: 4px 0; padding: 2px 0 2px 8px; border-left: 2px solid #3a3027; }
.nos { margin: 4px 0 4px 1.2em; padding: 0; columns: 2; }
.tag { border: 1px solid #6b5a3e; color: #e8cd8e; font-size: .75em; padding: 0 5px; border-radius: 4px; margin-left: 4px; }
.sai { color: #f2884b; }
.aviso { color: #f2c94b; margin: 2px 0; }
.gema { margin: 2px 0; }
</style>
