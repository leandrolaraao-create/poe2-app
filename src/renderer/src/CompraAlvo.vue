<script setup lang="ts">
// Fase 11 (Leandro 20/12/2026): comprar pela build de referência. Os pesos dos mods saem da referência (o alvo), a
// busca vai ao trade oficial com a soma ponderada, e cada anúncio é calculado no PoB no alvo e na sua build.
import { computed, onMounted, ref } from 'vue'
import { notaConta, pctTxt, type Nota } from '@shared/nota'
import { SLOT_PT } from '@shared/sealFormat'
import { idade } from '@shared/tradeLink'
import { numCurto } from '@shared/cambio'
import { ordenarCompra, type CompraProgresso, type CompraResultado, type OrdemCompra } from '@shared/compraAlvo'

const SLOTS = ['Helmet', 'Body Armour', 'Gloves', 'Boots', 'Amulet', 'Ring 1', 'Ring 2', 'Belt', 'Weapon 1', 'Weapon 2']
const slot = ref('Helmet')
const nivelDoPersonagem = ref(true)
// Leandro 20/12: opção do usuário, desligada por padrão
const atributosDoPersonagem = ref(false)
const unicos = ref(false)
const login = ref<{ logado: boolean; expirou: boolean }>()
const entrando = ref(false)
async function entrar(): Promise<void> { entrando.value = true; try { login.value = await window.app.tradeEntrar() } finally { entrando.value = false } }
async function sair(): Promise<void> { login.value = await window.app.tradeSair() }
const max = ref(100)
const ordem = ref<OrdemCompra>('alvo')
const res = ref<CompraResultado>()
const erro = ref('')
const rodando = ref(false)
const prog = ref<CompraProgresso>()
const refAtual = ref<{ nome: string; guia: boolean }>()
const verPesos = ref(false)

onMounted(async () => {
  window.app.onCompraProgresso((p) => { prog.value = p })
  refAtual.value = await window.app.compraReferencia()
  login.value = await window.app.tradeLoginEstado()
})

async function buscar(): Promise<void> {
  rodando.value = true; erro.value = ''; prog.value = undefined
  refAtual.value = await window.app.compraReferencia()
  try {
    const r = await window.app.compraBuscar({ slot: slot.value, nivelDoPersonagem: nivelDoPersonagem.value, atributosDoPersonagem: atributosDoPersonagem.value, unicos: unicos.value, max: max.value })
    if (r.ok) res.value = r.value
    else erro.value = r.error
  } finally { rodando.value = false }
}

const linhas = computed(() => (res.value ? ordenarCompra(res.value.linhas, ordem.value) : []))
const n = (x?: Nota): string => (x && typeof x.valor === 'number' ? pctTxt(x.valor) : 'sem dado')
const preco = (v?: number, m?: string): string => (v !== undefined && m ? `${v.toLocaleString('pt-BR')} ${m}` : 'sem preço')
const abrir = (u?: string): void => { if (u) void window.app.abrirTrade(u) }
</script>

