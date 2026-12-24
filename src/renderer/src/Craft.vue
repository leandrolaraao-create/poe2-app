<script setup lang="ts">
// Fase 17: craft assistido. Escolhe base e mods, mostra os caminhos (o que é certo e o que é sorte), compara com o item
// pronto no trade e liga o acompanhamento no overlay. A chance de mod aleatório não existe nas fontes: aparece "sem dado".
import { computed, onMounted, ref, watch } from 'vue'
import type { CambioTela } from '@shared/ipc'
import { caminhos, comparar, Craft, lerItem, maisBarato, numEx, precoEmEx, proximoPasso, type AlvoCraft, type CaminhoCraft, type NivelMoeda, type PlanoCraft } from '@shared/craft'
import { textoAnuncios, type TradeResultado } from '@shared/tradeLink'

const props = defineProps<{ pedido?: AlvoCraft }>()
const c = ref<Craft>()
const erro = ref('')
const base = ref('')
const ilvl = ref(82)
const mods = ref<string[]>([])
const nivel = ref<NivelMoeda>(0)
const busca = ref('')
const cambio = ref<CambioTela>()
const pronto = ref<TradeResultado & { fora: string[] }>()
const prontoManual = ref<number>()
const precoBase = ref<number>()
const buscando = ref(false)
const plano = ref<PlanoCraft>()
const colado = ref('')
const aviso = ref('')

onMounted(async () => {
  const r = await window.app.craftDados()
  if (!r.ok) { erro.value = r.error; return }
  c.value = new Craft(r.value)
  plano.value = await window.app.craftPlano()
  if (props.pedido) usar(props.pedido)
  else if (plano.value) { usar(plano.value); nivel.value = plano.value.nivel }
  cambio.value = await window.app.cambio()
})
function usar(a: AlvoCraft): void {
  base.value = a.base; ilvl.value = a.ilvl
  mods.value = a.mods.filter((m) => c.value?.mod(m))
  aviso.value = mods.value.length < a.mods.length ? `${a.mods.length - mods.value.length} mod(s) do molde fora dos dados de craft` : ''
}
watch(() => props.pedido, (p) => { if (p && c.value) usar(p) })

const nomesBase = computed(() => [...new Set((c.value?.dados.bases ?? []).map((b) => b.n[0]))].sort())
const baseOk = computed(() => c.value?.base(base.value))
watch(base, () => { pronto.value = undefined; if (baseOk.value) mods.value = mods.value.filter((id) => opcoes.value.some((o) => o.tiers.some((t) => t.id === id))) })
watch([mods, ilvl], () => { pronto.value = undefined }, { deep: true })
const opcoes = computed(() => (c.value && baseOk.value ? c.value.opcoes(baseOk.value.n[0], ilvl.value || 1) : []))
const filtradas = computed(() => {
  const k = busca.value.trim().toLowerCase()
  return opcoes.value.filter((o) => !k || o.tiers.some((t) => t.t.join(' ').toLowerCase().includes(k) || t.n.some((n) => n.toLowerCase().includes(k))))
})
const escolhido = (tiers: { id: string }[]): string => tiers.find((t) => mods.value.includes(t.id))?.id ?? ''
function escolher(tiers: { id: string }[], id: string): void {
  mods.value = [...mods.value.filter((m) => !tiers.some((t) => t.id === m)), ...(id ? [id] : [])]
}
const alvo = computed<AlvoCraft>(() => ({ base: baseOk.value?.n[0] ?? base.value, ilvl: ilvl.value || 1, mods: mods.value }))
const problemas = computed(() => (c.value && base.value && mods.value.length ? c.value.problemas(alvo.value) : []))
const preco = computed(() => precoEmEx(cambio.value?.tabela))
const lista = computed<CaminhoCraft[]>(() => (c.value ? caminhos(c.value, alvo.value, nivel.value, preco.value) : []))
const num = (v: unknown): number | undefined => (typeof v === 'number' && isFinite(v) && v >= 0 ? v : undefined)
const prontoEx = computed(() => num(prontoManual.value) ?? (pronto.value?.ok ? maisBarato(pronto.value.anuncios, preco.value) : undefined))
const cor: Record<string, string> = { craft: 'bom', comprar: 'ruim', depende: 'meio', 'sem-dado': 'muted' }

