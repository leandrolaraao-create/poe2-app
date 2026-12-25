<script setup lang="ts">
import { enTag } from '@shared/gameTerms'
// Correção 15 (Leandro 13/12, prioridade alta): modo guiado "Meu personagem".
// Quatro campos (personagem, skill, encaixes de suporte, prioridade) e um botão. Por trás usa as mesmas funções da
// aba Montar build (suportes automáticos e árvore automática), sem nada novo nas contas. O resto fica em "Avançado".
import { computed, onMounted, ref, watch } from 'vue'
import type { ClassList, GemGroups, TreeState, TreeMetas } from '@shared/montar'
import type { GemCatalog, GemInfo } from '@shared/engine'
import type { ImportResult } from '@shared/ipc'
import type { AutoResult } from '@shared/itemAuto'
import type { TreeAutoResult } from '@shared/treeAuto'
import { gemPt } from '@shared/gemNames'
import { gameNum } from '@shared/numFormat'
import { nodeLabel } from '@shared/treeRank'
import { motivoPt } from '@shared/motivoPt'

const props = defineProps<{ hasBuild: boolean; level?: number; source?: string; podeVoltar?: boolean }>()
const emit = defineEmits<{ (e: 'build', r: ImportResult): void; (e: 'avancado'): void }>()

const modo = ref<'carregado' | 'novo'>(props.hasBuild ? 'carregado' : 'novo')
const classes = ref<ClassList>()
const classId = ref<number>()
const nivel = ref(props.level ?? 1)
const nivelAtual = () => (modo.value === 'novo' ? nivel.value : props.level ?? nivel.value)
const catalog = ref<GemCatalog>()
const skillId = ref('')
const encaixes = ref(2)
const prioridade = ref<'dano' | 'equilibrio' | 'defesa'>('equilibrio')
const PESO_DANO = { dano: 80, equilibrio: 50, defesa: 20 } as const

const busy = ref(false)
const fase = ref('')
const erro = ref('')
type Linha = { o: string; porque: string }
type Saida = { skill: string; suportes: Linha[]; arvore: Linha[]; fimDps?: number; fimEhp?: number; aviso?: string; desligada?: string; arma?: string }
const saida = ref<Saida>()

const clsName = (c: { name: string; pt?: string }) => c.pt ?? `${c.name} (en)`
const arr = <T>(v: T[] | Record<string, never> | undefined): T[] => (Array.isArray(v) ? v : [])
// só as skills que dá para usar agora (nível e atributos), como na aba Montar build com "mostrar travadas" desligado
const skills = computed(() => arr<GemInfo>(catalog.value?.actives).filter((g) => (g.tier ?? 0) >= 1 && g.usable).sort((a, b) => (gemPt(a.name) ?? '').localeCompare(gemPt(b.name) ?? '')))

async function lerCatalogo(): Promise<void> {
  const r = await window.app.gemCatalog()
  if (r.ok) catalog.value = r.value
}
onMounted(async () => {
  const c = await window.app.montarClasses()
  if (c.ok) { classes.value = c.value; classId.value = c.value.current.classId ?? c.value.classes[0]?.id }
  if (props.hasBuild) await lerCatalogo()
})

// a build chega depois de a aba abrir (importar o personagem): passa a usar a carregada e lê as habilidades dela
watch(() => props.hasBuild, async (tem, antes) => {
  if (tem && !antes && !busy.value) { modo.value = 'carregado'; await lerCatalogo() }
})

async function comecar(): Promise<void> {
  if (classId.value === undefined) return
  busy.value = true
  erro.value = ''
  saida.value = undefined
  try {
    const r = await window.app.montarNova(classId.value, 0, nivel.value)
    if (!r.ok) { erro.value = r.error; return }
    emit('build', r.value)
    skillId.value = ''
    await lerCatalogo()
  } finally { busy.value = false }
}

