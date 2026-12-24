#!/usr/bin/env python3
"""Fase 14 (alerta de patch): compara duas versões do jogo e grava só o que mudou, para o app cruzar com a build.

Uso: python3 -I scripts/patch/comparar.py <pasta velha> <pasta nova> <saida.json> <relatorio.md>
Cada pasta (feita por scripts/patch/gerar.sh) tem: foto.json (textos do PoB), tables/English/*.json (tabelas oficiais
do jogo), condicoes.json (grafo de condições daquela versão) e versao.json ({jogo, pob, pobVersao}).

De onde vem cada mudança (campo `fonte`):
- jogo:  a tabela oficial do jogo mudou para aquela peça;
- texto: os números do jogo são os mesmos e os do texto também; só a redação mudou;
- pob:   só o PoB mudou; o texto do PoB mudou e a tabela do jogo não (correção de dado do PoB, não é o patch).
"""
import json, os, re, struct, sys
from collections import defaultdict

VELHA, NOVA, SAIDA, RELATORIO = sys.argv[1:5]


def ler(pasta, nome):
    with open(os.path.join(pasta, nome), encoding="utf-8") as f:
        return json.load(f)


NUM = re.compile(r"\d+(?:\.\d+)?")
FAIXA = re.compile(r"\(-?\d+(?:\.\d+)?--?\d+(?:\.\d+)?\)")


def numeros(linhas):
    return sorted(NUM.findall(" ".join(linhas)))


def modelo(linha):
    return re.sub(r"\s+", " ", NUM.sub("#", FAIXA.sub("#", linha))).strip().lower()


def faixas(linha):
    """[(min, max)] de cada número da linha, na ordem"""
    out = []
    for m in re.finditer(FAIXA.pattern + "|" + NUM.pattern, linha):
        t = m.group(0)
        if t.startswith("("):
            a, b = re.match(r"\((-?[\d.]+)-(-?[\d.]+)\)", t).groups()
            a, b = float(a), float(b)
            out.append((min(a, b), max(a, b)))
        else:
            out.append((float(t), float(t)))
    return out


def sobra(a, b):
    """linhas de a que não estão em b (contando repetição)"""
    b = list(b)
    out = []
    for x in a:
        if x in b: b.remove(x)
        else: out.append(x)
    return out


def ler_arvore(pasta):
    """quem está ligado a quem na árvore, do arquivo do próprio jogo (PassiveSkillGraph.psg, versão 3; formato do Export do PoB)"""
    b = open(os.path.join(pasta, "files", "Metadata@PassiveSkillGraph.psg"), "rb").read()
    p = 0

    def le(fmt):
        nonlocal p
        v = struct.unpack_from("<" + fmt, b, p)
        p += struct.calcsize("<" + fmt)
        return v

    assert le("H")[0] == 3, "versão nova do arquivo da árvore: conferir o formato"
    p += 11
    n = le("I")[0]
    p += 8 * n
    viz = defaultdict(set)
    for _ in range(le("I")[0]):
        le("ffIIB")
        for _ in range(le("I")[0]):
            i = le("III")[0]
            viz[i]
            for _ in range(le("I")[0]):
                o = le("Ii")[0]
                viz[i].add(o); viz[o].add(i)
    assert p == len(b), "sobrou dado no arquivo da árvore: conferir o formato"
    return viz


