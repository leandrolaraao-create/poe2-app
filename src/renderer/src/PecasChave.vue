<script setup lang="ts">
// Fase 15e (escolha do Leandro, 10/12/2026: análise + travar juntos): peças-chave da build de referência. O PoB tira
// cada peça sozinha e mede quanto ela rende; os pares vêm do grafo de condições e das peças mais fortes. As peças
// marcadas podem vir para a sua build e ficar travadas (a árvore automática e os itens automáticos não mexem nelas).
import { computed, ref } from 'vue'
import type { SkillRef } from '@shared/ascRank'
import type { ImportResult } from '@shared/ipc'
import { lerPecas, motivoZero, rende, rendeMais, type Medida, type Peca, type PecasResult } from '@shared/pecas'
import { pctTxt } from '@shared/nota'
import { gemPt } from '@shared/gemNames'
import { nodePt } from '@shared/nodeNames'
import { SLOT_PT } from '@shared/sealFormat'

export interface Travas { nos: { id: number; nome: string }[]; slots: { slot: string; nome: string }[]; suportes: { id: string; nome: string }[]; /** E5b: skills de apoio travadas (gema de um pacote aplicado) */ gemas?: { id: string; nome: string }[] }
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

// auditoria 12/12: por que uma peça não mexe no dano nem nos golpes, e o que mexe no número sem ser peça
const maisTxt = (p: Peca) => (res.value ? rendeMais(res.value.base, p.sem).slice(0, 4).map((m) => `${m.pt} ${pctTxt(m.pct)}`).join(' · ') : '')
const zeroDe = (p: Peca) => (res.value ? motivoZero(res.value.base, p) : undefined)
const resumoZero = computed(() => {
  const ps = lido.value?.pecas ?? []
  const z = ps.map((p) => zeroDe(p)).filter((m): m is NonNullable<ReturnType<typeof zeroDe>> => !!m)
  // cada peça conta uma vez, no primeiro motivo da ordem abaixo
  const ordem = ['outros', 'caminho', 'semDado', 'desligado', 'conjunto2', 'nada'] as const
  const c: Record<string, number> = {}
  for (const m of z) { const k = ordem.find((o) => m.includes(o))!; c[k] = (c[k] ?? 0) + 1 }
  return { total: z.length, outros: c.outros ?? 0, caminho: c.caminho ?? 0, semDado: (c.semDado ?? 0) + (c.desligado ?? 0), conjunto2: c.conjunto2 ?? 0, nada: c.nada ?? 0 }
})
const ATTR: Record<string, string> = { Str: 'Força', Dex: 'Destreza', Int: 'Inteligência' }
const reqTxt = (m?: Medida) => Object.entries(m?.reqFalta ?? {}).map(([a, v]) => `${ATTR[a] ?? a} ${v!.tem} de ${v!.req}`).join(', ')
const pesoDps = (m?: Medida) => rende(res.value?.base.dps, m?.dps)
const linhasManuais = computed(() => (Array.isArray(res.value?.manuais?.linhas) ? res.value!.manuais!.linhas as import('@shared/pecas').LinhaManual[] : []))
const caixasPeso = computed(() => (Array.isArray(res.value?.caixas) ? res.value!.caixas as import('@shared/pecas').CaixaPeso[] : [])
  .map((c) => ({ ...c, dps: pesoDps(c.sem), golpes: rende(res.value?.base.golpes, c.sem.golpes), mais: res.value ? rendeMais(res.value.base, c.sem).slice(0, 3) : [] }))
  .filter((c) => (c.dps ?? 0) !== 0 || (c.golpes ?? 0) !== 0 || c.mais.length)
  .sort((a, b) => Math.abs(b.dps ?? 0) - Math.abs(a.dps ?? 0)))
