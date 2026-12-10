<script setup lang="ts">
// Fase 12a: montagem manual (escopo do Leandro, 10/12/2026: em duas partes; esta é a 1ª, sem a árvore).
// Cada mudança vai para o motor do PoB e passa a valer no app inteiro, até a próxima importação.
import { computed, onMounted, ref, watch } from 'vue'
import type { ClassList, GemEdit, GemGroup, GemGroups } from '@shared/montar'
import type { EquippedSlot, GemCatalog, GemInfo } from '@shared/engine'
import type { ImportResult, Result } from '@shared/ipc'
import { gemPt } from '@shared/gemNames'
import { SLOT_PT } from '@shared/sealFormat'

const props = defineProps<{ hasBuild: boolean; level?: number; source?: string }>()
const emit = defineEmits<{ (e: 'build', r: ImportResult): void }>()

const busy = ref(false)
const error = ref('')
const ok = ref('')
const classes = ref<ClassList>()
const classId = ref<number>()
const ascId = ref(0)
const newLevel = ref(1)
const level = ref(props.level ?? 1)
watch(() => props.level, (v) => { if (v) level.value = v })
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
const actives = computed(() => arr<GemInfo>(catalog.value?.actives).filter((g) => (g.tier ?? 0) >= 1).sort((a, b) => (gemPt(a.name) ?? '').localeCompare(gemPt(b.name) ?? '')))
const supports = computed(() => arr<GemInfo>(catalog.value?.supports).filter((g) => (g.tier ?? 0) >= 1).sort((a, b) => (gemPt(a.name) ?? '').localeCompare(gemPt(b.name) ?? '')))
const gemById = computed(() => new Map([...actives.value, ...supports.value].map((g) => [g.id, g])))
const nomeGema = (id?: string, name?: string) => gemPt(gemById.value.get(id ?? '')?.name ?? name) ?? 'sem dado'
const gemLabel = (g: GemInfo) => `${gemPt(g.name)}${g.usable ? '' : g.needLevel ? ` · 🔒 Nv ${g.needLevel}` : ' · 🔒'}`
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
  const [g, c, i] = await Promise.all([window.app.montarGemas(), window.app.gemCatalog(), window.app.montarItens()])
  if (g.ok) {
    groups.value = g.value
    edits.value = Object.fromEntries(arr(g.value.groups).map((x) => [x.index, arr(x.gems).filter((y) => y.id).map((y) => ({ id: y.id!, level: y.level ?? 1, quality: y.quality ?? 0 }))]))
  }
  if (c.ok) catalog.value = c.value
  if (i.ok) items.value = arr(i.value)
}
async function applied(r: ImportResult | undefined): Promise<void> {
  if (!r) return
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
const mudou = (g: GemGroup) => JSON.stringify(edits.value[g.index] ?? []) !== JSON.stringify(arr(g.gems).filter((y) => y.id).map((y) => ({ id: y.id, level: y.level ?? 1, quality: y.quality ?? 0 })))
</script>

<template>
  <section class="mt">
    <h2>Montar build</h2>
    <p class="destaque">
      Monte uma build do zero ou mude a build atual: gemas, itens e nível. Cada mudança é calculada pelo PoB e passa a
      valer no <b>app inteiro</b> (selo, rankings, otimizador) até você importar de novo ou voltar à build importada.
      A árvore passiva vem na próxima parte (12b).
    </p>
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
            <option v-for="a in cls?.ascendancies ?? []" :key="a.id" :value="a.id">{{ a.name }} (en)</option>
          </select>
        </label>
        <label>Nível <input v-model.number="newLevel" type="number" min="1" max="100" :disabled="busy" /></label>
        <button :disabled="busy || classId === undefined" @click="criar">Criar build nova</button>
      </div>
      <p class="muted mini">A build nova substitui a atual no app. "Voltar à build importada" desfaz. Nome da classe em português só quando o jogo tem a tradução oficial; as ascensões ficam em inglês (sem fonte oficial).</p>
      <div v-if="props.hasBuild" class="opts">
        <span class="muted">Agora: {{ props.source }}</span>
        <button :disabled="busy" @click="voltar">Voltar à build importada</button>
      </div>
    </div>

    <template v-if="props.hasBuild">
      <div class="card">
        <h3>Nível do personagem</h3>
        <div class="opts">
          <input v-model.number="level" type="number" min="1" max="100" :disabled="busy" />
          <button :disabled="busy || level === props.level" @click="nivel">Aplicar</button>
        </div>
      </div>

      <div class="card">
        <h3>Gemas</h3>
        <p class="muted mini">Lista de gemas do PoB (só as que caem no jogo). 🔒 = o seu nível ou atributo ainda não libera; dá para pôr mesmo assim, e o PoB avisa no painel.</p>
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

      <div class="card">
        <h3>Itens</h3>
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

      <div class="card">
        <h3>Exportar</h3>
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
</style>