class Jogo:
    """as tabelas oficiais de uma versão, com as referências por índice trocadas pelo nome"""

    def __init__(self, pasta):
        t = lambda n: ler(pasta, f"tables/English/{n}.json")
        S = [x["Id"] for x in t("Stats")]
        st = lambda l: [S[i] for i in l or []]
        self.nos = {}
        for r in t("PassiveSkills"):
            v = [(s, r.get(f"Stat{i + 1}Value")) for i, s in enumerate(st(r["Stats"]))]
            self.nos[r["PassiveSkillGraphId"]] = (r["Name"], v)
        efeitos, conjuntos, bases, mods = t("GrantedEffects"), t("GrantedEffectStatSets"), t("BaseItemTypes"), t("Mods")
        porConj, porEf, qual = defaultdict(list), defaultdict(list), defaultdict(list)
        for r in t("GrantedEffectStatSetsPerLevel"):
            porConj[r["StatSet"]].append([r["GemLevel"], r["SpellCritChance"], r["AttackCritChance"], r["BaseMultiplier"], st(r["AdditionalFlags"]),
                                          st(r["AdditionalStats"]), r["AdditionalStatsValues"], st(r["FloatStats"]), r["BaseResolvedValues"]])
        for r in t("GrantedEffectsPerLevel"):
            porEf[r["GrantedEffect"]].append([r[k] for k in ("Level", "StoredUses", "Cooldown", "CostAmounts", "Reservation")])
        for r in t("GrantedEffectQualityStats"):
            qual[r["GrantedEffect"]].append([st(r["Stats"]), r["StatsValuesPermille"]])
        self.arvore = ler_arvore(pasta)
        self.skills = {}
        for i, e in enumerate(efeitos):
            cj = [c for c in [e["StatSet"]] + (e["AdditionalStatSets"] or []) if c is not None]
            self.skills[e["Id"]] = [e["CastTime"], porEf[i], qual[i], [
                [st(conjuntos[c]["ConstantStats"]), conjuntos[c]["ConstantStatsValues"], st(conjuntos[c]["ImplicitStats"]),
                 conjuntos[c]["BaseEffectiveness"], conjuntos[c]["IncrementalEffectiveness"], porConj[c]] for c in cj]]
        self.mods = {}
        for r in mods:
            self.mods[r["Id"]] = [r["Level"]] + [(S[r[f"Stat{i}"]], r[f"Stat{i}Value"]) for i in range(1, 7) if r[f"Stat{i}"] is not None]
        extra = defaultdict(list)
        for n in ("WeaponTypes", "ArmourTypes", "ShieldTypes"):
            for r in t(n):
                extra[r["BaseItemType"]].append({k: v for k, v in r.items() if k not in ("_index", "BaseItemType")})
        self.bases = {b["Id"]: [b["Name"], [mods[m]["Id"] for m in b["Implicit_Mods"] or []],
                                [self.mods[mods[m]["Id"]] for m in b["Implicit_Mods"] or []], extra[i]] for i, b in enumerate(bases)}
        limpo = lambda x: re.sub(r"\[(?:[^\]|]*\|)?([^\]]*)\]", r"\1", x or "").replace("\r", "")
        self.glossario = {r["Id"]: (limpo(r["Term"]), limpo(r["Definition"])) for r in t("KeywordPopups")}


def fonte(chave, a, b, antes, depois):
    if chave not in a and chave not in b: return "pob"
    if a.get(chave) != b.get(chave): return "jogo"
    return "texto" if numeros(antes) == numeros(depois) else "pob"


vF, nF = ler(VELHA, "foto.json"), ler(NOVA, "foto.json")
vJ, nJ = Jogo(VELHA), Jogo(NOVA)
TESTE = re.compile(r"\[DNT|\[UNUSED|INCOMPLETE", re.I)

# ---------- habilidades e suportes ----------
def donos(foto):
    d = defaultdict(set)
    for g in foto["gemas"].values():
        for e in g["efeitos"]: d[e].add(g["nome"])
    return d


vD, nD = donos(vF), donos(nF)
skills = []
for sid in sorted(set(vF["skills"]) | set(nF["skills"])):
    a, b = vF["skills"].get(sid), nF["skills"].get(sid)
    if a == b: continue
    s = b or a
    if TESTE.search(s.get("nome") or ""): continue
    gemas = sorted(vD.get(sid, set()) | nD.get(sid, set()))
    reg = {"id": sid, "nome": s.get("nome") or sid, "gemas": gemas, "suporte": bool(s.get("suporte"))}
    if not a or not b:
        reg.update(tipo="nova" if b else "saiu", fonte="jogo" if (sid in vJ.skills) != (sid in nJ.skills) else "pob")
        skills.append(reg)
        continue
    faixasNv, todasA, todasB = [], [], []
    nva, nvb = a["niveis"] or {}, b["niveis"] or {}
    for nv in range(1, 41):
        x, y = (nva.get(str(nv)) if nva else None), (nvb.get(str(nv)) if nvb else None)
        if not x or not y: continue
        menos, mais = sobra(x["linhas"], y["linhas"]), sobra(y["linhas"], x["linhas"])
        ca, cb = x["campos"] or {}, y["campos"] or {}
        campos = {k: [ca.get(k), cb.get(k)] for k in sorted(set(ca) | set(cb)) if ca.get(k) != cb.get(k)}
        if not menos and not mais and not campos: continue
        todasA += menos; todasB += mais
        f = {"menos": menos, "mais": mais}
        if campos: f["campos"] = campos
        if faixasNv and faixasNv[-1]["n"][1] == nv - 1 and {k: v for k, v in faixasNv[-1].items() if k != "n"} == f: faixasNv[-1]["n"][1] = nv
        else: faixasNv.append({"n": [nv, nv], **f})
    qa, qb = a["qualidade"], b["qualidade"]
    reg["tipo"] = "mudou"
    if faixasNv: reg["niveis"] = faixasNv
    if qa != qb: reg["qualidade"] = [qa, qb]
    if a.get("tempo") != b.get("tempo"): reg["tempo"] = [a.get("tempo"), b.get("tempo")]
    if (a.get("descricao") or "") != (b.get("descricao") or ""): reg["descricao"] = [a.get("descricao") or "", b.get("descricao") or ""]
    if not any(k in reg for k in ("niveis", "qualidade", "tempo", "descricao")): continue
    temCampo = any("campos" in f for f in faixasNv) or "tempo" in reg
    reg["fonte"] = fonte(sid, vJ.skills, nJ.skills, todasA + qa, todasB + qb)
    if reg["fonte"] == "texto" and temCampo: reg["fonte"] = "pob"
    skills.append(reg)
