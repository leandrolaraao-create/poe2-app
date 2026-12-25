<script setup lang="ts">
import { enTag } from '@shared/gameTerms'
import MetasCampos from './MetasCampos.vue'
import { linhaFoco } from '@shared/foco'
// Fase 15d (pedido do Leandro, 10/12/2026): o app escolhe os suportes da habilidade X e os mods de item, com as
// mesmas metas e a mesma nota da árvore automática. Os mods vêm dos dados do jogo que o PoB traz, pelo tier que cabe
// no nível (sem preço: a fase 6 está em stand by). Roda num motor separado; só entra na build com "Aplicar".
import { computed, inject, ref, watch } from 'vue'
import type { AlvoCraft } from '@shared/craft'
import type { GemGroups, TreeMetas } from '@shared/montar'
import type { SkillRef } from '@shared/ascRank'
import type { EquippedSlot } from '@shared/engine'
import type { ImportResult } from '@shared/ipc'
import type { AutoMetas, AutoResult, ModoUnicos } from '@shared/itemAuto'
import { pctDe } from '@shared/modRank'
import { pctTxt } from '@shared/nota'
import { gameNum } from '@shared/numFormat'
import { gemPt } from '@shared/gemNames'
import { SLOT_PT } from '@shared/sealFormat'
import type { Travas } from './PecasChave.vue'

const props = defineProps<{ foco?: string; skills: SkillRef[]; items: EquippedSlot[]; groups?: GemGroups; level?: number; metasRef?: { metas: TreeMetas; n: number }; travas?: Travas }>()
const emit = defineEmits<{ (e: 'build', r: ImportResult): void }>()

// fase 17: o molde vira o alvo da aba Craft
const levarAoCraft = inject<((a: AlvoCraft) => void) | undefined>('levarAoCraft', undefined)
const X = computed(() => props.skills[0])
const skillNome = (s?: SkillRef) => (s ? gemPt(s.name) ?? s.name : '')
const grupoX = computed(() => props.groups?.groups.find((g) => g.index === X.value?.group))
const suportesHoje = computed(() => (grupoX.value?.gems ?? []).filter((g) => g.support))
const fazSup = ref(true)
const nSup = ref(Math.max(1, suportesHoje.value.length))
watch(() => suportesHoje.value.length, (v) => (nSup.value = Math.max(1, v)))
const manter = ref(false)
// E5c: suportes de linhagem (sem preço) e subir o tier na mesma família (ex.: Zênite I -> II)
const linhagem = ref(true)
const subirTier = ref(true)
// 15e: suportes travados ficam mesmo quando o app começa do zero
const travadosX = computed(() => suportesHoje.value.filter((g) => g.id && props.travas?.suportes.some((t) => t.id === g.id)))

