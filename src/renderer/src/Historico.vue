<script setup lang="ts">
// Fase 8: aba Evolução. Cada importação guarda uma foto da build; aqui ficam a linha do tempo, a build-alvo e o que mudou
// entre duas fotos. Todos os números vêm do PoB, guardados no dia da foto (ou medidos de novo quando a pessoa pede).
import { computed, onMounted, ref, watch } from 'vue'
import type { StatKey } from '@shared/engine'
import { diferencasContas, dpsDe, mesmasContas, type DiffFotos, type FotoResumo, type HistoricoLista } from '@shared/historico'
import { SLOT_PT } from '@shared/sealFormat'
import { gemPt } from '@shared/gemNames'
import { classeTxt } from '@shared/personagem'
import { gameNum } from '@shared/numFormat'
import HistoricoGrafico, { type Ponto } from './HistoricoGrafico.vue'

const props = defineProps<{ aberta: boolean; temBuild: boolean }>()
const emit = defineEmits<{ (e: 'ir', tab: string): void; (e: 'guia'): void }>()

const dados = ref<HistoricoLista>()
const erro = ref('')
const msg = ref('')
const chave = ref('')
const habilidade = ref('')
const deId = ref<number>()
const paraId = ref<number>()
const diff = ref<DiffFotos>()
const destaque = ref<number>()
const ocupado = ref(false)
const progresso = ref<{ feitas: number; total: number }>()
const apagando = ref<number>()
const anotando = ref<number>()
const nota = ref('')

const fotosTodas = computed(() => (dados.value?.fotos ?? []).filter((f) => f.personagem === chave.value))
const fotos = computed(() => fotosTodas.value.filter((f) => f.tipo !== 'alvo'))
/** vale o último alvo guardado */
const alvo = computed(() => fotosTodas.value.filter((f) => f.tipo === 'alvo').at(-1))
const ultima = computed(() => fotos.value.at(-1))
const habilidades = computed(() => [...new Set([...fotosTodas.value].reverse().flatMap((f) => f.medida.habilidades.map((h) => h.nome)))])

/** contas de referência: as de agora quando a última foto já é delas; senão, as da última foto */
const regua = computed(() => ultima.value?.medida.contexto)
const outrasContas = (f: FotoResumo): boolean => !!regua.value && !mesmasContas(f.medida.contexto, regua.value)
const misturadas = computed(() => [...new Set(fotosTodas.value.flatMap((f) => (regua.value ? diferencasContas(f.medida.contexto, regua.value) : [])))])
const mudouAgora = computed(() => (props.temBuild && dados.value?.atual === chave.value && dados.value.contextoAgora && regua.value ? diferencasContas(dados.value.contextoAgora, regua.value) : []))

const quando = (iso: string): string => new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
const nomeFoto = (f: FotoResumo): string => `${f.tipo === 'alvo' ? 'Alvo' : quando(f.criada)} · nível ${f.nivel ?? 'sem dado'}${f.nota ? ` · ${f.nota}` : ''}`
const pontosDe = (v: (f: FotoResumo) => number | undefined): Ponto[] => fotos.value.map((f) => ({ id: f.id, valor: v(f), nivel: f.nivel, quando: quando(f.criada), outrasContas: outrasContas(f) }))
const dps = (f: FotoResumo): number | undefined => dpsDe(f.medida, habilidade.value)
/** o alvo pode usar outra habilidade principal: aí vale a dele, com o nome escrito */
const dpsAlvo = computed(() => {
  const a = alvo.value
  if (!a) return undefined
  const igual = dps(a)
  if (igual !== undefined) return { valor: igual, nome: 'build-alvo' }
  const v = dpsDe(a.medida, a.medida.skill)
  return v === undefined ? undefined : { valor: v, nome: `build-alvo (${gemPt(a.medida.skill)})` }
})
const linhaAlvo = (k: StatKey): { valor: number; nome: string } | undefined => { const v = alvo.value?.medida.stats[k]; return v === undefined ? undefined : { valor: v, nome: 'build-alvo' } }
const graficos = computed(() => [
  { titulo: 'Dano por segundo', pontos: pontosDe(dps), alvo: dpsAlvo.value },
  { titulo: 'Vida', pontos: pontosDe((f) => f.medida.stats.Life), alvo: linhaAlvo('Life') },
  { titulo: 'Escudo de energia', pontos: pontosDe((f) => f.medida.stats.EnergyShield), alvo: linhaAlvo('EnergyShield') },
  { titulo: 'Golpes que você aguenta', pontos: pontosDe((f) => f.medida.stats.TotalNumberOfHits), alvo: linhaAlvo('TotalNumberOfHits'), casas: 2 }
])

