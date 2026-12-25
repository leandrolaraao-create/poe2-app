<script setup lang="ts">
// Fase 17: craft assistido. Escolhe base e mods, mostra os caminhos (o que é certo e o que é sorte), compara com o item
// pronto no trade e liga o acompanhamento no overlay. A chance de mod aleatório não existe nas fontes: aparece "sem dado".
import { computed, onMounted, ref, watch } from 'vue'
import type { CambioTela } from '@shared/ipc'
import { caminhos, comparar, Craft, custoRunas, limiteRaro, lerItem, maisBarato, numEx, precoEmEx, proximoPasso, type AlvoCraft, type CaminhoCraft, type MedidaCraft, type NivelMoeda, type PlanoCraft } from '@shared/craft'
import type { ModRankProgress } from '@shared/modRank'
import { textoAnuncios, type TradeResultado } from '@shared/tradeLink'

const props = defineProps<{ pedido?: AlvoCraft }>()
const c = ref<Craft>()
const erro = ref('')
const base = ref('')
const ilvl = ref(82)
const mods = ref<string[]>([])
const runas = ref<string[]>([])
const buscaRuna = ref('')
const medida = ref<MedidaCraft>()
const medindo = ref(false)
const prog = ref<ModRankProgress>()
window.app.onCraftProgresso((p) => { prog.value = p })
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
  runas.value = (a.runas ?? []).filter((r) => c.value?.runa(r))
  aviso.value = mods.value.length < a.mods.length ? `${a.mods.length - mods.value.length} mod(s) do molde fora dos dados de craft` : ''
}
watch(() => props.pedido, (p) => { if (p && c.value) usar(p) })

const nomesBase = computed(() => [...new Set((c.value?.dados.bases ?? []).map((b) => b.n[0]))].sort())
const baseOk = computed(() => c.value?.base(base.value))
watch(base, () => { pronto.value = undefined; if (baseOk.value) runas.value = runas.value.filter((id) => runasBase.value.some((x) => x.r.id === id)).slice(0, baseOk.value.e ?? 0); if (baseOk.value) mods.value = mods.value.filter((id) => opcoes.value.some((o) => o.tiers.some((t) => t.id === id))) })
watch([mods, ilvl], () => { pronto.value = undefined }, { deep: true })
const opcoes = computed(() => (c.value && baseOk.value ? c.value.opcoes(baseOk.value.n[0], ilvl.value || 1) : []))
const filtradas = computed(() => {
  const k = busca.value.trim().toLowerCase()
  const l = opcoes.value.filter((o) => !k || o.tiers.some((t) => t.t.join(' ').toLowerCase().includes(k) || t.n.some((n) => n.toLowerCase().includes(k))))
  // joia medida na build: do que mais rende para o que menos rende
  return joia.value && medidaOk.value ? [...l].sort((a, b) => notaDe(b.tiers[0]!.id) - notaDe(a.tiers[0]!.id)) : l
})
const escolhido = (tiers: { id: string }[]): string => tiers.find((t) => mods.value.includes(t.id))?.id ?? ''
function escolher(tiers: { id: string }[], id: string): void {
  mods.value = [...mods.value.filter((m) => !tiers.some((t) => t.id === m)), ...(id ? [id] : [])]
}
const alvo = computed<AlvoCraft>(() => ({ base: baseOk.value?.n[0] ?? base.value, ilvl: ilvl.value || 1, mods: mods.value, ...(runas.value.length ? { runas: runas.value } : {}) }))
const joia = computed(() => !!baseOk.value?.j)
const porLado = computed(() => (baseOk.value ? limiteRaro(baseOk.value) : 3))
const problemas = computed(() => (c.value && base.value && (mods.value.length || runas.value.length) ? c.value.problemas(alvo.value) : []))
const preco = computed(() => precoEmEx(cambio.value?.tabela))
const lista = computed<CaminhoCraft[]>(() => (c.value ? caminhos(c.value, alvo.value, nivel.value, preco.value) : []))
// runas: as que têm efeito na base; com a medida, da que mais rende para a que menos rende
const runasBase = computed(() => (c.value && baseOk.value ? c.value.runasDa(baseOk.value) : []))
const medidaOk = computed(() => (medida.value?.base === baseOk.value?.n[0] ? medida.value : undefined))
const notaDe = (id: string): number => medidaOk.value?.linhas[id]?.nota ?? -Infinity
const runasVistas = computed(() => {
  const k = buscaRuna.value.trim().toLowerCase()
  const l = runasBase.value.filter((x) => !k || [x.r.n.join(' '), x.r.k, ...x.t].join(' ').toLowerCase().includes(k))
  return medidaOk.value ? [...l].sort((a, b) => notaDe(b.r.id) - notaDe(a.r.id)) : l
})
const custoDasRunas = computed(() => (c.value && baseOk.value && !problemas.value.length ? custoRunas(c.value, alvo.value, preco.value) : undefined))
const quantas = (id: string): number => runas.value.filter((x) => x === id).length
const cabeRuna = (id: string): boolean => !!c.value && !!baseOk.value && !c.value.problemasRunas(baseOk.value, [...runas.value, id]).length
function tirarRuna(id: string): void { const i = runas.value.indexOf(id); if (i >= 0) runas.value = runas.value.filter((_, k) => k !== i) }
const pct = (v?: number): string => (v === undefined ? 'sem dado' : Math.abs(v) < 0.05 ? '0%' : `${v > 0 ? '+' : ''}${v.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`)
function textoMedida(id: string): string {
  const m = medidaOk.value?.linhas[id]
  if (!m) return ''
  if (m.semDado) return m.semDado
  return [`dano ${pct(m.dps)}`, `golpes aguentados ${pct(m.golpes)}`, ...m.extras.slice(0, 2)].join(' · ')
}
async function medir(): Promise<void> {
  if (!baseOk.value) return
  medindo.value = true; erro.value = ''; prog.value = undefined
  try {
    const r = await window.app.craftMedir(baseOk.value.n[0])
    if (r.ok) medida.value = r.value
    else erro.value = r.error
  } finally { medindo.value = false }
}
const pararMedida = (): void => { void window.app.craftPararMedida() }
const genesis = computed(() => (c.value && baseOk.value && !problemas.value.length ? c.value.genesis(alvo.value) : undefined))
const num = (v: unknown): number | undefined => (typeof v === 'number' && isFinite(v) && v >= 0 ? v : undefined)
const prontoEx = computed(() => num(prontoManual.value) ?? (pronto.value?.ok ? maisBarato(pronto.value.anuncios, preco.value) : undefined))
const cor: Record<string, string> = { craft: 'bom', comprar: 'ruim', depende: 'meio', 'sem-dado': 'muted' }