const pct = (a?: number, b?: number) => (a && b !== undefined && a > 0 ? `${b >= a ? '+' : ''}${Math.round(((b - a) / a) * 100)}%` : 'sem dado')
function porque(antes: { dps?: number; ehp?: number }, depois: { dps?: number; ehp?: number }, meta: boolean): string {
  const partes = [`dano ${pct(antes.dps, depois.dps)}`, `vida efetiva ${pct(antes.ehp, depois.ehp)}`]
  return meta ? `faltava resistência ou atributo; ${partes.join(', ')}` : partes.join(', ')
}
const dps0 = (d?: (number | false)[]) => (typeof d?.[0] === 'number' ? d[0] : undefined)

async function montar(): Promise<void> {
  const g = skills.value.find((x) => x.id === skillId.value)
  if (!g) return
  busy.value = true
  erro.value = ''
  saida.value = undefined
  try {
    // suportes de linhagem ficam de fora: caem só no fim do jogo; quem tem um põe pela aba Montar build
    // prioridade = pesos da nota (Critérios)
    const st = await window.app.getSettings()
    await window.app.setSettings({ ...JSON.parse(JSON.stringify(st)), notaObjetivo: 'personalizado', notaPesoDano: PESO_DANO[prioridade.value] })
    const metas: TreeMetas = { res: ['Fire', 'Cold', 'Lightning'] }

    fase.value = 'pondo a skill'
    const r = await window.app.montarGrupo(null, [{ id: g.id, level: g.level ?? 1, quality: 0 }])
    if (!r.ok) { erro.value = r.error; return }
    const gr = await window.app.montarGemas()
    if (!gr.ok) { erro.value = gr.error; return }
    const grupo = (gr.value as GemGroups).groups.filter((x) => x.gems.some((y) => y.id === g.id)).pop()
    if (!grupo) { erro.value = 'não achei o grupo da skill depois de pôr'; return }
    const sm = await window.app.setMainSkill(grupo.index, 1)
    emit('build', sm.ok ? { ...r.value, summary: sm.value } : r.value)
    // correção 11: a skill pede um tipo de arma e a build não tem: põe a base comum do tipo, e diz qual
    let armaPosta = ''
    let erroArma = ''
    const desl = sm.ok ? sm.value.mainSkill?.disableReason : undefined
    if (desl && g.weaponTypes?.length && /weapon/i.test(desl)) {
      const ar = await window.app.montarArmaBase([...g.weaponTypes], nivelAtual())
      if (ar.ok) { armaPosta = ar.value.name; emit('build', ar.value.build) }
      else erroArma = ar.error
    }
    const tracks = [{ group: grupo.index, active: 1 }]
    const out: Saida = { skill: gemPt(g.name) ?? g.name, suportes: [], arvore: [], arma: armaPosta, aviso: erroArma ? `Não consegui pôr uma arma base: ${erroArma}` : undefined }

    fase.value = 'escolhendo os suportes'
    const a = await window.app.autoItens({ tracks, metas, supports: { slots: encaixes.value, keep: false, keepIds: [], linhagem: false, subirTier: true } } as never)
    if (!a.ok) { erro.value = a.error; return }
    const res = a.value as AutoResult & { before: Record<string, number>; beforeDps: (number | false)[] }
    let antes = { dps: dps0(res.beforeDps), ehp: res.before.TotalEHP }
    for (const p of res.suportes?.passos ?? []) {
      const depois = { dps: dps0(p.dps), ehp: p.after.TotalEHP }
      out.suportes.push({ o: gemPt(p.name) ?? p.name, porque: porque(antes, depois, p.modo === 'meta') })
      antes = depois
    }
    if (res.suportes?.passos.length) {
      const lista = res.suportes.passos.map((p) => {
        const t = res.suportes?.trocasTier?.find((tt) => tt.de === p.id)
        return t ? { id: t.id, level: t.level } : { id: p.id, level: p.level }
      })
      const ap = await window.app.aplicarAutoItens({ group: grupo.index, supports: lista } as never)
      if (!ap.ok) { erro.value = ap.error; return }
      emit('build', ap.value)
    } else out.suportes.push({ o: 'nenhum', porque: res.suportes?.motivo ?? 'sem dado' })

    fase.value = 'distribuindo os pontos da árvore'
    const tr = await window.app.montarArvore()
    if (!tr.ok) { erro.value = tr.error; return }
    const tree = tr.value as TreeState
    const livres = Math.max(0, tree.points.levelMax - tree.points.used)
    if (livres > 0) {
      const t = await window.app.arvoreAuto(livres, tracks, metas, 3, { ascBudget: 0, maxSwaps: 0, lock: [] })
      if (!t.ok) { erro.value = t.error; return }
      const tres = t.value as TreeAutoResult & { before: Record<string, number>; beforeDps: (number | false)[] }
      const porId = new Map(tree.nodes.map((n) => [n.id, n]))
      antes = { dps: dps0(tres.beforeDps), ehp: tres.before.TotalEHP }
      for (const p of tres.passos) {
        const n = porId.get(p.id)
        const depois = { dps: dps0(p.dps), ehp: p.after.TotalEHP }
        const attrTxt = p.attr ? tree.attributes[p.attr - 1]?.stats.join(' · ') : undefined
        out.arvore.push({ o: p.tipo === 'atributo' ? `Trocar um nó de atributo para ${attrTxt ?? 'sem dado'} (sem gastar ponto, para cumprir o requisito das gemas)` : `${attrTxt ? `Atributo: ${attrTxt}` : n ? nodeLabel(n, tree) : p.name ?? 'sem dado'} (${p.cost} ponto${p.cost > 1 ? 's' : ''})`, porque: porque(antes, depois, p.modo === 'meta') })
        antes = depois
      }
      out.aviso = tres.avisoCargas
      if (tres.passos.length) {
        const ap = await window.app.montarAplicarPassos(tres.passos.map((p) => ({ id: p.id, ...(p.attr ? { attr: p.attr } : {}), ...(p.tipo === 'atributo' ? { trocaAttr: true } : {}) })), undefined)
        if (!ap.ok) { erro.value = ap.error; return }
        emit('build', ap.value)
        out.fimDps = antes.dps
        out.fimEhp = antes.ehp
        out.desligada = ap.value.summary.mainSkill?.disableReason
      }
    }
    if (out.fimDps === undefined) { out.fimDps = antes.dps; out.fimEhp = antes.ehp }
    saida.value = out
  } catch (e) { erro.value = (e as Error).message } finally { busy.value = false; fase.value = '' }
}
</script>