mostradas = {s["id"] for s in skills}
# números internos do jogo que mudaram sem aparecer em nenhum texto: o app avisa que não sabe dizer o quê
semTexto = [{"id": i, "nome": nF["skills"][i].get("nome") or i, "gemas": sorted(nD.get(i, set()))}
            for i in sorted(nF["skills"]) if i in vJ.skills and i in nJ.skills and vJ.skills[i] != nJ.skills[i] and i not in mostradas]

# ---------- árvore ----------
nos = []
for nid in sorted(set(vF["nos"]) | set(nF["nos"]), key=int):
    a, b = vF["nos"].get(nid), nF["nos"].get(nid)
    if a == b: continue
    s = b or a
    if TESTE.search(s.get("nome") or ""): continue
    la, lb = (a or {}).get("linhas", []), (b or {}).get("linhas", [])
    reg = {"id": int(nid), "nome": s["nome"], "no": s["tipo"], "tipo": "mudou" if a and b else "novo" if b else "saiu"}
    if s.get("ascensao"): reg["ascensao"] = s["ascensao"]
    if a and b:
        if a["nome"] != b["nome"]: reg["nomeAntes"] = a["nome"]
        cortadas = sorted(set(a["vizinhos"]) - set(b["vizinhos"]))
        cortadas = [v for v in cortadas if v in vJ.arvore.get(int(nid), ()) and v not in nJ.arvore.get(int(nid), ())]
        if cortadas: reg["cortadas"] = cortadas
        reg["menos"], reg["mais"] = sobra(la, lb), sobra(lb, la)
        if not reg["menos"] and not reg["mais"] and not cortadas and "nomeAntes" not in reg: continue
        reg["fonte"] = "jogo" if cortadas and la == lb else fonte(int(nid), vJ.nos, nJ.nos, la, lb)
    else:
        reg["menos"], reg["mais"] = la, lb
        reg["fonte"] = "jogo" if (int(nid) in vJ.arvore) != (int(nid) in nJ.arvore) else "pob"
    nos.append(reg)

# ---------- linhas de item ----------
def casa(x, y):
    """as faixas de duas linhas do mesmo modelo se cruzam?"""
    fx, fy = faixas(x), faixas(y)
    return len(fx) == len(fy) and all(p[0] <= q[1] and q[0] <= p[1] for p, q in zip(fx, fy))


# listas do PoB que só valem num tipo de item; o resto pode estar em qualquer equipamento
ONDE = {"Jewel": "joia", "Flask": "frasco", "Charm": "patua", "Prospero's Coin": "moeda"}
onde = lambda lista: ONDE.get(lista, "equipamento")
mudados = {}
iguais = defaultdict(list)
for mid, a in vF["mods"].items():
    b = nF["mods"].get(mid)
    if b and a["linhas"] == b["linhas"]:
        for l in a["linhas"]: iguais[(onde(mid.split(":", 1)[0]), modelo(l))].append(l)
    else: mudados[mid] = (a, b)
