<script setup lang="ts">
import { enTag } from '@shared/gameTerms'
import { focoNome } from '@shared/foco'
// Fase 12a/12b: montagem manual (escopo do Leandro, 10/12/2026: em duas partes; 12b = árvore por busca e lista).
// Cada mudança vai para o motor do PoB e passa a valer no app inteiro, até a próxima importação.
import { computed, onMounted, ref, watch } from 'vue'
import Pacotes from './Pacotes.vue'
import type { ClassList, GemEdit, GemGroup, GemGroups, TreeNode, TreeState } from '@shared/montar'
import type { SkillRef } from '@shared/ascRank'
import ArvoreAuto from './ArvoreAuto.vue'
import ArvoreSolver from './ArvoreSolver.vue'
import Referencia from './Referencia.vue'
import SuportesItensAuto from './SuportesItensAuto.vue'
import type { Travas } from './PecasChave.vue'
import type { TreeMetas } from '@shared/montar'
import { nodeLabel, passaLimite, pequeno, searchNodes, treeRows, type TreeRow } from '@shared/treeRank'
import { notaCurta, pctTxt, type Pesos } from '@shared/nota'
import type { EquippedSlot, GemCatalog, GemInfo } from '@shared/engine'
import type { ImportResult, Result } from '@shared/ipc'
import { gemPt } from '@shared/gemNames'
import { SLOT_PT } from '@shared/sealFormat'

const props = defineProps<{ hasBuild: boolean; level?: number; source?: string; skills: SkillRef[]; pesos: Pesos; foco?: string; temPersonagem?: boolean; podeVoltar?: boolean }>()
const emit = defineEmits<{ (e: 'build', r: ImportResult): void }>()

const busy = ref(false)
const error = ref('')
const ok = ref('')
const classes = ref<ClassList>()
const classId = ref<number>()
const ascId = ref(0)
// correção 2: "Começar" parte do nível da build atual, e o aviso de uma ação antiga some quando a build muda
const newLevel = ref(props.level ?? 1)
const level = ref(props.level ?? 1)
watch(() => props.level, (v) => { if (v) { level.value = v; newLevel.value = v } })
watch(() => props.source, () => (ok.value = ''))
const groups = ref<GemGroups>()
const catalog = ref<GemCatalog>()
const items = ref<EquippedSlot[]>([])
const itemText = ref('')
const itemSlot = ref('Weapon 1')
const code = ref('')
const newActive = ref('')
/** edição local de cada grupo antes de salvar */
const edits = ref<Record<number, GemEdit[]>>({})
const addSup = ref<Record<number, string>>({})

const arr = <T>(v: T[] | Record<string, never> | undefined): T[] => (Array.isArray(v) ? v : [])
const cls = computed(() => classes.value?.classes.find((c) => c.id === classId.value))
const clsName = (c: { name: string; pt?: string }) => c.pt ?? `${c.name} (en)`
// correções 9 e 12: as que dá para usar agora primeiro; com "mostrar todas" desligado, só elas
const todasGemas = ref(false)
const ordem = (a: GemInfo, b: GemInfo) => Number(!!b.usable) - Number(!!a.usable) || (gemPt(a.name) ?? '').localeCompare(gemPt(b.name) ?? '')
const actives = computed(() => arr<GemInfo>(catalog.value?.actives).filter((g) => (g.tier ?? 0) >= 1 && (todasGemas.value || g.usable)).sort(ordem))
const supports = computed(() => arr<GemInfo>(catalog.value?.supports).filter((g) => (g.tier ?? 0) >= 1 && (todasGemas.value || g.usable)).sort(ordem))
const gemById = computed(() => new Map([...actives.value, ...supports.value].map((g) => [g.id, g])))
const nomeGema = (id?: string, name?: string) => gemPt(gemById.value.get(id ?? '')?.name ?? name) ?? 'sem dado'
const ATTR_PT: Record<string, string> = { str: 'Força', dex: 'Destreza', int: 'Inteligência' }
const faltaTxt = (g: GemInfo) => Object.entries(g.missing ?? {}).filter(([, v]) => v).map(([k, v]) => `faltam ${v} de ${ATTR_PT[k] ?? k}`).join(', ')
const gemLabel = (g: GemInfo) => `${gemPt(g.name)}${g.usable ? (g.level ? ` · Nv ${g.level}` : '') : g.needLevel ? ` · 🔒 Nv ${g.needLevel}` : ` · 🔒 ${faltaTxt(g) || 'sem dado'}`}`
const SLOTS = ['Weapon 1', 'Weapon 2', 'Helmet', 'Body Armour', 'Gloves', 'Boots', 'Amulet', 'Ring 1', 'Ring 2', 'Belt']
const slotPt = (s: string) => SLOT_PT[s] ?? s

