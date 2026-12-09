# Gera src/shared/data/gem-names-ptbr.json: nome da gema em inglês (PoB) -> nome no cliente pt-BR.
# Fonte: listas oficiais do trade do jogo (data/trade2/items-en.json e items-ptbr.json, categoria "gem").
# As duas listas vêm na mesma ordem, com algumas gemas a menos na pt. O alinhamento usa âncoras
# (numeral I/II/III igual, "(Nível N)", nome próprio igual, mesma raiz); entre duas âncoras só se aceita
# o pareamento quando os dois trechos têm o mesmo tamanho. Trecho com sobra fica SEM tradução (sem dado).
# Uso: python3 -I scripts/gem-names-ptbr.py
import json,re,sys,unicodedata
def g(f):
    d=json.load(open(f)); return [c['type'] for c in [c for c in d['result'] if c['id']=='gem'][0]['entries']]
en=g('data/trade2/items-en.json'); pt=g('data/trade2/items-ptbr.json')
ROM=re.compile(r' (I|II|III|IV|V)$'); LV=re.compile(r'\((?:Level|Nível) (\d+)\)')
def norm(s): return ''.join(c for c in unicodedata.normalize('NFD',s.lower()) if unicodedata.category(c)!='Mn')
def rom(s): m=ROM.search(s); return m.group(1) if m else ''
def lv(s): m=LV.search(s); return m.group(1) if m else ''
def caps(s): return {norm(w.strip("'s")) for w in re.findall(r"[A-ZÁÉÍÓÚÂÊÔÃÕÇ][\w']{3,}", s)}
COMMON=set()
def score(a,b):
    if a==b: return 6
    sc=0
    if rom(a)!=rom(b): return -6
    if rom(a): sc+=1
    if lv(a)!=lv(b): return -6
    if lv(a): sc+=3
    ca={w.replace("'",'') for w in caps(a)}; cb=caps(b)
    if ca & cb: sc+=5
    na,nb=norm(a).split(),norm(b).split()
    if any(len(x)>=5 and len(y)>=5 and x[:5]==y[:5] for x in na for y in nb): sc+=2
    return sc
n,m=len(en),len(pt); G=-2
import array
S=[[0.0]*(m+1) for _ in range(n+1)]; B=[[0]*(m+1) for _ in range(n+1)]
for i in range(1,n+1): S[i][0]=i*G; B[i][0]=1
for j in range(1,m+1): S[0][j]=j*G; B[0][j]=2
for i in range(1,n+1):
    for j in range(max(1,i-40),min(m,i+40)+1):
        best=S[i-1][j-1]+score(en[i-1],pt[j-1]); b=0
        if S[i-1][j]+G>best: best=S[i-1][j]+G; b=1
        if S[i][j-1]+G>best: best=S[i][j-1]+G; b=2
        S[i][j]=best; B[i][j]=b
    for j in list(range(1,max(1,i-40)))+list(range(min(m,i+40)+1,m+1)): S[i][j]=-1e9
pairs=[];i,j=n,m
while i>0 or j>0:
    b=B[i][j] if i>0 and j>0 else (1 if i>0 else 2)
    if b==0: pairs.append((i-1,j-1)); i-=1; j-=1
    elif b==1: pairs.append((i-1,None)); i-=1
    else: pairs.append((None,j-1)); j-=1
pairs.reverse()

anch=[k for k,(a,b) in enumerate(pairs) if a is not None and b is not None and score(en[a],pt[b])>=1]
out={}; unresolved=[]
bounds=[-1]+anch+[len(pairs)]
for a,b in zip(bounds,bounds[1:]):
    if a>=0: out[en[pairs[a][0]]]=pt[pairs[a][1]]
    seg=pairs[a+1:b]
    if all(x[0] is not None and x[1] is not None for x in seg):
        for x in seg: out[en[x[0]]]=pt[x[1]]
    else:
        unresolved+=[en[x[0]] for x in seg if x[0] is not None]
# Skills concedidas por item (ex.: Freezing Shards da varinha) não estão na lista de gemas: vêm dos mods
# "Grants Skill: Level # X" / "Concede Habilidade: X nível #", pareados pelo id do stat (mesmo id nos dois idiomas).
def stats(f):
    d=json.load(open(f)); o={}
    for gr in d['result']:
        for e in gr['entries']: o.setdefault((gr['id'],e['id']),[]).append(e['text'])
    return o
se=stats('data/trade2/stats-en.json'); sp=stats('data/trade2/stats-ptbr.json')
granted=0
for k,v in se.items():
    for i,t in enumerate(v):
        m=re.match(r'^Grants Skill: Level # (.+)$',t)
        p2=sp.get(k,[None]*(i+1))
        q=re.match(r'^Concede Habilidade: (.+) nível #$',p2[i] or '') if i<len(p2) else None
        if m and q and m.group(1) not in out:
            out[m.group(1)]=q.group(1); granted+=1
print('skills de item:',granted)
json.dump({"fonte":"trade2 items en/pt-BR (categoria gem) e stats \"Grants Skill\"/\"Concede Habilidade\"","semTraducao":sorted(unresolved),"nomes":dict(sorted(out.items()))},open('src/shared/data/gem-names-ptbr.json','w'),ensure_ascii=False,indent=1)
print(len(out),'traduzidas; sem tradução:',unresolved)