mods = []
for mid, (a, b) in sorted(mudados.items()):
    oid = mid.split(":", 1)[1]
    lb = (b or {}).get("linhas", [])
    menos, mais = sobra(a["linhas"], lb), sobra(lb, a["linhas"])
    if TESTE.search(" ".join(menos + mais)): continue
    mods.append({"id": oid, "onde": onde(mid.split(":", 1)[0]), "tipo": "mudou" if b else "saiu", "menos": menos, "mais": mais, "antes": " ".join(a["linhas"]), "depois": " ".join(lb),
                 "fonte": fonte(oid, vJ.mods, nJ.mods, a["linhas"], lb) if b else "jogo" if (oid in vJ.mods) != (oid in nJ.mods) else "pob",
                 # outra linha que não mudou tem o mesmo texto e a mesma faixa: não dá para saber qual é a do item
                 "ambiguo": any(casa(l, m) for l in menos for m in iguais[(onde(mid.split(":", 1)[0]), modelo(l))])})
# o mesmo mod pode estar em mais de uma lista do PoB
vistos, unicosMods = set(), []
for m in mods:
    k = (m["id"], tuple(m["menos"]), tuple(m["mais"]))
    if k not in vistos: vistos.add(k); unicosMods.append(m)
mods = unicosMods
modsNovos = sorted({m.split(":", 1)[1] for m in nF["mods"] if m not in vF["mods"] and m.split(":", 1)[1] in nJ.mods and m.split(":", 1)[1] not in vJ.mods})

# ---------- bases ----------
ROT = {}
bases = []
for bid in sorted(set(vF["bases"]) | set(nF["bases"])):
    a, b = vF["bases"].get(bid), nF["bases"].get(bid)
    s = b or a
    nome = s.get("nome") or bid
    if TESTE.search(nome): continue
    la, lb = (a or {}).get("linhas", []), (b or {}).get("linhas", [])
    if a and b and la == lb: continue
    f = fonte(bid, vJ.bases, nJ.bases, la, lb) if a and b else "jogo" if (bid in vJ.bases) != (bid in nJ.bases) else "pob"
    bases.append({"nome": nome, "tipo": "mudou" if a and b else "nova" if b else "saiu", "menos": sobra(la, lb), "mais": sobra(lb, la), "fonte": f})

# ---------- únicos ----------
META = re.compile(r"^(Version|Variant|Selected Variant|League|Source|Requires|LevelReq|Implicits|Upgrade|Radius|Limited to|Has Alt Variant.*|Sockets|Rune|Quality|Item Level|Unreleased|Last)\b")
def corpo(linhas):
    # id de mod sem texto (UniqueAlgumaCoisa1) não diz nada para a pessoa
    return [re.sub(r"\{[^}]*\}", "", l).strip() for l in linhas[2:] if not META.match(l) and not re.match(r"^(\{[^}]*\})*Unique\w+$", l)]


def porNome(foto):
    d = defaultdict(list)
    for k, l in foto["unicos"].items(): d[k.split("|")[0]] += [corpo(l)]
    return {k: sum(v, []) for k, v in d.items()}


doJogoA = {modelo(l) for m in mods if m["fonte"] == "jogo" for l in m["menos"]}
doJogoB = {modelo(l) for m in mods if m["fonte"] == "jogo" for l in m["mais"]}
uA, uB = porNome(vF), porNome(nF)
unicos = []
for nome in sorted(set(uA) | set(uB)):
    if TESTE.search(nome): continue
    a, b = uA.get(nome), uB.get(nome)
    if a is None or b is None:
        # entrar ou sair da lista do PoB não prova que entrou ou saiu do jogo
        unicos.append({"nome": nome, "tipo": "novo" if b is not None else "saiu", "menos": [], "mais": [], "fonte": "pob"})
        continue
    menos, mais = sobra(a, b), sobra(b, a)
    if not menos and not mais: continue
    prova = any(modelo(l) in doJogoA for l in menos) and any(modelo(l) in doJogoB for l in mais)
    unicos.append({"nome": nome, "tipo": "mudou", "menos": menos, "mais": mais, "fonte": "jogo" if prova else "texto" if numeros(menos) == numeros(mais) else "pob"})