async function call<T>(p: Promise<Result<T>>, msg?: string): Promise<T | undefined> {
  busy.value = true
  error.value = ''
  ok.value = ''
  try {
    const r = await p
    if (!r.ok) { error.value = r.error; return undefined }
    if (msg) ok.value = msg
    return r.value
  } catch (e) {
    error.value = (e as Error).message
    return undefined
  } finally {
    busy.value = false
  }
}
async function reload(): Promise<void> {
  if (!props.hasBuild) return
  // a classe da build de agora fica escolhida em "Começar" (antes ficava a de quando o app abriu)
  void window.app.montarClasses().then((r) => { if (r.ok) { classes.value = r.value; classId.value = r.value.current.classId ?? classId.value; ascId.value = 0 } })
  const [g, c, i, t] = await Promise.all([window.app.montarGemas(), window.app.gemCatalog(), window.app.montarItens(), window.app.montarArvore()])
  if (t.ok) tree.value = t.value
  ganhos.value = undefined
  if (g.ok) {
    groups.value = g.value
    edits.value = Object.fromEntries(arr(g.value.groups).map((x) => [x.index, arr(x.gems).filter((y) => y.id).map((y) => ({ id: y.id!, level: y.level ?? 1, quality: y.quality ?? 0 }))]))
  }
  if (c.ok) catalog.value = c.value
  if (i.ok) items.value = arr(i.value)
}
async function applied(r: ImportResult | undefined): Promise<void> {
  if (!r) return
  versao.value++
  emit('build', r)
  await reload()
}
onMounted(async () => {
  const c = await window.app.montarClasses()
  if (c.ok) {
    classes.value = c.value
    classId.value = c.value.current.classId ?? c.value.classes[0]?.id
  }
  await reload()
})
watch(() => props.hasBuild, () => void reload())
// correção 14: trocar a habilidade principal no painel muda o grupo PRINCIPAL
watch(() => props.skills.map((s) => `${s.group}.${s.active}`).join(), () => void reload())