<template>
  <div class="guiado">
    <h3>Classe e habilidade: o app monta e explica cada escolha</h3>
    <p class="muted mini">Quatro escolhas e um botão. O app escolhe os suportes e os pontos da árvore com o PoB e explica cada escolha. Nos passos seguintes você vê cada parte de perto e ajusta. As opções finas ficam em <a href="#" @click.prevent="emit('avancado')">Avançado (aba Montar build)</a>.</p>

    <div class="campo">
      <b>1. Personagem</b>
      <label><input v-model="modo" type="radio" value="carregado" :disabled="busy || !props.hasBuild" /> o que está carregado<template v-if="props.source"> ({{ props.source }})</template></label>
      <label><input v-model="modo" type="radio" value="novo" :disabled="busy" /> começar um novo</label>
      <span v-if="modo === 'novo'" class="linha">
        <select v-model="classId" :disabled="busy"><option v-for="c in classes?.classes ?? []" :key="c.id" :value="c.id">{{ clsName(c) }}</option></select>
        nível <input v-model.number="nivel" type="number" min="1" max="100" class="num" :disabled="busy" />
        <button :class="{ pri: !props.hasBuild }" :disabled="busy || classId === undefined" @click="comecar">Começar</button>
      </span>
      <span v-if="modo === 'novo' && !skills.length" class="dica mini">Escolha a classe e o nível e clique em <b>Começar</b>. Depois disso a lista de habilidades do passo 2 se abre.</span>
    </div>

    <div class="campo">
      <b>2. Skill principal</b>
      <select v-model="skillId" :disabled="busy || !skills.length">
        <option value="" disabled>{{ skills.length ? 'escolha' : 'primeiro clique em Começar (passo 1)' }}</option>
        <option v-for="g in skills" :key="g.id" :value="g.id">{{ gemPt(g.name) }}{{ g.level ? ` · Nv ${g.level}` : '' }}</option>
      </select>
      <span class="muted mini">só as que o seu nível e os seus atributos liberam agora</span>
    </div>

    <div class="campo">
      <b>3. Encaixes de suporte</b>
      <input v-model.number="encaixes" type="number" min="0" max="5" class="num" :disabled="busy" />
      <span class="muted mini">quantos encaixes a gema da skill tem no jogo (no nível 2 são 2)</span>
    </div>

    <div class="campo">
      <b>4. Prioridade</b>
      <label><input v-model="prioridade" type="radio" value="dano" :disabled="busy" /> dano</label>
      <label><input v-model="prioridade" type="radio" value="equilibrio" :disabled="busy" /> equilíbrio</label>
      <label><input v-model="prioridade" type="radio" value="defesa" :disabled="busy" /> defesa</label>
    </div>

    <button class="principal" :disabled="busy || !skillId" @click="montar">{{ busy ? `Montando: ${fase}…` : 'Montar' }}</button>
    <p v-if="erro" class="erro">{{ erro }}</p>

    <div v-if="saida" class="saida">
      <p><b>{{ saida.skill }}</b>: dano {{ saida.fimDps !== undefined ? gameNum(saida.fimDps) : 'sem dado' }} por segundo, vida efetiva {{ saida.fimEhp !== undefined ? gameNum(saida.fimEhp) : 'sem dado' }}.</p>
      <p v-if="saida.arma">A skill pede uma arma que a build não tinha: o app pôs {{ saida.arma }}{{ enTag() }}, uma base comum sem mods, só para a conta. Troque pela sua arma.</p>
      <p v-if="saida.desligada" class="erro">A skill está desligada no PoB: {{ motivoPt(saida.desligada) }}</p>
      <p v-if="saida.aviso" class="erro">{{ saida.aviso }}</p>
      <p><b>Suportes</b>, na ordem em que o app escolheu (por quê = o que cada um mudou):</p>
      <ol><li v-for="(l, i) in saida.suportes" :key="'s' + i">{{ l.o }}: {{ l.porque }}</li></ol>
      <p><b>Pontos da árvore</b>, na ordem para pegar:</p>
      <ol v-if="saida.arvore.length"><li v-for="(l, i) in saida.arvore" :key="'a' + i">{{ l.o }}: {{ l.porque }}</li></ol>
      <p v-else class="muted mini">nenhum ponto livre para gastar</p>
      <p class="muted mini">Tudo já foi aplicado na build do app. {{ props.podeVoltar ? 'Para desfazer, use "Voltar ao meu personagem" no alto da tela.' : 'Para recomeçar, escolha "começar um novo" e clique em Começar.' }}</p>
    </div>
  </div>
</template>

<style scoped>
.guiado { display: flex; flex-direction: column; gap: 10px; max-width: 760px; }
.campo { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.campo > b { min-width: 170px; }
.linha { display: inline-flex; gap: 6px; align-items: center; }
.num { width: 4.5rem; }
.dica { flex-basis: 100%; color: var(--ouro-claro); }
.principal { align-self: flex-start; font-size: 1.05rem; padding: 6px 18px; }
.saida ol { margin: 4px 0 8px 1.2rem; }
</style>
