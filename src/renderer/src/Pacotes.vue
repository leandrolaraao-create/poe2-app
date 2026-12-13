<script setup lang="ts">
// E5a (plano de evolução): detector de pacotes, só leitura. Mostra o que o app "entendeu" da skill X: escalonadores,
// conversores e os pacotes dos dois, cada um medido no PoB sozinho e junto. Não muda a build.
import { computed, ref } from 'vue'
import type { SkillRef } from '@shared/ascRank'
import { pctTxt } from '@shared/nota'
import { nodePt } from '@shared/nodeNames'
import { gemPt } from '@shared/gemNames'
import { buracos, ehSinergia, listaPacotes, listaPapeis, type Pacote, type PacotePeca, type PacotesResult } from '@shared/pacotes'
import type { ImportResult } from '@shared/ipc'
import type { Travas } from './PecasChave.vue'

const props = defineProps<{ skills: SkillRef[]; /** E5b (aba Montar): aplicar o pacote na build e travar as peças */ aplicar?: boolean }>()
const emit = defineEmits<{ (e: 'build', r: ImportResult): void; (e: 'travas', t: Travas): void }>()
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
// E5b: o pacote entra inteiro, como bloco (desenho E4, passo 6): os nós com o caminho e a gema num grupo novo, e as
// peças ficam travadas para a árvore automática, o solver e as skills de apoio não tirarem. Depois a pessoa roda as
// funções automáticas para tapar os buracos (spirit, atributo, defesa) com o resto dos pontos e do spirit.
const feito = ref('')
async function aplicarPacote(p: Pacote): Promise<void> {
  busy.value = true
  error.value = ''
  feito.value = ''
  const travas: Travas = { nos: [], slots: [], suportes: [], gemas: [] }
  let ultimo: ImportResult | undefined
  try {
    for (const x of [p.escalonador, p.conversor]) {
      const r = x.tipo === 'no' ? await window.app.montarPegar(x.id as number) : await window.app.montarGrupo(null, [{ id: x.id as string, level: x.nivel ?? 1, quality: 0 }])
      if (!r.ok) { error.value = `${nome(x)}: ${r.error}`; break }
      ultimo = r.value
      if (x.tipo === 'no') travas.nos.push({ id: x.id as number, nome: nodePt(x.id as number, x.nome) ?? x.nome })
      else travas.gemas!.push({ id: x.id as string, nome: gemPt(x.nome) ?? x.nome })
    }
  } finally { busy.value = false }
  if (ultimo) emit('build', ultimo)
  if (travas.nos.length || travas.gemas!.length) {
    emit('travas', travas)
    feito.value = `Aplicado e travado: ${[...travas.nos, ...travas.gemas!].map((t) => t.nome).join(' + ')}. Agora rode as funções automáticas para tapar os buracos (spirit, atributo, defesa). Se a árvore passou do limite de pontos, use o solver "do zero": ele refaz a árvore mantendo as peças travadas.`
    result.value = undefined
  }
}
</script>

<template>
  <section>
    <h2>Pacotes da skill (pensar como criador)</h2>
    <p class="muted">
      Peças que rendem mais juntas. O app lê o papel de cada peça nas etiquetas do próprio PoB: <b>escalonador</b> (rende
      mais quanto mais de um recurso a build tem) e <b>conversor</b> (transforma um recurso em outro). Cada peça e cada
      pacote é medido no PoB, sozinho e junto. Detectar não muda a build<template v-if="props.aplicar">; "Aplicar e travar" põe o pacote inteiro e trava as peças</template>.
    </p>
    <button :disabled="busy || !skills.length" @click="run">{{ busy ? 'Calculando…' : 'Detectar pacotes' }}</button>
    <span v-if="skills.length" class="muted mini"> skill X: {{ gemPt(skills[0]!.name) ?? skills[0]!.name }}</span>
    <p v-if="error" class="erro">{{ error }}</p>
    <p v-if="feito" class="ganho">{{ feito }}</p>
    <template v-if="result">
      <h3>Pacotes</h3>
      <p v-if="!pacotes.length" class="muted">Nenhum pacote: nenhum conversor ao alcance transforma outro recurso no recurso que os escalonadores desta skill usam. Não é erro: é comum em nível baixo ou quando a skill não escala com recurso. As peças sozinhas aparecem abaixo e as funções automáticas já testam cada uma.</p>
      <table v-else class="res">
        <tr><th>Recurso</th><th>Escalonador</th><th>Conversor</th><th>Dano junto</th><th>Defesa junto</th><th>Junto x sozinhos</th><th>Buracos</th><th v-if="props.aplicar"></th></tr>
        <tr v-for="(p, i) in pacotes" :key="i">
          <td>{{ recursoPt(p.recurso) }}</td>
          <td>{{ nome(p.escalonador) }}</td>
          <td>{{ nome(p.conversor) }}</td>
          <td :class="cls(p.junto.dps)">{{ pp(p.junto.dps) }}</td>
          <td :class="cls(p.junto.defesa)">{{ pp(p.junto.defesa) }}</td>
          <td :class="ehSinergia(p) ? 'ganho' : 'muted'">{{ p.sinergia === undefined ? 'sem dado' : `× ${p.sinergia.toFixed(2)}` }}{{ ehSinergia(p) ? ' (rende mais junto)' : '' }}</td>
          <td class="mini">{{ buracos(p).join('; ') || '—' }}</td>
          <td v-if="props.aplicar"><button :disabled="busy" title="Pega os nós (com o caminho), põe a gema num grupo novo e trava as peças" @click="aplicarPacote(p)">Aplicar e travar</button></td>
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