const temSet2 = computed(() => (lido.value?.pecas ?? []).filter((p) => p.conjunto === 2).length)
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
            <div v-if="p.statsSemDado?.length" class="muted mini">sem dado: a gema tem efeitos que o PoB não calcula (ids do jogo: {{ p.statsSemDado.join(', ') }})</div>
            <div v-if="p.desligado" class="muted mini">sem dado: desligado na conta do PoB (frasco e patuá só contam se ligados)</div>
            <div v-if="p.conjunto" class="muted mini">ponto do conjunto de arma {{ p.conjunto }}<template v-if="p.conjunto !== res.conjuntoPob">: o PoB só conta para habilidades marcadas só no conjunto {{ p.conjunto }} ({{ res.gruposSoConjunto2 ? `${res.gruposSoConjunto2} grupo(s) marcado(s)` : 'nenhuma nesta build' }})</template></div>
            <div v-if="p.junto?.length" class="mini">caminho para {{ p.junto.length }} nó(s) pego(s) que só se ligam por ela<template v-if="p.junto.length <= 4"> ({{ p.junto.map((j) => nodePt(j.id, j.nome) ?? j.nome).join(', ') }})</template>: com eles, rende {{ fmt(rende(res.base.dps, p.semJunto?.dps)) }} no dano e {{ fmt(rende(res.base.golpes, p.semJunto?.golpes)) }} nos golpes</div>
            <div v-if="Array.isArray(p.habilita) && p.habilita.length" class="mini">habilitadora: produz {{ p.habilita.map((h) => h.rotulo + ' (usado por ' + h.consumidores.join(', ') + ')').join('; ') }}. Tirar não muda o número com o Potencial ligado, mas é ela que sustenta o estado.</div>
            <div v-if="p.skillsJunto?.length" class="mini">a habilidade sai junto: {{ p.skillsJunto.map((x) => x.split(' + ').map((g) => gemPt(g) ?? g).join(' + ')).join('; ') }}</div>
            <div v-if="maisTxt(p)" class="mini">rende também: {{ maisTxt(p) }}</div>
            <div v-if="reqTxt(p.sem)" class="perda mini">sem ela faltam atributos: {{ reqTxt(p.sem) }}</div>
            <div v-if="zeroDe(p)?.[0] === 'nada'" class="muted mini">não mexe em nenhum número que o PoB calcula nesta build</div>
            <div v-if="p.erro" class="perda mini">{{ p.erro }}</div>
            <div v-if="erroDe(p.id)" :class="erroDe(p.id)!.ok ? 'ganho mini' : 'perda mini'">{{ erroDe(p.id)!.ok ? 'trazida e travada' : erroDe(p.id)!.erro }}</div></td>
          <td :class="{ ganho: (rendeDps(p) ?? 0) > 0, perda: (rendeDps(p) ?? 0) < 0 }">{{ fmt(rendeDps(p)) }}</td>
          <td :class="{ ganho: (rendeGolpes(p) ?? 0) > 0, perda: (rendeGolpes(p) ?? 0) < 0 }">{{ fmt(rendeGolpes(p)) }}</td>
          <td>{{ p.nota === undefined ? 'sem dado' : pctTxt(-p.nota) }}</td>
        </tr>
      </table>
      <p class="muted mini">"Rende" = com a peça / sem a peça − 1. Nota = quanto a nota cai sem ela (pesos da aba Critérios). Por padrão aparecem as {{ MOSTRA }} que mais pesam.</p>
      <p v-if="resumoZero.total" class="mini">
        {{ resumoZero.total }} peça(s) não mexem no dano de {{ xNome }} nem nos golpes. Delas, {{ resumoZero.outros }} rendem em outros números do PoB
        (spirit, regeneração, tempo de sobrevivência, totem), {{ resumoZero.caminho }} são caminho para nós que rendem, {{ resumoZero.semDado }} têm efeito que o PoB não calcula (sem dado),
        {{ resumoZero.conjunto2 }} são do conjunto de arma 2 e {{ resumoZero.nada }} não mexem em nada que o PoB calcule.
        "Zero no PoB" não quer dizer inútil: marque "mostrar todas" para ver cada uma.
      </p>

      <template v-if="res.manuais">
        <h4>Efeitos digitados à mão (Custom Modifiers)</h4>
        <p class="mini">
          A aba Configuração desta build tem texto livre de quem a montou, sem fonte do jogo. Ele pesa
          <b :class="{ perda: (pesoDps(res.manuais.sem) ?? 0) > 0 }">{{ fmt(pesoDps(res.manuais.sem)) }}</b> no dano de {{ xNome }}
          (com o texto / sem o texto − 1). Os números das peças acima contam esse texto como se fosse da build; uma peça cujo
          efeito está nele (por exemplo, um item com algo encaixado que o PoB não mostra) aparece rendendo menos do que rende.
        </p>
        <ul class="mini">
          <li v-for="(l, i) in linhasManuais" :key="i">"{{ l.texto }}":
            <template v-if="!l.entende"><span class="muted">o PoB não entende (não entra na conta)</span></template>
            <template v-else>rende {{ fmt(pesoDps(l.sem)) }} no dano<template v-if="res && rendeMais(res.base, l.sem).length">; {{ rendeMais(res.base, l.sem).slice(0, 2).map((m) => `${m.pt} ${pctTxt(m.pct)}`).join(' · ') }}</template></template>
          </li>
        </ul>
      </template>

      <template v-if="caixasPeso.length || res.totens">
        <h4>Caixas ligadas na Configuração</h4>
        <p class="muted mini">Quanto cada caixa ligada pesa (a build com a caixa / a build com a caixa no padrão do PoB − 1). A fonte de cada uma não é conferida aqui: a aba Condições confere as do grafo de condições.</p>
        <p v-if="res.totens && res.totens.config > res.totens.limitePob" class="perda mini">
          "# de totens" está em {{ res.totens.config }}, mas o limite que o PoB calcula é {{ res.totens.limitePob }}.
          <template v-if="res.totens.dobroNaoCalculado">A chave Ancestral Bond diz "Your Totem Limit is doubled" e o PoB não entende essa linha: pelo texto, o limite seria {{ res.totens.limitePob * 2 }}.</template>
        </p>
        <table class="tab mini">
          <tr><th>Caixa</th><th>Valor</th><th>Pesa no dano</th><th>Nos golpes</th><th>Outros</th></tr>
          <tr v-for="c in caixasPeso" :key="c.var">
            <td>{{ c.rotulo }}</td><td>{{ c.valor === true ? 'ligada' : c.valor }}</td>
            <td>{{ fmt(c.dps) }}</td><td>{{ fmt(c.golpes) }}</td><td>{{ c.mais.map((m) => `${m.pt} ${pctTxt(m.pct)}`).join(' · ') }}</td>
          </tr>
        </table>
      </template>

      <p v-if="temSet2 && res.conjuntoPob !== 2" class="mini">
        {{ temSet2 }} peça(s) da lista são pontos do conjunto de arma 2. O PoB faz a conta no conjunto {{ res.conjuntoPob }} e só aplica nós do
        conjunto 2 a habilidades marcadas só nesse conjunto. Se a maldição lançada no conjunto 2 mantém a força depois de voltar ao conjunto 1: sem dado.
      </p>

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