async function consultar(): Promise<void> {
  buscando.value = true; erro.value = ''
  try {
    const r = await window.app.craftPronto({ ...alvo.value, mods: [...mods.value] })
    if (r.ok) pronto.value = r.value
    else erro.value = r.error
  } finally { buscando.value = false }
}
async function seguir(k?: CaminhoCraft): Promise<void> {
  const p: PlanoCraft | undefined = k ? { ...alvo.value, mods: [...mods.value], nivel: nivel.value, ...(k.garantida ? { garantida: k.garantida } : {}) } : undefined
  const r = await window.app.craftSeguir(p)
  if (r.ok) plano.value = p
  else erro.value = r.error
}
const seguindo = (k: CaminhoCraft): boolean => !!plano.value && plano.value.garantida === k.garantida && plano.value.base === alvo.value.base && plano.value.nivel === nivel.value && plano.value.mods.join() === mods.value.join()
const abrir = (u: string): void => { void window.app.abrirTrade(u) }
const usosCom = (k: CaminhoCraft, mod: string): number | undefined => comparar(k, prontoEx.value, num(precoBase.value)).usosCom?.find((x) => x.mod === mod)?.n
const lido = computed(() => (c.value && colado.value.trim() ? lerItem(c.value, colado.value) : undefined))
const conselho = computed(() => (c.value && plano.value && lido.value?.base?.n[0] === plano.value.base ? proximoPasso(c.value, plano.value, lido.value) : undefined))
function usarColado(): void {
  const it = lido.value
  if (!it?.base) return
  base.value = it.base.n[0]; ilvl.value = it.ilvl ?? ilvl.value
  mods.value = it.mods.flatMap((m) => (m.mod ? [m.mod.id] : []))
  const fora = it.mods.filter((m) => !m.mod).length
  aviso.value = fora ? `${fora} mod(s) do item não reconhecidos ficaram de fora` : ''
}
</script>