async function consultar(): Promise<void> {
  buscando.value = true; erro.value = ''
  try {
    const r = await window.app.craftPronto({ base: alvo.value.base, ilvl: alvo.value.ilvl, mods: [...mods.value] })
    if (r.ok) pronto.value = r.value
    else erro.value = r.error
  } finally { buscando.value = false }
}
/** soRunas = item pronto, só falta encaixar */
async function seguir(k?: CaminhoCraft | 'soRunas'): Promise<void> {
  const p: PlanoCraft | undefined = k === 'soRunas' ? { ...alvo.value, mods: [], runas: [...runas.value], nivel: 0 } : k ? { ...alvo.value, mods: [...mods.value], ...(runas.value.length ? { runas: [...runas.value] } : {}), nivel: nivel.value, ...(k.garantida ? { garantida: k.garantida } : {}) } : undefined
  const r = await window.app.craftSeguir(p)
  if (r.ok) plano.value = p
  else erro.value = r.error
}
const seguindo = (k: CaminhoCraft): boolean => !!plano.value && plano.value.garantida === k.garantida && plano.value.base === alvo.value.base && plano.value.nivel === nivel.value && plano.value.mods.join() === mods.value.join() && (plano.value.runas ?? []).join() === runas.value.join()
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
      Essências, ligas (Alloy), emoções líquidas (joias) e presságios de lado são certos e entram na conta.</p>
    <p v-if="erro" class="erro">{{ erro }}</p>

    <div v-if="plano" class="ativo">
      <strong>Acompanhando no jogo:</strong> {{ plano.base }}, {{ plano.mods.length }} mod(s){{ plano.runas?.length ? ` e ${plano.runas.length} runa(s)` : '' }}{{ plano.garantida ? `, com ${c?.essencia(plano.garantida)?.n[0]}` : '' }}.
      Aperte <strong>Ctrl+Alt+C</strong> no item depois de cada moeda.
      <button @click="seguir()">Parar</button>
    </div>

    <div v-if="c" class="form">
      <label>Base <input v-model="base" type="text" list="craft-bases" placeholder="ex.: Iron Ring ou Ruby" style="width: 16em" /></label>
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
      <h3>Mods que você quer <span class="muted">({{ mods.length }} de {{ porLado * 2 }})</span></h3>
      <p v-if="joia" class="muted mini">Joia rara tem até 2 prefixos e 2 sufixos.
        <button v-if="!medindo" class="mini" @click="medir">Medir os mods na minha build</button>
        <template v-else>{{ prog?.phase }} {{ prog ? `${prog.done} de ${prog.total}` : '' }} <button class="mini" @click="pararMedida">Parar</button></template>
        <template v-if="medidaOk"> Medido com a linha a mais em <strong>{{ medidaOk.item }}</strong>, no topo da faixa.</template></p>
      <input v-model="busca" type="search" placeholder="procurar mod (ex.: life, fire resistance)" style="width: 22em" />
      <div class="lados">
        <div v-for="l in (['P', 'S'] as const)" :key="l">
          <h4>{{ l === 'P' ? 'Prefixos' : 'Sufixos' }} <span class="muted">(até {{ porLado }})</span></h4>
          <div class="mods">
            <div v-for="o in filtradas.filter((x) => x.lado === l)" :key="o.tipo" class="mod" :class="{ on: escolhido(o.tiers) }">
              <select :value="escolhido(o.tiers)" :aria-label="o.tiers[0]!.t.join(' / ')" @change="escolher(o.tiers, ($event.target as HTMLSelectElement).value)">
                <option value="">{{ o.tiers[0]!.t.join(' / ') }}</option>
                <option v-for="t in o.tiers" :key="t.id" :value="t.id">✔ {{ t.t.join(' / ') }} ou melhor · nível {{ t.l }}</option>
              </select>
              <span v-if="o.soOsso" class="muted mini">só por osso do Abyss (profanado)</span>
              <span v-if="o.soEssencia" class="muted mini">só por {{ joia ? 'emoção líquida' : 'essência ou liga' }}</span>
              <span v-if="joia && medidaOk" class="mini medida">{{ textoMedida(o.tiers[0]!.id) }}</span>
            </div>
          </div>
        </div>
      </div>

      <template v-if="baseOk.e">
        <h3>Runas <span class="muted">({{ runas.length }} escolhida(s))</span></h3>
        <p class="muted mini">Runas, núcleos e ídolos que têm efeito nesta base. A base aceita até {{ baseOk.e }} encaixes contando os que vêm por corrupção; quantos a Artificer's Orb abre é <strong>sem dado</strong>.</p>
        <div class="form">
          <input v-model="buscaRuna" type="search" placeholder="procurar runa ou efeito" style="width: 22em" />
          <button v-if="!medindo" @click="medir">Medir na minha build</button>
          <template v-else><span class="muted">{{ prog?.phase }} {{ prog ? `${prog.done} de ${prog.total}` : '' }}{{ prog?.etaSec ? `, faltam ${prog.etaSec} s` : '' }}</span> <button @click="pararMedida">Parar</button></template>
        </div>
        <p v-if="medidaOk" class="muted mini">Ganho de mais uma runa em <strong>{{ medidaOk.item }}</strong>, que você usa hoje. Não desconta a runa que já está no encaixe e não conta as linhas Bonded.{{ medidaOk.parou ? ' Medida parada antes do fim.' : '' }}</p>
        <div class="mods runas">
          <div v-for="x in runasVistas" :key="x.r.id" class="runa" :class="{ on: quantas(x.r.id) }">
            <button class="mini" :disabled="!cabeRuna(x.r.id)" :aria-label="`pôr ${x.r.n[0]}`" @click="runas = [...runas, x.r.id]">+</button>
            <button v-if="quantas(x.r.id)" class="mini" :aria-label="`tirar ${x.r.n[0]}`" @click="tirarRuna(x.r.id)">−{{ quantas(x.r.id) > 1 ? ` (${quantas(x.r.id)})` : '' }}</button>
            <span><strong>{{ x.r.n[0] }}</strong> <span class="muted mini">{{ x.r.k }}{{ x.r.q ? ` · nível ${x.r.q}` : '' }}{{ x.r.l ? ` · limite ${x.r.l}${x.r.lt ? ` (${x.r.lt})` : ''}` : '' }}{{ x.r.presa ? ' · não sai do encaixe' : '' }}</span><br />
              {{ x.t.join(' / ') || 'só efeito Bonded' }}<span v-if="x.b.length" class="muted mini"> · Bonded (só Shaman): {{ x.b.join(' / ') }}</span></span>
            <span class="mini medida">{{ textoMedida(x.r.id) }}</span>
            <span class="n">{{ preco(x.r.n[0]) !== undefined ? `${numEx(preco(x.r.n[0])!)} ex` : 'preço: sem dado' }}</span>
          </div>
        </div>
      </template>
      <ul v-if="problemas.length" class="erro"><li v-for="p in problemas" :key="p">{{ p }}</li></ul>
    </template>

    <div v-if="custoDasRunas" class="cam">
      <div class="topo"><strong>Runas do alvo</strong><span>{{ custoDasRunas.total !== undefined ? `${numEx(custoDasRunas.total)} ex` : 'total: sem dado' }}</span>
        <button v-if="!mods.length" @click="seguir('soRunas')">Acompanhar no jogo</button></div>
      <table><tbody>
        <tr v-for="l in custoDasRunas.linhas" :key="l.nome"><td>{{ l.vezes > 1 ? `${l.vezes}× ` : '' }}{{ l.nome }}</td><td class="n">{{ l.preco !== undefined ? `${numEx(l.preco * l.vezes)} ex` : 'sem dado' }}</td><td class="muted">{{ l.porque }}</td></tr>
        <tr class="opc"><td>Artificer's Orb, por encaixe que faltar</td><td class="n">{{ preco(`Artificer's Orb`) !== undefined ? `${numEx(preco(`Artificer's Orb`)!)} ex` : 'sem dado' }}</td><td class="muted">abre 1 encaixe</td></tr>
      </tbody></table>
      <p v-if="mods.length" class="muted mini">As runas custam o mesmo no item feito e no comprado, por isso ficam fora da comparação abaixo.</p>
    </div>

    <details v-if="genesis" class="cam">
      <summary>Outro caminho: Genesis Tree ({{ genesis.presente }})</summary>
      <p class="muted mini">Nós da árvore que ajudam cada mod, com o texto do jogo. É só indicação: a base e o mod exatos que nascem continuam na sorte, e esse custo é sem dado.</p>
      <div v-for="g in genesis.mods" :key="g.mod" class="gen"><strong>{{ g.mod }}</strong>
        <div v-for="n in g.nos" :key="n.n + n.t"><span :class="{ garante: !n.l }">{{ n.n }}</span> <span class="muted">{{ n.t }}</span></div></div>
    </details>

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
          <span>{{ k.sorte.length || k.osso ? `${mods.length - k.sorte.length - (k.osso ? 1 : 0)} de ${mods.length} mods garantidos` : 'tudo garantido' }}</span>
          <button @click="seguindo(k) ? seguir() : seguir(k)">{{ seguindo(k) ? 'Parar' : 'Acompanhar no jogo' }}</button></div>
        <div class="ver" :class="cor[comparar(k, prontoEx, num(precoBase)).veredito]">{{ comparar(k, prontoEx, num(precoBase)).texto }}</div>
        <table>
          <tbody>
            <tr v-for="p in k.certos" :key="p.nome"><td>{{ p.nome }}</td><td class="n">{{ p.preco !== undefined ? `${numEx(p.preco)} ex` : 'sem dado' }}</td><td class="muted">{{ p.porque }}</td></tr>
            <tr class="soma"><td>Passos certos</td><td class="n">{{ k.custoCerto !== undefined ? `${numEx(k.custoCerto)} ex` : 'sem dado' }}</td><td /></tr>
            <template v-if="k.osso">
              <tr><td>{{ k.osso.osso.nome }}</td><td class="n">{{ k.osso.osso.preco !== undefined ? `${numEx(k.osso.osso.preco)} ex` : 'sem dado' }}</td>
                <td class="muted">1 por item, para <strong>{{ k.osso.texto }}</strong>: esta base aceita {{ k.osso.tipos }} tipos de mod profanado deste lado; o que aparece para escolher é sem dado</td></tr>
              <tr v-for="p in k.osso.pressagios" :key="p.nome" class="opc"><td>+ {{ p.nome }} (opcional)</td><td class="n">{{ p.preco !== undefined ? `${numEx(p.preco)} ex` : 'sem dado' }}</td><td class="muted">{{ p.porque }}</td></tr>
            </template>
            <template v-for="s in k.sorte" :key="s.mod">
              <tr><td>{{ s.moeda.nome }}</td><td class="n">{{ s.moeda.preco !== undefined ? `${numEx(s.moeda.preco)} ex` : 'sem dado' }}</td>
                <td class="muted">por uso, para <strong>{{ s.texto }}</strong>: {{ s.tipos }} tipos de mod podem vir, chance sem dado</td></tr>
              <tr class="opc"><td>+ {{ s.pressagio.nome }} (opcional)</td><td class="n">{{ s.custoCom !== undefined ? `${numEx(s.custoCom)} ex` : 'sem dado' }}</td>
                <td class="muted">moeda e presságio, por uso: só {{ s.lado === 'P' ? 'prefixo' : 'sufixo' }}, {{ s.tiposCom }} tipos<span v-if="usosCom(k, s.mod) !== undefined" class="usos"> · cabem até {{ usosCom(k, s.mod) }} uso(s) assim</span></td></tr>
            </template>
          </tbody>
        </table>
      </div>
      <p class="muted mini">Preços em exalted, média da última hora do câmbio oficial. Regras e mods: {{ c?.dados.fonte }}.</p>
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
.runas { max-height: 360px; }
.runa { display: grid; grid-template-columns: auto auto 1fr auto auto; gap: 8px; align-items: center; padding: 3px 6px; border-left: 2px solid transparent; }
.runa > span:nth-last-child(3) { grid-column: 3; }
.runa.on { border-color: var(--ouro); }
.runa .n { white-space: nowrap; }
.gen { margin: 6px 0; }
.garante { color: #3ccf6e; }
.medida { color: #e8c77a; }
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