const SLOTS = ['Weapon 1', 'Weapon 2', 'Helmet', 'Body Armour', 'Gloves', 'Boots', 'Amulet', 'Ring 1', 'Ring 2', 'Belt']
const slotPt = (s: string) => SLOT_PT[s] ?? (s.startsWith('Jewel ') ? `Encaixe de joia ${s.slice(6)}` : s)
const partes = computed(() => SLOTS.map((s) => {
  const e = props.items.find((i) => i.slot === s)
  const it = e?.item
  const motivo = !it ? 'vazio' : props.travas?.slots.some((t) => t.slot === s) ? '🔒 travada' : it.rarity === 'UNIQUE' || it.rarity === 'RELIC' ? 'único: fica como está' : undefined
  return { slot: s, nome: it?.name ?? '', motivo }
}).filter((p) => p.motivo !== 'vazio'))
// 15h: skills de apoio (auras, heralds, maldições, marcas, buffs) e os suportes delas
const fazApoio = ref(true)
const manterApoio = ref(false)
const maxApoio = ref<number>()
// 15f: únicos e joias únicas (partes vazias também: a build pode começar sem item)
const fazUni = ref(true)
const joias = ref(true)
// manter os únicos que a build já tem (partes e encaixes de joia com único ficam de fora)
const manterUnicos = ref(false)
// E5b (Leandro 13/12): sem únicos novos, ou todos menos os proibidos; o app mede quanto a restrição custa
const modoUni = ref<ModoUnicos>('livre')
const proibidos = ref<string[]>([])
const nomesUni = ref<string[]>([])
const novoProib = ref('')
// correção 6: lista visível com busca (o datalist vinha vazio no Windows) e o erro aparece quando a leitura falha
const erroNomes = ref('')
async function lerNomes(): Promise<void> {
  if (nomesUni.value.length) return
  erroNomes.value = ''
  const r = await window.app.uniqueNames()
  if (r.ok) nomesUni.value = r.value
  else erroNomes.value = r.error ?? 'não consegui ler a lista de únicos do PoB'
}
watch(modoUni, (m) => { if (m === 'proibidos') void lerNomes() }, { immediate: true })
const achadosUni = computed(() => {
  const q = novoProib.value.trim().toLowerCase()
  return nomesUni.value.filter((x) => !proibidos.value.includes(x) && (!q || x.toLowerCase().includes(q))).slice(0, 40)
})
function addProib(nome?: string): void {
  const n = (nome ?? novoProib.value).trim()
  const achado = nomesUni.value.find((x) => x.toLowerCase() === n.toLowerCase()) ?? (nome ? undefined : achadosUni.value.length === 1 ? achadosUni.value[0] : undefined)
  if (achado && !proibidos.value.includes(achado)) proibidos.value = [...proibidos.value, achado]
  novoProib.value = ''
}
const medirCusto = ref(true)
const partesUni = computed(() => SLOTS.map((s) => {
  const it = props.items.find((i) => i.slot === s)?.item
  return { slot: s, nome: it?.name ?? 'vazio', motivo: props.travas?.slots.some((t) => t.slot === s) ? '🔒 travada' : manterUnicos.value && (it?.rarity === 'UNIQUE' || it?.rarity === 'RELIC') ? 'único seu: fica' : undefined }
}))
const marcadasUni = ref<string[]>([])
watch(partesUni, (l) => (marcadasUni.value = l.filter((p) => !p.motivo).map((p) => p.slot)), { immediate: true })
const fazUnicos = computed(() => fazUni.value && (marcadasUni.value.length > 0 || joias.value))
const marcadas = ref<string[]>([])
watch(partes, (l) => (marcadas.value = l.filter((p) => !p.motivo).map((p) => p.slot)), { immediate: true })
const nivel = ref(props.level ?? 1)
watch(() => props.level, (v) => { if (v) nivel.value = v })
const faixa = ref<0.5 | 1>(0.5)

const RES = [{ k: 'Fire', pt: 'fogo' }, { k: 'Cold', pt: 'frio' }, { k: 'Lightning', pt: 'raio' }, { k: 'Chaos', pt: 'caos' }] as const
const metas = ref<TreeMetas>({ res: ['Fire', 'Cold', 'Lightning'] })
const daRef = ref(false)
watch(() => props.metasRef?.n, () => {
  const m = props.metasRef?.metas
  if (!m) return
  metas.value = { ...m, res: [...(m.res ?? [])] }
  daRef.value = true
}, { immediate: true })

const busy = ref(false)
const erro = ref('')
const prog = ref<{ fase: string; passos: number; total: number }>()
const result = ref<AutoResult & { before: Record<string, number>; beforeDps: (number | false)[]; metas: AutoMetas }>()
window.app.onAutoItensProgress((p) => (prog.value = p))