# ---------- glossário ----------
glossario = []
for gid in sorted(set(vJ.glossario) | set(nJ.glossario)):
    a, b = vJ.glossario.get(gid), nJ.glossario.get(gid)
    # termo sem nome é nota interna de um item, não uma palavra do glossário
    if a == b or not (b or a)[0]: continue
    fr = lambda t: [x.strip() for x in re.split(r"(?<=\.)\s+|\n+", t[1]) if x.strip()] if t else []
    glossario.append({"id": gid, "termo": (b or a)[0], "tipo": "mudou" if a and b else "novo" if b else "saiu", "menos": sobra(fr(a), fr(b)), "mais": sobra(fr(b), fr(a))})

# ---------- grafo de condições ----------
def grafo(pasta):
    c = ler(pasta, "condicoes.json")
    d = {}
    for papel in ("aplica", "consome"):
        for e in c[papel]:
            d[(papel, e["estado"], e["chave"])] = e
    return c, d


(cA, gA), (cB, gB) = grafo(VELHA), grafo(NOVA)
nomesS = {**{i: s.get("nome") for i, s in vF["skills"].items()}, **{i: s.get("nome") for i, s in nF["skills"].items()}}
nomesN = {**{i: s.get("nome") for i, s in vF["nos"].items()}, **{i: s.get("nome") for i, s in nF["nos"].items()}}
mudouS, mudouN = {s["id"]: s for s in skills}, {str(n["id"]): n for n in nos}
def textos(foto):
    """todo texto de linha daquela versão, para saber se uma ligação sumiu do jogo ou só do teste"""
    d = {"skill": defaultdict(set), "no": {}, "item": set()}
    junta = lambda l: re.sub(r"\s+", " ", " ".join(l))
    for i, s in foto["skills"].items():
        for nv in (s["niveis"] or {}).values(): d["skill"][i].add(modelo(junta(nv["linhas"])))
        d["skill"][i].add(modelo(junta([s.get("descricao") or ""] + list(s["qualidade"]))))
    for i, n in foto["nos"].items(): d["no"][i] = modelo(junta(n["linhas"]))
    for m in foto["mods"].values(): d["item"].add(modelo(junta(m["linhas"]))); d["item"].update(modelo(l) for l in m["linhas"])
    for u in foto["unicos"].values(): d["item"].update(modelo(l) for l in corpo(u)); d["item"].add(modelo(junta(corpo(u))))
    return d


tA, tB = textos(vF), textos(nF)
def tem(t, chave, texto):
    tipo, i = chave.split(":", 1)
    m = modelo(re.sub(r"\{[^}]*\}", "", texto))
    if tipo == "item": return m in t["item"] or any(m in x for x in t["item"])
    if tipo == "no": return m in t["no"].get(i, "")
    return any(m in x for x in t["skill"].get(i, ()))


def fonteLiga(chave):
    """a ligação vem de uma peça que o jogo mudou? (linha de item: só o PoB diz, a tabela não liga nome a mod)"""
    tipo, i = chave.split(":", 1)
    r = mudouS.get(i) if tipo == "skill" else mudouN.get(i) if tipo == "no" else None
    if tipo == "item": return "jogo" if i in doJogoA or i in doJogoB else "pob"
    return r["fonte"] if r else "pob"


def liga(k, e, tipo):
    papel, estado, chave = k
    t, i = chave.split(":", 1)
    r = {"tipo": tipo, "papel": papel, "estado": estado, "chave": chave, "texto": re.sub(r"^\{[^}]*\}", "", e["texto"]), "fonte": fonteLiga(chave)}
    if t == "skill": r["nome"] = nomesS.get(i) or i
    if t == "no": r["nome"] = nomesN.get(i) or i
    if e.get("status"): r["status"] = e["status"]
    return r


# só conta quando o texto entrou ou saiu dos dados; linha que continua igual e só mudou no teste do PoB fica fora
ligacoes = [liga(k, gB[k], "nova") for k in sorted(gB) if k not in gA and not tem(tA, k[2], gB[k]["texto"])]
ligacoes += [liga(k, gA[k], "removida") for k in sorted(gA) if k not in gB and not tem(tB, k[2], gA[k]["texto"])]
estados = {k: v for k, v in {**cA["estados"], **cB["estados"]}.items()}

# para o app achar na build quem aplica e quem consome os estados que mudaram: nome da gema -> efeitos do grafo
estadosLig = {l["estado"] for l in ligacoes}
noGrafo = {e["chave"].split(":", 1)[1] for c in (cA, cB) for p in ("aplica", "consome") for e in c[p] if e["estado"] in estadosLig and e["chave"].startswith("skill:")}
gemaIds = {}
for g in nF["gemas"].values():
    ids = [e for e in g["efeitos"] if e in noGrafo]
    if ids: gemaIds[g["nome"]] = sorted(set(gemaIds.get(g["nome"], []) + ids))

