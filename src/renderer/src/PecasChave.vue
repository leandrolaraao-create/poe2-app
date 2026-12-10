<script setup lang="ts">
// Fase 15e (escolha do Leandro, 10/12/2026: análise + travar juntos): peças-chave da build de referência. O PoB tira
// cada peça sozinha e mede quanto ela rende; os pares vêm do grafo de condições e das peças mais fortes. As peças
// marcadas podem vir para a sua build e ficar travadas (a árvore automática e os itens automáticos não mexem nelas).
import { computed, ref } from 'vue'
import type { SkillRef } from '@shared/ascRank'
import type { ImportResult } from '@shared/ipc'
import { lerPecas, rende, type Peca, type PecasResult } from '@shared/pecas'
import { pctTxt } from '@shared/nota'
import { gemPt } from '@shared/gemNames'
import { nodePt } from '@shared/nodeNames'
import { SLOT_PT } from '@shared/sealFormat'

export interface Travas { nos: { id: number; nome: string }[]; slots: { slot: string; nome: string }[]; suportes: { id: string; nome: string }[] }
const props = defineProps<{ skills: SkillRef[]; sel: { spec?: number; itemSet?: number | string; skillSet?: number | string; configSet?: number | string }; versao: number }>()
const emit = defineEmits<{ (e: 'build', r: ImportResult): void; (e: 'travas', t: Travas): void }>()

const busy = ref(false)
const erro = ref('')
const res = ref<PecasResult & { skill?: string }>()
const marcadas = ref<string[]>([])
const feitas = ref<{ id: string; ok: boolean; erro?: string }[]>()
const MOSTRA = 15
const todas = ref(false)

async function achar(): Promise<void> {
  busy.value = true
  erro.value = ''
  feitas.value = undefined
  try {
    const r = await window.app.refPecas({ ...props.sel }, props.skills[0]?.name)
    if (r.ok) { res.value = r.value; marcadas.value = [] } else erro.value = r.error
  } catch (e) { erro.value = (e as Error).message } finally { busy.value = false }
}
const lido = computed(() => (res.value ? lerPecas(res.value) : undefined))
const porId = computed(() => new Map((lido.value?.pecas ?? []).map((p) => [p.id, p])))
const mostradas = computed(() => (lido.value?.pecas ?? []).filter((p) => todas.value || (p.nota ?? 0) < -0.5).slice(0, todas.value ? 999 : MOSTRA))
const TIPO: Record<string, string> = { item: 'item', suporte: 'suporte', habilidade: 'habilidade', notavel: 'notável', chave: 'chave', ascensao: 'ascensão' }
function nome(p?: Peca): string {
  if (!p) return 'sem dado'
  if (p.tipo === 'item') return `${SLOT_PT[p.slot ?? ''] ?? p.slot}: ${p.nome}`
  if (p.tipo === 'suporte') return gemPt(p.nome) ?? `${p.nome} (en)`
  if (p.tipo === 'habilidade') return p.nome.split(' + ').map((x) => gemPt(x) ?? x).join(' + ')
  return (p.noId !== undefined ? nodePt(p.noId, p.nome) : undefined) ?? `${p.nome} (en)`
}
const xNome = computed(() => (res.value?.skill ? gemPt(res.value.skill) ?? res.value.skill : 'X'))
const fmt = (v?: number) => (v === undefined ? 'sem dado' : !isFinite(v) ? 'tudo (sem ela vira 0)' : pctTxt(v))
const rendeDps = (p: Peca) => rende(res.value?.base.dps, p.sem?.dps)
const rendeGolpes = (p: Peca) => rende(res.value?.base.golpes, p.sem?.golpes)
const unico = (p: Peca) => p.raridade === 'UNIQUE' || p.raridade === 'RELIC'
const podeTrazer = (p: Peca) => !(p.tipo === 'habilidade' && p.daItem)

async function trazer(): Promise<void> {
  const list = marcadas.value.map((id) => porId.value.get(id)).filter((p): p is Peca => !!p)
  if (!list.length) return
  busy.value = true
  erro.value = ''
  try {
    const r = await window.app.trazerPecas(list.map((p) => ({ ...p, sem: undefined })), props.skills[0]?.group)
    if (!r.ok) { erro.value = r.error; return }
    feitas.value = r.value.feitas
    if (r.value.build) emit('build', r.value.build)
    // trava o que veio e o que a sua build já tinha igual
    const ok = new Set(r.value.feitas.filter((f) => f.ok || /já está/.test(f.erro ?? '')).map((f) => f.id))
    const t: Travas = { nos: [], slots: [], suportes: [] }
    for (const p of list) {
      if (!ok.has(p.id)) continue
      if (p.noId !== undefined) t.nos.push({ id: p.noId, nome: nome(p) })
      else if (p.tipo === 'item' && p.slot) t.slots.push({ slot: p.slot, nome: nome(p) })
      else if (p.tipo === 'suporte' && p.gemId) t.suportes.push({ id: p.gemId, nome: nome(p) })
    }
    emit('travas', t)
  } catch (e) { erro.value = (e as Error).message } finally { busy.value = false }
}
const erroDe = (id: string) => feitas.value?.find((f) => f.id === id)
</script>