const de = computed(() => fotosTodas.value.find((f) => f.id === deId.value))
const para = computed(() => fotosTodas.value.find((f) => f.id === paraId.value))
const LINHAS: { nome: string; k: StatKey; pct?: boolean; /** multiplicador do PoB (1,42) mostrado como ganho em % (42%) */ mult?: boolean }[] = [
  { nome: 'Vida', k: 'Life' }, { nome: 'Escudo de energia', k: 'EnergyShield' }, { nome: 'Mana', k: 'Mana' }, { nome: 'Spirit', k: 'Spirit' },
  { nome: 'Golpes que você aguenta', k: 'TotalNumberOfHits' }, { nome: 'Vida efetiva', k: 'TotalEHP' },
  { nome: 'Resistência a fogo', k: 'FireResist', pct: true }, { nome: 'Resistência a gelo', k: 'ColdResist', pct: true }, { nome: 'Resistência a raio', k: 'LightningResist', pct: true }, { nome: 'Resistência a caos', k: 'ChaosResist', pct: true },
  { nome: 'Velocidade de movimento', k: 'EffectiveMovementSpeedMod', pct: true, mult: true }
]
const val = (f: FotoResumo, l: (typeof LINHAS)[number]): number | undefined => { const v = f.medida.stats[l.k]; return v !== undefined && l.mult ? Math.round((v - 1) * 10000) / 100 : v }
const numeros = computed(() => {
  const a = de.value
  const b = para.value
  if (!a || !b) return []
  const linha = (nome: string, x: number | undefined, y: number | undefined, pct = false) => {
    const d = x === undefined || y === undefined ? undefined : y - x
    const zero = d !== undefined && Math.abs(d) < 0.005
    return { nome, x: gameNum(x) + (pct && x !== undefined ? '%' : ''), y: gameNum(y) + (pct && y !== undefined ? '%' : ''), d: d === undefined ? 'sem dado' : zero ? '=' : gameNum(d, true) + (pct ? '%' : x ? ` (${d > 0 ? '+' : '−'}${Math.abs((d / x!) * 100).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%)` : ''), tom: d === undefined || zero ? '' : d > 0 ? 'mais' : 'menos' }
  }
  return [linha(`Dano por segundo (${gemPt(habilidade.value) || 'sem habilidade'})`, dps(a), dps(b)), ...LINHAS.map((l) => linha(l.nome, val(a, l), val(b, l), l.pct))]
})
const contasDiff = computed(() => (de.value && para.value ? diferencasContas(de.value.medida.contexto, para.value.medida.contexto) : []))
const nadaMudou = computed(() => !!diff.value && !diff.value.itens.length && !diff.value.gemas.length && !diff.value.nosMais.length && !diff.value.nosMenos.length)
const TIPO: Record<string, string> = { entrou: 'entrou', saiu: 'saiu', trocou: 'trocou', mudou: 'mudou' }
const parte = (s: string): string => (s === 'Jewel' ? 'Joia' : SLOT_PT[s] ?? s)

async function carregar(): Promise<void> {
  const r = await window.app.historicoLista()
  if (!r.ok) { erro.value = r.error; return }
  erro.value = ''
  const eraUltima = !paraId.value || paraId.value === ultima.value?.id
  const atualAntes = dados.value?.atual
  dados.value = r.value
  const existe = r.value.personagens.some((p) => p.chave === chave.value)
  // importou outro personagem: a aba passa para ele
  if (!existe || (r.value.atual && r.value.atual !== atualAntes)) chave.value = (r.value.personagens.find((p) => p.chave === r.value.atual) ?? r.value.personagens[0])?.chave ?? ''
  ajustar(eraUltima)
}
function ajustar(ultimas: boolean): void {
  const ids = fotosTodas.value.map((f) => f.id)
  if (!habilidades.value.includes(habilidade.value)) habilidade.value = ultima.value?.medida.skill ?? habilidades.value[0] ?? ''
  if (ultimas || !ids.includes(paraId.value ?? -1) || !ids.includes(deId.value ?? -1)) escolher(ultima.value?.id)
  else void comparar()
}
/** mostra o que mudou da foto anterior até esta */
function escolher(id: number | undefined): void {
  const i = fotos.value.findIndex((f) => f.id === id)
  paraId.value = id
  deId.value = fotos.value[i - 1]?.id
  void comparar()
}
async function comparar(): Promise<void> {
  const [a, b] = [deId.value, paraId.value]
  if (a === undefined || b === undefined) { diff.value = undefined; return }
  const r = await window.app.historicoComparar(a, b)
  if (a !== deId.value || b !== paraId.value) return
  if (r.ok) diff.value = r.value
  else { diff.value = undefined; erro.value = r.error }
}
watch(chave, () => { habilidade.value = ''; ajustar(true) })
watch(() => props.aberta, (v) => { if (v) void carregar() })
onMounted(() => {
  void carregar()
  window.app.onHistoricoMudou(() => void carregar())
  window.app.onHistoricoProgresso((p) => (progresso.value = p))
})