saida = {"de": ler(VELHA, "versao.json"), "para": ler(NOVA, "versao.json"), "skills": skills, "semTexto": semTexto, "nos": nos, "mods": mods,
         "modsNovos": len(modsNovos), "bases": bases, "unicos": unicos, "glossario": glossario, "ligacoes": ligacoes, "estados": {k: v for k, v in estados.items() if k in estadosLig}, "gemaIds": gemaIds}
with open(SAIDA, "w", encoding="utf-8") as f:
    json.dump(saida, f, ensure_ascii=False, separators=(",", ":"))
    f.write("\n")

# ---------- relatório para conferir ----------
def conta(l): return ", ".join(f"{sum(1 for x in l if x.get('fonte') == k)} {k}" for k in ("jogo", "texto", "pob"))


md = [f"# O que mudou de {saida['de']['jogo']} para {saida['para']['jogo']}", "",
      f"PoB {saida['de']['pobVersao']} ({saida['de']['pob'][:8]}) x {saida['para']['pobVersao']} ({saida['para']['pob'][:8]}). `jogo` = a tabela oficial do jogo mudou; `texto` = só a redação; `pob` = correção de dado do PoB, não é o patch.", "",
      "| Lista | Total | Fonte |", "|---|---|---|"]
for n, l in (("Habilidades e suportes", skills), ("Nós", nos), ("Linhas de item", mods), ("Bases", bases), ("Únicos", unicos)): md.append(f"| {n} | {len(l)} | {conta(l)} |")
md += [f"| Glossário | {len(glossario)} | jogo |", f"| Linhas de item novas | {len(modsNovos)} | jogo |", f"| Ligações do grafo | {len(ligacoes)} | {sum(l['tipo'] == 'nova' for l in ligacoes)} novas, {sum(l['tipo'] == 'removida' for l in ligacoes)} removidas |", ""]
def bloco(t, l, f):
    md.append(f"## {t}")
    for x in l: md.append(f(x))
    md.append("")


def nivel20(s):
    f = [x for x in s.get("niveis", []) if x["n"][0] <= 20 <= x["n"][1]] or s.get("niveis", [])[-1:]
    if not f: return "descrição, qualidade ou tempo"
    return "; ".join([f"{k} {v[0]} → {v[1]}" for k, v in f[0].get("campos", {}).items()] + ["− " + l for l in f[0]["menos"]] + ["+ " + l for l in f[0]["mais"]])


par = lambda x: "; ".join(["− " + l for l in x["menos"]] + ["+ " + l for l in x["mais"]])
bloco("Habilidades e suportes (nível 20 ou o maior)", skills, lambda s: f"- **{s['nome']}** [{s['fonte']}] {s['tipo']}: {nivel20(s) if s['tipo'] == 'mudou' else ''}")
bloco("Números internos do jogo que mudaram sem texto", semTexto, lambda s: f"- {s['nome']} `{s['id']}`")
bloco("Nós", nos, lambda n: f"- **{n['nome']}** {n['id']} [{n['fonte']}] {n['tipo']}: {par(n)}" + (f" | ligação cortada com {n['cortadas']}" if n.get("cortadas") else ""))
bloco("Linhas de item", mods, lambda m: f"- `{m['id']}` [{m['fonte']}]{' (ambígua)' if m['ambiguo'] else ''}: {par(m)}")
bloco("Bases", bases, lambda m: f"- {m['nome']} [{m['fonte']}] {m['tipo']}: {par(m) if m['tipo'] == 'mudou' else ''}")
bloco("Únicos", unicos, lambda m: f"- {m['nome']} [{m['fonte']}] {m['tipo']}: {par(m)}")
bloco("Glossário", glossario, lambda m: f"- {m['termo']} {m['tipo']}: {par(m)}")
bloco("Grafo de condições", ligacoes, lambda e: f"- {e['tipo']}: {e.get('nome') or e['chave']} {e['papel']} {e['estado']} [{e['fonte']}]: {e['texto']}")
with open(RELATORIO, "w", encoding="utf-8") as f: f.write("\n".join(md))
print("\n".join(md[:14]))
