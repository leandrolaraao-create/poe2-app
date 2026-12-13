# Gera src/shared/data/node-names-ptbr.json: id do nó da árvore -> [nome em inglês, nome no cliente pt-BR].
# Fonte: lista oficial do trade do jogo, mod "Allocates #" / "Atribui #" (explicit.stat_2954116742|<id do nó>),
# em data/trade2/stats-en.json e stats-ptbr.json. O id depois do "|" é o id do nó na árvore.
# Só os nós que o jogo deixa "atribuir" por item (os notáveis) estão nessa lista. Os outros (pequenos,
# de atributo, keystones) ficam SEM nome em pt (sem dado). Confere o nome em inglês com a árvore do PoB:
# id com nome diferente é descartado.
# Uso: python3 -I scripts/node-names-ptbr.py
import json,re,subprocess
def load(f, pre):
    d=json.load(open(f)); r={}
    for g in d['result']:
        for e in g['entries']:
            if e['id'].startswith('explicit.stat_2954116742|'):
                r[e['id'].split('|')[1]]=e['text'][len(pre):] if e['text'].startswith(pre) else None
    return r
en=load('data/trade2/stats-en.json','Allocates '); pt=load('data/trade2/stats-ptbr.json','Atribui ')
# A árvore 1.0 do PoB só vem em tree.lua; o luajit do motor lê e devolve {id: nome}.
TREE='vendor/pob/src/TreeData/1_0/tree.lua'
tree={k:{'name':v} for k,v in json.loads(subprocess.run(['vendor/luajit/src/luajit','scripts/tree-names.lua',TREE],capture_output=True,text=True,check=True).stdout).items()}
out={}; bad=[]
for k,name in en.items():
    p=pt.get(k); n=tree.get(k) or {}
    if not name or not p: bad.append((k,name,p,'sem texto')); continue
    if n.get('name')!=name: bad.append((k,name,p,'árvore: %s'%n.get('name'))); continue
    out[k]=[name,p]
json.dump({'fonte':'trade2 stats "Allocates #" (en) / "Atribui #" (pt-BR), conferido com TreeData/1_0','nos':dict(sorted(out.items(),key=lambda x:int(x[0])))},
          open('src/shared/data/node-names-ptbr.json','w'),ensure_ascii=False,separators=(',',':'))
print(len(out),'nomes;',len(bad),'descartados'); [print(' ',b) for b in bad[:20]]