async function calcular(): Promise<void> {
  if (!X.value) return
  busy.value = true
  erro.value = ''
  result.value = undefined
  prog.value = undefined
  try {
    const r = await window.app.autoItens({
      tracks: props.skills.map((s) => ({ group: s.group, active: s.active })),
      metas: JSON.parse(JSON.stringify(metas.value)),
      supports: fazSup.value && !grupoX.value?.source ? { slots: nSup.value, keep: manter.value, keepIds: travadosX.value.map((g) => g.id!), linhagem: linhagem.value, subirTier: subirTier.value } : undefined,
      buffs: fazApoio.value ? { on: true, keep: manterApoio.value, maxSkills: maxApoio.value || undefined, keepIds: (props.travas?.gemas ?? []).map((g) => g.id) } : undefined,
      items: marcadas.value.length ? { slots: [...marcadas.value], level: nivel.value, range: faixa.value } : undefined,
      uniques: fazUnicos.value ? { slots: [...marcadasUni.value], jewels: joias.value, level: nivel.value, range: faixa.value, keep: manterUnicos.value, modo: modoUni.value, proibidos: [...proibidos.value], custo: medirCusto.value } : undefined
    })
    if (r.ok) result.value = r.value
    else erro.value = r.error
  } catch (e) { erro.value = (e as Error).message } finally { busy.value = false }
}
const cancelar = () => window.app.cancelAutoItens()
async function aplicar(): Promise<void> {
  const r0 = result.value
  if (!r0) return
  busy.value = true
  erro.value = ''
  try {
    const sup = r0.suportes
    const keep = sup ? (manter.value ? suportesHoje.value : travadosX.value).filter((g) => g.id).map((g) => ({ id: g.id!, level: g.level })) : []
    // E5c: as trocas de tier valem sobre a lista final
    const lista = [...keep, ...(sup?.passos ?? []).map((p) => ({ id: p.id, level: p.level }))].map((x) => {
      const t = sup?.trocasTier?.find((tt) => tt.de === x.id)
      return t ? { id: t.id, level: t.level } : x
    })
    const r = await window.app.aplicarAutoItens({
      ...(sup ? { group: X.value!.group, supports: lista } : {}),
      ...(r0.apoio ? { buffs: { off: r0.apoio.desligados.map((d) => d.group), add: r0.apoio.grupos.slice(r0.apoio.mantidos).map((g) => ({ id: g.id!, level: g.level, supports: g.supports.map((x) => ({ id: x.id, level: x.level })) })) } } : {}),
      ...(r0.unicos?.postos.length ? { uniques: r0.unicos.postos.map((u) => ({ slot: u.slot, raw: u.raw })) } : {}),
      ...(r0.itens?.molds.length ? { molds: r0.itens.molds.map((m) => ({ slot: m.slot, mods: m.mods.map((x) => ({ list: x.list, modId: x.modId, range: x.range })) })) } : {})
    })
    if (r.ok) { emit('build', r.value); result.value = undefined }
    else erro.value = r.error
  } catch (e) { erro.value = (e as Error).message } finally { busy.value = false }
}

const fim = computed(() => {
  const r = result.value
  if (!r) return undefined
  const ultItem = r.itens?.passos.at(-1)
  if (ultItem) return { after: ultItem.after, dps: ultItem.dps }
  if (r.itens) return r.itens.vazio
  const ultUni = r.unicos?.passos.at(-1)
  if (ultUni) return { after: ultUni.after, dps: ultUni.dps }
  const ultApoio = r.apoio?.passos.at(-1)
  if (ultApoio) return { after: ultApoio.after, dps: ultApoio.dps }
  if (r.suportes?.fim) return r.suportes.fim
  const ultSup = r.suportes?.passos.at(-1)
  return ultSup ? { after: ultSup.after, dps: ultSup.dps } : undefined
})
const linhas = computed(() => {
  const r = result.value, f = fim.value
  if (!r || !f) return []
  const out: { label: string; antes: string; depois: string; muda?: string; bom?: boolean }[] = []
  props.skills.forEach((s, i) => {
    const b = r.beforeDps[i], a = f.dps[i]
    const p = typeof b === 'number' && typeof a === 'number' ? pctDe(b, a) : undefined
    out.push({ label: `Dano por segundo de ${skillNome(s)}`, antes: typeof b === 'number' ? gameNum(b) : 'sem dado', depois: typeof a === 'number' ? gameNum(a) : 'sem dado', muda: p === undefined ? undefined : pctTxt(p), bom: (p ?? 0) > 0 })
  })
  const g = pctDe(r.before.TotalNumberOfHits, f.after.TotalNumberOfHits)
  out.push({ label: 'Golpes do alvo aguentados', antes: gameNum(r.before.TotalNumberOfHits), depois: gameNum(f.after.TotalNumberOfHits), muda: g === undefined ? undefined : pctTxt(g), bom: (g ?? 0) > 0 })
  const lf = linhaFoco(props.foco, r.before.Foco, f.after.Foco, gameNum, pctTxt)
  if (lf) out.push(lf)
  for (const [k, l] of [['Life', 'Vida'], ['Mana', 'Mana'], ['EnergyShield', 'Escudo de energia']] as const) out.push({ label: l, antes: gameNum(r.before[k]), depois: gameNum(f.after[k]) })
  for (const x of RES) out.push({ label: `Resistência a ${x.pt}`, antes: `${gameNum(r.before[`${x.k}Resist`])}%`, depois: `${gameNum(f.after[`${x.k}Resist`])}%` })
  for (const [k, l] of [['Str', 'Força'], ['Dex', 'Destreza'], ['Int', 'Inteligência']] as const) {
    const req = f.after[`Req${k}`]
    out.push({ label: l, antes: gameNum(r.before[k]), depois: gameNum(f.after[k]) + (typeof req === 'number' && req > (f.after[k] ?? 0) ? ` (pede ${gameNum(req)})` : '') })
  }
  return out
})
/** por que cada mod entrou, na ordem em que entrou */
const porMod = computed(() => new Map((result.value?.itens?.passos ?? []).map((p, i) => [`${p.slot}|${p.modId}`, { ordem: i + 1, modo: p.modo, nota: p.nota }])))
const lista = (l: 'prefixes' | 'suffixes') => (l === 'prefixes' ? 'prefixo' : 'sufixo')
</script>