<template>
  <section>
    <h2>Craft</h2>
    <p class="muted">Escolha a base e os mods. O app mostra os caminhos com o preço das moedas no câmbio oficial, compara com o item pronto no trade
      e diz o próximo passo no jogo. O app só indica: quem usa a moeda é você.</p>
    <p class="nota">Os arquivos do jogo dizem quais mods <strong>podem</strong> nascer, mas não com que frequência. Por isso a chance de um mod aleatório é <strong>sem dado</strong>.
      Essências, ligas (Alloy) e presságios de lado são certos e entram na conta.</p>
    <p v-if="erro" class="erro">{{ erro }}</p>

    <div v-if="plano" class="ativo">
      <strong>Acompanhando no jogo:</strong> {{ plano.base }}, {{ plano.mods.length }} mod(s){{ plano.garantida ? `, com ${c?.essencia(plano.garantida)?.n[0]}` : '' }}.
      Aperte <strong>Ctrl+Alt+C</strong> no item depois de cada moeda.
      <button @click="seguir()">Parar</button>
    </div>

    <div v-if="c" class="form">
      <label>Base <input v-model="base" type="text" list="craft-bases" placeholder="ex.: Iron Ring" style="width: 16em" /></label>
      <datalist id="craft-bases"><option v-for="n in nomesBase" :key="n" :value="n" /></datalist>
      <label>Nível do item <input v-model.number="ilvl" type="number" min="1" max="100" style="width: 4.5em" /></label>
      <label>Moedas
        <select v-model.number="nivel"><option :value="0">comuns</option><option :value="1">até Greater</option><option :value="2">até Perfect</option></select></label>
    </div>
    <details class="colar">
      <summary>Colar um item (Ctrl+Alt+C)</summary>
      <textarea v-model="colado" rows="6" placeholder="cole aqui o texto do item" />
      <div v-if="colado.trim()">
        <span v-if="!lido?.base" class="erro">não reconheci a base deste item</span>
        <button v-else @click="usarColado">Usar os mods deste item como alvo</button>
      </div>
      <div v-if="conselho" class="conselho" :class="conselho.tom"><strong>{{ conselho.palavra }}</strong><div v-for="l in conselho.linhas" :key="l">{{ l }}</div></div>
    </details>
    <p v-if="aviso" class="aviso">{{ aviso }}</p>
    <p v-if="base && c && !baseOk" class="muted">Base não encontrada nos dados do jogo.</p>

    <template v-if="baseOk">
      <h3>Mods que você quer <span class="muted">({{ mods.length }} de 6)</span></h3>
      <input v-model="busca" type="search" placeholder="procurar mod (ex.: life, fire resistance)" style="width: 22em" />
      <div class="lados">
        <div v-for="l in (['P', 'S'] as const)" :key="l">
          <h4>{{ l === 'P' ? 'Prefixos' : 'Sufixos' }} <span class="muted">(até 3)</span></h4>
          <div class="mods">
            <div v-for="o in filtradas.filter((x) => x.lado === l)" :key="o.tipo" class="mod" :class="{ on: escolhido(o.tiers) }">
              <select :value="escolhido(o.tiers)" :aria-label="o.tiers[0]!.t.join(' / ')" @change="escolher(o.tiers, ($event.target as HTMLSelectElement).value)">
                <option value="">{{ o.tiers[0]!.t.join(' / ') }}</option>
                <option v-for="t in o.tiers" :key="t.id" :value="t.id">✔ {{ t.t.join(' / ') }} ou melhor · nível {{ t.l }}</option>
              </select>
              <span v-if="o.soEssencia" class="muted mini">só por essência ou liga</span>
            </div>
          </div>
        </div>
      </div>
      <ul v-if="problemas.length" class="erro"><li v-for="p in problemas" :key="p">{{ p }}</li></ul>
    </template>

    <template v-if="lista.length">
      <h3>Craft ou trade?</h3>
      <div class="form">
        <button :disabled="buscando" @click="consultar">{{ buscando ? 'consultando…' : 'Ver o preço do item pronto no trade' }}</button>
        <label>ou digite: <input v-model.number="prontoManual" type="number" min="0" step="any" style="width: 6em" /> ex</label>
        <label>Preço da base vazia: <input v-model.number="precoBase" type="number" min="0" step="any" placeholder="?" style="width: 6em" /> ex</label>
      </div>
      <p v-if="pronto" class="muted">
        <template v-if="!pronto.ok">{{ pronto.erro }}</template>
        <template v-else-if="!pronto.anuncios.length">Nenhum à venda com esta base e estes mods.</template>
        <template v-else>{{ pronto.total }} à venda · {{ textoAnuncios(pronto.anuncios, 5) }}<template v-if="prontoEx !== undefined"> · o mais barato ≈ {{ numEx(prontoEx) }} ex</template></template>
        <template v-if="pronto.fora.length"> Fora da busca: {{ pronto.fora.join('; ') }}.</template>
        <a v-if="pronto.url" href="#" @click.prevent="abrir(pronto.url!)">abrir no site</a>
      </p>
      <p v-if="cambio && !cambio.tabela" class="aviso">Sem o câmbio oficial ({{ cambio.erro ?? 'sem dado' }}): os custos ficam sem dado.</p>

      <div v-for="k in lista" :key="k.garantida ?? '-'" class="cam" :class="{ on: seguindo(k) }">
        <div class="topo"><strong>{{ k.titulo }}</strong>
          <span>{{ k.sorte.length ? `${mods.length - k.sorte.length} de ${mods.length} mods garantidos` : 'tudo garantido' }}</span>
          <button @click="seguindo(k) ? seguir() : seguir(k)">{{ seguindo(k) ? 'Parar' : 'Acompanhar no jogo' }}</button></div>
        <div class="ver" :class="cor[comparar(k, prontoEx, num(precoBase)).veredito]">{{ comparar(k, prontoEx, num(precoBase)).texto }}</div>
        <table>
          <tbody>
            <tr v-for="p in k.certos" :key="p.nome"><td>{{ p.nome }}</td><td class="n">{{ p.preco !== undefined ? `${numEx(p.preco)} ex` : 'sem dado' }}</td><td class="muted">{{ p.porque }}</td></tr>
            <tr class="soma"><td>Passos certos</td><td class="n">{{ k.custoCerto !== undefined ? `${numEx(k.custoCerto)} ex` : 'sem dado' }}</td><td /></tr>
            <template v-for="s in k.sorte" :key="s.mod">
              <tr><td>{{ s.moeda.nome }}</td><td class="n">{{ s.moeda.preco !== undefined ? `${numEx(s.moeda.preco)} ex` : 'sem dado' }}</td>
                <td class="muted">por uso, para <strong>{{ s.texto }}</strong>: {{ s.tipos }} tipos de mod podem vir, chance sem dado</td></tr>
              <tr class="opc"><td>+ {{ s.pressagio.nome }} (opcional)</td><td class="n">{{ s.custoCom !== undefined ? `${numEx(s.custoCom)} ex` : 'sem dado' }}</td>
                <td class="muted">moeda e presságio, por uso: só {{ s.lado === 'P' ? 'prefixo' : 'sufixo' }}, {{ s.tiposCom }} tipos<span v-if="usosCom(k, s.mod) !== undefined" class="usos"> · cabem até {{ usosCom(k, s.mod) }} uso(s) assim</span></td></tr>
            </template>
          </tbody>
        </table>
      </div>
      <p class="muted mini">Preços em exalted, média da última hora do câmbio oficial. Regras e mods: {{ c?.dados.fonte }}. Fora desta conta: profanação (ossos do Abyss), Genesis Tree, runas e joias.</p>
    </template>
  </section>
