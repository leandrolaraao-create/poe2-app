# Gera src/shared/data/filtro-loot.json: bases (nome, classe do filtro, defesa, nível de queda) e nomes dos mods.
# Fontes: BaseItemTypes, ItemClasses e Mods dos arquivos oficiais do jogo (servidor de patch da GGG, exportados na bancada
# com pathofexile-dat) e, para o que define onde cada mod nasce, Data/Bases e Data/ModItem.lua do PoB (vendor/pob).
# Os dois lados são conferidos: base ou mod com nome diferente do arquivo oficial usa o oficial ou fica de fora.
# Uso: python3 -I scripts/filtro-dados.py <pasta tables do pathofexile-dat> <versão do jogo>
import json,re,subprocess,sys
src,ver=sys.argv[1],sys.argv[2]
ler=lambda n: json.load(open(f'{src}/English/{n}.json'))
classes=[c['Name'] for c in ler('ItemClasses')]
base={b['Id']:b for b in ler('BaseItemTypes')}
mods={m['Id']:m for m in ler('Mods')}
pob=json.loads(subprocess.run(['vendor/luajit/src/luajit','scripts/filtro-dados.lua','vendor/pob/src/Data'],capture_output=True,text=True,check=True).stdout)
fora=[]; bases=[]; tags=[]; idx={}
def tag(t):
    if t not in idx: idx[t]=len(tags); tags.append(t)
    return idx[t]
nomes={base[b['id']]['Name'] for b in pob['bases'] if b['id'] in base}
for b in pob['bases']:
    o=base.get(b['id'])
    if not o or not o['Name'] or not classes[o['ItemClass']]: fora.append(b['name']); continue
    # base feita com verisium (Runeforged/Runemastered): a base comum de onde ela sai tem o mesmo código sem o fim
    orig=re.sub(r'Verisium.*$','',b['id'])
    r=dict(n=o['Name'],c=classes[o['ItemClass']],q=o['DropLevel'],d=''.join(l for l,k in(('A','ar'),('E','ev'),('S','es')) if b[k]>0),t=[tag(t) for t in b['tags']])
    comum=re.sub(r'^Rune(forged|mastered) ','',o['Name'])
    if orig!=b['id'] and orig in base: r['o']=base[orig]['Name']
    elif comum!=o['Name'] and comum in nomes: r['o']=comum
    if b['name']!=o['Name']: r['p']=b['name']
    bases.append(r)
lm=[]
for m in pob['mods']:
    o=mods.get(m['id'])
    if not o or o['Name']!=m['affix'] or o['Level']!=m['level']: fora.append(m['id']); continue
    if not any(v>0 for v in m['vals']): continue
    lm.append([m['id'],m['affix'],m['group'],m['level'],[tag(k) if v>0 else ~tag(k) for k,v in zip(m['keys'],m['vals'])]])
json.dump({'fonte':f'BaseItemTypes, ItemClasses e Mods dos arquivos oficiais do jogo, patch {ver}; onde cada mod nasce: PoB (vendor/pob)','jogo':ver,'tags':tags,'bases':bases,'mods':lm},
          open('src/shared/data/filtro-loot.json','w'),ensure_ascii=False,separators=(',',':'))
print(len(bases),'bases;',len(lm),'mods;',len(fora),'fora',fora[:10])
