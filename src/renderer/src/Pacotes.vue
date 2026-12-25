<script setup lang="ts">
// E5a (plano de evolução): detector de pacotes, só leitura. Mostra o que o app "entendeu" da skill X: escalonadores,
// conversores e os pacotes dos dois, cada um medido no PoB sozinho e junto. Não muda a build.
import { computed, ref } from 'vue'
import type { SkillRef } from '@shared/ascRank'
import { numCasas } from '@shared/numFormat'
import { pctTxt } from '@shared/nota'
import { nodePt } from '@shared/nodeNames'
import { gemPt } from '@shared/gemNames'
import { buracos, ehSinergia, gemasDaPeca, listaPacotes, listaPapeis, type Pacote, type PacotePeca, type PacotesResult, type PacoteGrafo, type PacoteGrafoPeca, type PacotesGrafoResult } from '@shared/pacotes'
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
// 0.1.91 (P3, desenho do Leandro 24/12): pacotes do grafo. Até 3 peças (quem produz o estado + quem consome), trava
// padrão dano e sobrevivência ≥ 100% da build de agora, ordem por ganho por ponto/encaixe, um cartão por pacote.
const grafo = ref<PacotesGrafoResult>()
const minDano = ref(100)
const minDefesa = ref(100)
const grafoLista = computed<PacoteGrafo[]>(() => (grafo.value && Array.isArray(grafo.value.pacotes) ? grafo.value.pacotes : []))
const nomeG = (p: PacoteGrafoPeca) => p.tipo === 'no' ? `${nodePt(p.id as number, p.nome) ?? p.nome} (árvore, ${p.custo} ponto(s) com o caminho)` : p.tipo === 'unico' ? `${p.nome} (único, na parte ${p.slot}${p.sai ? ', no lugar de ' + p.sai : ''})` : p.tipo === 'suporte' ? `${gemPt(p.nome) ?? p.nome} (${p.noGrupoNovo ? 'suporte na skill nova' : 'suporte na skill X'})` : `${gemPt(p.nome) ?? p.nome} (skill nova, num grupo)`
async function runGrafo(): Promise<void> {
  busy.value = true
  error.value = ''
  const r = await window.app.pacotesGrafo(props.skills.slice(0, 1).map((s) => ({ group: s.group, active: s.active })), minDano.value, minDefesa.value)
  busy.value = false
  if (!r.ok) { error.value = r.error; return }
  grafo.value = r.value
}
async function aplicarGrafo(c: PacoteGrafo): Promise<void> {
  busy.value = true
  error.value = ''
  feito.value = ''
  const travas: Travas = { nos: [], slots: [], suportes: [], gemas: [] }
  let ultimo: ImportResult | undefined
  try {
    for (const x of c.pecas) {
      if (x.tipo === 'suporte' && x.noGrupoNovo) continue // já foi no grupo novo da peça "gema"
      let r
      if (x.tipo === 'unico') r = await window.app.montarEquiparRaw(x.raw ?? '', x.slot ?? '')
      else if (x.tipo === 'no') r = await window.app.montarPegar(x.id as number)
      else if (x.tipo === 'gema') r = await window.app.montarGrupo(null, gemasDaPeca(x))
      else r = await window.app.aplicarAutoItens({ group: props.skills[0]!.group, supports: x.suportesDepois ?? [{ id: x.id as string, level: x.nivel }] })
      if (!r.ok) { error.value = `${x.nome}: ${r.error}`; break }
      ultimo = r.value
      if (x.tipo === 'no') travas.nos.push({ id: x.id as number, nome: nodePt(x.id as number, x.nome) ?? x.nome })
      else if (x.tipo === 'unico') travas.slots.push({ slot: x.slot ?? '', nome: x.nome })
      else travas.gemas!.push({ id: x.id as string, nome: gemPt(x.nome) ?? x.nome })
    }
  } finally { busy.value = false }
  if (ultimo) emit('build', ultimo)
  if (travas.nos.length || travas.gemas!.length || travas.slots.length) {
    emit('travas', travas)
    feito.value = `Aplicado e travado: ${[...travas.nos, ...travas.gemas!].map((t) => t.nome).concat(travas.slots.map((t) => t.nome)).join(' + ')}. Rode as funções automáticas para tapar os buracos.`
    grafo.value = undefined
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
    <h3>Pacotes do grafo (quem produz um estado + quem consome)</h3>
    <p class="muted mini">Até 3 peças: uma que produz o estado (skill, suporte ou nó) e uma ou duas que usam esse estado. Cada pacote é medido no PoB sem a chave Potencial, com o estado ligado porque o pacote traz a fonte. Ao lado, o número com tudo ligado. Ordem: ganho por ponto ou encaixe. Entra no máximo um único por pacote, no lugar do item da parte; raros ficam para o item automático.</p>
    <label class="mini">Dano mínimo <input v-model.number="minDano" type="number" min="0" max="1000" style="width: 4em" />%</label>
    <label class="mini"> Sobrevivência mínima <input v-model.number="minDefesa" type="number" min="0" max="1000" style="width: 4em" />%</label>
    <button :disabled="busy || !skills.length" @click="runGrafo">{{ busy ? 'Calculando…' : 'Procurar pacotes do grafo' }}</button>
    <template v-if="grafo">
      <p v-if="!grafoLista.length" class="muted">Nenhum pacote passou da trava ({{ grafo.minDano }}% de dano, {{ grafo.minDefesa }}% de sobrevivência). Estados olhados: {{ grafo.estadosOlhados }}.</p>
      <p v-if="grafo.cortados.defesa || grafo.cortados.dano" class="aviso mini">Cortados pela trava: {{ grafo.cortados.defesa }} por sobrevivência, {{ grafo.cortados.dano }} por dano. Baixe a trava para ver os que trocam defesa por dano.</p>
      <p v-if="grafo.cortados.recurso" class="muted mini">{{ grafo.cortados.recurso }} ficaram fora porque as peças deixariam o spirit negativo ou a mana menor que o custo.</p>
      <p v-if="grafo.limiteMedidas" class="muted mini">Parou no limite de {{ grafo.medidas }} medidas: pode haver outros pacotes.</p>
      <div v-for="(c, i) in grafoLista" :key="'g' + i" class="cartao">
        <div><b>{{ c.rotulo }}</b> <span class="muted mini">depende de: {{ c.rotulo }} (o pacote traz a fonte)</span></div>
        <div v-for="(x, j) in c.pecas" :key="j" class="mini">{{ j === 0 ? 'produz' : 'usa' }}: {{ nomeG(x) }}</div>
        <div class="mini">Dano real: <span :class="cls(c.real.dps)">{{ pp(c.real.dps) }}</span> · sobrevivência: <span :class="cls(c.real.defesa)">{{ pp(c.real.defesa) }}</span> · com tudo ligado: <span :class="cls(c.tudoLigado?.dps)">{{ pp(c.tudoLigado?.dps) }}</span> · custo: {{ c.pontos }} ponto(s), {{ c.encaixes }} encaixe(s)<span v-if="c.pontos > (grafo.pontosLivres ?? c.pontos)" class="aviso"> (você tem {{ grafo.pontosLivres }} ponto(s) livre(s): precisa tirar outros nós)</span></div>
        <div v-if="c.real.faltaAtributo" class="aviso mini">Com essas peças faltam {{ c.real.faltaAtributo }} ponto(s) de atributo para usar tudo: complete na árvore ou nos itens.</div>
        <div v-if="Array.isArray(c.alternativas) && c.alternativas.length" class="muted mini">outras peças que produzem o mesmo: {{ c.alternativas.map((a) => gemPt(a.nome) ?? a.nome).join(', ') }}</div>
        <button v-if="props.aplicar" :disabled="busy" @click="aplicarGrafo(c)">Aplicar e travar</button>
      </div>
    </template>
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
          <td :class="ehSinergia(p) ? 'ganho' : 'muted'">{{ p.sinergia === undefined ? 'sem dado' : `× ${numCasas(p.sinergia, 2)}` }}{{ ehSinergia(p) ? ' (rende mais junto)' : '' }}</td>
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