<template>
  <div class="pecas">
    <h4>Peças-chave da referência</h4>
    <p class="muted mini">
      O PoB tira cada peça da referência sozinha e mede quanto ela rende hoje: dano da habilidade {{ xNome }} e golpes
      aguentados. Peças: itens, suportes da {{ xNome }}, outras habilidades (auras, maldições), notáveis, chaves e nós de
      ascensão. Linha de item que o PoB não calcula aparece como "sem dado" e não entra na conta.
    </p>
    <div class="opts">
      <button :disabled="busy" @click="achar">{{ busy && !res ? 'Calculando…' : res ? 'Calcular de novo' : 'Achar peças-chave' }}</button>
      <label v-if="res"><input v-model="todas" type="checkbox" /> mostrar todas ({{ lido?.pecas.length }})</label>
    </div>
    <p v-if="erro" class="erro">{{ erro }}</p>
    <template v-if="res && lido">
      <table class="tab">
        <tr><th></th><th>Peça</th><th>Rende no dano de {{ xNome }}</th><th>Rende nos golpes</th><th>Nota</th></tr>
        <tr v-for="p in mostradas" :key="p.id">
          <td><input v-model="marcadas" type="checkbox" :value="p.id" :disabled="busy || !podeTrazer(p)" :title="podeTrazer(p) ? 'trazer e travar' : 'vem de item: traga o item'" /></td>
          <td><span class="tag">{{ TIPO[p.tipo] }}</span><span v-if="unico(p)" class="tag unico">único</span> {{ nome(p) }}
            <div v-if="p.semDado?.length" class="muted mini">sem dado (o PoB não calcula): {{ (p.semDado as string[]).join(' · ') }}</div>
            <div v-if="p.erro" class="perda mini">{{ p.erro }}</div>
            <div v-if="erroDe(p.id)" :class="erroDe(p.id)!.ok ? 'ganho mini' : 'perda mini'">{{ erroDe(p.id)!.ok ? 'trazida e travada' : erroDe(p.id)!.erro }}</div></td>
          <td :class="{ ganho: (rendeDps(p) ?? 0) > 0, perda: (rendeDps(p) ?? 0) < 0 }">{{ fmt(rendeDps(p)) }}</td>
          <td :class="{ ganho: (rendeGolpes(p) ?? 0) > 0, perda: (rendeGolpes(p) ?? 0) < 0 }">{{ fmt(rendeGolpes(p)) }}</td>
          <td>{{ p.nota === undefined ? 'sem dado' : pctTxt(-p.nota) }}</td>
        </tr>
      </table>
      <p class="muted mini">"Rende" = com a peça / sem a peça − 1. Nota = quanto a nota cai sem ela (pesos da aba Critérios). Por padrão aparecem as {{ MOSTRA }} que mais pesam.</p>

      <h4>Pares</h4>
      <p class="muted mini">
        {{ res.candidatos }} par(es) testado(s): os do grafo de condições (uma peça aplica um estado que a outra usa) e as 8
        peças mais fortes entre si. Para cada par, o PoB mede quanto uma peça rende com a outra na build e quanto rende sem ela.
        <b>Sinergia</b>: rende mais com a outra (fator acima de 1,05: com a outra na build, o multiplicador que a peça dá fica
        esse tanto de vezes maior; o fator é o mesmo olhando de qualquer uma das duas). <b>Se sobrepõem</b>: rende mais sem a outra (as duas mexem no mesmo número). Peças
        independentes só multiplicam (fator 1) e não aparecem.
      </p>
      <p v-if="!lido.pares.length" class="muted">Nenhum par passou de 5%.</p>
      <ul class="pares">
        <li v-for="pr in lido.pares.slice(0, 12)" :key="pr.a + pr.b">
          <span :class="pr.tipo === 'sinergia' ? 'ganho' : 'perda'">{{ pr.tipo === 'sinergia' ? 'Sinergia' : 'Se sobrepõem' }}</span> (fator {{ pr.fator.toLocaleString('pt-BR', { maximumFractionDigits: 2 }) }}):
          <b>{{ nome(porId.get(pr.a)) }}</b> e <b>{{ nome(porId.get(pr.b)) }}</b>
          <span v-if="pr.estadoPt" class="muted"> (pelo grafo: {{ pr.estadoPt }})</span>
          <div class="mini">{{ pr.medida === 'dps' ? `dano de ${xNome}` : 'golpes aguentados' }}:
            {{ nome(porId.get(pr.a)) }} rende {{ fmt(pr.aCom) }} com a outra e {{ fmt(pr.aSem) }} sem ela;
            {{ nome(porId.get(pr.b)) }} rende {{ fmt(pr.bCom) }} com a outra e {{ fmt(pr.bSem) }} sem ela.</div>
        </li>
      </ul>

      <div class="opts">
        <button :disabled="busy || !marcadas.length" @click="trazer">Trazer e travar as marcadas ({{ marcadas.length }})</button>
        <span class="muted mini">Item: entra no lugar do seu nessa parte. Suporte: entra no grupo da sua {{ gemPt(props.skills[0]?.name) ?? props.skills[0]?.name ?? 'X' }}. Habilidade: grupo novo. Nó: pega com o caminho (ascensão só se for a mesma). Travadas: as trocas da árvore automática não tiram o nó, e os itens e suportes automáticos não mexem.</span>
      </div>
    </template>
  </div>
</template>

<style scoped>
.pecas { border-top: 1px dashed #3a3027; margin-top: 10px; padding-top: 6px; }
h4 { margin: 8px 0 4px; color: #e8cd8e; }
.opts { display: flex; gap: 0.8rem; align-items: center; flex-wrap: wrap; margin: 0.4rem 0; }
.mini { font-size: .85em; }
.tab td, .tab th { padding: 2px 12px 2px 0; text-align: left; vertical-align: top; }
.tag { border: 1px solid #6b5a3e; color: #e8cd8e; font-size: .72em; padding: 0 5px; border-radius: 4px; text-transform: uppercase; letter-spacing: .06em; margin-right: 4px; }
.tag.unico { color: #d6884b; border-color: #8a5a2e; }
.pares li { margin: 4px 0; }
.ganho { color: #5fd3b5; }
.perda { color: #f2884b; }
</style>
