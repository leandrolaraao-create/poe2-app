# Gera data/bau/layout.json: a posição de cada casa das abas especiais do baú e o item que mora nela.
# Fonte: tabelas *StashTabLayout dos arquivos oficiais do jogo (servidor de patch da GGG), exportadas na bancada com
# pathofexile-dat (config e tabelas em fase18-bau/ na pasta do projeto). Nomes das abas: StashTabAffinities (en e pt).
# Unidade: a mesma das tabelas do jogo (casa comum = 78). O app só usa proporções; a posição na tela vem do ajuste da pessoa.
# Em Fragment, Expedition e Breach o schema da comunidade tem colunas sem nome ou deslocadas; aqui a coluna do tamanho
# é a que vale 78 em toda linha, e o script para se isso deixar de valer ou se duas casas fixas se sobrepuserem.
# Uso: python3 -I scripts/bau-layout.py <pasta tables do pathofexile-dat> <versão do jogo>
import json, sys
src, ver = sys.argv[1], sys.argv[2]
T = lambda n, l='English': json.load(open(f'{src}/{l}/{n}.json'))
B = T('BaseItemTypes'); BP = T('BaseItemTypes', 'Portuguese')
# aba -> (id em StashType, tabela, colunas: item, x, y, lado, larg, alt, escondida-se-vazia, sub)
mostra = lambda c: (lambda r: not r[c])
vale = lambda c: (lambda r: r[c])
ABAS = [
  ('CurrencyStash', 'CurrencyStashTabLayout', 'StoredItem', 'XOffset', 'YOffset', 'SlotSize', 'Width', 'Height', mostra('ShowIfEmpty'), None),
  ('EssenceStash', 'EssenceStashTabLayout', 'StoredItem', 'XOffset', 'YOffset', 'SlotSize', 'Width', 'Height', mostra('ShowIfEmpty'), None),
  ('SocketableStash', 'SocketableStashTabLayout', 'StoredItem', 'XOffset', 'YOffset', 'SlotSize', 'Width', 'Height', mostra('ShowIfEmpty'), 'SubGroup'),
  ('RitualStash', 'RitualStashTabLayout', 'StoredItem', 'XOffset', 'YOffset', 'SlotSize', 'Width', 'Height', mostra('ShowIfEmpty'), None),
  ('DeliriumStash', 'DeliriumStashTabLayout', 'StoredItem', 'XOffset', 'YOffset', 'SlotSize', 'Width', 'Height', mostra('ShowIfEmpty'), None),
  ('BreachStash', 'BreachStashTabLayout', 'BaseItemType', 'u2', 'u3', 'u4', 'u7', 'u8', vale('u9'), None),
  ('AbyssStash', 'AbyssStashTabLayout', 'StoredItem', 'XOffset', 'YOffset', 'SlotSize', 'Width', 'Height', vale('HideIfEmpty'), None),
  ('ExpeditionStash', 'ExpeditionStashTabLayout', 'BaseItemType', 'XOffset', 'YOffset', 'Tab', 'Width', 'Height', vale('HideIfEmpty'), None),
  ('FragmentStash', 'FragmentStashTabLayout', 'BaseItemType', 'XOffset', 'YOffset', 'Tab', 'Width', 'Height', vale('u10'), None),
]
tipo = {r['Id']: r['_index'] for r in T('StashType')}
def nome(l):
    # a última aba da lista ShowInStashes que não é aba comum
    return {i: r['Name'] for r in T('StashTabAffinities', l) for i in r['ShowInStashes'] if i not in (0, 1, 7, 10)}
en, pt = nome('English'), nome('Portuguese')
subs = list(zip(T('SocketableStashTabSubGroup'), T('SocketableStashTabSubGroup', 'Portuguese')))
saida = []
for (aid, tab, item, cx, cy, ct, cw, ch, some, sub) in ABAS:
    casas = []
    for r in T(tab):
        if r[item] is None: continue  # casa de uso livre ou de item com mods: não tem item fixo
        b = B[r[item]]
        assert r[ct] in (60, 70, 78), (tab, r)
        if r['Id'].startswith('Metadata/') and r['Id'] != b['Id']: print('aviso: a linha e o item têm códigos diferentes:', tab, r['Id'], '->', b['Id'])
        c = {'id': b['Id'], 'en': b['Name'], 'pt': BP[r[item]]['Name'] or None, 'x': r[cx], 'y': r[cy], 'l': r[ct] * r[cw], 'a': r[ct] * r[ch]}
        if sub: c['sub'] = subs[r[sub]][0]['Id']
        if some(r): c['some'] = True
        casas.append(c)
    for i, a in enumerate(casas):
        for b in casas[:i]:
            if a.get('sub') == b.get('sub') and a['x'] < b['x'] + b['l'] and b['x'] < a['x'] + a['l'] and a['y'] < b['y'] + b['a'] and b['y'] < a['y'] + a['a']:
                sys.exit(f'casas sobrepostas em {tab}: {a} e {b}')
    aba = {'id': aid, 'en': en[tipo[aid]], 'pt': pt[tipo[aid]], 'casas': casas}
    if sub: aba['subs'] = [{'id': e['Id'], 'en': e['Name'], 'pt': p['Name']} for e, p in subs]
    saida.append(aba)
    print(aid, len(casas), 'casas')
json.dump({'fonte': 'tabelas *StashTabLayout dos arquivos oficiais do jogo, patch ' + ver, 'patch': ver, 'abas': saida},
          open('data/bau/layout.json', 'w'), ensure_ascii=False, separators=(',', ':'))