<template>
  <section class="compra">
    <h3>Comprar pela build de referência</h3>
    <p class="muted">Os pesos de cada mod saem da <strong>build de referência</strong> (o guia em paralelo ou a referência carregada na aba Referência):
      o PoB testa cada mod sozinho num item vazio da base, no lugar da peça. O trade oficial devolve os itens com a maior soma ponderada
      (mínimo = metade da soma da sua peça de hoje, ajustado sozinho para chegar perto de 100 anúncios; sem login o site só aceita "pelo menos 3 destes 12 mods"). Depois o PoB calcula cada anúncio trocando a peça: <strong>no alvo</strong> (referência) e
      <strong>agora</strong> (a sua build), com a mesma nota do Ctrl+C. A lista é ordenada pelo alvo.</p>
    <p class="muted">Pesos agora de: <strong>{{ refAtual ? `${refAtual.nome}${refAtual.guia ? ' (guia em paralelo, etapa do seu nível)' : ''}` : 'sua build (sem referência carregada)' }}</strong></p>
    <div class="cfg">
      <label>Peça: <select v-model="slot"><option v-for="s in SLOTS" :key="s" :value="s">{{ SLOT_PT[s] ?? s }}</option></select></label>
      <label><input v-model="nivelDoPersonagem" type="checkbox" /> Só itens que o seu nível já usa</label>
      <label><input v-model="atributosDoPersonagem" type="checkbox" /> Só itens com Força, Destreza e Inteligência exigidas que você já tem</label>
      <label><input v-model="unicos" type="checkbox" /> Só únicos</label>
      <label>Até <input v-model.number="max" type="number" min="10" max="100" step="10" style="width: 4em" /> anúncios</label>
      <button :disabled="rodando" @click="buscar">{{ rodando ? 'buscando…' : 'Buscar no trade' }}</button>
    </div>
    <p class="login">
      <template v-if="login?.logado">Com login no site do trade: a busca usa a soma ponderada completa (até 32 mods). <button @click="sair">Sair do trade</button></template>
      <template v-else>Sem login no site do trade: o site só aceita "pelo menos 3 destes 12 mods".
        <button :disabled="entrando" @click="entrar">{{ entrando ? 'janela aberta…' : 'Entrar no trade (opcional)' }}</button>
        <span v-if="login?.expirou" class="aviso"> o site recusou a sessão guardada; entre de novo.</span></template>
      <span class="muted small"> A senha vai só para o site oficial, numa janela do app; o app guarda só a sessão do site, cifrada pelo Windows, e "Sair" apaga.</span>
    </p>
    <p class="aviso small">Uma busca por clique (risco 7i aceito em 17/12): no mesmo clique, até 5 buscas para ajustar a soma mínima e 1 pedido por página de 10 anúncios, respeitando o limite do site.</p>
    <p v-if="rodando && prog" class="muted">{{ prog.etapa }}<template v-if="prog.total"> ({{ prog.feito ?? 0 }} de {{ prog.total }})</template>…</p>
    <p v-if="erro" class="erro">{{ erro }}</p>

    <template v-if="res">
      <p class="muted">
        {{ SLOT_PT[res.slot] ?? res.slot }} · alvo: {{ res.alvoNome }} · base do teste: {{ res.pesos.base }} ({{ res.pesos.baseDe }}) ·
        {{ res.filtros }} mods na busca{{ res.contagem ? ' (pelo menos 3 deles)' : res.autenticado ? ' (soma ponderada, com login)' : '' }}{{ res.unicos ? ' · só únicos' : '' }} · soma mínima {{ res.minimo !== undefined ? numCurto(res.minimo) : 'sem' }}
        <template v-if="res.pesos.atualNome"> ({{ res.pesos.atualDe }}: {{ res.pesos.atualNome }})</template> ·
        {{ res.total ?? '?' }} à venda, {{ res.linhas.length }} calculados em {{ Math.round(res.ms / 1000) }} s
        <button v-if="res.url" @click="abrir(res.url)">Abrir a busca no site</button>
      </p>
      <p v-for="a in res.avisos" :key="a" class="aviso">{{ a }}</p>
      <label><input v-model="verPesos" type="checkbox" /> Ver os pesos dos mods ({{ res.pesos.mods.length }} rendem; {{ res.pesos.naoLidos.length }} o PoB não lê)</label>
      <table v-if="verPesos" class="tab">
        <thead><tr><th>Mod (valor testado)</th><th>ganho na nota</th><th>peso por ponto</th></tr></thead>
        <tbody>
          <tr v-for="m in res.pesos.mods" :key="m.id"><td>{{ m.linha }}</td><td>{{ pctTxt(m.ganho) }}</td><td>{{ m.peso.toPrecision(3) }}</td></tr>
          <tr v-for="l in res.pesos.naoLidos" :key="l" class="muted"><td>{{ l }}</td><td colspan="2">sem dado (o PoB não lê)</td></tr>
        </tbody>
      </table>
      <label> ordenar por
        <select v-model="ordem">
          <option value="alvo">ganho no alvo</option><option value="porDivine">ganho no alvo por divine</option>
          <option value="agora">ganho agora</option><option value="preco">preço</option>
        </select></label>
      <table class="tab">
        <thead><tr><th>Item</th><th>no alvo</th><th v-if="!res.semReferencia">agora</th><th>preço</th><th>em div</th><th>alvo por div</th><th>publicado</th></tr></thead>
        <tbody>
          <tr v-for="l in linhas" :key="l.id" :title="l.raw">
            <td>{{ l.nome }}<span v-if="l.erro" class="muted"> · {{ l.erro }}</span><span v-if="l.naoLidas.length" class="muted"> · {{ l.naoLidas.length }} linha(s) que o PoB não lê</span></td>
            <td :title="l.alvo ? notaConta(l.alvo) : ''">{{ n(l.alvo) }}</td>
            <td v-if="!res.semReferencia" :title="l.agora ? notaConta(l.agora) : ''">{{ n(l.agora) }}</td>
            <td>{{ preco(l.valor, l.moeda) }}</td>
            <td>{{ l.divine !== undefined ? numCurto(l.divine) : 'sem dado' }}</td>
            <td>{{ l.porDivine !== undefined ? pctTxt(l.porDivine) : '—' }}</td>
            <td>{{ idade(l.publicado) }}</td>
          </tr>
        </tbody>
      </table>
      <p class="muted small">Passe o mouse no item para ver o texto que o PoB calculou e na nota para ver a conta. "Agora" pode ser quase zero
        quando a sua build ainda está longe do alvo: a tela mostra os dois, mas quem ordena é o alvo. Preço em divine pelo câmbio oficial
        (par direto da moeda com divine); outra moeda fica "sem dado".</p>
    </template>
  </section>
</template>

<style scoped>
.compra { margin-top: 16px; border-top: 1px solid rgba(255, 255, 255, 0.1); padding-top: 8px; }
.cfg { display: flex; flex-wrap: wrap; gap: 12px; align-items: center; margin: 6px 0; }
.tab { border-collapse: collapse; margin-top: 6px; font-size: 13px; }
.tab th, .tab td { padding: 2px 8px; text-align: right; }
.tab th:first-child, .tab td:first-child { text-align: left; }
.tab tbody tr:nth-child(odd) { background: rgba(255, 255, 255, 0.03); }
.small { font-size: 0.8rem; }
.aviso { color: #e0b84c; margin: 2px 0; }
.erro { color: #e06c6c; }
.login { margin: 4px 0; }
</style>
