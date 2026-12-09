#!/usr/bin/env python3
"""Gera src/shared/data/condicoes.json (grafo de condições que o app usa) a partir do catálogo de interações.

Uso: python3 -I scripts/condicoes-app.py <pasta catalogo-interacoes/dados> <commit do PoB> [saida]

Entram só linhas confirmadas (regra nº 1):
- consome/pob: o PoB calcula a linha com uma condição E ligar/desligar a condição mudou o número no teste
  (verificar.lua / verificar-gemas.lua). Só estas geram "inativo na sua build" e caixa ligada sozinha.
- consome/sem-dado: o PoB marca o stat como não suportado e a linha foi lida à mão (consome mesmo o estado).
  Só aviso "sem dado". Linhas que existem só na descrição da gema ficam de fora (não dá para provar que o PoB ignora).
- aplica: lidas à mão (revisao-manual.json tira as erradas). Servem para dizer que o estado TEM fonte na build.
Caixas: só as do tipo "check" (liga/desliga), do mesmo lado (jogador/inimigo) que a condição testada e com o nome
da própria condição (conditionEnemyFrozen para Frozen), para não ligar junto outro estado (chão, buff de outra habilidade).
"""
import json, os, re, sys

DADOS = sys.argv[1]
COMMIT = sys.argv[2]
SAIDA = sys.argv[3] if len(sys.argv) > 3 else os.path.join(os.path.dirname(__file__), "..", "src", "shared", "data", "condicoes.json")


def ler(nome):
    with open(os.path.join(DADOS, nome), encoding="utf-8") as f:
        return json.load(f)


def norm(t):
    """Mesmo texto com números trocados por # (igual a normText no engine/bridge.lua)."""
    t = re.sub(r"\(-?[0-9.]+--?[0-9.]+\)", "#", t)
    t = re.sub(r"[0-9]+(\.[0-9]+)?", "#", t)
    return re.sub(r"\s+", " ", t).strip().lower()


cat = ler("catalogo.json")
fontes = cat["fontes"]
casos = {}
for nome in ("casos-pob-arvore-itens.json", "casos-pob-gemas.json"):
    for c in ler(nome):
        casos[(c.get("skillId"), c["texto"])] = c["conds"]


def txt(t):
    """Texto para mostrar: as quebras de linha das descrições de gema viram espaço."""
    return re.sub(r"\s*\n\s*", " ", t)


def chave(e):
    f = e["fonte"]
    if f.startswith("item:"):
        return "item:" + norm(e["texto"])
    return f  # "no:<id>" ou "skill:<id do PoB>"


LADO = {"enemy": "inimigo", "player": "jogador"}
consome, aplica, vistos = [], [], set()
for e in cat["arestas"]:
    conf = e.get("confirmacao")
    st = e["pob"]["status"]
    if e["papel"] == "aplica" and conf == "leitura":
        k = (e["estado"], chave(e))
        if k in vistos: continue
        vistos.add(k)
        aplica.append({"estado": e["estado"], "chave": chave(e), "texto": txt(e["texto"])})
    elif e["papel"] == "consome" and conf == "pob":
        sid = e["fonte"].split(":", 1)[1] if e["fonte"].startswith("skill:") else None
        conds = casos.get((sid, e["texto"])) or casos.get((None, e["texto"]))
        if not conds: continue
        lados = {LADO[c["lado"]] for c in conds}
        nomes = {c["nome"].split(":", 1)[1] for c in conds}
        # a caixa tem de ser a do próprio estado (ex.: "Is the enemy Shocked?"), nunca a de outro estado que também
        # liga este (ex.: "Is the enemy on Shocked Ground?" liga Shocked e o chão eletrificado)
        nomesCaixa = {x.lower() for n in nomes for x in (n, "condition" + n, "conditionEnemy" + n)}
        caixas = sorted({(c["var"], c["rotulo"], c["lado"], tuple(c["ifSkill"] if isinstance(c.get("ifSkill"), list) else [c["ifSkill"]] if c.get("ifSkill") else [])) for c in e["pob"].get("caixas", [])
                         if c["lado"] in lados and c.get("tipo") == "check" and c["var"].lower() in nomesCaixa})
        consome.append({"estado": e["estado"], "chave": chave(e), "texto": txt(e["texto"]), "status": "pob",
                        "conds": [{"lado": c["lado"], "nome": c["nome"]} for c in conds],
                        "caixas": [dict({"var": v, "rotulo": r, "lado": l}, **({"seHabilidade": list(sk)} if sk else {})) for v, r, l, sk in caixas]})
    elif e["papel"] == "consome" and conf == "leitura" and st == "ignorado":
        consome.append({"estado": e["estado"], "chave": chave(e), "texto": txt(e["texto"]), "status": "sem-dado"})

consome.sort(key=lambda x: (x["estado"], x["chave"], x["texto"]))
aplica.sort(key=lambda x: (x["estado"], x["chave"]))
estados = {s["id"]: {"en": s["en"], "pt": s["pt"]} for s in cat["estados"]}
out = {
    "fonte": "catálogo de interações (PoB-PoE2 %s), revisão manual + teste no PoB de 09/12/2026" % COMMIT,
    "estados": estados,
    "consome": consome,
    "aplica": aplica,
}
with open(SAIDA, "w", encoding="utf-8") as f:
    json.dump(out, f, ensure_ascii=False, indent=0, sort_keys=True)
    f.write("\n")
print("consome pob", sum(1 for c in consome if c["status"] == "pob"), "sem-dado", sum(1 for c in consome if c["status"] == "sem-dado"),
      "aplica", len(aplica), "->", SAIDA)
