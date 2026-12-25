# Gera engine/partes-skills.json (0.1.85, "dano no alvo"): revisão manual das partes (statSets) de cada gema real.
# Uso: python3 scripts/partes-skills.py <pasta das tabelas do jogo exportadas pelo pathofexile-dat, ex. /tmp/dat/tables/English/>
import json,re,sys,os
ROOT=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
# tipo: soma | condicao (estado, modo adiciona|substitui) | repeticao (ritmo) | outros_alvos | alternativa | sem_dado
S='soma';C='condicao';R='repeticao';O='outros_alvos';A='alternativa';N='sem_dado'
def c(estado,modo='adiciona',m=''): return {'tipo':C,'estado':estado,'modo':modo,'motivo':m}
def t(tipo,m=''): return {'tipo':tipo,'motivo':m}
# golpe final de sequência: golpes até ele, contando com ele (descrição da gema; no Perforate, os campos segundo, terceiro
# e final da animação). O motor conta só o sangramento/queimadura que ele mantém no alvo.
def f(golpes,m=''): return {'tipo':N,'motivo':m,'sequencia':golpes}
T={
'BloodHuntPlayer':{2:t(N,'explode só em inimigo com Blood Loss; o grafo de condições não tem esse estado')},
'DetonatingArrowPlayer':{2:t(N,'explosão só nos estágios máximos da canalização')},
'DisengagePlayer':{2:c('parried','adiciona','"Consumes the Parried Debuff on Hitting enemies to release a shockwave"')},
'ElementalSunderingPlayer':{2:c('freeze','adiciona','explosão por Freeze consumido'),3:c('ignite','adiciona','explosão por Ignite consumido'),4:c('shock','adiciona','explosão por Shock consumido')},
'ExplosiveSpearPlayer':{2:t(S,'"The Spear will explode at the end of its Detonation Time": explode em todo uso'),3:c('frenzy_charge','substitui','"Consumes a Frenzy Charge if you have one to explode immediately, dealing more damage"')},
'FangsOfFrostPlayer':{2:c('parried','adiciona','"Hitting a Parried target Consumes the Debuff to cause an explosion"')},
'GasArrowPlayer':{2:t(N,'nuvem de gás: dano no tempo sem ritmo nos dados'),3:t(N,'só explode com skill detonadora')},
'GlacialLancePlayer':{2:c('frenzy_charge','adiciona','"Consumes a Frenzy Charge if possible to cause the glacial fragments ... to explode"')},
'HeraldOfThunderPlayer':{2:t(N,'raios só depois de matar inimigo eletrizado')},
'IceShotPlayer':{2:t(O,'"sprays a cone of ice shards when it hits a target": os estilhaços vão para trás do alvo')},
'LightningArrowPlayer':{2:t(O,'"fire Chaining Lightning beams at nearby enemies"')},
'LightningSpearPlayer':{2:t(O,'"firing secondary lightning bolt Projectiles at multiple other enemies"')},
'MagneticSalvoPlayer':{2:t(N,'explode só perto de projétil de raio deixado por outra skill')},
'PoisonBurstArrowPlayer':{2:t(S,'"creates a burst of Poison on hit, affecting all enemies in an area": inclui o alvo')},
'PrimalStrikesPlayer':{2:t(N,'sequência de golpes (combo): ritmo sem dado'),3:f(3,'golpe final da sequência: ritmo sem dado')},
'RapidAssaultPlayer':{2:f(6,'golpe final da sequência: ritmo sem dado'),3:t(N,'só explode com skill detonadora')},
'ShockchainArrowPlayer':{2:c('shock','adiciona','"Hitting such an enemy will cause your arrow to release a damaging shockwave"')},
'SnipePlayer':{2:t(N,'explosão só com tempo perfeito'),3:t(N,'só com tempo perfeito e congelamento')},
'SpearOfSolarisPlayer':{2:t(N,'raio que pulsa no tempo: ritmo sem dado'),3:t(N,'chão em chamas: sem ritmo nos dados')},
'SpearfieldPlayer':{2:t(N,'lanças explodem quando o inimigo encosta')},
'StormLancePlayer':{2:c('frenzy_charge','substitui','"Consumes a Frenzy Charge if possible to fire bolts more frequently"'),3:t(N,'lança fincada solta raios no tempo: ritmo sem dado'),4:t(N,'só com skill detonadora')},
'StormcallerArrowPlayer':{2:t(N,'raio cai na flecha fincada no chão, não no alvo')},
'TornadoShotPlayer':{2:t(N,'tornado: dano no tempo para quem fica dentro')},
'ToxicGrowthPlayer':{2:t(N,'pústulas caem em chuva; o alvo pode não estar onde explodem')},
'VineArrowPlayer':{2:t(N,'vinhas da planta: dano no tempo sem ritmo nos dados')},
'WhirlingSlashPlayer':{2:t(N,'redemoinho explode ao sair dele')},
'WhirlwindLancePlayer':{2:t(N,'redemoinho explode quando alguém entra')},
'WindSerpentsFuryPlayer':{2:c('frenzy_charge','adiciona','"For each Frenzy Charge consumed, a Wind Serpent follows"')},
'BallLightningPlayer':{2:c('fire_infusion','adiciona','"Consumes a Fire Infusion if possible to ... explode dealing Fire damage"'),3:t(N,'chão em chamas: sem ritmo nos dados')},
'BonestormPlayer':{2:t(S,'"release to fire them at enemies and explode": cada espinho explode ao acertar')},
'CometPlayer':{2:c('fire_infusion','substitui','"Consumes a Fire Infusion if possible to cause a devastating blast"')},
'EmberFusilladePlayer':{2:t(S,'"dealing Fire damage in an area on impact"'),3:c('lightning_infusion','adiciona','"Consumes a Lightning Infusion if possible to cause the entire Fusillade to create beams"')},
'UniqueDuskVigilTriggeredBlazingClusterPlayer':{2:t(S,'"dealing Fire damage in an area on impact"'),3:c('lightning_infusion','adiciona','"Consumes a Lightning Infusion if possible to cause the entire Fusillade to create beams"')},
'EssenceDrainPlayer':{2:t(S,'"applies a powerful Chaos damage over time debuff to enemies it hits"')},
'FallingThunderPlayer':{2:c('power_charge','adiciona','"Consumes your Power Charges to fire Lightning Projectiles"')},
'FireballPlayer':{2:t(S,'"explodes on impact"'),3:c('fire_infusion','adiciona','"The explosion Consumes a Fire Infusion if possible to launch a ring of smaller firebolts"')},
'FirestormPlayer':{2:c('cold_infusion','adiciona','"raining ice bolts when Cold-Infused"'),3:c('lightning_infusion','adiciona','"causing lightning bolts when Lightning-Infused"')},
'FlameWallPlayer':{2:t(N,'dano somado aos projéteis que passam pela parede, não é golpe próprio')},
'FrostDartsPlayer':{2:c('cold_infusion','adiciona','"Consumes a Cold Infusion if possible to cause each Projectile to lodge into the enemy then explode"'),3:c('chill','adiciona','"Projectiles that Hit a Chilled or Frozen target create chunks of ice"')},
'FrostWallPlayer':{2:t(N,'explode só se os cristais forem destruídos')},
'FrostboltPlayer':{2:t(N,'"explodes on colliding with terrain": atravessa inimigos, explode na parede')},
'FrozenLocusPlayer':{2:t(N,'explode só se o cristal for destruído')},
'GatheringStormPlayer':{2:t(A,'tempo perfeito'),3:t(A,'tempo perfeito'),4:t(A,'com sino')},
'GlacialCascadePlayer':{2:t(S,'"a series of bursts culminating in a large spike": a ponta final vem em todo uso')},
'HeraldOfIcePlayer':{2:t(N,'explosão só ao estilhaçar inimigo')},
'IceNovaPlayer':{2:t(N,'parte com infusão de frio: a descrição só fala de chão gelado')},
'IceStrikePlayer':{2:f(3,'terceiro golpe da sequência: ritmo sem dado')},
'IncineratePlayer':{2:t(N,'chão em chamas: sem ritmo nos dados')},
'SiphoningStrikePlayer':{2:c('shock','adiciona','"If the target is Shocked, Consume their Shock to release a Lightning shockwave"')},
'SnapPlayer':{2:t(A,'tipo de explosão depende da condição consumida'),3:t(A,'tipo de explosão depende da condição consumida')},
'SparkPlayer':{2:c('cold_infusion','substitui','"Consumes a Cold Infusion if possible to fire many sparks in a circle"')},
'UniqueEarthboundTriggeredSparkPlayer':{2:c('cold_infusion','substitui','"Consumes a Cold Infusion if possible to fire many sparks in a circle"')},
'TempestBellPlayer':{2:t(N,'sino: golpes dependem de outras skills'),3:t(N,'ondas só quando outras skills acertam o sino')},
'TempestFlurryPlayer':{2:t(N,'golpes da sequência: ritmo sem dado'),3:f(4,'golpe final da sequência: ritmo sem dado')},
'VaultingImpactPlayer':{2:c('daze','substitui','"applies Broken Stance to Dazed enemies"')},
'BladeVortexPlayer':{2:t(N,'lâminas em órbita: ritmo sem dado'),3:t(N,'lâminas em órbita: ritmo sem dado')},
'BladeOfNightPlayer':{2:t(A,'só emboscando')},
'ClusterTrapPlayer':{2:t(N,'projéteis da armadilha espalham')},
'ConcussiveTrapPlayer':{2:t(N,'variante da armadilha'),3:t(N,'variante da armadilha')},
'EtherealKnivesPlayer':{2:t(A,'uso em furtividade não causa dano')},
'FreezingTrapPlayer':{2:t(N,'explosões pequenas espalham')},
'PestilentVolleyPlayer':{2:t(N,'nuvem de gás: sem ritmo nos dados'),3:t(N,'só com skill detonadora')},
'PoisonTrapPlayer':{2:t(N,'explosão da armadilha: sem dado de quando')},
'VipersBitePlayer':{2:t(N,'serpente só em alvo muito envenenado (limite sem dado)')},
'BoneshatterPlayer':{2:c('heavy_stun','adiciona','"Heavy Stunning enemies creates a Shockwave"')},
'ClusterGrenadePlayer':{2:t(O,'"throwing out a ring of mini Grenades"')},
'WolfCrossSlashPlayer':{2:c('mark','adiciona','"Hitting a Marked enemy with both gouges will Activate the Mark and cause an additional shockwave"')},
'EarthquakePlayer':{2:t(S,'"The Jagged Ground erupts in a powerful Aftershock after its Detonation Time"')},
'EarthshatterPlayer':{2:t(N,'só explode com grito de guerra perto')},
'ForgeHammerPlayer':{2:t(N,'fendas só com grito de guerra perto')},
'FuriousSlamPlayer':{2:c('rage','substitui','"Can spend Rage to create larger shockwaves"')},
'ToxicGrenadePlayer':{2:t(N,'nuvem de gás: sem ritmo nos dados'),3:t(N,'só com skill detonadora')},
'HeraldOfAshPlayer':{2:t(N,'explosão só ao matar com sobra de dano')},
'HeraldOfBloodPlayer':{2:t(N,'explosão só ao matar inimigo com Blood Loss')},
'ExplosiveShotPlayer':{2:t(S,'"Fire a flaming bolt that explodes on impact"')},
'FragmentationRoundsPlayer':{2:c('freeze','adiciona','"Bolts that hit a Frozen enemy Consume the Freeze and cause an explosion"')},
'GalvanicRoundsPlayer':{2:t(O,'"emit Chaining Lightning beams when they Hit enemies"')},
'GlacialBoltPlayer':{2:t(N,'paredes de cristal no fim do voo')},
'HighVelocityRoundsPlayer':{2:c('armour_break','substitui','"applies Riven Armour to enemies with Fully Broken Armour"')},
'IceShardsPlayer':{2:t(N,'estilhaço no chão explode quando alguém pisa')},
'PlasmaBlastPlayer':{2:t(N,'"explodes on hitting terrain"')},
'ShockburstShardsPlayer':{2:c('shock','adiciona','"releasing damaging pulses upon Hitting an enemy affected by a Lightning Ailment"')},
'SiegeCascadePlayer':{2:t(S,'"These bolts lodge in the ground and explode after a short delay"')},
'StormblastBoltsPlayer':{2:t(N,'só explode com feixe de raio ou skill detonadora')},
'MoltenBlastPlayer':{2:t(O,'"scattering shrapnel in a cone behind it"')},
'OilBarragePlayer':{2:t(N,'chão de óleo: sem ritmo nos dados'),3:c('power_charge','substitui','"Consumes Power Charges if possible to instead Channel a sustained barrage"')},
'OilGrenadePlayer':{2:t(N,'chão de óleo: sem ritmo nos dados')},
'PerfectStrikePlayer':{2:t(A,'só com tempo perfeito')},
'RollingSlamPlayer':{2:t(N,'divisão entre as duas batidas: sem dado'),3:t(N,'divisão entre as duas batidas: sem dado')},
'ShieldChargePlayer':{2:t(S,'"extra damage to the enemies you collided with": o alvo da colisão leva os dois')},
'StampedePlayer':{2:t(N,'número de passos sem dado'),3:t(N,'só pega quem está no chão rachado')},
'SunderPlayer':{2:t(O,'"release a shockwave, damaging other enemies"')},
'SuperchargedSlamPlayer':{2:t(S,'"followed by Aftershocks dealing damage in a larger area"')},
'VolcanoPlayer':{2:t(S,'"releasing a spray of molten Projectiles": em todo uso. Não diz se todos caem no mesmo alvo (teto)')},
'WingBlastPlayer':{2:c('heavy_stun','adiciona','"Enemies Primed for Heavy Stun will be stunned, release a shockwave"')},
'BladePlungePlayer':{2:t(N,'lâminas enterradas: número sem dado'),3:t(N,'só em postura'),4:t(N,'só em postura'),5:t(N,'só em postura')},
'ChannelledBloodiedBladePlayer':{2:c('parried','adiciona','"Hitting a Parried target Consumes the Debuff to cause an explosion of gore"')},
'ChargedSlashPlayer':{2:t(A,'só de Ready Stance'),3:t(A,'só de Ready Stance')},
'CyclonePlayer':{2:t(N,'só em postura'),3:t(N,'só em postura')},
'EarthrendPlayer':{2:t(N,'lâmina no fim da fenda: posição do alvo sem dado')},
'EngagePlayer':{2:c('parried','adiciona','"Hitting an enemy that has been Parried Consumes the Debuff to cause an explosion"')},
'GladiatorsProwessPlayer':{2:c('parried','adiciona','"Hitting a Parried target Consumes the Debuff to cause an explosion of gore"'),3:t(N,'discos de areia: sem ritmo nos dados')},
'HaemorrhagePlayer':{2:f(3,'golpe final da sequência: ritmo sem dado'),3:c('bleed','adiciona','"Hitting a Bleeding target causes its blood to erupt in an explosion of gore"')},
'MoltenForgeAnvilPlayer':{2:t(N,'sem descrição nos dados')},
'PerforatePlayer':{2:f(4,'golpe final da sequência: ritmo sem dado'),3:t(N,'só em postura'),4:t(N,'só em postura')},
'ChannelledSandScourPlayer':{2:c('frenzy_charge','adiciona','"Consumes a Frenzy Charge if possible to additionally fire Sand Disks"')},
'SandblastPlayer':{2:t(N,'disco de areia: ritmo sem dado')},
'WorldcutterPlayer':{2:t(N,'só em postura'),3:t(N,'só em postura')},
'EntanglePlayer':{2:{'tipo':R,'motivo':'"Attaches a Vine every 0.1 seconds", "Can attach up to 3 Vines to each enemy", "Vines remain attached for up to 1 second". Hipótese: cada vinha bate uma vez ao se prender (o jogo não diz).',
  'ritmo':{'maxPorAlvo':'entangle_vines_maximum_number_of_vines_allowed','duracaoMs':'entangle_vine_duration_ms','intervaloMs':'entangle_apply_vines_every_X_ms'},'hipotese':True}},
}
# rótulos e descrições do PoB (copiados dos dados do jogo)
import glob
src={}
for f in glob.glob(os.path.join(ROOT,'vendor/pob/src/Data/Skills/act_*.lua')):
  s=open(f).read()
  for m in re.finditer(r'skills\["(\w+)"\] = \{\n\tname = "([^"]+)"(.*?)\n\}\n',s,re.S):
    sid,name,body=m.groups()
    labs=[x.split('\n')[0].strip('",') for x in re.split(r'\n\t\t\[\d+\] = \{\n\t\t\tlabel = ',body)[1:]]
    d=re.search(r'description = "(.*?)",\n',body)
    src[sid]=(name,labs,d.group(1) if d else '')