async function fazer<T>(p: Promise<{ ok: true; value: T } | { ok: false; error: string }>, ok: (v: T) => string): Promise<void> {
  ocupado.value = true
  erro.value = msg.value = ''
  const r = await p
  ocupado.value = false
  progresso.value = undefined
  if (r.ok) msg.value = ok(r.value)
  else erro.value = r.error
}
const guardar = (tipo: 'manual' | 'alvo', origem: 'agora' | 'referencia') => fazer(window.app.historicoGuardar(tipo, origem, chave.value || undefined), () => (tipo === 'alvo' ? 'Build-alvo guardada.' : 'Foto guardada.'))
const medir = () => fazer(window.app.historicoMedir(chave.value), (v) => `${v.feitas} foto(s) medidas com as contas de agora${v.falhas ? `; ${v.falhas} não deu para medir e ficaram como estavam` : ''}.`)
const voltar = () => fazer(window.app.historicoVoltarMedidas(chave.value), () => 'Números do dia de cada foto de volta.')
const copiar = (id: number) => fazer(window.app.historicoCopiar(id), () => 'Código do PoB copiado.')
function apagar(id: number): void {
  if (apagando.value !== id) { apagando.value = id; return }
  apagando.value = undefined
  void fazer(window.app.historicoApagar(id), () => 'Foto apagada.')
}
function anotar(f: FotoResumo): void { anotando.value = f.id; nota.value = f.nota }
function salvarNota(): void {
  const id = anotando.value
  anotando.value = undefined
  if (id !== undefined) void fazer(window.app.historicoAnotar(id, nota.value), () => 'Anotação salva.')
}
const tabela = computed(() => [...fotosTodas.value].reverse())
</script>

