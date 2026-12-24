<script setup lang="ts">
// Fase 6: preços. 6a = câmbio oficial da GGG (moedas e itens de câmbio); 6b = busca do item no trade oficial
// (o botão fica em cada item avaliado). Configuração da liga, do câmbio e do mínimo da busca aqui mesmo.
import { computed, onMounted, ref } from 'vue'
import type { AppSettings, CambioTela } from '@shared/ipc'
import { numCurto, textoHora, type PrecoCambio, type RefMoeda } from '@shared/cambio'
import { hotKeyLabel } from '@shared/hotkeys'
import { gameTermsLang } from '@shared/gameTerms'
import CompraAlvo from './CompraAlvo.vue'

const props = defineProps<{ settings?: AppSettings }>()
const emit = defineEmits<{ salvar: [] }>()
const tela = ref<CambioTela>()
const busca = ref('')
const carregando = ref(false)
const ordem = ref<'nome' | 'divine' | 'exalted' | 'volume'>('divine')

async function carregar(forcar = false): Promise<void> {
  carregando.value = true
  try { tela.value = await window.app.cambio(forcar) } finally { carregando.value = false }
}
onMounted(() => void carregar())

const nome = (p: PrecoCambio): string => (gameTermsLang() === 'pt' ? p.nomePt ?? p.nomeEn : p.nomeEn)
const valorEm = (p: PrecoCambio, r: RefMoeda): number | undefined => p.taxas[r]?.media
const volume = (p: PrecoCambio): number => Math.max(...Object.values(p.taxas).map((t) => t?.volumeItem ?? 0))
const linhas = computed(() => {
  const k = busca.value.trim().toLowerCase()
  const l = (tela.value?.tabela?.itens ?? []).filter((p) => !k || p.nomeEn.toLowerCase().includes(k) || p.nomePt?.toLowerCase().includes(k))
  const ord = ordem.value
  return [...l].sort((a, b) => ord === 'nome' ? nome(a).localeCompare(nome(b))
    : ord === 'volume' ? volume(b) - volume(a)
    : (valorEm(b, ord) ?? -1) - (valorEm(a, ord) ?? -1))
})
async function salvarLiga(): Promise<void> { emit('salvar'); setTimeout(() => void carregar(), 300) }
</script>