const criar = async () => applied(await call(window.app.montarNova(classId.value!, ascId.value, newLevel.value), 'Build nova criada.'))
const nivel = async () => applied(await call(window.app.montarNivel(level.value), `Nível ${level.value}.`))
// cópia simples: objeto reativo do Vue não passa para o app (contextBridge)
const plainGems = (l: GemEdit[]) => l.map((x) => ({ id: x.id, level: Number(x.level) || 1, quality: Number(x.quality) || 0 }))
const salvarGrupo = async (g: GemGroup) => applied(await call(window.app.montarGrupo(g.index, plainGems(edits.value[g.index] ?? [])), 'Grupo salvo.'))
const tirarGrupo = async (g: GemGroup) => applied(await call(window.app.montarTirarGrupo(g.index), 'Grupo tirado.'))
async function novoGrupo(): Promise<void> {
  const g = gemById.value.get(newActive.value)
  if (!g) return
  await applied(await call(window.app.montarGrupo(null, [{ id: g.id, level: g.level ?? 1, quality: 0 }]), `${gemPt(g.name)} adicionada.`))
  newActive.value = ''
}
function poeSuporte(gi: number): void {
  const g = gemById.value.get(addSup.value[gi] ?? '')
  if (!g) return
  ;(edits.value[gi] ??= []).push({ id: g.id, level: g.level ?? 1, quality: 0 })
  addSup.value[gi] = ''
}
const tiraGema = (gi: number, i: number) => edits.value[gi]?.splice(i, 1)
async function equipar(): Promise<void> {
  const r = await call(window.app.montarEquipar(itemText.value, itemSlot.value), `Item equipado em ${slotPt(itemSlot.value)}.`)
  if (r) itemText.value = ''
  await applied(r)
}
const tirarItem = async (slot: string) => applied(await call(window.app.montarTirarItem(slot), `${slotPt(slot)} vazio.`))
async function exportar(): Promise<void> {
  const c = await call(window.app.montarExportar(), 'Código copiado para a área de transferência.')
  if (c) code.value = c
}
const voltar = async () => applied(await call(window.app.montarVoltar(), 'De volta à build importada.'))
// ---- 12b: árvore passiva
const tree = ref<TreeState>()
// 15c: metas vindas da build de referência e um contador que muda a cada mudança da build (para a comparação saber)
const metasRef = ref<{ metas: TreeMetas; n: number }>()
const versao = ref(0)
const usarMetas = (m: TreeMetas) => (metasRef.value = { metas: m, n: (metasRef.value?.n ?? 0) + 1 })
// 15e: peças-chave travadas (vale até fechar o app; voltar à build importada não destrava sozinho)
const travas = ref<Travas>({ nos: [], slots: [], suportes: [], gemas: [] })
function travar(t: Travas): void {
  const v = travas.value
  for (const n of t.nos) if (!v.nos.some((x) => x.id === n.id)) v.nos.push(n)
  for (const s of t.slots) { v.slots = v.slots.filter((x) => x.slot !== s.slot); v.slots.push(s) }
  for (const g of t.suportes) if (!v.suportes.some((x) => x.id === g.id)) v.suportes.push(g)
  for (const g of t.gemas ?? []) if (!(v.gemas ??= []).some((x) => x.id === g.id)) v.gemas.push(g)
}
const destravar = (k: keyof Travas, i: number) => travas.value[k]?.splice(i, 1)
const temTravas = computed(() => travas.value.nos.length + travas.value.slots.length + travas.value.suportes.length + (travas.value.gemas?.length ?? 0) > 0)
const busca = ref('')
const filtro = ref<'pegar' | 'pegos' | 'todos'>('pegar')
const MAX = 20
const achados = computed(() => (tree.value ? searchNodes(tree.value, busca.value, filtro.value) : []))
const primeiros = computed(() => achados.value.slice(0, MAX))
const ganhos = ref<TreeRow[]>()
watch(primeiros, () => (ganhos.value = undefined))
// com o ganho calculado, a lista fica na ordem da melhor nota de cada nó (skill X); sem dado no fim
const melhor = (id: number) => Math.max(-Infinity, ...(porNo.value.get(id) ?? []).map((r) => r.nota[0]?.valor ?? -Infinity))
const mostrados = computed(() => (ganhos.value ? [...primeiros.value].sort((a, b) => melhor(b.id) - melhor(a.id)) : primeiros.value))
const porNo = computed(() => {
  const m = new Map<number, TreeRow[]>()
  for (const r of ganhos.value ?? []) (m.get(r.id) ?? m.set(r.id, []).get(r.id)!).push(r)
  return m
})
const pegos = computed(() => (tree.value?.nodes ?? []).filter((n) => n.alloc))
const pegosGrandes = computed(() => pegos.value.filter((n) => n.type === 'Notable' || n.type === 'Keystone' || n.ascendancy || n.type === 'Socket'))
const pegosAtributo = computed(() => pegos.value.filter((n) => n.attribute))
const contaAttr = computed(() => [1, 2, 3, 4, 5, 6].map((i) => ({ i, c: pegosAtributo.value.filter((n) => n.attr === i).length })).filter((x) => x.c).map((x) => `${attrNome(x.i)} ×${x.c}`).join(', '))
const pegosPequenos = computed(() => pegos.value.filter((n) => !pegosGrandes.value.includes(n) && !n.attribute))
const skillNome = (s?: SkillRef) => (s ? gemPt(s.name) ?? s.name : '')
// opções do nó de atributo que dá para escolher agora (1 a 3 sempre; 4 a 6 da 1.0.1 só com o nó que libera)
const attrIdx = computed(() => { const a = tree.value?.attributes ?? []; const l = a.map((x, k) => (x.liberada === false ? 0 : k + 1)).filter((k) => k); return l.length ? l : [1, 2, 3] })
const attrNome = (i: number) => tree.value?.attributes[i - 1]?.stats.join(' · ') ?? `opção ${i}`
const efeitos = (n: TreeNode) => (n.statsPt?.length ? n.statsPt : n.stats)
const plainSkills = () => props.skills.map((s) => ({ group: s.group, active: s.active }))
async function calcGanhos(): Promise<void> {
  const g = await call(window.app.montarArvoreGanhos(primeiros.value.map((n) => n.id), plainSkills()))
  if (g) ganhos.value = treeRows(g, { dano: props.pesos.dano, defesa: props.pesos.defesa })
}
const pegar = async (n: TreeNode, attr?: number) => applied(await call(window.app.montarPegar(n.id, attr), `${nodeLabel(n, tree.value)} pego.`))
const tirarNo = async (n: TreeNode) => applied(await call(window.app.montarTirarNo(n.id), `${nodeLabel(n, tree.value)} tirado.`))
const trocaAttr = async (n: TreeNode, attr: number) => applied(await call(window.app.montarAtributo(n.id, attr), 'Atributo trocado.'))
const porId = computed(() => new Map((tree.value?.nodes ?? []).map((n) => [n.id, n])))
// nó do caminho: nome em pt ou efeito; nó de atributo no caminho fica com a mesma escolha (como o PoB faz ao pegar)
function nomeId(id: number, attr?: number): string {
  const n = porId.value.get(id)
  if (!n) return 'sem dado'
  if (n.attribute && !n.alloc) return attr ? `Atributo: ${attrNome(attr)}` : 'Nó de atributo'
  return nodeLabel(n, tree.value)
}
const pct = (v?: number) => (v === undefined ? 'sem dado' : pctTxt(v))
const pts = (r: TreeRow) => r.op === 'pegar' ? `gasta ${r.points}` : `devolve ${r.points}${r.ascPoints ? ` + ${r.ascPoints} da ascensão` : ''}`