<template>
  <section class="hist">
    <h2>Evolução da build</h2>
    <p v-if="erro" class="erro">{{ erro }}</p>
    <p v-if="dados?.aviso" class="erro">{{ dados.aviso }}</p>
    <template v-if="!fotosTodas.length">
      <p>Cada vez que você importa ou atualiza o personagem, o app guarda uma foto dele: itens, joias, gemas, árvore e os números do PoB. Com duas fotos ou mais, esta aba mostra o que subiu, o que caiu e o que mudou.</p>
      <p><button class="pri" @click="emit('ir', 'personagem')">Carregar o meu personagem</button></p>
    </template>
    <template v-else>
      <div class="barra">
        <label>Personagem <select v-model="chave"><option v-for="p in dados!.personagens" :key="p.chave" :value="p.chave">{{ p.nome }}</option></select></label>
        <label>Dano da habilidade <select v-model="habilidade"><option v-for="h in habilidades" :key="h" :value="h">{{ gemPt(h) }}</option></select></label>
        <button :disabled="ocupado || !temBuild" title="guarda a build que está no app agora, mesmo sem importar de novo (por exemplo, uma montada aqui)" @click="guardar('manual', 'agora')">Guardar foto agora</button>
        <span class="muted">{{ progresso ? `medindo ${progresso.feitas} de ${progresso.total}…` : msg }}</span>
      </div>
      <p v-if="misturadas.length || mudouAgora.length" class="aviso">
        <template v-if="misturadas.length">Nem todas as fotos foram medidas com as mesmas contas (muda: {{ misturadas.join(', ') }}). Os pontos vazados não se comparam direto com os outros. </template>
        <template v-else>As contas do app mudaram desde a última foto ({{ mudouAgora.join(', ') }}). </template>
        <button :disabled="ocupado" @click="medir">Medir todas com as contas de agora</button>
      </p>
      <p v-else-if="fotosTodas.some((f) => f.remedida)" class="muted">
        Todas as fotos estão medidas com as mesmas contas. <a href="#" @click.prevent="voltar">Voltar aos números do dia de cada foto</a>
      </p>

      <div class="grafs">
        <HistoricoGrafico v-for="g in graficos" :key="g.titulo" v-bind="g" :destaque="destaque" @destaque="(i) => (destaque = i)" @escolher="escolher" />
      </div>
      <p class="muted">Um ponto por foto, na ordem em que foram guardadas. Clique num ponto para ver o que mudou nele.</p>

      <div class="alvos">
        <template v-if="alvo">
          <span><b>Build-alvo:</b> {{ classeTxt({ className: alvo.classe, ascendancy: alvo.ascensao }) }} · nível {{ alvo.nivel ?? 'sem dado' }} · {{ alvo.origem }}</span>
          <button @click="deId = ultima?.id; paraId = alvo.id; comparar()">Ver o que falta para o alvo</button>
        </template>
        <span v-else class="muted">Sem build-alvo. Guarde uma para ver a distância até ela nos gráficos.</span>
        <button :disabled="ocupado || !temBuild" @click="guardar('alvo', 'agora')">Usar a build de agora como alvo</button>
        <button :disabled="ocupado" title="a build aberta em Seguir um guia, medida com o mesmo alvo e as mesmas opções do seu personagem" @click="guardar('alvo', 'referencia')">Usar o guia aberto como alvo</button>
      </div>

      <h2>O que mudou</h2>
      <div class="barra">
        <label>De <select v-model="deId" @change="comparar"><option v-for="f in tabela" :key="f.id" :value="f.id">{{ nomeFoto(f) }}</option></select></label>
        <label>para <select v-model="paraId" @change="comparar"><option v-for="f in tabela" :key="f.id" :value="f.id">{{ nomeFoto(f) }}</option></select></label>
      </div>
      <p v-if="!diff" class="muted">{{ fotos.length < 2 ? 'Esta é a primeira foto. A comparação aparece quando houver outra.' : 'Escolha duas fotos.' }}</p>
      <template v-else>
        <p v-if="contasDiff.length" class="aviso">Estas duas fotos usam contas diferentes ({{ contasDiff.join(', ') }}): parte da diferença nos números pode vir daí.</p>
        <table class="nums">
          <thead><tr><th>Número</th><th>antes</th><th>depois</th><th>diferença</th></tr></thead>
          <tbody><tr v-for="n in numeros" :key="n.nome"><td>{{ n.nome }}</td><td>{{ n.x }}</td><td>{{ n.y }}</td><td :class="n.tom">{{ n.d }}</td></tr></tbody>
        </table>
        <p v-if="nadaMudou">Itens, gemas e árvore são iguais nas duas fotos.</p>
        <div class="cols">
          <div v-if="diff.itens.length || diff.gemas.length">
          <div v-if="diff.itens.length">
            <h3>Itens</h3>
            <div v-for="(d, i) in diff.itens" :key="i" class="mud">
              <b>{{ parte(d.slot) }}</b> <span class="muted">{{ TIPO[d.tipo] }}</span>
              <div v-if="d.tipo === 'mudou'">{{ d.para }}<span v-if="!d.mais.length && !d.menos.length" class="muted"> (mesmas linhas; mudou outro detalhe do item, como qualidade, runa ou valor na faixa)</span></div>
              <div v-else><span v-if="d.de" class="sai">{{ d.de }}</span><template v-if="d.de && d.para"> → </template>{{ d.para }}</div>
              <details v-if="d.mais.length || d.menos.length"><summary>{{ d.mais.length }} linha(s) a mais, {{ d.menos.length }} a menos</summary>
                <div v-for="(l, j) in d.mais" :key="'m' + j" class="mais">+ {{ l }}</div><div v-for="(l, j) in d.menos" :key="'n' + j" class="menos">− {{ l }}</div></details>
            </div>
          </div>
          <div v-if="diff.gemas.length">
            <h3>Gemas</h3>
            <div v-for="(g, i) in diff.gemas" :key="i" class="mud"><b>{{ g.nome }}</b> <span class="muted">{{ TIPO[g.tipo] }}</span><div v-for="(m, j) in g.mudancas" :key="j">{{ m }}</div></div>
          </div>
          </div>
          <div v-if="diff.nosMais.length || diff.nosMenos.length">
            <h3>Árvore <span class="muted">({{ diff.pontosMais }} nó(s) entraram, {{ diff.pontosMenos }} saíram)</span></h3>
            <div v-for="(n, i) in diff.nosMais" :key="'a' + i" class="mud no"><span class="mais">+</span> <b>{{ n.nome }}</b><span v-if="n.vezes > 1"> ×{{ n.vezes }}</span> <span class="muted">{{ n.stats.join(' · ') }}</span></div>
            <div v-for="(n, i) in diff.nosMenos" :key="'b' + i" class="mud no"><span class="menos">−</span> <b>{{ n.nome }}</b><span v-if="n.vezes > 1"> ×{{ n.vezes }}</span> <span class="muted">{{ n.stats.join(' · ') }}</span></div>
          </div>
        </div>
      </template>

      <h2>Todas as fotos</h2>
      <div class="rolar"><table class="nums fotos">
        <thead><tr><th>Quando</th><th>Nível</th><th>Dano/s</th><th>Vida</th><th>Escudo</th><th>Golpes</th><th>Fogo / gelo / raio / caos</th><th>Origem</th><th></th></tr></thead>
        <tbody>
          <tr v-for="f in tabela" :key="f.id" :class="{ sel: f.id === paraId }">
            <td><a v-if="f.tipo !== 'alvo'" href="#" @click.prevent="escolher(f.id)">{{ quando(f.criada) }}</a><template v-else>🎯 {{ quando(f.criada) }}</template>
              <span v-if="outrasContas(f)" class="muted" title="medida com outras contas"> ○</span>
              <div v-if="anotando === f.id"><input v-model="nota" type="text" maxlength="200" placeholder="ex.: troquei a arma" @keydown.enter="salvarNota" /> <button @click="salvarNota">Salvar</button></div>
              <div v-else-if="f.nota" class="muted">{{ f.nota }}</div></td>
            <td>{{ f.nivel ?? 'sem dado' }}</td>
            <td>{{ gameNum(dps(f) === undefined ? undefined : Math.round(dps(f)!)) }}</td>
            <td>{{ gameNum(f.medida.stats.Life) }}</td><td>{{ gameNum(f.medida.stats.EnergyShield) }}</td>
            <td>{{ gameNum(f.medida.stats.TotalNumberOfHits) }}</td>
            <td>{{ [f.medida.stats.FireResist, f.medida.stats.ColdResist, f.medida.stats.LightningResist, f.medida.stats.ChaosResist].map((v) => gameNum(v)).join(' / ') }}</td>
            <td class="muted">{{ f.origem }}</td>
            <td class="acoes"><button @click="anotar(f)">Anotar</button> <button title="copia o código do PoB desta foto, para abrir no PoB ou importar de volta aqui" @click="copiar(f.id)">Copiar código</button>
              <button @click="apagar(f.id)" @blur="apagando = undefined">{{ apagando === f.id ? 'Apagar mesmo?' : 'Apagar' }}</button></td>
          </tr>
        </tbody>
      </table></div>
      <p class="muted">As fotos ficam só neste computador. Importar de novo sem nada diferente não cria outra foto. <a href="#" @click.prevent="emit('guia')">Abrir um guia</a></p>
    </template>
  </section>