<template>
  <div class="card">
    <h3>Suportes e itens automáticos</h3>
    <p class="muted mini">
      O app escolhe os suportes da habilidade <b>{{ skillNome(X) || 'X' }}</b>, as skills de apoio, os únicos e os mods de cada item, nessa ordem, um por vez: enquanto
      alguma meta falta, o que mais ajuda nela; com as metas batidas, o de maior nota (dano da {{ skillNome(X) || 'X' }} e
      golpes aguentados, com os pesos da aba Critérios). Os requisitos de atributo das gemas e dos itens sempre contam como meta,
      e nada que piore uma meta entra. Tudo calculado pelo PoB num motor separado. É uma estimativa: um por vez não garante o
      melhor conjunto possível.
    </p>
    <p v-if="!X" class="erro">Escolha a habilidade X (a principal) na aba Otimizador.</p>
    <template v-else>
      <h4>Suportes de {{ skillNome(X) }}</h4>
      <p v-if="grupoX?.source" class="muted mini">Essa habilidade vem de um item: os suportes dela não são escolhidos aqui.</p>
      <div v-else class="opts">
        <label><input v-model="fazSup" type="checkbox" :disabled="busy" /> Escolher</label>
        <label>Quantos <select v-model.number="nSup" :disabled="busy || !fazSup"><option v-for="n in [1, 2, 3, 4, 5]" :key="n" :value="n">{{ n }}</option></select></label>
        <label><input v-model="manter" type="checkbox" :disabled="busy || !fazSup" /> Manter os de hoje e só completar</label>
        <label title="Gemas de linhagem: uma cópia na build toda. O app não sabe o preço (fase 6 em espera)."><input v-model="linhagem" type="checkbox" :disabled="busy || !fazSup" /> Incluir suportes de linhagem (sem preço)</label>
        <label><input v-model="subirTier" type="checkbox" :disabled="busy || !fazSup" /> Subir o tier na mesma família (ex.: Zênite I para II)</label>
        <span v-if="travadosX.length" class="mini">🔒 ficam: {{ travadosX.map((g) => gemPt(g.name) ?? g.name).join(', ') }}.</span>
        <span class="muted mini">hoje: {{ suportesHoje.map((g) => gemPt(g.name) ?? g.name).join(', ') || 'nenhum' }}. O jogo não diz quantos encaixes de suporte a sua gema tem: quem diz é você (padrão: os de hoje).
          Candidatos: as gemas de suporte comuns liberadas no seu nível e atributos que o PoB deixa apoiar a habilidade (linhagem fica de fora); uma de cada família.</span>
      </div>

      <h4>Auras, heralds, maldições e buffs</h4>
      <div class="opts">
        <label><input v-model="fazApoio" type="checkbox" :disabled="busy" /> Escolher as skills de apoio</label>
        <label><input v-model="manterApoio" type="checkbox" :disabled="busy || !fazApoio" /> Manter as que já tenho e só completar</label>
        <label>No máximo <input v-model.number="maxApoio" type="number" min="1" max="20" class="num" placeholder="sem" :disabled="busy || !fazApoio" /> skills</label>
      </div>
      <p class="muted mini">
        Candidatas: as gemas de skill comuns liberadas no seu nível e atributos com marca de aura, herald, maldição, marca,
        buff, grito ou persistente (lacaios, companheiros, metas e transformações ficam de fora). Um por passo: uma skill
        nova (no grupo dela) ou um suporte numa skill de apoio já posta, até 5 por grupo. Travas: o spirit livre não fica
        negativo (se a build já está negativa, não piora), a mana livre não fica abaixo do custo da {{ skillNome(X) || 'X' }},
        e a skill posta precisa funcionar (o PoB desliga, por exemplo, skill que pede outra arma). "Do zero" desliga as
        skills de apoio de hoje (não apaga). O jogo não diz quantas gemas você pode ter: o teto, se quiser, é você que diz.
      </p>

      <h4>Únicos e joias únicas</h4>
      <div class="opts">
        <label><input v-model="fazUni" type="checkbox" :disabled="busy" /> Testar os únicos do jogo</label>
        <label><input v-model="joias" type="checkbox" :disabled="busy || !fazUni" /> Joias únicas nos encaixes pegos da árvore</label>
        <label><input v-model="manterUnicos" type="checkbox" :disabled="busy || !fazUni" /> Manter os únicos que já tenho</label>
      </div>
      <div class="opts">
        <label>Únicos novos
          <select v-model="modoUni" :disabled="busy || !fazUni">
            <option value="livre">livre (qualquer único)</option>
            <option value="sem">sem únicos novos</option>
            <option value="proibidos">todos menos os que eu proibir</option>
          </select></label>
        <label v-if="modoUni !== 'livre'"><input v-model="medirCusto" type="checkbox" :disabled="busy || !fazUni" /> Mostrar quanto a restrição custa (mede os únicos de fora, sem trocar nada; mais lento)</label>
      </div>
      <div v-if="modoUni === 'proibidos'" class="opts">
        <input v-model="novoProib" type="text" placeholder="Buscar único pelo nome (en)" :disabled="busy || !fazUni" @keydown.enter="addProib()" />
        <span class="muted mini">{{ erroNomes ? `Erro: ${erroNomes}` : nomesUni.length ? `${nomesUni.length} únicos; clique para proibir` : 'lendo a lista…' }}</span>
        <div class="lista-uni"><button v-for="n in achadosUni" :key="n" class="chip" :disabled="busy || !fazUni" @click="addProib(n)">+ {{ n }}</button></div>
        <span v-for="n in proibidos" :key="n" class="chip">{{ n }} <button class="x" :disabled="busy" @click="proibidos = proibidos.filter((x) => x !== n)">×</button></span>
        <span v-if="!proibidos.length" class="muted mini">nenhum proibido ainda</span>
      </div>
      <div class="opts">
        <label v-for="p in partesUni" :key="p.slot" :title="p.nome"><input v-model="marcadasUni" type="checkbox" :value="p.slot" :disabled="busy || !fazUni || !!p.motivo" /> {{ slotPt(p.slot) }}<span v-if="p.motivo" class="muted mini"> ({{ p.motivo }})</span></label>
      </div>
      <p class="muted mini">
        O PoB testa cada único dos dados dele (a versão mais nova) que cabe na parte, com nível exigido até o nível abaixo,
        sem passar do "limitado a" do item, faixa dos valores como nos moldes e qualidade 0. Um por vez, contra o item que
        está na parte: primeiro o que ajuda nas metas, depois o de maior nota; cada um é conferido equipando de verdade.
        O que sai de uma parte não volta. A parte que recebe um único não vira molde. Frascos e patuás ficam de fora (o
        efeito deles depende da Configuração). Sem preço: um único raro de achar aparece igual a um comum.
      </p>

      <h4>Mods dos itens</h4>
      <div class="opts">
        <label v-for="p in partes" :key="p.slot" :title="p.nome"><input v-model="marcadas" type="checkbox" :value="p.slot" :disabled="busy || !!p.motivo" /> {{ slotPt(p.slot) }}<span v-if="p.motivo" class="muted mini"> ({{ p.motivo }})</span></label>
      </div>
      <div class="opts">
        <label>Itens e mods até o nível <input v-model.number="nivel" type="number" min="1" max="100" class="num" :disabled="busy" /></label>
        <label>Valor do mod <select v-model.number="faixa" :disabled="busy"><option :value="0.5">meio da faixa</option><option :value="1">topo da faixa</option></select></label>
      </div>
      <p class="muted mini">
        Cada parte marcada vira um <b>molde</b>: um item raro na mesma base do seu (implícitas, qualidade e runas dele), sem os
        mods de hoje, com até 3 prefixos e 3 sufixos escolhidos entre os mods do jogo que nascem nessa base (dados do PoB),
        o tier mais alto que cabe no nível escolhido (o nível do mod é o nível do item). Um mod de cada grupo, como no jogo.
        Sem preço: o molde mostra o que procurar, não quanto custa. Únicos, corrompidos, frascos e patuás ficam como estão.
      </p>

      <p v-if="daRef" class="muted mini">Metas preenchidas pela build de referência.</p>
      <MetasCampos v-model="metas" :busy="busy" :skill-nome="skillNome(X)" />
      <div class="opts">
        <button :disabled="busy || (!fazSup && !marcadas.length && !fazUnicos && !fazApoio)" @click="calcular">{{ busy && !result ? 'Calculando…' : 'Calcular' }}</button>
        <button v-if="busy && !result" @click="cancelar">Cancelar</button>
        <span v-if="busy && prog" class="muted mini">{{ prog.fase }}: {{ prog.passos }} de {{ prog.total }}</span>
      </div>
      <p v-if="erro" class="erro">{{ erro }}</p>

      <template v-if="result">
        <p>
          <b><template v-if="result.suportes">{{ result.suportes.passos.length }} suporte(s)</template><template v-if="result.apoio">{{ result.suportes ? ', ' : '' }}{{ result.apoio.passos.length }} passo(s) de skill de apoio</template><template v-if="result.unicos">{{ result.suportes || result.apoio ? ', ' : '' }}{{ result.unicos.passos.length }} troca(s) por único</template><template v-if="(result.suportes || result.apoio || result.unicos) && result.itens"> e </template><template v-if="result.itens">{{ result.itens.passos.length }} mod(s) em {{ result.itens.molds.length }} molde(s)</template>.</b>
          <span class="muted"><template v-if="result.suportes"> Suportes: {{ result.suportes.motivo }}.</template><template v-if="result.apoio"> Skills de apoio: {{ result.apoio.motivo }}.</template><template v-if="result.unicos"> Únicos: {{ result.unicos.motivo }}.</template><template v-if="result.itens"> Itens: {{ result.itens.motivo }}.</template></span>
          <span v-if="result.metaFalta" class="perda"> Alguma meta não foi batida.</span>
        </p>
        <p v-if="typeof result.beforeDps[0] !== 'number' || result.beforeDps[0] <= 0" class="perda mini">
          {{ skillNome(X) }} não tem dano no PoB, então a parte "dano" da nota ficou vazia e só os golpes aguentados contaram.
          Outra habilidade pode ter perdido dano (veja a tabela). Escolha a habilidade X com dano na aba Otimizador e calcule de novo.
        </p>
        <table v-if="linhas.length" class="res">
          <tr><th></th><th>Antes</th><th>Depois</th><th></th></tr>
          <tr v-for="l in linhas" :key="l.label"><td>{{ l.label }}</td><td>{{ l.antes }}</td><td>{{ l.depois }}</td><td :class="{ ganho: l.bom, perda: l.muda && !l.bom }">{{ l.muda }}</td></tr>
        </table>
        <template v-if="result.suportes">
          <h4>Suportes de {{ skillNome(X) }}</h4>
          <p v-if="result.suportes.removed.length && !manter" class="muted mini">sai: {{ result.suportes.removed.map((g) => gemPt(g.name) ?? g.name).join(', ') }}</p>
          <ol class="passos">
            <li v-for="p in result.suportes.passos" :key="p.id"><b>{{ gemPt(p.name) ?? `${p.name} (en)` }}</b><span v-if="p.linhagem" class="aviso"> · linhagem (sem preço)</span><span v-if="p.level" class="muted"> · Nv {{ p.level }}</span> · {{ p.modo === 'meta' ? 'pela meta' : 'pela nota' }} · nota {{ p.nota !== undefined ? pctTxt(p.nota) : 'sem dado' }}</li>
          </ol>
          <div v-if="result.suportes.linhagemSozinha" class="mini muted">Um suporte de linhagem travava os outros encaixes (ex.: Uhtred, que só rende com 0, 1 ou 2 outros suportes). O app mediu cada conjunto contra a mesma partida e ficou com o de nota maior:
            <ul><li v-for="(t, i) in result.suportes.linhagemSozinha.tentativas" :key="i" :class="{ ganho: i === result.suportes.linhagemSozinha.escolhida }">{{ t.suportes.map((n) => gemPt(n) ?? `${n} (en)`).join(' + ') || 'nenhum' }}: nota {{ t.nota !== undefined ? pctTxt(t.nota) : 'sem dado' }}{{ i === result.suportes.linhagemSozinha.escolhida ? ' (escolhido)' : '' }}</li></ul></div>
          <p v-if="result.suportes.trocasTier?.length" class="mini">Tier mais alto: <template v-for="(t, i) in result.suportes.trocasTier" :key="t.id">{{ i ? '; ' : '' }}{{ gemPt(t.deNome) ?? t.deNome }} → <b>{{ gemPt(t.name) ?? `${t.name} (en)` }}</b> (nota {{ t.nota !== undefined ? pctTxt(t.nota) : 'sem dado' }})</template></p>
          <p v-if="result.suportes.zero?.length" class="aviso mini">⚠ Rendem 0 no PoB nesta skill (tirar não muda dano nem defesa): {{ result.suportes.zero.map((z) => gemPt(z.name) ?? `${z.name} (en)`).join(', ') }}. Se rendem no jogo: sem dado (o PoB não calcula). O encaixe pode ir para outro suporte.</p>
        </template>
        <template v-if="result.apoio">
          <h4>Auras, heralds, maldições e buffs ({{ result.apoio.calculos }} cálculos)</h4>
          <p v-if="result.apoio.desligados.length" class="muted mini">desligadas: {{ result.apoio.desligados.map((d) => gemPt(d.name) ?? d.name).join(', ') }}</p>
          <p v-if="!result.apoio.passos.length" class="muted mini">Nenhuma skill de apoio melhorou a build.</p>
          <ol class="passos">
            <li v-for="(p, i) in result.apoio.passos" :key="i">
              <template v-if="p.tipo === 'suporte'">suporte <b>{{ gemPt(p.name) ?? `${p.name} (en)` }}</b> em {{ gemPt(p.grupo ?? '') ?? p.grupo }}</template>
              <template v-else><b>{{ gemPt(p.name) ?? `${p.name} (en)` }}</b></template>
              <span v-if="p.level" class="muted"> · Nv {{ p.level }}</span> · {{ p.modo === 'meta' ? 'pela meta' : 'pela nota' }} · nota {{ p.nota !== undefined ? pctTxt(p.nota) : 'sem dado' }}
            </li>
          </ol>
          <div v-for="(g, i) in result.apoio.grupos" :key="i" class="molde mini">
            <b>{{ gemPt(g.name ?? '') ?? g.name }}</b><span v-if="i < result.apoio.mantidos" class="muted"> (sua)</span>
            <span v-if="!g.persistente" class="perda"> · precisa ser usada: o PoB conta como se estivesse sempre ativa</span>
            <span class="muted"> · suportes: {{ g.supports.map((x) => gemPt(x.name) ?? x.name).join(', ') || 'nenhum' }}</span>
          </div>
          <p class="muted mini">Spirit livre: {{ result.apoio.spiritAntes ?? 'sem dado' }} sem as skills de apoio → {{ result.apoio.spiritLivre ?? 'sem dado' }} no fim.</p>
        </template>
        <template v-if="result.unicos">
          <h4>Únicos ({{ result.unicos.candidatos }} nos dados do PoB; {{ result.unicos.calculos }} cálculos)</h4>
          <p v-if="!result.unicos.passos.length" class="muted mini">Nenhum único ganhou do item de hoje.</p>
          <ol class="passos">
            <li v-for="(p, i) in result.unicos.passos" :key="i">
              <b>{{ slotPt(p.slot) }}</b>: {{ p.antes ?? 'vazio' }} → <b>{{ p.baseName ? p.name.replace(`, ${p.baseName}`, '') : p.name }}</b> <span class="muted">({{ p.baseName }}<template v-if="p.level"> · Nv {{ p.level }}</template>) · {{ p.modo === 'meta' ? 'pela meta' : 'pela nota' }} · nota {{ p.nota !== undefined ? pctTxt(p.nota) : 'sem dado' }}</span>
              <div class="mini muted">{{ (p.linesPt ?? p.lines).join(' / ') }}</div>
            </li>
          </ol>
          <template v-if="result.unicos.custo">
            <p class="mini"><b>Quanto a restrição custa</b> ({{ result.unicos.modo === 'sem' ? 'sem únicos novos' : `${result.unicos.proibidos} proibido(s)` }}; {{ result.unicos.custo.medidos }} de {{ result.unicos.custo.total }} encaixes medidos no PoB contra a build do fim, sem trocar nada):</p>
            <p v-if="!result.unicos.custo.melhores.length" class="muted mini">Nenhum único de fora melhoraria a nota: a restrição não custa nada aqui.</p>
            <ul v-else class="mini">
              <li v-for="c in result.unicos.custo.melhores" :key="c.name + c.slot">{{ slotPt(c.slot) }}: {{ c.name }}{{ enTag() }}: nota {{ pctTxt(c.nota) }}<template v-if="c.dano !== undefined">, dano {{ pctTxt(c.dano) }}</template><template v-if="c.defesa !== undefined">, defesa {{ pctTxt(c.defesa) }}</template></li>
            </ul>
          </template>
          <p v-if="result.unicos.passos.length" class="muted mini">Fica no fim: {{ result.unicos.postos.map((u) => `${slotPt(u.slot)}: ${u.name}`).join('; ') || 'nada (trocas desfeitas)' }}.</p>
        </template>
        <template v-if="result.itens">
          <h4>Moldes de item</h4>
          <div v-for="m in result.itens.molds" :key="m.slot" class="molde">
            <b>{{ slotPt(m.slot) }}</b> <span class="muted">· {{ m.baseName }} (raro)</span>
            <button v-if="m.mods.length && levarAoCraft" class="mini" title="abre a aba Craft com esta base e estes mods como alvo" @click="levarAoCraft({ base: m.baseName, ilvl: Math.max(...m.mods.map((x) => x.level ?? 1)), mods: m.mods.map((x) => x.modId) })">🔨 Craft ou trade?</button>
            <div v-if="!m.mods.length" class="muted mini">nenhum mod ajudou nesta parte</div>
            <div v-for="x in m.mods" :key="x.modId" class="mini">
              <span class="tag">{{ lista(x.list) }}</span> {{ (x.linesPt ?? x.lines).join(' / ') }}
              <span class="muted"> · nível {{ x.level }}<template v-if="porMod.get(`${m.slot}|${x.modId}`)"> · {{ porMod.get(`${m.slot}|${x.modId}`)!.ordem }}º escolhido, {{ porMod.get(`${m.slot}|${x.modId}`)!.modo === 'meta' ? 'pela meta' : 'pela nota' }}</template></span>
            </div>
          </div>
          <p v-if="result.itens.skipped.filter((s) => s.reason !== 'parte vazia').length" class="muted mini">Ficaram como estão: {{ result.itens.skipped.filter((s) => s.reason !== 'parte vazia').map((s) => `${slotPt(s.slot)} (${s.reason})`).join('; ') }}.</p>
        </template>
        <div class="opts">
          <button :disabled="busy" @click="aplicar">Aplicar na build</button>
          <span class="muted mini">Troca os suportes, põe as skills de apoio, os únicos e os moldes no lugar dos itens na build do app (vale no app inteiro; "Voltar à build importada" desfaz, se você importou uma).</span>
        </div>
      </template>
    </template>
  </div>
</template>

<style scoped>
h4 { margin: 8px 0 4px; color: #e8cd8e; }
.opts { display: flex; gap: 0.8rem; align-items: center; flex-wrap: wrap; margin: 0.4rem 0; }
.num { width: 4em; }
.num2 { width: 6em; }
.aviso { color: var(--ouro); }
.chip { border: 1px solid var(--bronze); border-radius: 4px; padding: 0 0.3em; }
.chip .x { padding: 0 0.3em; margin-left: 0.2em; }
.mini { font-size: .85em; }
.res td, .res th { padding: 2px 12px 2px 0; text-align: left; }
.passos li { margin: 3px 0; }
.molde { margin: 6px 0; padding: 4px 0 4px 8px; border-left: 2px solid #3a3027; }
.tag { border: 1px solid #6b5a3e; color: #e8cd8e; font-size: .75em; padding: 0 5px; border-radius: 4px; text-transform: uppercase; letter-spacing: .06em; }
.ganho { color: #5fd3b5; }
.perda { color: #f2884b; }
.lista-uni { max-height: 9rem; overflow-y: auto; display: flex; flex-wrap: wrap; gap: 4px; width: 100%; }
</style>
