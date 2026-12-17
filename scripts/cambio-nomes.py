# Gera data/cambio/nomes.json: código interno do item (Metadata/...) -> nome em inglês e no cliente pt-BR.
# Fonte: tabela BaseItemTypes dos arquivos oficiais do jogo (servidor de patch da GGG), exportada na bancada com
# pathofexile-dat (como em dados-jogo/LEIA-ME). O Currency Exchange oficial devolve os itens só por esse código.
# Entram as pastas de item que aparecem no câmbio (moedas, núcleos de alma, gemas, fragmentos...). Nome repetido em
# dois códigos fica marcado: o app só dá preço pelo nome quando o nome é de um código só.
# Uso: python3 -I scripts/cambio-nomes.py <pasta tables do pathofexile-dat> <versão do jogo>
import json,sys,collections
src,ver=sys.argv[1],sys.argv[2]
en={r['Id']:r['Name'] for r in json.load(open(src+'/English/BaseItemTypes.json'))}
pt={r['Id']:r['Name'] for r in json.load(open(src+'/Portuguese/BaseItemTypes.json'))}
PASTAS=('Currency','SoulCores','Gem','Gems','MapFragments','Pinnacle','Expedition','Ultimatum','Delirium','Breach','Ritual','Omens','Runes')
ok=lambda i: i.split('/')[2] in PASTAS if i.count('/')>=3 else False
itens={i:[en[i],pt.get(i) or None] for i in sorted(en) if ok(i) and en[i]}
json.dump({'fonte':'BaseItemTypes (en e pt) dos arquivos oficiais do jogo, patch '+ver,'itens':itens},
          open('data/cambio/nomes.json','w'),ensure_ascii=False,separators=(',',':'))
rep=collections.Counter(v[0] for v in itens.values())
print(len(itens),'itens;',sum(1 for v in rep.values() if v>1),'nomes repetidos')