</template>

<style scoped>
.barra, .alvos { display: flex; flex-wrap: wrap; gap: 8px 14px; align-items: center; margin: 6px 0 10px; }
.barra select { max-width: 280px; }
.aviso { border-left: 3px solid var(--ouro); padding: 4px 10px; }
.grafs { display: grid; grid-template-columns: repeat(auto-fit, minmax(max(270px, 40%), 1fr)); gap: 10px; }
.hist h2:not(:first-child) { margin-top: 22px; }
.nums { border-collapse: collapse; }
.nums th { text-align: left; color: var(--cinza); font-size: 12px; font-weight: 600; }
.nums td, .nums th { padding: 4px 16px 4px 0; vertical-align: top; }
.nums tbody tr { border-top: 1px solid rgba(74, 59, 42, 0.5); }
.rolar { overflow-x: auto; }
.fotos td, .fotos th { white-space: nowrap; }
.fotos .sel { background: rgba(201, 164, 92, 0.1); }
.acoes button { margin-right: 5px; font-size: 12px; padding: 2px 8px; }
.cols { display: grid; grid-template-columns: repeat(auto-fit, minmax(280px, 1fr)); gap: 0 22px; }
.mud { padding: 5px 0; border-top: 1px solid rgba(74, 59, 42, 0.5); }
.mud summary { cursor: pointer; color: var(--cinza); }
.sai { color: var(--cinza); }
.mais { color: var(--ganho); }
.menos { color: var(--perda); }
</style>
