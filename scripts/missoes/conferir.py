"""Recompensa de missão -> área -> nível, pelas tabelas oficiais do jogo.

O nó da árvore guarda a marca da missão no stringId (QuestFlagRewardPassive<marca>). O pino do mapa que some quando a
marca é ganha diz a área. As que não têm pino com a marca são achadas pelo texto da missão ou pelo pino da entrega.
"""
import json, os, sys

T = sys.argv[1]
ler = lambda n: json.load(open(os.path.join(T, n + '.json'), encoding='utf-8'))
flags = [f['Id'] for f in ler('QuestFlags')]
areas, pinos, missoes, passos = ler('WorldAreas'), ler('MapPins'), ler('Quest'), ler('QuestStates')
por_id = {a['Id']: a for a in areas}

POR_MARCA = ['CroneDropUsed', 'SpiritDraught1Used', 'ManorGargoyleUsed', 'KinarhaShrineActivated', 'SpiritDraught2Used', 'SoulCoreConsumableUsed']
# recompensa, pino ou área, e o texto da missão que liga as duas
POR_AREA = [
    ('Eye of Hinekora (NavaliCorpseActivated)', 'G4_4_1', "pino Navali's Rest"),
    ('Mysterious Vial (WaterWheelVial)', 'G5_3_1', 'Act5WaterWheel'),
    ('Gemcrust Skull (GemcrustSkullUsed)', 'G5_8_2', 'Act5BlightedGraveyard'),
    ("Vorana's Boon", 'ExpeditionSubArea_VoranaBoss', 'EndgameLeagueExpedition'),
    ("Uhtred's Boon", 'ExpeditionSubArea_UhtredBoss', 'EndgameLeagueExpedition'),
    ("Medved's Boon", 'ExpeditionSubArea_MedvedBoss', 'EndgameLeagueExpedition'),
]
for marca in POR_MARCA:
    achou = set()
    for p in pinos:
        ids = [i for k in ('QuestFlags1', 'QuestFlags2', 'QuestFlags3') for i in (p[k] or [])]
        if any(flags[i] == marca for i in ids) and p['WorldArea'] is not None:
            a = areas[p['WorldArea']]
            achou.add((a['AreaLevel'], a['Name'], p['Name']))
    print(marca, sorted(achou) or 'SEM DADO')
for nome, area, prova in POR_AREA:
    a = por_id.get(area)
    print(nome, (a['AreaLevel'], a['Name']) if a else 'SEM DADO', '|', prova)
    for s in passos:
        if missoes[s['Quest']]['Id'] == prova and any(x in (s['Text'] or '') for x in ('Cisterns for', 'Gemcrust Skull.', 'Enter the Blighted', 'Defeat ' + nome.split("'")[0])):
            print('   ', s['Text'])