const mudou = (g: GemGroup) => JSON.stringify(edits.value[g.index] ?? []) !== JSON.stringify(arr(g.gems).filter((y) => y.id).map((y) => ({ id: y.id, level: y.level ?? 1, quality: y.quality ?? 0 })))
// U4 (simplificação 24/12): as seções abrem com um clique no título e o app lembra quais ficaram abertas
const abertas = ref<string[]>(JSON.parse(localStorage.getItem('montarAbertas') ?? '[]') as string[])
const fechado = (t: string) => !abertas.value.includes(t)
function alternar(t: string): void {
  abertas.value = fechado(t) ? [...abertas.value, t] : abertas.value.filter((x) => x !== t)
  localStorage.setItem('montarAbertas', JSON.stringify(abertas.value))
}
</script>

<template>
  <section class="mt">
    <h2>Montar build</h2>
    <p class="destaque">
      Monte uma build do zero ou mude a build atual: gemas, itens e nível. Cada mudança é calculada pelo PoB e passa a
      valer no <b>app inteiro</b> (selo, rankings, otimizador) até você importar de novo{{ props.podeVoltar ? ' ou voltar à build importada' : '' }}.
    </p>
    <p class="muted">Foco do dano nas funções automáticas: <b>{{ focoNome(props.foco) }}</b> (muda na aba Critérios).</p>
    <p v-if="error" class="erro">{{ error }}</p>
    <p v-if="ok" class="ganho">✓ {{ ok }}</p>

    <div class="card">
      <h3>Começar</h3>
      <div class="opts">
        <label>Classe
          <select v-model.number="classId" :disabled="busy" @change="ascId = 0">
            <option v-for="c in classes?.classes ?? []" :key="c.id" :value="c.id">{{ clsName(c) }}</option>
          </select>
        </label>
        <label>Ascensão
          <select v-model.number="ascId" :disabled="busy">
            <option :value="0">sem ascensão</option>
            <option v-for="a in cls?.ascendancies ?? []" :key="a.id" :value="a.id">{{ a.name }}{{ enTag() }}</option>
          </select>
        </label>
        <label>Nível <input v-model.number="newLevel" type="number" min="1" max="100" :disabled="busy" /></label>
        <button :disabled="busy || classId === undefined" @click="criar">Criar build nova</button>
      </div>
      <p class="muted mini">A build nova substitui a atual no app. <template v-if="props.podeVoltar">"Voltar à build importada" desfaz. </template>Nome da classe em português só quando o jogo tem a tradução oficial; as ascensões ficam em inglês (sem fonte oficial).</p>
      <div v-if="props.hasBuild" class="opts">
        <span class="muted">Agora: {{ props.source }}</span>
        <button v-if="props.podeVoltar" :disabled="busy" @click="voltar">Voltar à build importada</button>
      </div>
    </div>

    <!-- 0.1.76: a referência aparece também sem build (um .build do guia pode virar a build da pessoa) -->
    <Referencia :skills="props.skills" :versao="versao" :has-build="props.hasBuild" :tem-personagem="props.temPersonagem" @metas="usarMetas" @build="applied" @travas="travar" />
    <template v-if="props.hasBuild">
      <div class="card" :class="{ fechado: fechado('Nível do personagem') }">
        <h3 class="dobra" @click="alternar('Nível do personagem')">{{ fechado('Nível do personagem') ? '▸' : '▾' }} Nível do personagem</h3>
        <div class="opts">
          <input v-model.number="level" type="number" min="1" max="100" :disabled="busy" />
          <button :disabled="busy || level === props.level" @click="nivel">Aplicar</button>
        </div>
      </div>

      <div class="card" :class="{ fechado: fechado('Pacotes') }">
        <h3 class="dobra" @click="alternar('Pacotes')">{{ fechado('Pacotes') ? '▸' : '▾' }} Pacotes (escalonador + conversor)</h3>
        <Pacotes :skills="props.skills" aplicar @build="applied" @travas="travar" />
      </div>
      <div v-if="temTravas" class="card">
        <h3>Peças travadas</h3>
        <p class="muted mini">A árvore automática não tira estes nós nas trocas; os itens e suportes automáticos não mexem nestas partes e suportes. ✕ destrava.</p>
        <div class="gems">
          <span v-for="(n, i) in travas.nos" :key="'n' + n.id" class="chip">🔒 {{ n.nome }}<a href="#" title="destravar" @click.prevent="destravar('nos', i)">✕</a></span>
          <span v-for="(s, i) in travas.slots" :key="'s' + s.slot" class="chip">🔒 {{ s.nome }}<a href="#" title="destravar" @click.prevent="destravar('slots', i)">✕</a></span>
          <span v-for="(g, i) in travas.suportes" :key="'g' + g.id" class="chip">🔒 {{ g.nome }}<a href="#" title="destravar" @click.prevent="destravar('suportes', i)">✕</a></span>
          <span v-for="(g, i) in travas.gemas ?? []" :key="'k' + g.id" class="chip">🔒 {{ g.nome }}<a href="#" title="destravar" @click.prevent="destravar('gemas', i)">✕</a></span>
        </div>
      </div>

      <div class="card" :class="{ fechado: fechado('Árvore passiva') }">
        <h3 class="dobra" @click="alternar('Árvore passiva')">{{ fechado('Árvore passiva') ? '▸' : '▾' }} Árvore passiva</h3>
        <p v-if="tree" class="opts">
          <span>Pontos: <b :class="{ perda: tree.points.used > tree.points.usedMax }">{{ tree.points.used }}</b> de {{ tree.points.usedMax }}</span>
          <span>Ascensão: <b :class="{ perda: tree.points.ascUsed > tree.points.ascMax }">{{ tree.points.ascUsed }}</b> de {{ tree.points.ascMax }}</span>
          <span class="muted">Conjunto de armas: {{ tree.points.weaponSet1 }} e {{ tree.points.weaponSet2 }} de {{ tree.points.weaponSetMax }}</span>
        </p>
        <p class="muted mini">Os limites são os do aviso do PoB. O app pega nós na árvore normal (não no conjunto de armas). Pegar um nó pega o caminho mais curto até ele, como no PoB; tirar um nó tira junto o que só se liga por ele.</p>
        <div class="opts">
          <input v-model="busca" type="text" class="busca" placeholder="Buscar nó: nome ou efeito (ex.: mana, raio, atributo)" :disabled="busy" />
          <select v-model="filtro" :disabled="busy">
            <option value="pegar">dá para pegar</option><option value="pegos">já pegos</option><option value="todos">todos</option>
          </select>
          <button :disabled="busy || !mostrados.length" @click="calcGanhos">Calcular ganho dos {{ mostrados.length }} mostrados</button>
        </div>
        <p v-if="busca.trim()" class="muted mini">{{ achados.length }} nó(s){{ achados.length > MAX ? `; mostrando os ${MAX} mais perto` : '' }}. Nome em português só dos notáveis (lista oficial do trade); os outros aparecem pelo efeito.
          <template v-if="ganhos && props.skills.length">Dano de {{ props.skills.map(skillNome).join(' e ') }}; nota pelo objetivo da aba Critérios.</template></p>
        <table v-if="mostrados.length" class="arv">
          <template v-for="n in mostrados" :key="n.id">
            <tr :class="{ pego: n.alloc }">
              <td><b>{{ nodeLabel(n, tree) }}</b><span v-if="n.ascendancy" class="tag">ascensão</span><span v-if="n.type === 'Keystone'" class="tag">chave</span>
                <div v-if="!pequeno(n) && !n.attribute" class="muted mini">{{ efeitos(n).join(' · ') || 'sem efeito listado' }}</div></td>
              <td class="muted">{{ n.alloc ? 'pego' : n.dist !== undefined ? `${n.dist} ponto(s)` : 'sem caminho' }}<div v-if="tree && passaLimite(n, tree)" class="perda mini">passa do limite</div></td>
              <td>
                <template v-if="n.alloc"><button :disabled="busy" class="perda" @click="tirarNo(n)">Tirar</button></template>
                <template v-else-if="n.dist !== undefined && n.attribute">
                  <button v-for="i in attrIdx" :key="i" :disabled="busy" @click="pegar(n, i)">Pegar {{ attrNome(i) }}</button>
                </template>
                <button v-else-if="n.dist !== undefined" :disabled="busy" @click="pegar(n)">Pegar</button>
              </td>
            </tr>
            <tr v-for="(r, j) in porNo.get(n.id) ?? []" :key="`${n.id}-${j}`" class="ganho-linha">
              <td colspan="3">
                <span v-if="r.attr" class="muted">{{ attrNome(r.attr) }}: </span>
                <span>{{ pts(r) }}</span>
                <span v-for="(d, k) in r.dps" :key="k"> · {{ skillNome(props.skills[k]) }} <b :class="{ ganho: (d ?? 0) > 0, perda: (d ?? 0) < 0 }">{{ pct(d) }}</b></span>
                <span> · golpes aguentados <b :class="{ ganho: (r.golpes ?? 0) > 0, perda: (r.golpes ?? 0) < 0 }">{{ pct(r.golpes) }}</b></span>
                <span v-if="r.nota[0]"> · <b>{{ notaCurta(r.nota[0]) }}</b></span>
                <div v-if="r.extras.length" class="mini">{{ r.extras.join(' · ') }}</div>
                <div v-for="dp in r.depende ?? []" :key="dp.var" class="mini">depende de <b>{{ dp.rotulo }}</b>: {{ dp.fonte ? `fonte na build: ${dp.fonte}` : 'sem fonte na build (falta uma peça que produza isso)' }}</div>
                <div v-if="r.path.length" class="muted mini">caminho: {{ r.path.length }} nó(s) antes ({{ r.path.map((id) => nomeId(id, r.pathAttr)).join('; ') }})</div>
                <div v-if="r.dependents.length" class="muted mini">sai junto: {{ r.dependents.map((id) => nomeId(id)).join('; ') }}</div>
              </td>
            </tr>
          </template>
        </table>
        <ArvoreAuto v-if="tree" :foco="props.foco" :tree="tree" :skills="props.skills" :metas-ref="metasRef" :lock="travas.nos.map((n) => n.id)" @build="applied" />
        <ArvoreSolver v-if="tree" :foco="props.foco" :tree="tree" :skills="props.skills" :metas-ref="metasRef" :lock="travas.nos.map((n) => n.id)" @build="applied" />
        <details v-if="tree" class="pegos">
          <summary>Nós pegos ({{ pegos.length }})</summary>
          <div class="gems">
            <span v-for="n in pegosGrandes" :key="n.id" class="chip">{{ nodeLabel(n, tree) }}<a href="#" title="tirar" @click.prevent="!busy && tirarNo(n)">✕</a></span>
          </div>
          <details class="pegos">
            <summary>Nós de atributo ({{ pegosAtributo.length }}: {{ contaAttr }})</summary>
            <div v-for="n in pegosAtributo" :key="n.id" class="opts mini">
              <select :value="n.attr" :disabled="busy" @change="trocaAttr(n, Number(($event.target as HTMLSelectElement).value))">
                <option v-for="i in attrIdx" :key="i" :value="i">{{ attrNome(i) }}</option>
              </select>
              <a href="#" title="tirar" @click.prevent="!busy && tirarNo(n)">✕</a>
            </div>
          </details>
          <div class="gems">
            <span v-for="n in pegosPequenos" :key="n.id" class="chip mini">{{ efeitos(n).join(' · ') || nodeLabel(n, tree) }}<a href="#" title="tirar" @click.prevent="!busy && tirarNo(n)">✕</a></span>
          </div>
        </details>
      </div>

      <SuportesItensAuto :foco="props.foco" :skills="props.skills" :items="items" :groups="groups" :level="props.level" :metas-ref="metasRef" :travas="travas" @build="applied" />

      <div class="card" :class="{ fechado: fechado('Gemas') }">
        <h3 class="dobra" @click="alternar('Gemas')">{{ fechado('Gemas') ? '▸' : '▾' }} Gemas</h3>
        <p class="muted mini">Lista de gemas do PoB (só as que caem no jogo), primeiro as que você usa agora, no maior nível que seu nível e seus atributos aguentam. <label><input v-model="todasGemas" type="checkbox" /> mostrar também as travadas</label> (🔒 = nível ou atributo que falta; dá para pôr mesmo assim, e o PoB avisa no painel).</p>
        <div v-for="g in arr(groups?.groups)" :key="g.index" class="grupo">
          <div class="gtop">
            <b>Grupo {{ g.index }}</b>
            <span v-if="g.index === groups?.mainGroup" class="tag">principal</span>
            <span v-if="g.source" class="tag">vem do item</span>
            <span v-if="!g.enabled" class="tag">desligado</span>
          </div>
          <template v-if="g.source">
            <span v-for="(gem, i) in g.gems" :key="i" class="chip">{{ nomeGema(gem.id, gem.name) }} · Nv {{ gem.level ?? '?' }}</span>
            <div class="muted mini">Habilidade que vem do item: muda trocando o item.</div>
          </template>
          <template v-else>
            <div class="gems">
              <span v-for="(gem, i) in edits[g.index] ?? []" :key="i" class="chip">
                {{ i === 0 ? '💎' : '🔗' }} {{ nomeGema(gem.id) }}
                <label>Nv <input v-model.number="gem.level" type="number" min="1" max="40" class="num" /></label>
                <label>Q <input v-model.number="gem.quality" type="number" min="0" max="20" class="num" /></label>
                <a href="#" title="tirar" @click.prevent="tiraGema(g.index, i)">✕</a>
              </span>
            </div>
            <div class="opts">
              <select v-model="addSup[g.index]" :disabled="busy">
                <option value="">+ suporte…</option>
                <option v-for="s in supports" :key="s.id" :value="s.id">{{ gemLabel(s) }}</option>
              </select>
              <button :disabled="!addSup[g.index]" @click="poeSuporte(g.index)">Pôr</button>
              <button :disabled="busy || !mudou(g) || !(edits[g.index] ?? []).length" @click="salvarGrupo(g)">Salvar grupo</button>
              <button :disabled="busy" class="perda" @click="tirarGrupo(g)">Tirar grupo</button>
            </div>
          </template>
        </div>
        <div class="opts">
          <select v-model="newActive" :disabled="busy">
            <option value="">Nova habilidade…</option>
            <option v-for="a in actives" :key="a.id" :value="a.id">{{ gemLabel(a) }}</option>
          </select>
          <button :disabled="busy || !newActive" @click="novoGrupo">Adicionar</button>
        </div>
      </div>

      <div class="card" :class="{ fechado: fechado('Itens') }">
        <h3 class="dobra" @click="alternar('Itens')">{{ fechado('Itens') ? '▸' : '▾' }} Itens</h3>
        <table class="itens">
          <tr v-for="s in items.filter((x) => SLOTS.includes(x.slot))" :key="s.slot">
            <td class="muted">{{ slotPt(s.slot) }}</td>
            <td>{{ s.item ? `${s.item.name ?? ''}${s.item.baseName && s.item.baseName !== s.item.name ? ` (${s.item.baseName})` : ''}` : '— vazio —' }}</td>
            <td><button v-if="s.item" :disabled="busy" @click="tirarItem(s.slot)">Tirar</button></td>
          </tr>
        </table>
        <p class="muted mini">Cole o texto do item (Ctrl+C no jogo, em português ou inglês), escolha onde vai e equipe.</p>
        <textarea v-model="itemText" rows="6" placeholder="Classe do Item: Anéis…" :disabled="busy"></textarea>
        <div class="opts">
          <select v-model="itemSlot" :disabled="busy"><option v-for="s in SLOTS" :key="s" :value="s">{{ slotPt(s) }}</option></select>
          <button :disabled="busy || !itemText.trim()" @click="equipar">Equipar</button>
        </div>
      </div>

      <div class="card" :class="{ fechado: fechado('Exportar') }">
        <h3 class="dobra" @click="alternar('Exportar')">{{ fechado('Exportar') ? '▸' : '▾' }} Exportar</h3>
        <div class="opts"><button :disabled="busy" @click="exportar">Copiar código do PoB</button><span class="muted mini">Cole no Path of Building (Import/Export Build) ou guarde.</span></div>
        <textarea v-if="code" :value="code" rows="3" readonly></textarea>
      </div>
    </template>
  </section>
