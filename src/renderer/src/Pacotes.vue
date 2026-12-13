<script setup lang="ts">
// E5a (plano de evolução): detector de pacotes, só leitura. Mostra o que o app "entendeu" da skill X: escalonadores,
// conversores e os pacotes dos dois, cada um medido no PoB sozinho e junto. Não muda a build.
import { computed, ref } from 'vue'
import type { SkillRef } from '@shared/ascRank'
import { pctTxt } from '@shared/nota'
import { nodePt } from '@shared/nodeNames'
import { gemPt } from '@shared/gemNames'
import { buracos, ehSinergia, listaPacotes, listaPapeis, type PacotePeca, type PacotesResult } from '@shared/pacotes'

const props = defineProps<{ skills: SkillRef[] }>()
const busy = ref(false)
const error = ref('')
const result = ref<PacotesResult>()
const RECURSO_PT: Record<string, string> = { Mana: 'mana máxima', Life: 'vida máxima', EnergyShield: 'escudo de energia', Spirit: 'spirit', Str: 'Força', Dex: 'Destreza', Int: 'Inteligência', Armour: 'armadura', Evasion: 'evasão', PowerCharges: 'cargas de poder', FrenzyCharges: 'cargas de frenesi', EnduranceCharges: 'cargas de vigor' }
const recursoPt = (r?: string) => (r ? RECURSO_PT[r] ?? r : '')
const nome = (p: PacotePeca) => (p.tipo === 'no' ? `${nodePt(p.id as number, p.nome) ?? p.nome} (árvore, ${p.custo} ponto(s))` : `${gemPt(p.nome) ?? p.nome} (gema)`)
const pp = (v?: number) => (v === undefined ? 'sem dado' : pctTxt(v))
const cls = (v?: number) => (v === undefined ? 'muted' : v > 0.05 ? 'ganho' : v < -0.05 ? 'perda' : 'muted')
const pacotes = computed(() => (result.value ? listaPacotes(result.value).slice(0, 8) : []))
const esc = computed(() => (result.value ? listaPapeis(result.value.escalonadores).slice(0, 10) : []))
const conv = computed(() => (result.value ? listaPapeis(result.value.conversores) : []))

async function run(): Promise<void> {
  busy.value = true
  error.value = ''
  const r = await window.app.pacotes(props.skills.slice(0, 1).map((s) => ({ group: s.group, active: s.active })))
  busy.value = false
  if (!r.ok) { error.value = r.error; return }
  result.value = r.value
}
</script>

<template>
  <section>
    <h2>Pacotes da skill (pensar como criador)</h2>
    <p class="muted">
      Peças que rendem mais juntas. O app lê o papel de cada peça nas etiquetas do próprio PoB: <b>escalonador</b> (rende
      mais quanto mais de um recurso a build tem) e <b>conversor</b> (transforma um recurso em outro). Cada peça e cada
      pacote é medido no PoB, sozinho e junto. Só leitura: nada muda na build.
    </p>
    <button :disabled="busy || !skills.length" @click="run">{{ busy ? 'Calculando…' : 'Detectar pacotes' }}</button>
    <span v-if="skills.length" class="muted mini"> skill X: {{ gemPt(skills[0]!.name) ?? skills[0]!.name }}</span>
    <p v-if="error" class="erro">{{ error }}</p>
    <template v-if="result">
      <h3>Pacotes</h3>
      <p v-if="!pacotes.length" class="muted">Nenhum pacote: nenhum conversor chega no recurso de um escalonador desta skill.</p>
      <table v-else class="res">
        <tr><th>Recurso</th><th>Escalonador</th><th>Conversor</th><th>Dano junto</th><th>Defesa junto</th><th>Junto x sozinhos</th><th>Buracos</th></tr>
        <tr v-for="(p, i) in pacotes" :key="i">
          <td>{{ recursoPt(p.recurso) }}</td>
          <td>{{ nome(p.escalonador) }}</td>
          <td>{{ nome(p.conversor) }}</td>
          <td :class="cls(p.junto.dps)">{{ pp(p.junto.dps) }}</td>
          <td :class="cls(p.junto.defesa)">{{ pp(p.junto.defesa) }}</td>
          <td :class="ehSinergia(p) ? 'ganho' : 'muted'">{{ p.sinergia === undefined ? 'sem dado' : `× ${p.sinergia.toFixed(2)}` }}{{ ehSinergia(p) ? ' (rende mais junto)' : '' }}</td>
          <td class="mini">{{ buracos(p).join('; ') || '—' }}</td>
        </tr>
      </table>
      <h3>Escalonadores ({{ esc.length }})</h3>
      <table class="res">
        <tr><th>Peça</th><th>Cresce com</th><th>Dano sozinho</th><th>Spirit livre</th></tr>
        <tr v-for="(e, i) in esc" :key="i"><td>{{ nome(e.peca) }}</td><td>{{ recursoPt(e.recurso) }}</td><td :class="cls(e.sozinho.dps)">{{ pp(e.sozinho.dps) }}</td><td>{{ e.sozinho.spiritLivre ?? 'sem dado' }}</td></tr>
      </table>
      <h3>Conversores ({{ conv.length }})</h3>
      <table class="res">
        <tr><th>Peça</th><th>De</th><th>Para</th><th>Dano sozinho</th><th>Defesa sozinho</th></tr>
        <tr v-for="(c, i) in conv" :key="i"><td>{{ nome(c.peca) }}</td><td>{{ recursoPt(c.de) }}</td><td>{{ recursoPt(c.para) }}</td><td :class="cls(c.sozinho.dps)">{{ pp(c.sozinho.dps) }}</td><td :class="cls(c.sozinho.defesa)">{{ pp(c.sozinho.defesa) }}</td></tr>
      </table>
    </template>
  </section>
</template>