<template>
  <section>
    <h2>Preços</h2>
    <p class="muted">Moedas e itens de câmbio: preço pelo <strong>câmbio oficial da GGG</strong> (Currency Exchange, a API pública documentada),
      com uma hora de atraso, porque a GGG só publica horas fechadas. Com o Ctrl+C numa moeda no jogo, o selo mostra o preço.
      Equipamento: em cada item avaliado aparece o botão <strong>Abrir no trade oficial</strong>, que abre a busca no seu navegador. O app só consulta o trade se você ligar a opção dos preços no selo, abaixo.</p>

    <div v-if="props.settings" class="cfg">
      <label><input v-model="props.settings.cambioLigado" type="checkbox" @change="emit('salvar')" /> Buscar o câmbio oficial (um pedido por hora, no máximo)</label>
      <label>Liga:
        <select v-model="props.settings.liga" @change="salvarLiga">
          <option value="">a de mais negócios ({{ tela?.ligas.find((l) => !/^HC\b|\(PL\d+\)/.test(l.liga))?.liga ?? 'sem dado' }})</option>
          <option v-for="l in tela?.ligas ?? []" :key="l.liga" :value="l.liga">{{ l.liga }} ({{ l.mercados }} pares)</option>
        </select></label>
      <label>Busca no trade: valor mínimo de cada mod =
        <input v-model.number="props.settings.tradeMinPct" type="number" min="0" max="100" style="width: 4em" @change="emit('salvar')" />% do valor do item
        <span class="muted">(80% = margem de −20%; 0 = sem mínimo)</span></label>
      <label><input v-model="props.settings.tradeAoCopiar" type="checkbox" @change="emit('salvar')" /> Abrir a busca no trade sozinho a cada Ctrl+C num equipamento
        <span class="muted">(o navegador vem para a frente do jogo; desligado, use o botão do item na aba Avaliar itens)</span></label>
      <label><input v-model="props.settings.tradeNoOverlay" type="checkbox" @change="emit('salvar')" /> Mostrar os preços do trade no selo a cada Ctrl+C num equipamento (uma consulta por tecla, como o Exiled Exchange)</label>
      <label>Bolsa: vale a pena vender a partir de
        <input v-model.number="props.settings.vendaMinValor" type="number" min="0.01" step="any" style="width: 5em" @change="emit('salvar')" />
        <select v-model="props.settings.vendaMinMoeda" @change="emit('salvar')"><option value="exalted">Orbe Exaltado</option><option value="divine">Orbe Divino</option><option value="chaos">Orbe do Caos</option></select>
        <span class="muted">(abaixo disso, o que não serve para você vira "Jogar fora"; precisa da opção de cima ligada)</span></label>
      <p class="aviso small">Risco: para isso o app consulta endereços do trade que não estão na API documentada da GGG (regra 7i dos termos).
        Você aceitou esse risco em 17/12. O app faz uma consulta por tecla, nunca em segundo plano, e para quando o site pede para esperar.</p>
    </div>

    <CompraAlvo />

    <h3>Preços em cima do baú</h3>
    <p class="muted">Abra uma aba especial do baú no jogo (Moeda, Essência, Aprimoramento, Ritual, Delírio, Fenda, Abismo, Expedição ou Fragmento)
      e aperte <strong>{{ props.settings ? hotKeyLabel(props.settings.bauKey) : 'a tecla do baú' }}</strong>: o preço de 1 unidade aparece em cima de cada casa.
      O app não lê a tela, então você escolhe na barra qual aba está aberta. Na primeira vez ele pede para apontar o mouse para duas casas, para saber onde o baú fica na sua tela.
      Se mudar a resolução, ele pede de novo. Quantidade e total da aba não aparecem.</p>

    <h3>Câmbio oficial</h3>
    <p v-if="tela?.erro" class="erro">{{ tela.erro }}</p>
    <p v-if="tela?.tabela" class="muted">
      {{ tela.tabela.liga }} · hora {{ textoHora(tela.tabela.horaIni) }} (hora do seu PC) · {{ tela.tabela.itens.length }} itens com negócio
      <button :disabled="carregando" @click="carregar(true)">{{ carregando ? 'buscando…' : 'Atualizar' }}</button>
    </p>
    <p v-else-if="carregando" class="muted">buscando o câmbio oficial…</p>

    <template v-if="tela?.tabela">
      <input v-model="busca" type="search" placeholder="procurar pelo nome (inglês ou português)" style="width: 22em" />
      <label> ordenar por
        <select v-model="ordem">
          <option value="divine">valor em Orbe Divino</option><option value="exalted">valor em Orbe Exaltado</option>
          <option value="volume">quantidade negociada</option><option value="nome">nome</option>
        </select></label>
      <table class="precos">
        <thead><tr><th>Item</th><th>em div</th><th>em ex</th><th>em chaos</th><th>negociados</th></tr></thead>
        <tbody>
          <tr v-for="p in linhas.slice(0, 300)" :key="p.id">
            <td>{{ nome(p) }}</td>
            <td v-for="r in (['divine', 'exalted', 'chaos'] as RefMoeda[])" :key="r" :title="p.taxas[r] ? `faixa ${numCurto(p.taxas[r]!.faixa[0])} a ${numCurto(p.taxas[r]!.faixa[1])}` : 'sem par direto com negócio na hora'">
              {{ p.taxas[r] ? numCurto(p.taxas[r]!.media) : '—' }}</td>
            <td>{{ volume(p).toLocaleString('pt-BR') }}</td>
          </tr>
        </tbody>
      </table>
      <p v-if="linhas.length > 300" class="muted">mostrando 300 de {{ linhas.length }}; procure pelo nome para achar os outros</p>
      <p class="muted small">Valor = média da hora (quantidade negociada de um lado ÷ do outro), só pelo par direto com a moeda da coluna;
        sem par direto = "—" (o app não converte por outra moeda). Passe o mouse para ver a faixa de ofertas da hora.</p>
    </template>
  </section>
</template>

<style scoped>
.cfg { display: flex; flex-direction: column; gap: 4px; margin: 8px 0; }
.precos { border-collapse: collapse; margin-top: 6px; font-size: 13px; }
.precos th, .precos td { padding: 2px 10px; text-align: right; }
.precos th:first-child, .precos td:first-child { text-align: left; }
.precos tbody tr:nth-child(odd) { background: rgba(255, 255, 255, 0.03); }
.small { font-size: 0.8rem; }
.aviso { color: #e0b84c; margin: 0; }
</style>