</template>

<style scoped>
.destaque { border-left: 3px solid #c9a45c; padding-left: 0.6rem; }
.card { border: 1px solid #3a3027; border-radius: 8px; padding: 8px 14px 12px; margin: 12px 0; background: #1c1a1d; }
.card h3 { margin: 4px 0 8px; }
.opts { display: flex; gap: 0.8rem; align-items: center; flex-wrap: wrap; margin: 0.4rem 0; }
.grupo { border-top: 1px dashed #3a3027; padding: 8px 0; }
.gtop { display: flex; gap: 8px; align-items: center; margin-bottom: 4px; }
.gems { display: flex; flex-wrap: wrap; gap: 6px; }
.chip { display: inline-flex; align-items: center; gap: 6px; border: 1px solid #4a3b2a; background: #241f1a; border-radius: 999px; padding: 2px 10px; }
.num { width: 3.2em; }
.tag { border: 1px solid #6b5a3e; color: #e8cd8e; font-size: .75em; padding: 1px 6px; border-radius: 4px; text-transform: uppercase; letter-spacing: .06em; }
.itens td { padding: 2px 12px 2px 0; }
textarea { width: 100%; box-sizing: border-box; }
.ganho { color: #5fd3b5; }
.perda { color: #f2884b; }
.mini { font-size: .85em; }
.busca { min-width: 24em; }
.arv { width: 100%; border-collapse: collapse; }
.arv td { padding: 4px 8px 4px 0; vertical-align: top; border-top: 1px solid #2c2620; }
.arv tr.ganho-linha td { border-top: none; padding-left: 1.2em; }
.arv button { margin-right: 4px; }
.pego b { color: #e8cd8e; }
.pegos summary { cursor: pointer; margin: 8px 0; }
.card.fechado > :not(h3) { display: none; }
.dobra { cursor: pointer; user-select: none; }
</style>