</template>

<style scoped>
.form input[type='text'], input[type='search'] { background: var(--pedra-2); color: var(--pergaminho); border: 1px solid var(--bronze); border-radius: var(--raio-borda); padding: 5px 10px; }
.form { display: flex; gap: 14px; flex-wrap: wrap; align-items: center; margin: 8px 0; }
.nota { border-left: 3px solid var(--ouro); padding: 4px 10px; }
.ativo { border: 1px solid var(--ouro); border-radius: var(--raio-borda); padding: 6px 10px; margin: 8px 0; }
.lados { display: grid; grid-template-columns: repeat(auto-fit, minmax(320px, 1fr)); gap: 16px; }
.mods { max-height: 300px; overflow: auto; display: flex; flex-direction: column; gap: 3px; }
.mod select { width: 100%; }
.mod.on select { border-color: var(--ouro); color: var(--ouro-claro); }
.cam { border: 1px solid var(--bronze); border-radius: var(--raio-borda); padding: 8px 12px; margin: 8px 0; }
.cam.on { border-color: var(--ouro); }
.topo { display: flex; gap: 14px; align-items: center; }
.topo button { margin-left: auto; }
.ver { margin: 6px 0; }
.ver.bom, .conselho.agora strong { color: #3ccf6e; }
.ver.ruim, .conselho.pior strong { color: #ff7a6b; }
.ver.meio { color: #e8c77a; }
td { padding: 2px 10px 2px 0; vertical-align: top; }
td.n { text-align: right; white-space: nowrap; }
.soma td { border-top: 1px solid var(--bronze); font-weight: 600; }
.opc td { opacity: 0.85; }
.usos { color: #e8c77a; }
.colar textarea { width: 100%; }
.conselho { margin-top: 6px; }
.aviso { color: #e0b84c; }
.mini { font-size: 0.8rem; }
</style>