out={'versao':1,'fonte':'Partes (statSets) e descrições: dados do PoB 1871953 (copiados dos dados do jogo); revisão manual 18/12/2026. Só gemas que saem de gema lapidável (SkillGems.CraftingLevel > 0, jogo 1.0.0.5.3).',
 'regras':{'soma':'acerta o mesmo alvo em todo uso: soma','condicao':'soma (ou substitui a parte 1) só quando a build aplica o estado','repeticao':'golpes repetidos no alvo com ritmo dos dados do jogo','outros_alvos':'acerta outros inimigos, não o alvo: fora da soma','alternativa':'variante que troca o golpe, sem ritmo de uso: fora da soma','sem_dado':'depende de algo sem dado: fora da soma'},
 'skills':{}}
for sid,parts in T.items():
  assert sid in src, sid
  name,labs,desc=src[sid]
  assert max(parts)<=len(labs),(sid,labs)
  out['skills'][sid]={'nome':name,'descricao':desc,'partes':[{'indice':1,'rotulo':labs[0],'tipo':'principal'}]+[dict(indice=i,rotulo=labs[i-1],**parts[i]) for i in sorted(parts)]}
# conferir que toda gema real com 2+ partes está na tabela
T2=sys.argv[1] if len(sys.argv)>1 else '/tmp/dat/tables/English/'
T2=T2 if T2.endswith('/') else T2+'/'
sg=json.load(open(T2+'SkillGems.json'));bi=json.load(open(T2+'BaseItemTypes.json'))
real={bi[g['BaseItemType']]['Name'] for g in sg if g['CraftingLevel']>0 and g['GemType']==0}
falta=[sid for sid,(n,l,d) in src.items() if n in real and len(l)>1 and sid not in T and not sid.endswith('Minion')]
print('fora da tabela:',falta)
json.dump(out,open(os.path.join(ROOT,'engine','partes-skills.json'),'w'),ensure_ascii=False,indent=1)
from collections import Counter
print(len(out['skills']),Counter(p['tipo'] for s in out['skills'].values() for p in s['partes']))
