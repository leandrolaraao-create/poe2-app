<script setup lang="ts">
// Fase 13: gera o filtro de loot (.filter) pela build importada ou pela etapa do guia, mostra o que ele destaca e salva.
import { computed, onMounted, ref, watch } from 'vue'
import { pctTxt } from '@shared/nota'
import { SLOT_PT } from '@shared/sealFormat'
import { defesaPt, type Esconder, type FiltroResultado } from '@shared/filtroLoot'
import type { ModRankProgress } from '@shared/modRank'

const props = defineProps<{ ativa: boolean }>()
const de = ref<'minha' | 'referencia'>('minha')
const mods = ref(true)
const minMods = ref(2)
const esconder = ref<Esconder>('nada')
const importar = ref('')
const refAtual = ref<{ nome: string; guia: boolean }>()
const res = ref<FiltroResultado & { nome: string; nivel?: number; ms: number }>()
const prog = ref<ModRankProgress>()
const rodando = ref(false)
const erro = ref('')
const aviso = ref('')
const verTexto = ref(false)

async function lerReferencia(): Promise<void> {
  refAtual.value = await window.app.compraReferencia()
  if (!refAtual.value) de.value = 'minha'
}
onMounted(() => { window.app.onFiltroProgresso((p) => { prog.value = p }); void lerReferencia() })
watch(() => props.ativa, (a) => { if (a) void lerReferencia() })
// mudou uma opção: o filtro na tela não é mais o pedido
watch([de, mods, minMods, esconder, importar], () => { res.value = undefined; aviso.value = '' })

async function gerar(): Promise<void> {
  rodando.value = true; erro.value = ''; aviso.value = ''; prog.value = undefined; res.value = undefined
  try {
    const r = await window.app.filtroGerar({ de: de.value, mods: mods.value, minMods: minMods.value, esconder: esconder.value, importar: importar.value })
    if (r.ok) res.value = r.value
    else erro.value = r.error
  } finally { rodando.value = false }
}
function cancelar(): void { void window.app.filtroCancelar() }
async function copiar(): Promise<void> {
  if (!res.value) return
  await window.app.filtroCopiar(res.value.texto)
  aviso.value = 'Filtro copiado.'
}
async function salvar(): Promise<void> {
  if (!res.value) return
  erro.value = ''
  const r = await window.app.filtroSalvar(res.value.texto, de.value === 'minha' ? 'minha-build' : 'guia')
  if (!r.ok) erro.value = r.error
  else if (r.value.salvo) aviso.value = `Salvo em ${r.value.salvo}. No jogo, escolha o arquivo nas opções, em filtro de itens.`
}
const semMods = computed(() => !!res.value && !res.value.pecas.some((p) => p.mods.length))
</script>

<template>
  <section class="filtro">
    <h2>Filtro de loot</h2>
    <p class="muted">O app monta um filtro que destaca no chão o que serve para a build: as bases dela, raros do mesmo tipo e itens com os mods que mais rendem.</p>
    <fieldset :disabled="rodando" class="cfg">
      <div class="linha">
        <label><input v-model="de" type="radio" value="minha" /> Minha build</label>
        <label :class="{ muted: !refAtual }"><input v-model="de" type="radio" value="referencia" :disabled="!refAtual" />
          {{ refAtual ? `${refAtual.nome}${refAtual.guia ? ' (etapa do seu nível)' : ''}` : 'Guia (abra um guia primeiro)' }}</label>
      </div>
      <div class="linha">
        <label><input v-model="mods" type="checkbox" /> Procurar também pelos mods (o PoB mede cada um)</label>
        <label v-if="mods">Destacar com <select v-model.number="minMods"><option v-for="n in [1, 2, 3, 4]" :key="n" :value="n">{{ n }}</option></select> ou mais mods da build</label>
      </div>
      <div class="linha">
        <label>Esconder armas que a build não usa:
          <select v-model="esconder"><option value="nada">não esconder</option><option value="normais">normais e mágicas</option><option value="raros">normais, mágicas e raras</option></select></label>
        <label>Outro filtro para o resto (opcional): <input v-model="importar" type="text" placeholder="nome do arquivo .filter" /></label>
      </div>
    </fieldset>
    <p>
      <button :disabled="rodando" @click="gerar">{{ rodando ? 'Gerando…' : 'Gerar filtro' }}</button>
      <button v-if="rodando && mods" @click="cancelar">Cancelar</button>
      <span v-if="rodando && prog" class="muted"> {{ prog.done }} de {{ prog.total }} mods<template v-if="prog.etaSec"> · faltam uns {{ prog.etaSec }} s</template></span>
    </p>
    <p v-if="erro" class="erro">{{ erro }}</p>

    <template v-if="res">
      <p><button @click="salvar">Salvar o arquivo .filter</button> <button @click="copiar">Copiar o texto</button> <span v-if="aviso" class="ok">{{ aviso }}</span></p>
      <table class="tab">
        <thead><tr><th>Peça</th><th>Base destacada</th><th>Nível do item</th><th v-if="!semMods">Mods procurados</th></tr></thead>
        <tbody>
          <tr v-for="p in res.pecas" :key="p.slot">
            <td>{{ SLOT_PT[p.slot] ?? p.slot }}</td>
            <td>{{ p.bases.join(' ou ') }}<span v-if="p.unico" class="muted"> · único, só pela base</span><span v-else-if="p.defesa" class="muted"> · {{ defesaPt(p.defesa) }}</span></td>
            <td>{{ p.ilvl !== undefined ? `${p.ilvl} ou mais` : 'qualquer' }}</td>
            <td v-if="!semMods">
              <div v-for="m in p.mods" :key="m.grupo" :title="m.nomes.join(', ')">{{ m.linha }} <span class="muted">{{ m.nomes.length ? pctTxt(m.ganho) : 'o filtro não distingue este mod' }}</span></div>
              <span v-if="!p.mods.length" class="muted">nenhum</span>
            </td>
          </tr>
        </tbody>
      </table>
      <p v-for="a in res.avisos" :key="a" class="aviso">{{ a }}</p>
      <p v-if="!semMods" class="muted small">O filtro lê o nome do mod, não o valor. Item não identificado: sem dado oficial de que os mods sejam lidos.</p>
      <label><input v-model="verTexto" type="checkbox" /> Ver o texto do filtro ({{ res.blocos }} regras)</label>
      <pre v-if="verTexto">{{ res.texto }}</pre>
    </template>
  </section>
</template>

<style scoped>
.cfg { border: 0; padding: 0; margin: 8px 0; }
.linha { display: flex; flex-wrap: wrap; gap: 6px 20px; align-items: center; margin: 8px 0; }
.tab { border-collapse: collapse; margin: 8px 0; font-size: 13px; width: 100%; }
.tab th, .tab td { padding: 5px 8px; text-align: left; vertical-align: top; }
.tab tbody tr:nth-child(odd) { background: rgba(255, 255, 255, 0.03); }
.small { font-size: 0.8rem; }
.aviso { color: #e0b84c; margin: 2px 0; }
.erro { color: #e06c6c; }
.ok { color: #48d6a0; }
pre { max-height: 360px; overflow: auto; font-size: 12px; padding: 8px; background: rgba(0, 0, 0, 0.25); }
</style>
