-- Ponte entre o app e o Path of Building PoE2 sem interface.
-- Roda no LuaJIT com o diretório de trabalho = pasta src/ do PoB.
-- Protocolo: uma linha JSON por pedido no stdin, uma linha JSON por resposta no stdout.
--   pedido:   {"id": 1, "cmd": "load_xml", "params": {...}}
--   resposta: {"id": 1, "ok": true, "result": {...}}  ou  {"id": 1, "ok": false, "error": "..."}
-- Regra nº 1: a ponte só repassa o que o PoB calculou. Campo ausente = o app mostra "sem dado".

-- O HeadlessWrapper sobrescreve a tabela global `arg`; nada daqui depende dela.
local stdout = io.stdout
local stderr = io.stderr

-- Só respostas vão para o stdout. Tudo que o PoB imprime vai para o stderr.
print = function(...)
	local parts = {}
	for i = 1, select("#", ...) do parts[#parts + 1] = tostring(select(i, ...)) end
	stderr:write(table.concat(parts, "\t"), "\n")
end
io.write = function(...) return stderr:write(...) end

-- Bibliotecas Lua que o PoB traz (repositório: ../runtime/lua; versão instalada no Windows: lua/).
package.path = "../runtime/lua/?.lua;../runtime/lua/?/init.lua;lua/?.lua;lua/?/init.lua;./?.lua;" .. package.path

-- Alguns arquivos do PoB começam com uma linha "#@"; removemos antes de compilar.
local function loadStripped(name)
	local f, err = io.open(name, "rb")
	if not f then return nil, err end
	local src = f:read("*a")
	f:close()
	src = src:gsub("^\239\187\191", ""):gsub("^#[^\n]*", "")
	return loadstring(src, "@" .. name)
end
loadfile = loadStripped
function dofile(name)
	local fn = assert(loadStripped(name))
	return fn()
end
table.insert(package.loaders, 2, function(mod)
	local p = package.searchpath and package.searchpath(mod, package.path)
	if p then return assert(loadStripped(p)) end
end)

local t0 = os.clock()
dofile("HeadlessWrapper.lua")
local bootSeconds = os.clock() - t0
local json = require("dkjson")

-- E3: camada de regras do app (cobertura do motor, C2). Cada regra pega um stat dos dados do jogo que o PoB tem mas
-- não lê (sem entrada no SkillStatMap), com a fonte escrita, e se aposenta sozinha quando o PoB passa a ler o stat.
-- Toda linha que uma regra põe na conta leva a fonte "Regra do app" (aparece no "por que esse número?").
local regrasApp = {}
do
	local function lido(stat) return data.skillStatMap[stat] ~= nil end
	-- Spell Totem: "spell_totem_damage_+%_final_per_power_charge_consumed" = 20 (Data/Skills/act_str.lua, gema
	-- SummonMetaTotemSpellTotemPlayer; nota oficial 1.0: "20% more damage per Power Charge consumed"). O stat fica na
	-- gema do totem e não chega à skill que ele lança; vai para a parte de apoio (SupportMetaTotemSpellTotemPlayer),
	-- que é a que o PoB junta à skill do totem. Cargas consumidas: o totem consome 3 cargas de poder ou vigor; só conta
	-- quando a build tem só cargas de poder (com vigor junto, quais são consumidas é sem dado) e não tem Ancestral Bond
	-- (sem exigência de carga: se ainda consome é sem dado).
	local STAT = "spell_totem_damage_+%_final_per_power_charge_consumed"
	local meta = data.skills["SummonMetaTotemSpellTotemPlayer"]
	local sup = data.skills["SupportMetaTotemSpellTotemPlayer"]
	local valor
	for _, set in pairs(meta and meta.statSets or {}) do
		for _, cs in ipairs(set.constantStats or {}) do if cs[1] == STAT then valor = cs[2] end end
	end
	local regra = { id = "spell-totem-cargas-de-poder", stat = STAT, fonte = "dado da gema Spell Totem (act_str.lua) e nota oficial 1.0",
		texto = "Spell Totem: dano mais por carga de poder consumida (o PoB não lê)" }
	if lido(STAT) then
		regra.aposentada = "o PoB já lê este stat"
	elseif not (meta and sup and valor and sup.statSets and sup.statSets[1]) then
		regra.aposentada = "a gema não tem mais este stat"
	else
		local set = sup.statSets[1]
		set.constantStats = set.constantStats or {}
		table.insert(set.constantStats, { STAT, valor })
		set.statMap = set.statMap or {}
		local m = modLib.createMod("Damage", "MORE", nil, 0, 0, { type = "Multiplier", var = "RemovablePowerCharge", limit = 3 },
			{ type = "MultiplierThreshold", var = "RemovableEnduranceCharge", threshold = 0, upper = true },
			{ type = "Condition", var = "AncestralBondAlloc", neg = true })
		-- o PoB troca a fonte para "Skill:<gema>"; esta marca vai junto na cópia e o "por que esse número?" mostra a regra
		m.regraApp = regra.texto .. " (fonte: " .. regra.fonte .. ")"
		set.statMap[STAT] = { m }
		regra.valor = valor
		regra.ativa = true
	end
	regrasApp[#regrasApp + 1] = regra
end


-- 0.1.91 (P6, camada C2 por FORMA DE LINHA, nunca por item): linhas que o PoB não lê. O leitor de linhas do PoB
-- (modLib.parseMod) ganha estas formas; vale para árvore, itens e únicos ao mesmo tempo. Cada forma se aposenta
-- sozinha quando o PoB passa a ler a linha (o leitor original é tentado primeiro). Fonte de cada uma escrita ao lado.
local C2 = { formas = {} }
do
	local function forma(id, padrao, fonte, fazer) C2.formas[#C2.formas + 1] = { id = id, padrao = padrao, fonte = fonte, fazer = fazer } end
	local function slam() return { type = "SkillType", skillType = SkillType.Slam } end
	-- Aftershock (glossário KeywordPopups 1.0 "Surpassing chance": acima de 100% garante um e o resto é chance de outro).
	-- O PoB gera AftershockChance e não usa; a conta: golpes por uso = 1 + chance/100, sem teto (ver aftershockNoEnv).
	forma("aftershock-surpassing", "^(%d+)%% surpassing chance for slam skills you use yourself to cause an aftershock$", "glossário Surpassing + notas 1.0",
		function(n) return { modLib.createMod("AftershockChance", "BASE", tonumber(n), "", 0, 0, slam()) } end)
	forma("aftershock-adicional", "^slam skills you use yourself cause an additional aftershock$", "texto da linha (1 Aftershock a mais = 100%)",
		function() return { modLib.createMod("AftershockChance", "BASE", 100, "", 0, 0, slam()) } end)
	-- Shredding Force: contra um alvo (chefe) só ele pode estar preso = 1 vez; contra vários = sem dado (conta 1).
	forma("shredding-force", "^(%d+)%% increased critical damage bonus for each enemy you've pinned in the past 8 seconds$", "texto do nó; contador = 1 (chefe único)",
		function(n) return { modLib.createMod("CritMultiplier", "INC", tonumber(n), "", 0, 0, { type = "ActorCondition", actor = "enemy", var = "Pinned" }) } end)
	-- Loyal Pack (Infernalist): "Summon 2 additional Infernal Hounds". Forma: "summon N additional <X>s" sem "with <skill>",
	-- quando existe a skill "Summon <X>" de lacaio persistente (que revive: o número invocado é o número ativo). Soma N ao
	-- limite de lacaios ativos dessa skill. Com "with <skill>" (ex.: Summon Skeletons, que invoca por uso) = sem dado.
	forma("lacaios-adicionais", "^summon (%d+) additional ([%a' ]-)s$", "texto da linha; limite = invocados (lacaio persistente)",
		function(n, x)
			local alvo = "summon " .. tostring(x)
			for _, ge in pairs(data.skills or {}) do
				if type(ge.name) == "string" and ge.name:lower() == alvo and ge.skillTypes and ge.skillTypes[SkillType.Persistent] and ge.skillTypes[SkillType.CreatesMinion] and not ge.support then
					return { modLib.createMod("ActiveMinionLimit", "BASE", tonumber(n), "", 0, 0, { type = "SkillName", skillName = ge.name }) }
				end
			end
		end)
	function C2.ler(line)
		local l = tostring(line or ""):lower():gsub("^%s+", ""):gsub("%s+$", "")
		for _, f in ipairs(C2.formas) do
			local caps = { l:match(f.padrao) }
			if #caps > 0 then
				local mods = f.fazer(unpack(caps[1] ~= l and caps or {}))
				if not mods then return nil end
				for _, m in ipairs(mods) do m.regraApp = "linha lida pelo app: " .. f.id .. " (fonte: " .. f.fonte .. ")" end
				return mods, f
			end
		end
	end
	local orig = modLib.parseMod
	modLib.parseMod = function(line, ...)
		local list, extra = orig(line, ...)
		if list and not extra then return list, extra end
		local mods = C2.ler(line)
		if mods then return mods, nil end
		return list, extra
	end
	-- Stats de buff que o PoB lista na gema (com os valores por nível, dados do jogo) e não mapeia. Forma global:
	-- "<nome>_bleeding_effect_granted_+%" = aumento do efeito (magnitude) do sangramento enquanto o buff está ativo
	-- (mesmo mod que o PoB usa para "active_skill_bleeding_effect_+%_final": AilmentMagnitude com Bleed).
	-- Ex.: Herald of Blood 1.0 ("While active, Bleeding deals increased damage"), 7% no nível 1 a 26% no 20.
	C2.statsGemas = {}
	do
		local FORMAS_STAT = {
			{ "_bleeding_effect_granted_%+%%$", function(ge) return modLib.createMod("AilmentMagnitude", "INC", nil, ge.modSource, 0, KeywordFlag.Bleed, { type = "GlobalEffect", effectType = "Buff", effectName = ge.name }) end },
		}
		for _, ge in pairs(data.skills or {}) do
			for _, ss in ipairs(ge.statSets or {}) do
				for _, st in ipairs(ss.stats or {}) do
					for _, f in ipairs(FORMAS_STAT) do
						if st:match(f[1]) and ss.statMap and rawget(ss.statMap, st) == nil and not data.skillStatMap[st] then
							rawset(ss.statMap, st, { f[2](ge) })
							ge.hasGlobalEffect = true
							C2.statsGemas[#C2.statsGemas + 1] = { skill = ge.name, stat = st }
						end
					end
				end
			end
		end
	end
	-- árvores carregadas antes (a do arranque): nós com a forma e sem o mod recebem o mod na lista do nó
	function C2.naArvore(tree)
		if not tree or tree.c2App then return end
		tree.c2App = true
		for _, node in pairs(tree.nodes or {}) do
			for i, line in ipairs(node.sd or {}) do
				local mods = C2.ler(line)
				if mods and node.modList and not (node.mods and node.mods[i] and node.mods[i].list and #node.mods[i].list > 0 and not node.mods[i].extra) then
					for _, m in ipairs(mods) do
						local c = copyTable(m)
						c.source = "Tree:" .. tostring(node.id)
						node.modList:AddMod(c)
					end
					if node.mods then node.mods[i] = { list = mods } end
				end
			end
		end
	end
end
-- Aftershock (glossário KeywordPopups "Aftershocks": "If not otherwise specified, the Aftershock will deal the same damage
-- as the initial impact, in the same area. Only Attack damage can cause Aftershocks."; "Surpassing Chance": 1 por 100%
-- e o resto é chance de mais um). Média = chance / 100 golpes a mais por uso, sem teto. Só a skill principal, Slam de
-- ataque. Doenças (sangramento/ignição) dos golpes a mais ficam fora (conservador).
local function aftershockNoEnv(env)
	local ms = env.player.mainSkill
	if not (ms and ms.skillTypes and ms.skillTypes[SkillType.Slam] and ms.skillTypes[SkillType.Attack] and ms.skillModList) then return end
	local o = env.player.output
	-- aposenta sozinha: o PoB 0.28 já multiplica o dano por segundo pelo Aftershock (output.AftershockEffect)
	if o.AftershockEffect ~= nil then return end
	local ch = ms.skillModList:Sum("BASE", ms.skillCfg, "AftershockChance") or 0
	if ch <= 0 or type(o.TotalDPS) ~= "number" or o.TotalDPS <= 0 or type(o.CombinedDPS) ~= "number" then return end
	-- o PoB multiplica o dano por segundo pelo abate (CullMultiplier) e pela reserva (ReservationDpsMultiplier)
	local mult = (type(o.CullMultiplier) == "number" and o.CullMultiplier > 0 and o.CullMultiplier or 1) * (type(o.ReservationDpsMultiplier) == "number" and o.ReservationDpsMultiplier or 1)
	local extra = o.TotalDPS * ch / 100 * mult
	o.Aftershock = { chance = ch, golpesPorUso = 1 + ch / 100, dps = extra, multiplicador = mult }
	o.CombinedDPS = o.CombinedDPS + extra
end

local function readPobVersion()
	for _, path in ipairs({ "../manifest.xml", "manifest.xml" }) do
		local f = io.open(path, "rb")
		if f then
			local s = f:read("*a")
			f:close()
			local v = s:match('<Version number="([^"]+)"')
			if v then return v end
		end
	end
	return nil
end

-- Campos de saída do PoB que a Fase 1 usa. Só números entram; o que o PoB não calculou não aparece.
local STAT_KEYS = {
	"CombinedDPS", "TotalDPS", "TotalDot", "AverageHit", "Speed", "CritChance", "HitChance",
	"Life", "LifeUnreserved", "EnergyShield", "Mana", "ManaUnreserved", "ManaCost", "LifeCost", "ESCost",
	"FireResist", "ColdResist", "LightningResist", "ChaosResist",
	"MissingFireResist", "MissingColdResist", "MissingLightningResist", "MissingChaosResist",
	"FireResistOverCap", "ColdResistOverCap", "LightningResistOverCap", "ChaosResistOverCap",
	"Str", "Dex", "Int", "ReqStr", "ReqDex", "ReqInt",
	"Armour", "Evasion", "TotalEHP",
	-- números a mais (fase 1, 08/12): todos saem prontos do PoB
	"Spirit", "SpiritUnreserved", "EffectiveBlockChance", "EffectiveSpellBlockChance",
	"PhysicalMaximumHitTaken", "FireMaximumHitTaken", "ColdMaximumHitTaken", "LightningMaximumHitTaken", "ChaosMaximumHitTaken",
	-- critérios que o usuário pode pôr na ordem do ranking (09/12)
	"EffectiveMovementSpeedMod", "LifeRegenRecovery", "StunThreshold",
	-- todos os critérios possíveis (09/12)
	"CritMultiplier", "TotalDotDPS", "BleedDPS", "IgniteDPS", "PoisonDPS", "AreaOfEffectRadius", "ProjectileCount", "MeleeEvadeChance", "ProjectileEvadeChance", "DeflectChance", "EnergyShieldRegenRecovery", "EnergyShieldRecharge", "EnergyShieldRechargeDelay", "ManaRegenRecovery", "LifeLeechGainRate", "ManaLeechGainRate",
	-- fase 3 (10/12): todo o dano e a defesa que o PoB calcula
	"ImpaleDPS", "CullMultiplier", "AverageDamage", "PhysicalHitAverage", "FireHitAverage", "ColdHitAverage", "LightningHitAverage", "ChaosHitAverage",
	"SpellEvadeChance", "SpellProjectileEvadeChance", "EffectiveProjectileBlockChance", "EffectiveSpellProjectileBlockChance",
	"AilmentThreshold", "StunAvoidChance", "EHPSurvivalTime", "LifeRecharge",
	-- fase 4a: golpes do alvo que você aguenta (todos os tipos juntos, como o PoB conta a vida efetiva)
	"TotalNumberOfHits", "NumberOfDamagingHits",
	"PhysicalEnemyDamage", "FireEnemyDamage", "ColdEnemyDamage", "LightningEnemyDamage", "ChaosEnemyDamage", "EnemyCritChance",
}

local focoDe -- foco da nota (definido mais abaixo, com a lista FOCOS)
-- E2: a medida da defesa na nota. "golpes" = golpes do alvo aguentados (TotalNumberOfHits); "tempo" = tempo de
-- sobrevivência do PoB (EHPSurvivalTime = golpes × tempo de ataque do alvo ÷ velocidade de ação dele: conta também
-- maldições e lentidão); "media" = média geométrica dos dois (a variação % fica a média das duas variações em escala log).
local defesaModo = "golpes"
local function defesaDe(out)
	local h, t = out.TotalNumberOfHits, out.EHPSurvivalTime
	local ok = function(v) return type(v) == "number" and v == v and v ~= math.huge and v ~= -math.huge end
	if defesaModo == "tempo" then return ok(t) and t or nil end
	if defesaModo == "media" then return (ok(h) and ok(t) and h >= 0 and t >= 0) and math.sqrt(h * t) or nil end
	return ok(h) and h or nil
end
local function pickStats(output)
	local t = {}
	for _, k in ipairs(STAT_KEYS) do
		local v = output[k]
		if type(v) == "number" and v == v and v ~= math.huge and v ~= -math.huge then t[k] = v end
	end
	-- maior golpe aguentado do tipo mais fraco (o PoB calcula um por tipo; aqui só se pega o menor)
	local minHit
	for _, d in ipairs({ "Physical", "Fire", "Cold", "Lightning", "Chaos" }) do
		local v = t[d .. "MaximumHitTaken"]
		if v and (not minHit or v < minHit) then minHit = v end
	end
	t.MinMaximumHitTaken = minHit
	t.Defesa = defesaDe(output)
	t.Foco = focoDe and focoDe(output) or nil
	return t
end

local buildLoaded = false

local function requireBuild()
	if not buildLoaded or not build or not build.calcsTab or not build.itemsTab then
		error("nenhuma build carregada")
	end
end

-- Depois de carregar: o PoB avisa erro de carga por promptMsg.
-- valores da config que vieram no código, antes de o app mexer (set_config)
local originalConfig = {}

local function finishLoad()
	originalConfig = {}
	build = __mainObject__.main.modes["BUILD"]
	local msg = __mainObject__.promptMsg
	__mainObject__.promptMsg = nil
	if msg then
		buildLoaded = false
		-- uma linha só, sem as cores (^1, ^xRRGGBB) nem as teclas da tela do PoB, que não existe aqui
		local texto = tostring(msg):gsub("%^x%x%x%x%x%x%x", ""):gsub("%^%d", ""):gsub("Press Enter/Escape.*$", "")
		local xml = texto:match("unclosed element[^\n]*") or texto:match("unmatched[^\n]*")
		if xml then error("o arquivo ou código da build está incompleto ou estragado (" .. xml .. ")", 0) end
		error("o PoB não conseguiu carregar a build: " .. texto:gsub("^%s*Error:%s*", ""):gsub("%s+", " "):gsub(" $", ""), 0)
	end
	buildLoaded = build and build.calcsTab ~= nil and build.itemsTab ~= nil
	if not buildLoaded then error("o PoB não conseguiu carregar a build") end
end

-- E3: estado que as regras do app olham (o PoB marca a keystone como flag; a regra precisa de uma condição)
-- (a keystone entra na conta depois, em mergeKeystones: a condição vai junto com as linhas dela, em cada árvore carregada)
local function regrasNoEnv(env)
	local ks = env.spec and env.spec.tree and env.spec.tree.keystoneMap and env.spec.tree.keystoneMap["Ancestral Bond"]
	if ks and ks.modList and not ks.regraApp then
		ks.modList:AddMod(modLib.createMod("Condition:AncestralBondAlloc", "FLAG", true, "Tree:Ancestral Bond"))
		ks.regraApp = true
	end
end

-- 0.1.79 (regra global, Leandro 17/12: "ajustar sempre de forma global e não skill por skill"):
-- habilidade com estágios (canalizar e soltar, ex.: Bonestorm) entra com os estágios no máximo, como o painel
-- do jogo conta (Bonestorm: 8 golpes/s = 1 projétil a cada 0,125 s). O PoB usa 1 estágio quando o código não diz,
-- e aí o tempo mínimo de canalização (0,3 s) corta os golpes por segundo. Número escolhido no PoB é respeitado.
-- 0.1.80 (Leandro 17/12): o padrão volta a ser o do PoB (o mínimo: 1 estágio). A chave "Como no painel do jogo"
-- liga os estágios no máximo para comparar com o jogo. Vale para todas as habilidades.
local comoNoJogo = os.getenv("POE2_COMO_JOGO") == "1"
local estagioAuto = setmetatable({}, { __mode = "k" })
local function estagiosCheios(env)
	if not comoNoJogo then return 0 end
	local mudou = 0
	for _, as in ipairs(env.player.activeSkillList or {}) do
		local src = as.activeEffect and as.activeEffect.srcInstance
		local ge = as.activeEffect and as.activeEffect.grantedEffect
		if src and ge and as.skillModList then
			local lim = as.skillModList:Sum("BASE", as.skillCfg, "Multiplier:" .. ge.name:gsub("%s+", "") .. "MaxStages")
			if lim and lim > 0 and (src.skillStageCount == nil or estagioAuto[src]) and src.skillStageCount ~= lim then
				src.skillStageCount = lim
				src.skillStageCountCalcs = lim
				estagioAuto[src] = ge.name
				mudou = mudou + 1
			end
		end
	end
	return mudou
end

-- 0.1.88 (Leandro 19/12, Entangle do Druida 19): o painel de habilidade do jogo mostra o dano com a mana cheia.
-- Prova: Entangle nível 8 com Zenith I ("30% more while above 90% of maximum Mana"): PoB 105,95/s sem a condição,
-- 137,64/s com "Are you always on Full Mana?"; o jogo mostra 138. Regra global: com a chave "Como no painel do
-- jogo", o app liga a mana cheia (Condition:FullMana, a mesma caixa do PoB) para todas as habilidades. Caixa
-- marcada ou desmarcada no PoB (o código traz o valor) é respeitada.
local manaCheiaAplicada = false
local function manaCheia(env)
	manaCheiaAplicada = false
	if not comoNoJogo then return end
	local input = build.configTab and build.configTab.input
	if input and input.conditionFullMana ~= nil then return end
	env.modDB:NewMod("Condition:FullMana", "FLAG", true, "App: como no painel do jogo (mana cheia)")
	manaCheiaAplicada = true
end

-- habilidades que o app pôs com os estágios no máximo (para o aviso na tela)
local function estagiosAvisos(env)
	local out, visto = {}, {}
	for _, as in ipairs(env.player.activeSkillList or {}) do
		local src = as.activeEffect and as.activeEffect.srcInstance
		local nome = src and estagioAuto[src]
		if nome and not visto[nome] then
			visto[nome] = true
			out[#out + 1] = { nome = nome, estagios = src.skillStageCount }
		end
	end
	return out
end

-- 0.1.85 "dano no alvo" (Leandro 18/12, regra global por mecânica): o PoB calcula cada parte da skill (conjunto de
-- stats: projétil, explosão, vinhas...) separada e o app lia só a primeira. A tabela engine/partes-skills.json (revisão
-- de 18/12 com a fonte de cada linha) diz o que fazer com as outras: "soma" (acerta o mesmo alvo em todo uso),
-- "condicao" (soma ou substitui a parte 1 só quando a build aplica o estado, como as caixas da Configuração),
-- "repeticao" (golpes repetidos com o ritmo dos dados do jogo); o resto fica fora da conta e aparece como "sem dado".
-- Liga/desliga: chave "Dano no alvo" (padrão ligado; POE2_DANO_ALVO=0 desliga). Desligado = o número do PoB.
local danoNoAlvo = os.getenv("POE2_DANO_ALVO") ~= "0"
local partesNoEnv -- definida depois (usa o grafo de condições)

-- 0.1.88: o painel de habilidade do jogo não mostra o dano extra de elemento aleatório ("Gain X% of Damage as Extra
-- Damage of a random Element", ex.: nó Guardian of the Wilds). Prova (Leandro 19/12, Bonestorm nível 7): o jogo
-- mostra "Dano total 67 - 103" = só físico; o PoB põe 1/3 do ganho em cada elemento (+1,5 por golpe de cada).
-- Para o número do painel o app refaz a conta com a opção de elemento aleatório do PoB (physMode) num valor que
-- não soma nenhum elemento. Só vale para o painel; o dano no alvo continua com o ganho.
-- 0.1.91 (P1, Leandro 19/12: "o rank não precisa calcular o tempo ativo, só mostrar o que pode chegar"): chave global
-- "Potencial". Ligada, toda conta liga as caixas de estado da Configuração do PoB que uma build pode sustentar
-- (crítico há pouco, disparou skill há pouco, Arcane Surge, matou há pouco fora de chefe, armadura quebrada e as caixas
-- do grafo de condições: preso, chocado, congelado...). Usa a própria função "apply" de cada caixa do PoB (nada
-- reescrito). Caixa que a pessoa marcou ou desmarcou no PoB é respeitada. Sem tempo ativo: é o teto, e a tela mostra
-- ao lado o piso (o PoB sem essas caixas) e, por peça, "depende de X" com a fonte que a build tem (ou não).
-- Tudo numa tabela só (o escopo principal do arquivo está no limite de 200 locais do LuaJIT).
local condData -- grafo de condições (carregado por loadCondData, mais abaixo)
local Pot = { on = os.getenv("POE2_POTENCIAL") == "1", ligadas = {} }
Pot.JOGADOR = {
	{ var = "conditionCritRecently", estado = "crit_recente", rotulo = "crítico há pouco" },
	{ var = "conditionTriggeredSkillRecently", estado = "disparo_recente", rotulo = "disparou skill há pouco" },
	{ var = "buffArcaneSurge", estado = "arcane_surge", rotulo = "Arcane Surge" },
	{ var = "conditionKilledRecently", estado = "morte_recente", rotulo = "matou há pouco", naoChefe = true },
	{ var = "conditionEnemyArmourBroken", estado = "armour_break", rotulo = "armadura quebrada" },
}
function Pot.opcoes()
	if not Pot.varPorNome then
		Pot.varPorNome = {}
		local ok, lista = pcall(require, "Modules.ConfigOptions")
		for _, v in ipairs(ok and type(lista) == "table" and lista or {}) do if v.var then Pot.varPorNome[v.var] = v end end
	end
	return Pot.varPorNome
end
function Pot.contraChefe()
	local b = build.configTab and build.configTab.input and build.configTab.input.enemyIsBoss
	return b ~= nil and b ~= "None"
end
-- caixas que o Potencial liga: { var, estado, rotulo }
function Pot.caixas()
	local out, visto = {}, {}
	for _, c in ipairs(Pot.JOGADOR) do
		if not (c.naoChefe and Pot.contraChefe()) then out[#out + 1] = c; visto[c.var] = true end
	end
	for var, cx in pairs(condData and condData.caixas or {}) do
		-- "você está no chão X" (lado do jogador) é efeito ruim no jogador: fora do Potencial
		if not visto[var] and not cx.seHabilidade and not (cx.lado == "jogador" and var:match("^conditionOn")) then
			out[#out + 1] = { var = var, estado = (next(cx.estados or {})), rotulo = cx.rotulo }
			visto[var] = true
		end
	end
	table.sort(out, function(a, b) return a.var < b.var end)
	return out
end
-- 0.1.91 (P7): chave "inimigo andando" (fora do padrão). O sangramento dá +100% com o alvo andando; o PoB tem a caixa
-- (conditionEnemyMoving) e o app deixava sempre parado. Ligada = aplica a caixa do próprio PoB, se a pessoa não marcou.
Pot.andando = os.getenv("POE2_INIMIGO_ANDANDO") == "1"
function Pot.andandoNoEnv(env)
	if not Pot.andando then return end
	local input = build.configTab and build.configTab.input or {}
	if input.conditionEnemyMoving ~= nil then return end
	local v = Pot.opcoes()["conditionEnemyMoving"]
	if not (v and v.apply) then return end
	local ml, eml = new("ModList"):ModList(), new("ModList"):ModList()
	if pcall(v.apply, true, ml, eml, build) then env.modDB:AddList(ml); env.enemyDB:AddList(eml) end
end
function Pot.noEnv(env)
	Pot.ligadas = {}
	if not Pot.on then return end
	local input = build.configTab and build.configTab.input or {}
	local vars = Pot.opcoes()
	local ml, eml = new("ModList"):ModList(), new("ModList"):ModList()
	for _, c in ipairs(Pot.caixas()) do
		local v = vars[c.var]
		if v and v.type == "check" and v.apply and input[c.var] == nil then
			if pcall(v.apply, true, ml, eml, build) then Pot.ligadas[#Pot.ligadas + 1] = c end
		end
	end
	env.modDB:AddList(ml)
	env.enemyDB:AddList(eml)
end

-- 0.1.91 (P7): skill de lacaio. O PoB calcula o dano do lacaio à parte (env.minion.output) e deixa o do jogador em 0;
-- o app lia 0. Regra: quando a skill principal cria lacaios e o jogador não dá dano por ela, o dano dela = dano do
-- lacaio (o mesmo número que o PoB soma no "Full DPS": TotalDPS do lacaio) × lacaios ativos (limite que o PoB calcula).
-- Todos atacando o alvo ao mesmo tempo é o teto (potencial); quantos chegam no alvo no jogo = sem dado.
local function lacaioNoEnv(env)
	local o = env.player.output
	local ms = env.player.mainSkill
	local mo = env.minion and env.minion.output
	if not (ms and ms.minion and mo) then return end
	if type(o.CombinedDPS) == "number" and o.CombinedDPS > 0 then return end
	local porUm = (type(mo.CombinedDPS) == "number" and mo.CombinedDPS > 0 and mo.CombinedDPS) or (type(mo.TotalDPS) == "number" and mo.TotalDPS > 0 and mo.TotalDPS) or nil
	if not porUm or porUm ~= porUm or porUm == math.huge then return end
	local n = (type(o.ActiveMinionLimit) == "number" and o.ActiveMinionLimit > 0) and o.ActiveMinionLimit or nil
	if not n then
		-- lacaio sem limite no PoB (Infernal Hound): base = stat "number_of_*_allowed" da gema (dado do jogo) ou 1,
		-- mais o "ActiveMinionLimit" somado na skill (ex.: Loyal Pack, lido pela C2)
		local base = 1
		local ge = ms.activeEffect and ms.activeEffect.grantedEffect
		for _, ss in ipairs(ge and ge.statSets or {}) do
			for _, cs in ipairs(ss.constantStats or {}) do
				if cs[1]:match("^number_of_.+_allowed$") and tonumber(cs[2]) and tonumber(cs[2]) > 0 then base = tonumber(cs[2]) end
			end
		end
		n = math.max(1, math.floor(base + (ms.skillModList and ms.skillModList:Sum("BASE", ms.skillCfg, "ActiveMinionLimit") or 0)))
	end
	o.CombinedDPSJogador = o.CombinedDPS
	o.CombinedDPS = porUm * n
	o.Lacaio = { porLacaio = porUm, lacaios = n, total = porUm * n, nome = ms.minion.minionData and ms.minion.minionData.name }
end
-- 0.1.91 (P8): segundos de mana lançando sem parar = Mana / (custo por segundo − regeneração), números do PoB. Custo
-- por segundo = custo de mana por uso × usos por segundo da skill principal (ou o custo por segundo de canalizar, se o
-- PoB der). Regeneração ≥ custo = sustenta (guardado como 9999 s, e "sustenta" = true). Frasco e mana ao matar: sem dado.
local function segundosDeMana(env)
	local o = env.player.output
	local mana, regen = o.ManaUnreserved or o.Mana, o.ManaRegenRecovery or 0
	local usos = (type(o.HitSpeed) == "number" and o.HitSpeed > 0 and o.HitSpeed) or (type(o.Speed) == "number" and o.Speed > 0 and o.Speed) or nil
	local custo = (type(o.ManaPerSecondCost) == "number" and o.ManaPerSecondCost > 0 and o.ManaPerSecondCost)
		or (type(o.ManaCost) == "number" and o.ManaCost > 0 and usos and o.ManaCost * usos) or nil
	if type(mana) ~= "number" or not custo then return end
	local liquido = custo - (type(regen) == "number" and regen or 0)
	o.ManaCustoPorSeg = custo
	if liquido <= 0 then o.SegundosDeMana = 9999; o.ManaSustenta = true
	else o.SegundosDeMana = math.max(0, mana) / liquido end
end
-- 0.1.91 (P4, regra 3: segurar e soltar). Skill que junta projéteis e solta em sequência (Ember Fusillade): o dado da
-- gema diz "{v}% more Damage for each previous Ember fired in sequence" (stat *_damage_+%_final_per_*_fired) e o máximo
-- (*_maximum_number_of_projectiles_allowed, no nível da gema). O PoB não aplica o bônus. Quantos você solta por rajada é
-- escolha sua (padrão = o máximo da gema). Média por projétil = 1 + v/100 × (N − 1) / 2. Só a skill principal.
Pot.rajada = tonumber(os.getenv("POE2_RAJADA") or "")
if Pot.rajada and Pot.rajada < 1 then Pot.rajada = nil end
local function rajadaNoEnv(env)
	local ms = env.player.mainSkill
	local ae = ms and ms.activeEffect
	local ge = ae and ae.grantedEffect
	if not ge then return end
	local v, maxN
	for _, ss in ipairs(ge.statSets or {}) do
		for _, cs in ipairs(ss.constantStats or {}) do if cs[1]:match("_damage_%+%%_final_per_.+_fired$") then v = tonumber(cs[2]) end end
		for i, st in ipairs(ss.stats or {}) do
			if st:match("_maximum_number_of_projectiles_allowed$") and ss.levels and ss.levels[ae.level] then maxN = tonumber(ss.levels[ae.level][i]) end
		end
		if v and maxN then break end
	end
	if not (v and maxN and maxN > 1) then return end
	local n = math.max(1, math.min(maxN, math.floor(tonumber(Pot.rajada) or maxN)))
	local fator = 1 + v / 100 * (n - 1) / 2
	local o = env.player.output
	if type(o.CombinedDPS) ~= "number" or type(o.TotalDPS) ~= "number" or o.TotalDPS <= 0 then return end
	local mult = (type(o.CullMultiplier) == "number" and o.CullMultiplier > 0 and o.CullMultiplier or 1) * (type(o.ReservationDpsMultiplier) == "number" and o.ReservationDpsMultiplier or 1)
	local extra = o.TotalDPS * (fator - 1) * mult
	o.Rajada = { porRajada = n, maximo = maxN, bonusPorAnterior = v, fator = fator, dps = extra, escolhido = Pot.rajada ~= nil }
	o.CombinedDPS = o.CombinedDPS + extra
end
-- 0.1.91 (P7): skill que o PoB mostra como golpe médio (stat do jogo "base_skill_show_average_damage_instead_of_dps":
-- Viper Strike, Sunder e outras). O PoB faz o CombinedDPS = dano médio de UM golpe, sem veneno/sangramento por segundo,
-- e o app comparava isso com dano por segundo. Regra global: se a skill é usada à mão de novo e de novo (sem recarga,
-- não disparada, não canalizada) e o PoB dá os usos por segundo, conta como dano por segundo (a mesma conta do PoB
-- sem a marca). Com recarga, disparada ou canalizada = continua golpe médio (usos por segundo = sem dado).
C2.Media = {}
function C2.Media.noEnv(env)
	local ms = env.player.mainSkill
	local sd = ms and ms.skillData
	if not (sd and sd.showAverage) then return end
	local st = ms.skillTypes or {}
	local ge = ms.activeEffect and ms.activeEffect.grantedEffect
	local lv = ge and ge.levels and ms.activeEffect.level and ge.levels[ms.activeEffect.level]
	local recarga = (lv and lv.cooldown) or sd.cooldown
	-- só skill de dano usada à mão (ataque, ou feitiço de dano); buff, aura e persistente ficam como o PoB deixa
	if not (st[SkillType.Attack] or (st[SkillType.Spell] and st[SkillType.Damage])) or st[SkillType.Buff] or st[SkillType.Persistent] or st[SkillType.OngoingSkill] then return end
	if (recarga and recarga > 0) or st[SkillType.Triggered] or st[SkillType.Channel] or ms.skillFlags and ms.skillFlags.triggered then
		C2.Media.ultimo = { comoMedia = true, motivo = (recarga and recarga > 0) and "recarga" or "disparada/canalizada" }
		return
	end
	sd.showAverage = false
	-- o PoB refaz o skillData a partir dos mods "SkillData" durante a conta: o último da lista vale. A lista de mods
	-- e as marcas da skill ficam guardadas entre contas (a do PoB sozinho também): o mod sai e as marcas voltam depois.
	local mod
	if ms.skillModList then
		mod = modLib.createMod("SkillData", "LIST", { key = "showAverage", value = false }, "app: golpe médio por segundo")
		ms.skillModList:AddMod(mod)
	end
	local ss = ms.activeEffect and (env.mode == "CALCS" and ms.activeEffect.statSetCalcs or ms.activeEffect.statSet)
	local fl = ss and ss.skillFlags
	C2.Media.ultimo = { comoMedia = false, nome = ge and ge.name, ms = ms, mod = mod, flags = fl, antes = fl and { showAverage = fl.showAverage, notAverage = fl.notAverage } }
end
function C2.Media.depois(env)
	local o = env.player.output
	local u = C2.Media.ultimo
	if u and u.mod and u.ms and u.ms.skillModList then
		local l = u.ms.skillModList
		for i = #l, 1, -1 do if l[i] == u.mod then table.remove(l, i) end end
	end
	if u and u.flags and u.antes then u.flags.showAverage, u.flags.notAverage = u.antes.showAverage, u.antes.notAverage end
	if C2.Media.ultimo and C2.Media.ultimo.comoMedia == false then
		local usos = (type(o.HitSpeed) == "number" and o.HitSpeed > 0 and o.HitSpeed) or (type(o.Speed) == "number" and o.Speed > 0 and o.Speed) or nil
		o.MediaPorSegundo = { golpe = o.AverageDamage, usosPorSeg = usos, dps = o.CombinedDPS, nome = C2.Media.ultimo.nome }
	elseif C2.Media.ultimo then
		o.MediaPorSegundo = { comoMedia = true, motivo = C2.Media.ultimo.motivo }
	end
	C2.Media.ultimo = nil
end
do
	-- pairs em ordem fixa: o pairs do Lua muda a ordem a cada abertura do motor, e a lista que sai dele mudava junto
	function C2.pares(t)
		local ks = {}
		for k in pairs(t) do ks[#ks + 1] = k end
		table.sort(ks, function(a, b) if type(a) == type(b) and type(a) ~= "table" then return a < b end return tostring(a) < tostring(b) end)
		local i = 0
		return function() i = i + 1; if ks[i] ~= nil then return ks[i], t[ks[i]] end end
	end
	-- Suporte posto agora num grupo: o PoB só liga a gema ao efeito dela (supportEffect) no cálculo da tela, e é por essa
	-- ligação que ele soma 5 de atributo por suporte, conta suportes por cor e reserva por skill apoiada. O candidato
	-- medido antes disso saía sem essa parte, e a build terminava faltando atributo. Aqui a ligação é feita na própria
	-- conta (processGrantedEffect passa cada suporte por validateGemLevel); gema já ligada não muda.
	local original = calcLib.validateGemLevel
	function calcLib.validateGemLevel(efeito)
		local gema = efeito.srcInstance
		if gema and gema.supportEffect == nil and efeito.isSupporting and efeito.grantedEffect and efeito.grantedEffect.support then gema.supportEffect = efeito end
		return original(efeito)
	end
	-- quanto falta de atributo para os requisitos, em pontos (itens, gemas e suportes, pela conta do PoB)
	function C2.faltaAtributo(out)
		local f = 0
		for _, a in ipairs({ "Str", "Dex", "Int" }) do
			local req, v = out["Req" .. a], out[a]
			if type(req) == "number" and type(v) == "number" and v < req then f = f + req - v end
		end
		return f
	end
end
local painelModo = false
-- semEhp = sem as estimativas de vida efetiva (calcs.perform do próprio PoB aceita; o "Full DPS" dele usa assim): só para
-- as contas de que o app lê apenas dano e velocidade. O dano não lê nada dessas estimativas.
local function calcUmaVez(override, semEhp)
	C2.naArvore(build.spec and build.spec.tree)
	local calcs = build.calcsTab.calcs
	local env
	for _ = 1, 2 do
		env = calcs.initEnv(build, "CALCULATOR", override or {})
		if painelModo then env.configInput = setmetatable({ physMode = "PAINEL" }, { __index = env.configInput }) end
		regrasNoEnv(env)
		manaCheia(env)
		Pot.noEnv(env)
		Pot.andandoNoEnv(env)
		C2.Media.noEnv(env)
		env.override = override or {}
		calcs.perform(env, semEhp)
		C2.Media.depois(env)
		lacaioNoEnv(env)
		aftershockNoEnv(env)
		rajadaNoEnv(env)
		segundosDeMana(env)
		if estagiosCheios(env) == 0 then break end
	end
	return env
end

-- 25/12: velocidade da comparação (Ctrl+C). Mesmos números, menos contas repetidas:
-- 1) dentro de uma conta completa (runCalc), empalamento, build inteira e grafo de condições pediam a mesma conta "grupo
--    X como principal" cada um por si: C2.rap.grupo faz uma vez e guarda até o fim daquela conta completa;
-- 2) a build equipada (o "antes") fica guardada entre pedidos que só leem (C2.rap.LEITURA); qualquer outro pedido apaga.
C2.rap = { LEITURA = { compare = true, compare_linhas = true, compare_lista = true, conditions_keys = true, base_info = true, equipped = true, summary = true } }
do
	local BASE = {}
	-- troca de equipamento, nó etc.: sem nada disso (só mainSocketGroup) a conta é a da build como está
	local function chaveDe(override)
		for k in pairs(override or {}) do if k ~= "mainSocketGroup" then return override end end
		return BASE
	end
	local function guarda(override, gi)
		local memo = C2.rap.memo
		if not memo then return nil end
		local ch = chaveDe(override)
		memo[ch] = memo[ch] or {}
		local g = build.skillsTab.socketGroupList[gi]
		return memo[ch], gi .. ":" .. tostring(g and g.mainActiveSkill)
	end
	-- conta do grupo gi como principal, só para dano (sem vida efetiva); erro do PoB sobe como em calcUmaVez
	function C2.rap.grupo(override, gi)
		local t, k = guarda(override, gi)
		if t and t[k] then return t[k] end
		local o2 = {}
		for kk, v in pairs(override or {}) do o2[kk] = v end
		o2.mainSocketGroup = gi
		local env = calcUmaVez(o2, true)
		if t then t[k] = env end
		return env
	end
	-- a conta principal também serve de "grupo principal": quem lê por grupo não usa o CombinedDPS dela
	function C2.rap.principal(override, env)
		local gi = (override and override.mainSocketGroup) or build.mainSocketGroup
		if not gi then return end
		local t, k = guarda(override, gi)
		if t then t[k] = env end
	end
end

-- 0.1.91 (P1b, regra nossa, fonte: glossário oficial "Impale" dos dados do jogo 1.0.0.5.3): o PoB PoE2 zera o
-- empalamento (ImpaleChance = 0, sobra do PoE1). Regra do jogo: o empalamento guarda 30% do dano FÍSICO do acerto antes
-- da mitigação; cada acerto de ATAQUE extrai 1 (o mais forte) e soma o valor guardado como dano físico que não escala;
-- extrair de alvo envenenado gera erupção de 20% do valor guardado; máximo 20 por alvo; acerto que empala não extrai.
-- Potencial (sem tempo ativo): extrações por segundo = menor entre ataques por segundo de quem extrai e empalamentos
-- criados por segundo (as duas taxas são do PoB). Mitigação: a que o PoB aplica no golpe físico de quem extrai (ou a
-- redução física do inimigo, se ele não dá dano físico). Fica no "Dano no alvo" (chave global), como as partes.
local Imp = { rodando = false }
do
	local GUARDA, ERUPCAO = 0.30, 0.20
	-- quem empala: linhas lidas pelo texto oficial (o PoB não lê "Critical Hits Impale") + ImpaleChance do PoB
	local function regrasDeTexto()
		local r = { crit = {}, critMagia = {}, chance = {} }
		local function olha(nome, linha)
			local l = linha:lower()
			if l:find("critical hits with spells inflict impale") or l:find("critical spell hits impale") then r.critMagia[#r.critMagia + 1] = nome
			elseif l:find("^critical hits impale") or l:find("critical hits inflict impale") then r.crit[#r.crit + 1] = nome end
		end
		for _, node in pairs(build.spec.allocNodes) do for _, l in ipairs(node.sd or {}) do olha(node.dn or node.name, l) end end
		for _, slot in ipairs(build.itemsTab.orderedSlots) do
			local item = not slot.slotName:match("Swap") and build.itemsTab.items[slot.selItemId]
			if item then
				for _, g in ipairs({ item.enchantModLines, item.runeModLines, item.implicitModLines, item.explicitModLines }) do
					for _, ml in ipairs(g or {}) do olha(item.name, ml.line) end
				end
			end
		end
		return r
	end
	local function numOk(v) return type(v) == "number" and v == v and v ~= math.huge and v > 0 end
	-- quantos lacaios a skill mantém: limite do PoB; se o PoB não tem (ex.: Ravenous Swarm, "ravenous_swarm_maximum_swarm_count"
	-- não vira mod), o stat "maximum ... count" da própria gema no nível dela (dado do jogo, via data.skills).
	function Imp.contagemDaGema(ms)
		local ae = ms.activeEffect
		local ge = ae and ae.grantedEffect
		local lv = ae and ae.level
		for _, ss in ipairs(ge and ge.statSets or {}) do
			for i, st in ipairs(ss.stats or {}) do
				if st:match("maximum") and st:match("count") and ss.levels and ss.levels[lv] and tonumber(ss.levels[lv][i]) then
					return ss.levels[lv][i]
				end
			end
		end
		return 1
	end
	-- 0.1.106: extrações por acerto. Stats oficiais das gemas (dados do jogo no PoB, que não os lê):
	-- "extract_up_to_X_additional_impale_stacks_on_hit" (Excision +1, Eternal Screams +2, na skill ou num suporte dela) e
	-- "spells_can_extract_impale" (feitiço que extrai). Linhas de item/nó "Extract an additional Impale on Hit" /
	-- "Extract up to N additional Impales on Hit" valem para os ataques do próprio personagem.
	function Imp.statsDaSkill(ms)
		local extra, feitico = 0, false
		for _, ef in ipairs(ms.effectList or {}) do
			local ge = ef.grantedEffect
			local maior = 0
			for _, ss in ipairs(ge and ge.statSets or {}) do
				for _, cs in ipairs(ss.constantStats or {}) do
					if cs[1] == "extract_up_to_X_additional_impale_stacks_on_hit" and tonumber(cs[2]) then maior = math.max(maior, tonumber(cs[2])) end
				end
				for _, st in ipairs(ss.stats or {}) do if st == "spells_can_extract_impale" then feitico = true end end
			end
			extra = extra + maior
		end
		return extra, feitico
	end
	local function extraDeTexto()
		local n = 0
		local function olha(l)
			l = l:lower()
			if l:find("^extract an additional impale on hit") then n = n + 1
			else local x = tonumber(l:match("^extract up to (%d+) additional impales on hit")); if x then n = n + x end end
		end
		for _, node in pairs(build.spec.allocNodes) do for _, l in ipairs(node.sd or {}) do olha(l) end end
		for _, slot in ipairs(build.itemsTab.orderedSlots) do
			local item = not slot.slotName:match("Swap") and build.itemsTab.items[slot.selItemId]
			if item then
				for _, g in ipairs({ item.enchantModLines, item.runeModLines, item.implicitModLines, item.explicitModLines }) do
					for _, ml in ipairs(g or {}) do olha(ml.line) end
				end
			end
		end
		return n
	end
	-- skill que roda sozinha (disparada, persistente, contínua, de lacaio, totem, armadilha, mina, balista): mesma regra da
	-- build inteira (ehPropria). As outras são de uso à mão.
	-- golpe próprio que roda sozinho (não a conjuração de quem cria lacaio: essa é à mão)
	function Imp.golpeProprio(ms)
		local st, f = ms.skillTypes or {}, ms.skillFlags or {}
		return (st[SkillType.Triggered] or st[SkillType.Persistent] or st[SkillType.OngoingSkill]
			or f.totem or f.trap or f.mine or f.ballista) and true or false
	end
	function Imp.propria(ms)
		local st, f = ms.skillTypes or {}, ms.skillFlags or {}
		return (Imp.golpeProprio(ms) or st[SkillType.CreatesMinion] or f.minion) and true or false
	end
	function Imp.noEnv(env, override)
		if Imp.rodando then return end
		-- 0.1.106: o empalamento só entra na conta de uma skill que participa dele (empala ou extrai). Antes, toda skill
		-- calculada como principal ganhava o mesmo valor (na lista de skills, Thorns com 125 mil).
		local principal = (override and override.mainSocketGroup) or build.mainSocketGroup
		local txt = regrasDeTexto()
		local extraTexto = extraDeTexto()
		local temTexto = #txt.crit + #txt.critMagia > 0
		local groups = build.skillsTab.socketGroupList
		local produtores, extratores, deMao = {}, {}, {}
		local temChanceMod = false
		for _, as in ipairs(env.player.activeSkillList or {}) do
			if as.skillModList and as.skillCfg and as.skillModList:Sum("BASE", as.skillCfg, "ImpaleChance") > 0 then temChanceMod = true end
		end
		if not temTexto and not temChanceMod then return end
		Imp.rodando = true
		local ok, err = pcall(function()
			for gi, g in ipairs(groups) do
				if g.enabled ~= false and #(g.gemList or {}) > 0 then
					local okc, genv = pcall(C2.rap.grupo, override, gi)
					local ms = okc and genv.player.mainSkill
					-- explosão na morte (explodeCorpse): sem ritmo próprio, não entra como quem empala nem extrai
					-- 0.1.109: skill de uso à mão que não é a principal divide o tempo com ela (mesma regra da build inteira):
					-- não entra no ritmo de quem empala nem de quem extrai; fica listada em "deMao"
					local mao = ms and gi ~= principal and not Imp.propria(ms)
					if mao then deMao[#deMao + 1] = (ms.activeEffect and ms.activeEffect.grantedEffect and ms.activeEffect.grantedEffect.name) or ("grupo " .. gi) end
					if ms and not mao and not ms.disableReason and not (ms.skillData and ms.skillData.explodeCorpse) then
						local o = genv.player.output
						local ge = ms.activeEffect and ms.activeEffect.grantedEffect
						local nome = ge and ge.name or ("grupo " .. gi)
						local st = ms.skillTypes or {}
						local hits = numOk(o.HitSpeed) and o.HitSpeed or (numOk(o.Speed) and o.Speed or 0)
						local crit = (tonumber(o.CritChance) or 0) / 100
						-- empala?
						local chance, guardado, porque = 0, 0, nil
						local cm = ms.skillModList:Sum("BASE", ms.skillCfg, "ImpaleChance") / 100
						if cm > 0 then chance = math.min(1, cm); guardado = tonumber(o.PhysicalStoredCombinedAvg) or 0; porque = string.format("%d%% de chance de empalar (PoB)", math.floor(cm * 100 + 0.5)) end
						local viaCrit = (#txt.crit > 0) or (#txt.critMagia > 0 and st[SkillType.Spell])
						if viaCrit and crit > 0 and chance < 1 then
							local fonte = #txt.crit > 0 and txt.crit[1] or txt.critMagia[1]
							chance = math.min(1, chance + crit * (1 - chance))
							guardado = math.max(guardado, tonumber(o.PhysicalStoredCritAvg) or 0)
							porque = string.format("crítico %.0f%% (%s)", crit * 100, fonte)
						end
						local inc = ms.skillModList:Sum("INC", ms.skillCfg, "ImpaleEffect") / 100
						local extra, feitico = Imp.statsDaSkill(ms)
						-- quem pode empalar não extrai (glossário); extrai: acerto de ataque, ou feitiço com "spells_can_extract_impale".
						-- 0.1.109: golpe do próprio personagem só conta na principal ou se roda sozinho (lacaio conta abaixo)
						if gi ~= principal and not Imp.golpeProprio(ms) then hits = 0 end
						-- skill disparada sem o ritmo calculado pelo PoB, ou que dispara ao matar: fora do ritmo (mesma regra da build inteira)
						if Imp.disparoSemRitmo(ms) then hits = 0 end
						if chance > 0 and numOk(guardado) and hits > 0 then
							produtores[#produtores + 1] = { nome = nome, porSeg = hits * chance, guardado = GUARDA * guardado * (1 + inc), motivo = porque, grupo = gi }
						elseif hits > 0 and (st[SkillType.Attack] or (feitico and st[SkillType.Spell])) then
							local ef = (numOk(o.PhysicalHitAverage) and numOk(o.PhysicalStoredCombinedAvg)) and (o.PhysicalHitAverage / o.PhysicalStoredCombinedAvg) or nil
							local porAcerto = 1 + extra + (st[SkillType.Attack] and extraTexto or 0)
							extratores[#extratores + 1] = { nome = nome, porSeg = hits * porAcerto, porAcerto = porAcerto, mitig = ef, grupo = gi }
						end
						-- lacaios que atacam (ex.: Ravenous Swarm): ataques por segundo × lacaios ativos (PoB); os suportes da
						-- skill (Excision) valem para o ataque dos lacaios
						local mo = genv.minion and genv.minion.output
						local mst = ge and ge.minionSkillTypes
						if mo and mst and mst[SkillType.Attack] and numOk(mo.Speed) then
							local n = numOk(o.ActiveMinionLimit) and o.ActiveMinionLimit or Imp.contagemDaGema(ms)
							extratores[#extratores + 1] = { nome = nome .. " (lacaios)", porSeg = mo.Speed * n * (1 + extra), porAcerto = 1 + extra, lacaios = n, grupo = gi }
						end
					end
				end
			end
		end)
		Imp.rodando = false
		if not ok then error(err, 0) end
		local o = env.player.output
		if #produtores == 0 then
			o.Empalamento = { dps = 0, motivo = "nada na build empala (com fonte lida)", extratores = extratores, deMao = deMao[1] and deMao or nil }
			return
		end
		if #extratores == 0 then
			o.Empalamento = { dps = 0, motivo = "a build empala, mas nenhum ataque extrai (precisa de um acerto de ataque)", produtores = produtores, deMao = deMao[1] and deMao or nil }
			return
		end
		-- empalamentos mais fortes primeiro (o jogo extrai o mais forte)
		table.sort(produtores, function(a, b) return a.guardado > b.guardado end)
		local criados = 0
		for _, p in ipairs(produtores) do criados = criados + p.porSeg end
		local ataques = 0
		for _, x in ipairs(extratores) do ataques = ataques + x.porSeg end
		local extr = math.min(ataques, criados)
		-- valor médio por extração: os mais fortes até completar as extrações por segundo
		local resto, soma = extr, 0
		for _, p in ipairs(produtores) do local u = math.min(resto, p.porSeg); soma = soma + u * p.guardado; resto = resto - u; if resto <= 0 then break end end
		local medio = extr > 0 and soma / extr or 0
		-- mitigação: a do golpe físico de quem mais extrai; sem físico, a redução física do inimigo (PoB)
		table.sort(extratores, function(a, b) return a.porSeg > b.porSeg end)
		local mitig = extratores[1].mitig
		if not mitig then
			local dr = env.enemyDB:Sum("BASE", nil, "PhysicalDamageReduction") or 0
			mitig = 1 - math.min(dr, data.misc.EnemyPhysicalDamageReductionCap or 90) / 100
		end
		local envenenado = env.enemyDB:Flag(nil, "Condition:Poisoned") or (env.enemyDB.conditions and env.enemyDB.conditions.Poisoned)
		local dps = extr * medio * (1 + (envenenado and ERUPCAO or 0)) * mitig
		o.Empalamento = { dps = dps, extracoesPorSeg = extr, criadosPorSeg = criados, ataquesPorSeg = ataques, guardadoMedio = medio,
			mitigacao = mitig, erupcao = envenenado and true or false, produtores = produtores, extratores = extratores, deMao = deMao[1] and deMao or nil }
		local participa = false
		for _, x in ipairs(produtores) do if x.grupo == principal then participa = true end end
		for _, x in ipairs(extratores) do if x.grupo == principal then participa = true end end
		o.Empalamento.participa = participa
		if participa and numOk(dps) and numOk(o.CombinedDPS) then
			o.CombinedDPSSemEmpalamento = o.CombinedDPS
			o.CombinedDPS = o.CombinedDPS + dps
		end
	end
end

-- 0.1.91 (P2): build inteira. O dano da nota era só o da skill principal (CombinedDPS): Comet disparado, Eternal Screams,
-- Orb of Storms ficavam fora. Com a chave "Build inteira" (POE2_BUILD_INTEIRA / ajuste do app) o total soma o dano de
-- cada skill de dano da build, cada uma calculada pelo PoB como principal (com as regras do app). Quais entram: as que a
-- pessoa marcou "incluir no DPS total" no PoB; se ninguém marcou, todo grupo ligado que dá dano. Fica fora o que o PoB
-- mostra como golpe médio em vez de dano por segundo (showAverage: golpe único não é dano contínuo).
local Inteira = { on = os.getenv("POE2_BUILD_INTEIRA") == "1", rodando = false, cache = nil }
do
	-- assinatura de um grupo (só as gemas dele) e da build inteira (todas)
	local function assinaturaGrupo(gi, g)
		local ids = {}
		for _, gem in ipairs(g.gemList or {}) do ids[#ids + 1] = tostring(gem.gemId) .. ":" .. tostring(gem.level) .. ":" .. tostring(gem.enabled) end
		return gi .. "=" .. tostring(g.enabled) .. tostring(g.includeInFullDPS) .. tostring(g.mainActiveSkill) .. table.concat(ids, ",")
	end
	local function assinatura()
		local t = {}
		for gi, g in ipairs(build.skillsTab.socketGroupList) do t[#t + 1] = assinaturaGrupo(gi, g) end
		return table.concat(t, ";")
	end
	local function marcados()
		local alguem = false
		for _, g in ipairs(build.skillsTab.socketGroupList) do if g.enabled ~= false and g.includeInFullDPS then alguem = true end end
		return alguem
	end
	local function dpsGrupo(override, gi, idx)
		local g = build.skillsTab.socketGroupList[gi]
		local antes = g.mainActiveSkill
		if idx then g.mainActiveSkill = idx end
		local okR, v, nome, tipos, flags, semRitmo, nunca = pcall(function() return Inteira.dpsUm(override, gi) end)
		g.mainActiveSkill = antes
		if not okR then return nil end
		return v, nome, tipos, flags, semRitmo, nunca
	end
	-- quantas skills ativas o grupo tem (ex.: Cast on Elemental Ailment + Snap + Comet = 3; cada uma é uma conta)
	local function ativasDoGrupo(override, gi)
		return math.max(1, C2.grupos.ativas(C2.rap.grupo(override, gi), gi))
	end
	-- Skill disparada: o dano por segundo só existe se o PoB calcula quantas vezes por segundo ela dispara (triggerRate,
	-- Modules/CalcTriggers.lua). Sem isso ele usa a velocidade da arma ou o golpe solto no lugar, como se ela saísse a cada
	-- ataque (Implosion, Gale Force, Battershout), e o otimizador enchia a build desses suportes. As que disparam ao matar
	-- (assumingEveryHitKills) o PoB conta como se todo golpe matasse. Nos dois casos o ritmo é "sem dado": a skill aparece
	-- com o número do PoB, fora da soma. Regra única: a build inteira (semRitmo) e o empalamento (Imp) leem daqui.
	-- 2º retorno: o PoB nunca calcula o ritmo desta skill (não há por que recalcular nas comparações).
	local ritmos
	function Imp.disparoSemRitmo(ms)
		if not (ms.skillTypes or {})[SkillType.Triggered] then return nil end
		if ritmos == nil then
			ritmos = false
			local temRitmo = build.calcsTab.calcs.hasTriggerConfig
			for i = 1, temRitmo and 10 or 0 do
				local nome, v = debug.getupvalue(temRitmo, i)
				if nome == "configTable" then ritmos = v end
			end
		end
		local ge = ms.activeEffect and ms.activeEffect.grantedEffect
		local regra = ritmos and ge and ritmos[ge.id]
		if regra and regra.assumingEveryHitKills then return "dispara ao matar: quantas mortes por segundo = sem dado (fora da soma)", true end
		local rate = ms.skillData and ms.skillData.triggerRate
		if type(rate) == "number" and rate == rate and rate < math.huge then return nil end
		return "disparada: o PoB não calcula quantas vezes por segundo ela sai (fora da soma)", not regra and not ms.triggeredBy
	end
	-- na soma, lacaio fica: o número dele já é o dano por segundo dos lacaios
	function Inteira.semRitmo(env, ms)
		if env.player.output.Lacaio then return nil end
		return Imp.disparoSemRitmo(ms)
	end
	function Inteira.dpsUm(override, gi)
		local ok, genv = pcall(C2.rap.grupo, override, gi)
		local ms = ok and genv.player.mainSkill
		if not ms or ms.disableReason or (ms.skillFlags and ms.skillFlags.showAverage) then return nil end
		-- golpe médio, não dano por segundo (ex.: Heart of Ice, que no PoB 0.28 passou a mostrar o golpe): o PoB guarda a
		-- marca no skillData; na skill de lacaio o número já é o dano por segundo dos lacaios
		if ms.skillData and ms.skillData.showAverage and not genv.player.output.Lacaio then return nil end
		-- 0.1.106: explosão na morte do alvo (skill de dado "explodeCorpse", ex.: Bone Shrapnel Explosion, que usa a vida
		-- do inimigo morto): o dano é por morte, não por segundo. Quantas mortes por segundo = sem dado; fora da soma.
		if ms.skillData and ms.skillData.explodeCorpse then return nil end
		local v = genv.player.output.CombinedDPS
		if type(v) ~= "number" or v ~= v or v == math.huge or v <= 0 then return nil end
		local ge = ms.activeEffect and ms.activeEffect.grantedEffect
		local st = ms.skillTypes or {}
		local tipos = {}
		for nome, id in pairs(SkillType) do if st[id] then tipos[#tipos + 1] = nome end end
		table.sort(tipos)
		return v, ge and ge.name or ("grupo " .. gi), table.concat(tipos, ","), ms.skillFlags, Inteira.semRitmo(genv, ms)
	end
	-- soma só o que não divide o seu tempo com a principal: skill disparada, de lacaio, de totem, persistente.
	-- Skill de uso à mão aparece com o dano dela, fora da soma (quanto tempo vai nela = ritmo, sem dado).
	local function ehPropria(tipos, flags)
		return (tipos:find("Triggered", 1, true) or tipos:find("Persistent", 1, true) or tipos:find("OngoingSkill", 1, true) or tipos:find("CreatesMinion", 1, true)
			or (flags and (flags.minion or flags.totem or flags.trap or flags.mine or flags.ballista))) and true or false
	end
	Inteira.ehPropria = ehPropria
	-- grupos de dano (fora a principal), refeitos só quando as gemas mudam
	local function gruposDeDano(override, principal)
		local sig = assinatura() .. "|" .. tostring(principal)
		if Inteira.cache and Inteira.cache.sig == sig then return Inteira.cache.lista end
		local soMarcados = marcados()
		local lista = {}
		-- 25/12 (0.1.111): o que cada grupo é (quais skills dele dão dano e se somam) depende só das gemas dele. Antes, mudar
		-- uma gema em qualquer grupo (cada candidato do otimizador de suportes e buffs) refazia a conta de TODOS os grupos
		-- (Gemling: 35 mil contas a mais na montagem). Agora só o grupo que mudou é refeito; os números são os mesmos.
		-- a arma equipada pode ligar ou desligar uma skill: troca de equipamento recomeça a lista
		local itens = {}
		for _, slot in ipairs(build.itemsTab.orderedSlots) do itens[#itens + 1] = tostring(slot.selItemId) end
		itens = table.concat(itens, ",")
		if not Inteira.porGrupo or Inteira.porGrupo.itens ~= itens then Inteira.porGrupo = { itens = itens } end
		local porGrupo = Inteira.porGrupo
		for gi, g in ipairs(build.skillsTab.socketGroupList) do
			if g.enabled ~= false and #(g.gemList or {}) > 0 and (gi == principal or not soMarcados or g.includeInFullDPS) then
				local chave = assinaturaGrupo(gi, g) .. (gi == principal and "|P" or "")
				local dele = porGrupo[chave]
				if not dele then
					dele = {}
					for idx = 1, ativasDoGrupo(override, gi) do
						if gi ~= principal or idx ~= (g.mainActiveSkill or 1) then
							local v, _, tipos, flags, _, nunca = dpsGrupo(override, gi, idx)
							if v then dele[#dele + 1] = { gi, idx, ehPropria(tipos, flags) and not nunca } end
						end
					end
					porGrupo[chave] = dele
				end
				for _, par in ipairs(dele) do lista[#lista + 1] = par end
			end
		end
		Inteira.cache = { sig = sig, lista = lista, soMarcados = soMarcados }
		return lista
	end
	function Inteira.noEnv(env, override)
		if not Inteira.on or Inteira.rodando then return end
		local o = env.player.output
		local principal = (override and override.mainSocketGroup) or build.mainSocketGroup
		-- só na conta da skill principal da build (a conta de uma skill à parte, como no acompanhamento, fica dela)
		if principal ~= build.mainSocketGroup then return end
		local base = o.CombinedDPS
		if type(base) ~= "number" or base ~= base then return end
		Inteira.rodando = true
		local ok, err = pcall(function()
			local lista = gruposDeDano(override, principal)
			if #lista == 0 then return end
			local ms = env.player.mainSkill
			local nomeP = ms and ms.activeEffect and ms.activeEffect.grantedEffect and ms.activeEffect.grantedEffect.name or "principal"
			local partes = { { grupo = principal, nome = nomeP, dps = base, principal = true } }
			local total = base
			for _, par in ipairs(lista) do
				local gi = par[1]
				-- a de uso à mão não muda o total: só é calculada quando a tela mostra as partes (resumo). Nas comparações de
				-- item, árvore e gema ela era uma conta inteira do PoB jogada fora a cada candidato.
				local v, nome, tipos, flags, semRitmo
				if par[3] or Inteira.detalhe then v, nome, tipos, flags, semRitmo = dpsGrupo(override, gi, par[2]) end
				if v then
					local proprio = ehPropria(tipos, flags) and not semRitmo
					partes[#partes + 1] = { grupo = gi, nome = nome, dps = v, soma = proprio and true or false,
						motivo = semRitmo or not proprio and "uso à mão: divide o seu tempo com a principal (fora da soma)" or nil }
					if proprio then total = total + v end
				end
			end
			if total > base then
				o.CombinedDPSPrincipal = base
				o.FullDPS = total
				o.CombinedDPS = total
			end
			if #partes > 1 then o.BuildInteira = { total = total, principal = base, partes = partes, soMarcados = Inteira.cache.soMarcados } end
		end)
		Inteira.rodando = false
		if not ok then error(err, 0) end
	end
	function Inteira.set(p, resumo)
		Inteira.on = p and p.on == true
		Inteira.cache = nil
		Inteira.porGrupo = nil
		if buildLoaded then return { on = Inteira.on, summary = resumo() } end
		return { on = Inteira.on }
	end
end

local partesRodando = false -- trava de reentrada: o grafo de condições (aplicadoresDe) recalcula cada grupo
-- pronto = env já calculado por calcUmaVez(override): só completa (partes, empalamento, build inteira)
local function runCalcAgora(override, pronto)
	local env = pronto or calcUmaVez(override)
	if C2.rap.memo and not partesRodando then C2.rap.principal(override, env) end
	if danoNoAlvo and partesNoEnv and not partesRodando then
		partesRodando = true
		local ok, err = pcall(partesNoEnv, env, override)
		partesRodando = false
		if not ok then error(err, 0) end
		-- 0.1.91 (P1b): empalamento extraído (regra do glossário), só na conta "de fora" (as contas por grupo não somam)
		local ok2, err2 = pcall(Imp.noEnv, env, override)
		if not ok2 then error(err2, 0) end
	end
	-- 0.1.91 (P2): build inteira (soma das skills de dano), só na conta "de fora"
	if Inteira.on and not partesRodando and not Imp.rodando then
		local ok3, err3 = pcall(Inteira.noEnv, env, override)
		if not ok3 then error(err3, 0) end
	end
	return env
end
local function runCalc(override, pronto)
	if C2.rap.memo then return runCalcAgora(override, pronto) end
	C2.rap.memo = {}
	local ok, r = pcall(runCalcAgora, override, pronto)
	C2.rap.memo = nil
	if not ok then error(r, 0) end
	return r
end

-- Quem exige o maior requisito de cada atributo (o PoB guarda em output.Req<Attr>Item).
local function reqSources(output)
	local t = {}
	for _, attr in ipairs({ "Str", "Dex", "Int" }) do
		local src = output["Req" .. attr .. "Item"]
		if type(src) == "table" then
			local name
			if src.source == "Item" and src.sourceItem then name = src.sourceItem.name
			elseif src.source == "Gem" and src.sourceGem then name = src.sourceGem.nameSpec end
			t[attr] = { source = src.source, name = name, slot = src.sourceSlot }
		end
	end
	return t
end

local function mainSkillInfo(env)
	local ms = env.player.mainSkill
	if not ms then return nil end
	return {
		name = ms.activeEffect and ms.activeEffect.grantedEffect and ms.activeEffect.grantedEffect.name or nil,
		disableReason = ms.disableReason,
	}
end

local function groupLabel(g)
	local names = {}
	for _, gem in ipairs(g.gemList or {}) do
		names[#names + 1] = gem.nameSpec or "?"
	end
	return table.concat(names, " + ")
end

-- Linhas do item que o PoB não entendeu (mostradas como "sem dado", nunca ignoradas em silêncio).
local function unsupportedLines(item)
	local lines = {}
	for _, group in ipairs({ item.enchantModLines, item.runeModLines, item.implicitModLines, item.explicitModLines }) do
		for _, ml in ipairs(group or {}) do
			if ml.extra then lines[#lines + 1] = ml.line end
		end
	end
	return lines
end

-- Propriedades que o PoB calculou para o item (para conferir com o texto do jogo).
local function itemProps(item)
	local p = {}
	local a = item.armourData
	if a then
		if (a.Armour or 0) > 0 then p.armour = a.Armour end
		if (a.Evasion or 0) > 0 then p.evasion = a.Evasion end
		if (a.EnergyShield or 0) > 0 then p.energyShield = a.EnergyShield end
	end
	local w = item.weaponData and item.weaponData[1]
	if w then
		p.physMin, p.physMax = w.PhysicalMin, w.PhysicalMax
		p.attackRate, p.critChance = w.AttackRate, w.CritChance
	end
	if item.spiritValue then p.spirit = item.spiritValue end
	p.quality = item.quality
	return p
end

local function itemInfo(item)
	local req = item.requirements or {}
	return {
		name = item.name,
		baseName = item.baseName,
		type = item.type,
		rarity = item.rarity,
		requirements = {
			level = req.level,
			str = req.strMod or req.str,
			dex = req.dexMod or req.dex,
			int = req.intMod or req.int,
		},
		unsupportedLines = unsupportedLines(item),
		props = itemProps(item),
	}
end

-- Slots de equipamento comuns (sem troca de arma, sem jewel da árvore).
local function equipmentSlots()
	local list = {}
	for _, slot in ipairs(build.itemsTab.orderedSlots) do
		local name = slot.slotName
		-- `shown` é a regra do próprio PoB para o slot existir nesta build (ex.: Ring 3 só com "AdditionalRingSlot").
		local okShown, shown = pcall(function() return type(slot.shown) ~= "function" or slot.shown() end)
		if not slot.nodeId and not name:match("Swap") and not name:match("Jewel") and okShown and shown then
			list[#list + 1] = slot
		end
	end
	return list
end

local commands = {}
commands.set_rajada = function(p) local n = p and tonumber(p.n); Pot.rajada = (n and n >= 1) and math.floor(n) or nil; if buildLoaded then return { n = Pot.rajada, summary = commands.summary() } end; return { n = Pot.rajada } end
commands.set_inimigo_andando = function(p) Pot.andando = p and p.on == true; if buildLoaded then return { on = Pot.andando, summary = commands.summary() } end; return { on = Pot.andando } end
commands.set_build_inteira = function(p) return Inteira.set(p, commands.summary) end

function commands.hello()
	return { pobVersion = readPobVersion(), bootSeconds = bootSeconds, luaVersion = jit and jit.version or _VERSION }
end

-- PoB 0.28: as recompensas de missão viraram nós da árvore (isQuestReward, não custam ponto) e as caixas de missão da
-- Configuração sumiram. Build salva antes (guia, .xml, banco) perde vida, resistência e espírito. Conversão (só quando
-- a build não tem nenhum nó de missão): pega os nós que repetem o que o PoB 0.26 aplicava. Fonte: Data/QuestRewards.lua
-- do PoB 0.26 (missões com linha fixa vinham LIGADAS por padrão; as de escolha vinham em "Nothing" e valem o texto que a
-- build guardou). Missão sem nó equivalente na árvore 0.28 vira linha dos Custom Modifiers, como na árvore antiga.
-- nivel = nível da área onde o jogo 1.0.1.2.2 dá a recompensa (tabelas oficiais MapPins/QuestStates + WorldAreas.AreaLevel;
-- como tirar: docs/FONTES.md item 20). O AreaLevel do PoB 0.26 é de antes da 1.0 em 4 delas (Azak Bog 36, Eye of Hinekora
-- 51 e os interlúdios 61, que no jogo de hoje são o Ato 5). A build montada no app (do zero ou do .build) só ganha as que
-- o nível dela alcança. Build salva no PoB segue o que o PoB dela aplicava.
C2.MISSOES_026 = {
	{ chave = "questAct 1ClearfellBeira", nivel = 2, stat = "+10% to Cold Resistance" },
	{ chave = "questAct 1FreythornKing In The Mists", nivel = 11, stat = "+30 to Spirit" },
	{ chave = "questAct 1Ogham ManorCandlemass", nivel = 15, stat = "+20 to maximum Life" },
	{ chave = "questAct 2Spires of DesharSisters of Garukhan Shrine", nivel = 30, stat = "+10% to Lightning Resistance" },
	{ chave = "questAct 3Azak BogIgnagduk", nivel = 40, stat = "+30 to Spirit" },
	{ chave = "questAct 3Jiquani's MachinariumBlackjaw", nivel = 37, stat = "+10% to Fire Resistance" },
	{ chave = "questAct 4Eye of HinekoraSilent Hall", nivel = 46, stat = "5% increased Maximum Mana" },
	{ chave = "questInterlude 2Khari CrossingMolten Shrine", nivel = 55, stat = "5% increased maximum Life" }, -- 1.0: Mysterious Vial, The Cisterns (Ato 5)
	{ chave = "questInterlude 3Kriar VillageLythara", nivel = 58, stat = "+40 to Spirit" }, -- 1.0: Gemcrust Skull, Blighted Crypt (Ato 5)
}
-- missões novas da 1.0.1, pelo stringId do nó: nível da área do chefe que dá nome à recompensa, na missão The Grand
-- Expedition (WorldAreas 1.0.1.2.2: ExpeditionSubArea_VoranaBoss, _UhtredBoss e _MedvedBoss, AreaLevel 65)
C2.MISSOES_101 = {
	QuestFlagRewardPassiveLogbookQuestRune2Used = 65, -- Vorana's Boon
	QuestFlagRewardPassiveLogbookQuestRune3Used = 65, -- Uhtred's Boon
	QuestFlagRewardPassiveLogbookQuestRune4Used = 65, -- Medved's Boon
}
-- missões de escolha do PoB 0.26 (o valor guardado na build é o texto da escolha; "None" = nada)
C2.MISSOES_026_ESCOLHA = {
	["questAct 2Valley of the TitansMedallion"] = true,
	["questAct 3Venom CryptsVenom Draught"] = true,
	["questAct 4Eye of HinekoraTribal Medicine"] = true,
	["questAct 4Halls Of The DeadTawhoa's Test"] = true,
	["questAct 4Halls Of The DeadTasalio's Test"] = true,
	["questAct 4Halls Of The DeadNgamahu's Test"] = true,
	["questAct 4Abandoned PrisonGoddess of Justice"] = true,
	["questInterlude 2QimahSeven Pillars"] = true,
}
-- só no PoB sem as caixas de missão (0.28+): no 0.26 a Configuração já aplica (data.questRewards existe)
C2.missoes = { ligado = os.getenv("POE2_MISSOES") == "1" and data.questRewards == nil }
function C2.missaoDesligada(input, chave) return (input or {})[chave] == false end
function C2.missoes.temNos(tree)
	if not tree then return false end
	if tree.temMissaoApp == nil then
		tree.temMissaoApp = false
		for _, n in pairs(tree.nodes or {}) do if n.isQuestReward then tree.temMissaoApp = true; break end end
	end
	return tree.temMissaoApp
end
-- árvore antiga (0_5 e antes) não tem nós de missão: as mesmas linhas vão para um grupo de "Custom Modifiers" da
-- Configuração (o PoB 0.28 lê e salva no .xml: a build exportada dá o mesmo número no PoB sozinho)
C2.missoes.TITULO = "Recompensas de missão (PoB 0.26, convertidas pelo app)"
function C2.missoes.grupo()
	local cs = build.configTab and build.configTab.configSets and build.configTab.configSets[build.configTab.activeConfigSetId]
	if not (cs and cs.customModsList) then return nil, cs end
	for _, b in ipairs(cs.customModsList) do if b.title == C2.missoes.TITULO then return b, cs end end
	return nil, cs
end
function C2.missoes.guardarLinhas(cs, linhas)
	table.insert(cs.customModsList, { title = C2.missoes.TITULO, enabled = true, text = table.concat(linhas, "\n") })
	build.configTab:BuildModList()
	build.buildFlag = true
	runCallback("OnFrame") -- conta de novo: "+1 Charm Slot" da missão abre o encaixe na lista de slots
end
-- build salva no PoB 0.28 ou depois (6 encaixes de amuleto; o 0.26 grava 3): lá a recompensa é o nó marcado. Sem nó
-- marcado o personagem não tem a recompensa (ou o autor não marcou), e o app mostra o mesmo que o PoB, com aviso.
function C2.missoes.salvaNo028(xml)
	return xml:find('name="Charm 4"', 1, true) ~= nil and not xml:find('<Input[^>]-name="quest')
end
function C2.missoes.linhasAntigas(spec, teto)
	local input = build.configTab and build.configTab.input or {}
	local entradas = {}
	for _, m in ipairs(C2.MISSOES_026) do if m.nivel <= teto and not C2.missaoDesligada(input, m.chave) then entradas[#entradas + 1] = { chave = m.chave, linha = m.stat } end end
	local esc = {}
	for k, v in pairs(input) do
		if C2.MISSOES_026_ESCOLHA[k] and type(v) == "string" and v ~= "None" and v ~= "" then esc[#esc + 1] = { chave = k, linha = v } end
	end
	table.sort(esc, function(a, b) return a.chave < b.chave end)
	for _, e in ipairs(esc) do entradas[#entradas + 1] = e end
	local _, cs = C2.missoes.grupo()
	if not (cs and cs.customModsList) then return nil end
	local texto = {}
	for _, e in ipairs(entradas) do texto[#texto + 1] = e.linha end
	C2.missoes.guardarLinhas(cs, texto)
	return { modo = "linhas", entradas = entradas, motivo = "árvore " .. tostring(spec.treeVersion) .. " não tem nós de missão: as linhas foram para os Custom Modifiers da Configuração" }
end
-- teto: nível da build montada no app (do zero ou do .build); sem ele, todas as do PoB 0.26 (build salva nele)
function C2.missoes.converter(teto)
	if not C2.missoes.ligado then return nil end
	local montadaNoApp = teto ~= nil
	teto = teto or 100
	local spec = build and build.spec
	if not (spec and spec.tree and spec.nodes) then return nil end
	if C2.missoes.grupo() then return nil end -- já convertida (o grupo veio no .xml)
	if not C2.missoes.temNos(spec.tree) then
		local out = C2.missoes.linhasAntigas(spec, teto)
		C2.missoes.ultima = out
		return out
	end
	-- a ordem das linhas não conta: o medalhão do PoB 0.26 é "30% increased Charm Charges Gained / +1 Charm Slot" e o nó
	-- da árvore 0.28 traz as mesmas duas linhas trocadas
	local norm = function(t)
		local l = {}
		for linha in tostring(t):lower():gsub("global ", ""):gmatch("[^\n]+") do
			linha = linha:gsub("%s+", " "):gsub("^ ", ""):gsub(" $", "")
			if linha ~= "" then l[#l + 1] = linha end
		end
		table.sort(l)
		return table.concat(l, "\n")
	end
	local qr = {}
	for id, node in pairs(spec.nodes) do
		if node.isQuestReward then
			if node.alloc then return nil end -- build já é da árvore nova: não mexe
			qr[#qr + 1] = id
		end
	end
	if #qr == 0 then return nil end
	table.sort(qr)
	local usados, out = {}, { modo = "nos", nos = {}, semNo = {} }
	local function textoDo(tn) return norm(table.concat(tn.stats or tn.sd or {}, "\n")) end
	local function pegar(id, efeito, motivo, chave)
		local tn = spec.tree.nodes[id]
		if efeito then spec:SwitchVariantNode(id, efeito) end
		local node = spec.nodes[id]
		if not node then return false end
		spec:AllocNode(node)
		if not node.alloc then return false end
		usados[id] = true
		out.nos[#out.nos + 1] = { id = id, nome = tn and tn.name, linha = motivo, chave = chave }
		return true
	end
	local input = build.configTab and build.configTab.input or {}
	-- 1) missões de linha fixa (padrão ligado, a não ser que a build tenha desligado)
	for _, m in ipairs(C2.MISSOES_026) do
		if m.nivel <= teto and not C2.missaoDesligada(input, m.chave) then
			local achou
			for _, id in ipairs(qr) do
				local tn = spec.tree.nodes[id]
				if not usados[id] and tn and not tn.isMultipleChoiceVariant and textoDo(tn) == norm(m.stat) then achou = id; break end
			end
			if not (achou and pegar(achou, nil, m.stat, m.chave)) then out.semNo[#out.semNo + 1] = m.stat end
		end
	end
	-- 2) missões de escolha: o texto que a build guardou
	for k, v in pairs(input) do
		if C2.MISSOES_026_ESCOLHA[k] and type(v) == "string" and v ~= "None" and v ~= "" then
			local alvo = norm(v)
			local feito = false
			for _, id in ipairs(qr) do
				local tn = spec.tree.nodes[id]
				if not usados[id] and tn then
					if tn.isMultipleChoiceVariant then
						for _, op in ipairs(tn.options or {}) do
							if norm(table.concat(op.stats or op.sd or {}, "\n")) == alvo then feito = pegar(id, op.effectId, v, k); break end
						end
					elseif textoDo(tn) == alvo then
						feito = pegar(id, nil, v, k)
					end
				end
				if feito then break end
			end
			if not feito then out.semNo[#out.semNo + 1] = v end
		end
	end
	-- 3) missões que a 1.0.1 trouxe (Uhtred's Boon, Medved's Boon, Vorana's Boon): só na build montada no app, e só a
	-- partir do nível em C2.MISSOES_101. Build salva antes não ganha essas (o autor não tinha). A árvore não diz o
	-- ato: a calibração conta como da última parte.
	if montadaNoApp then
		for _, id in ipairs(qr) do
			local tn = spec.tree.nodes[id]
			local nivel = tn and C2.MISSOES_101[(tostring(tn.stringId):gsub("_+$", ""))]
			if nivel and nivel <= teto and not usados[id] and tn.stats and #tn.stats > 0 then
				pegar(id, nil, table.concat(tn.stats, " / "), "questNova " .. tostring(tn.name))
			end
		end
	end
	table.sort(out.semNo)
	spec:BuildAllDependsAndPaths()
	build.buildFlag = true
	runCallback("OnFrame")
	if #out.semNo > 0 then
		local _, cs = C2.missoes.grupo()
		if cs and cs.customModsList then C2.missoes.guardarLinhas(cs, out.semNo); out.linhas, out.semNo = out.semNo, {} end
	end
	C2.missoes.ultima = out
	return out
end
-- a build do zero mudou de nível: as recompensas acompanham (só na build que o app montou; a importada não muda)
function C2.missoes.nivelMudou(nivel)
	local u, spec = C2.missoes.ultima, build.spec
	if not (C2.missoes.nova and u and u.modo == "nos") then return end
	for _, n in ipairs(u.nos) do local nd = spec.nodes[n.id]; if nd and nd.alloc then spec:DeallocSingleNode(nd) end end
	spec:BuildAllDependsAndPaths()
	C2.missoes.ultima = nil
	C2.missoes.converter(nivel)
end

-- build do zero reaberta (o app foi fechado e aberto): os nós de missão vieram no .xml; sem retomar a lista, a troca de
-- nível não mexia mais neles
function C2.missoes.retomar()
	if not (C2.missoes.ligado and C2.missoes.temNos(build.spec.tree)) then return end
	local nos = {}
	for id, nd in pairs(build.spec.nodes) do
		if nd.isQuestReward and nd.alloc then
			local tn = build.spec.tree.nodes[id]
			if tn.isMultipleChoiceVariant then return end -- escolha marcada pela pessoa: fica como está
			nos[#nos + 1] = { id = id, nome = tn.name, linha = table.concat(tn.stats or tn.sd or {}, " / ") }
		end
	end
	table.sort(nos, function(a, b) return a.id < b.id end)
	C2.missoes.nova, C2.missoes.ultima = true, { modo = "nos", nos = nos, semNo = {} }
end

-- Carga que falha (arquivo cortado, PoB do PoE1, árvore de versão desconhecida): o PoB troca a tela para a lista de
-- builds, que sem interface dá erro a cada quadro, e nenhuma carga seguinte passava (nem a de uma build boa) até fechar
-- o app. Antes de cada carga o app tira esse resto: mensagem de erro, janelas abertas e a tela que não é a da build.
C2.carga = {}
function C2.carga.limpar()
	local m = __mainObject__.main
	__mainObject__.promptMsg = nil
	while m.popups and m.popups[1] do table.remove(m.popups) end
	if m.mode ~= "BUILD" or m.newMode then m.mode, m.newMode = nil, nil end
	-- abas da carga que parou no meio: a tela nova as leria antes de criar as dela
	local b = m.modes and m.modes["BUILD"]
	if b then b.treeTab, b.skillsTab, b.itemsTab = nil, nil, nil end
end
function C2.carga.xml(xml, nome)
	for v in xml:gmatch('<Spec[^>]-treeVersion="([^"]+)"') do
		if not treeVersions[v] then error("a build usa a árvore " .. v .. ", que o motor do app não conhece: sem dado para calcular", 0) end
	end
	C2.carga.limpar()
	loadBuildFromXML(xml, nome)
end

function commands.load_xml(p)
	assert(type(p.xml) == "string" and #p.xml > 0, "xml vazio")
	-- a build de antes volta se a nova não abrir (com as mudanças feitas no app desde a importação)
	local antes, config, missoes, nova = nil, originalConfig, C2.missoes.ultima, C2.missoes.nova
	local vistos, grupoPrincipal = C2.grupos.vistos, C2.grupos.principal
	C2.grupos.vistos = {}; C2.grupos.principal = nil
	if buildLoaded then local okA, x = pcall(function() return build:SaveDB("code") end); antes = okA and x or nil end
	Inteira.cache = nil
	Inteira.porGrupo = nil
	buildLoaded = false
	local ok, err = pcall(function()
		C2.carga.xml(p.xml, p.name or "build")
		C2.missoes.ultima = nil
		C2.missoes.nova = false
		local okM, errM = pcall(function()
			if C2.missoes.ligado and C2.missoes.salvaNo028(p.xml) then
				local tem = false
				for _, nd in pairs(build.spec.nodes) do if nd.isQuestReward and nd.alloc then tem = true; break end end
				if not tem and not C2.missoes.grupo() then C2.missoes.ultima = { modo = "nenhuma" } end
				return
			end
			C2.missoes.converter()
		end)
		if okM and p.doZero then okM, errM = pcall(C2.missoes.retomar) end
		if not okM then io.stderr:write("missões: " .. tostring(errM) .. "\n") end
		finishLoad()
	end)
	if not ok then
		buildLoaded = false
		if antes and pcall(function() C2.carga.xml(antes, "build"); finishLoad() end) then
			originalConfig, C2.missoes.ultima, C2.missoes.nova = config, missoes, nova
			C2.grupos.vistos, C2.grupos.principal = vistos, grupoPrincipal
		else C2.carga.limpar() end
		error(err, 0)
	end
	return commands.summary()
end

-- Resposta da API oficial (GET /character/<nome>), usada na etapa 3.
function commands.load_character_json(p)
	assert(type(p.json) == "string" and #p.json > 0, "json vazio")
	buildLoaded = false
	C2.carga.limpar()
	C2.missoes.ultima, C2.missoes.nova = nil, false
	C2.grupos.vistos = {}; C2.grupos.principal = nil
	loadBuildFromJSON(p.json)
	runCallback("OnFrame")
	finishLoad()
	return commands.summary()
end

-- O inimigo que o PoB usa na conta: tipo (caixa "Is the enemy a Boss?"), nível e os valores da Configuração
-- (o que a pessoa digitou ou, sem valor, o padrão que o próprio PoB põe para esse tipo de inimigo).
local ALVO_VARS = {
	resistFogo = "enemyFireResist", resistFrio = "enemyColdResist", resistRaio = "enemyLightningResist", resistCaos = "enemyChaosResist",
	armadura = "enemyArmour", evasao = "enemyEvasion",
}
local function alvoInfo(env)
	local cfg = build.configTab
	local input = cfg.input
	local ph = cfg.configSets and cfg.configSets[cfg.activeConfigSetId] and cfg.configSets[cfg.activeConfigSetId].placeholder or {}
	local t = { tipo = input.enemyIsBoss, nivel = env.enemyLevel, nivelDaConfig = input.enemyLevel ~= nil, valores = {}, daConfig = {} }
	for k, var in pairs(ALVO_VARS) do
		local v = tonumber(input[var])
		if v ~= nil then t.daConfig[k] = true else v = tonumber(ph[var]) end
		-- sem valor e sem padrão do tipo: o PoB não põe mod nenhum no inimigo, então a base é 0
		t.valores[k] = v or 0
	end
	return t
end

function commands.summary()
	requireBuild()
	Inteira.detalhe = true
	local okEnv, env = pcall(runCalc)
	Inteira.detalhe = false
	if not okEnv then error(env, 0) end
	return {
		className = build.spec and build.spec.curClassName,
		ascendancy = build.spec and build.spec.curAscendClassName,
		level = build.characterLevel,
		arvore = { atual = build.spec and build.spec.treeVersion, ultima = latestTreeVersion },
		mainSkill = mainSkillInfo(env),
		stats = pickStats(env.player.output),
		-- Para avisar de build vazia (código exportado antes de importar o personagem no PoB).
		equippedItems = (function()
			local n = 0
			for _, slot in ipairs(equipmentSlots()) do
				if build.itemsTab.items[slot.selItemId] then n = n + 1 end
			end
			return n
		end)(),
		-- slots de equipamento que este personagem tem (regra do PoB: Ring 3, patuás etc. só quando existem)
		slots = (function()
			local out = {}
			for _, slot in ipairs(equipmentSlots()) do
				-- Arm/Leg: o PoB lista para todos; só entram se tiverem item
				if not slot.slotName:match("^Arm ") and not slot.slotName:match("^Leg ") or build.itemsTab.items[slot.selItemId] then out[#out + 1] = slot.slotName end
			end
			return out
		end)(),
		skillGroups = #build.skillsTab.socketGroupList,
		-- Penalidade de resistência da config do PoB; sem valor na config, o PoB usa -60 (fim de jogo).
		resistPenalty = env.configInput.resistancePenalty,
		-- alvo (fase 3): o que o PoB considera do inimigo nesta conta
		alvo = alvoInfo(env),
		-- 0.1.79: habilidades contadas com os estágios no máximo (regra global, como o painel do jogo)
		estagios = estagiosAvisos(env),
		-- 0.1.88: mana cheia ligada pelo app (chave "Como no painel do jogo")
		manaCheia = manaCheiaAplicada,
		-- 0.1.88: sem arma na mão principal (o código do PoB pode vir sem a arma: PoB antigo não conhece a base)
		semArma = (function()
			local sl = build.itemsTab.slots and build.itemsTab.slots["Weapon 1"]
			return not (sl and build.itemsTab.items[sl.selItemId])
		end)(),
		-- 0.1.85: partes da skill principal que entraram (ou não) no dano no alvo
		danoPartes = env.player.output.DanoPartes,
		danoNoAlvo = danoNoAlvo,
		-- 0.1.91 (P1b): empalamento extraído (regra do glossário; o PoB não calcula)
		empalamento = env.player.output.Empalamento,
		-- 0.1.91 (P2): build inteira (total e a parte de cada skill)
		buildInteira = env.player.output.BuildInteira,
		-- 0.1.91 (P7): dano da skill de lacaio (por lacaio × lacaios ativos)
		lacaio = env.player.output.Lacaio,
		-- 0.1.91 (P6): Aftershock (Surpassing chance) que o PoB gera e não usa
		aftershock = env.player.output.Aftershock,
		-- 0.1.91 (P4 regra 3): segurar e soltar (bônus por projétil anterior, lançamentos por rajada)
		rajada = env.player.output.Rajada,
		-- PoB 0.28: recompensas de missão da build antiga convertidas em nós da árvore
		missoesConvertidas = C2.missoes.ultima,
		-- 0.1.91 (P7): golpe médio do PoB contado como dano por segundo (ou o motivo de seguir como golpe)
		mediaPorSegundo = env.player.output.MediaPorSegundo,
		-- 0.1.91 (P8): fora de stats (números do app, não do PoB; os testes app = PoB comparam stats)
		mana = env.player.output.ManaCustoPorSeg and { segundos = env.player.output.SegundosDeMana, custoPorSeg = env.player.output.ManaCustoPorSeg, sustenta = env.player.output.ManaSustenta or nil } or nil,
		inimigoAndando = Pot.andando and (build.configTab.input.conditionEnemyMoving == nil) or nil,
		-- 0.1.91 (P1): chave Potencial e as caixas que o app ligou nesta conta
		potencial = Pot.on,
		potencialLigadas = (function()
			local out = {}
			for _, c in ipairs(Pot.ligadas) do out[#out + 1] = { var = c.var, rotulo = c.rotulo } end
			return out
		end)(),
	}
end

-- Muda uma opção da aba Configuration do PoB (por enquanto só a penalidade de resistência).
-- value = nil volta ao que veio no código (ou ao padrão do PoB).
local CONFIG_ALLOWED = {
	resistancePenalty = { [0] = true, [-10] = true, [-20] = true, [-30] = true, [-40] = true, [-50] = true, [-60] = true },
	-- alvo (fase 3): as 4 opções da caixa "Is the enemy a Boss?" do PoB
	enemyIsBoss = { None = true, Boss = true, Pinnacle = true, Uber = true },
}
-- 0.1.91 (P1): as caixas do Potencial a pessoa pode marcar/desmarcar (e o app respeita)
for _, c in ipairs(Pot.JOGADOR) do CONFIG_ALLOWED[c.var] = CONFIG_ALLOWED[c.var] or { [true] = true, [false] = true } end
function commands.set_config(p)
	requireBuild()
	local allowed = CONFIG_ALLOWED[p.name]
	assert(allowed, "opção de config não permitida: " .. tostring(p.name))
	assert(p.value == nil or allowed[p.value], "valor não permitido")
	local input = build.configTab.input
	if originalConfig[p.name] == nil then originalConfig[p.name] = { value = input[p.name] } end
	if p.value == nil then input[p.name] = originalConfig[p.name].value else input[p.name] = p.value end
	build.configTab:BuildModList()
	build.buildFlag = true
	runCallback("OnFrame")
	return commands.summary()
end

-- Fase 4a: golpes aguentados por tipo de dano. O PoB conta a vida efetiva com um golpe do alvo que tem todos os tipos
-- juntos. Para um tipo só, o app faz o que a pessoa faria na aba Configuration do PoB: zera o dano dos outros tipos
-- ("Enemy Skill X Damage" = 0), recalcula e lê os mesmos números; depois volta tudo como estava.
local TIPOS_DANO = { "Physical", "Fire", "Cold", "Lightning", "Chaos" }
local function finito(v) if type(v) == "number" and v == v and v ~= math.huge and v ~= -math.huge then return v end end
-- Foco da nota (pedido do Leandro 10/12/2026): a parte "dano" da nota das funções automáticas (árvore automática,
-- trocas, solver, suportes e itens automáticos, peças-chave) usa esta saída do PoB em vez do total combinado.
-- Só saídas que o PoB calcula à parte; a 1ª que existir na lista vale. menor = quanto menor, melhor.
local FOCOS = {
	CombinedDPS = { "CombinedDPS" }, TotalDPS = { "TotalDPS" },
	PhysicalHitAverage = { "PhysicalHitAverage" }, LightningHitAverage = { "LightningHitAverage" }, ColdHitAverage = { "ColdHitAverage" },
	FireHitAverage = { "FireHitAverage" }, ChaosHitAverage = { "ChaosHitAverage" },
	TotalDot = { "TotalDot" }, PhysicalDot = { "PhysicalDot" }, LightningDot = { "LightningDot" }, ColdDot = { "ColdDot" }, FireDot = { "FireDot" }, ChaosDot = { "ChaosDot" },
	Bleed = { "TotalBleedDPS", "BleedDPS" }, Poison = { "TotalPoisonDPS", "PoisonDPS" }, Ignite = { "TotalIgniteDPS", "IgniteDPS" },
	ImpaleDPS = { "ImpaleDPS" }, CausticGroundDPS = { "CausticGroundDPS" }, BurningGroundDPS = { "BurningGroundDPS" },
	CorruptingBloodDPS = { "CorruptingBloodDPS" }, DecayDPS = { "DecayDPS" }, MirageDPS = { "MirageDPS" }, TotalDotDPS = { "TotalDotDPS" },
	CullingDPS = { "CullingDPS" }, FullDPS = { "FullDPS" },
	CurseEffectMod = { "CurseEffectMod" }, EnemyCurseLimit = { "EnemyCurseLimit" }, CurseDelay = { "CurseDelay", menor = true },
	ShockChance = { "ShockChance" }, ShockEffectMod = { "ShockEffectMod" }, ChillEffectMod = { "ChillEffectMod" },
	FreezeBuildupAvg = { "FreezeBuildupAvg" }, ElectrocuteBuildupAvg = { "ElectrocuteBuildupAvg" }, HeavyStunBuildupAvg = { "HeavyStunBuildupAvg" },
	PinBuildupAvg = { "PinBuildupAvg" }, ArmourBreakPerHit = { "ArmourBreakPerHit" },
}
local foco = "CombinedDPS"
focoDe = function(out)
	for _, k in ipairs(FOCOS[foco]) do
		local v = finito(out[k])
		if v then return v end
	end
end
-- variação % do foco (com sinal trocado quando menor é melhor); base 0 ou sem dado = nil. b = o foco da base, como
-- número guardado antes dos cálculos dos candidatos (a tabela de saída da base não deve ser lida depois deles)
local function pctFoco(b, out)
	local a = focoDe(out)
	if type(b) ~= "number" or type(a) ~= "number" or b <= 0 then return nil end
	local p = (a - b) / b * 100
	return FOCOS[foco].menor and -p or p
end
-- 0.1.85: chave global "Dano no alvo" (padrão ligado). Desligada, o dano é o da primeira parte, como o PoB mostra.
function commands.set_dano_alvo(p)
	danoNoAlvo = p and p.on == true
	if buildLoaded then return { on = danoNoAlvo, summary = commands.summary() } end
	return { on = danoNoAlvo }
end

function commands.set_como_jogo(p)
	comoNoJogo = p and p.on == true
	if not comoNoJogo then
		-- volta ao que o PoB usa: tira os estágios que o app pôs
		for src in pairs(estagioAuto) do src.skillStageCount = nil; src.skillStageCountCalcs = nil end
		for k in pairs(estagioAuto) do estagioAuto[k] = nil end
	end
	if buildLoaded then return { on = comoNoJogo, summary = commands.summary() } end
	return { on = comoNoJogo }
end

function commands.set_focus(p)
	local k = p and p.key or "CombinedDPS"
	assert(FOCOS[k], "foco desconhecido: " .. tostring(k))
	foco = k
	return { key = foco }
end
-- E3: as regras do app e o estado de cada uma (ativa, ou aposentada e por quê)
function commands.regras()
	return { regras = regrasApp }
end
function commands.set_defense(p)
	local m = p and p.modo or "golpes"
	assert(m == "golpes" or m == "tempo" or m == "media", "modo de defesa desconhecido: " .. tostring(m))
	defesaModo = m
	return { modo = defesaModo }
end
function commands.golpes()
	requireBuild()
	local input = build.configTab.input
	local o = runCalc().player.output
	local res = { misto = { golpes = finito(o.TotalNumberOfHits), semEvitar = finito(o.NumberOfDamagingHits), tempo = finito(o.EHPSurvivalTime) }, tipos = {} }
	local saved = {}
	for _, u in ipairs(TIPOS_DANO) do saved[u] = input["enemy" .. u .. "Damage"] end
	local ok, err = pcall(function()
		for _, t in ipairs(TIPOS_DANO) do
			for _, u in ipairs(TIPOS_DANO) do
				if u == t then input["enemy" .. u .. "Damage"] = saved[u] else input["enemy" .. u .. "Damage"] = 0 end
			end
			build.configTab:BuildModList()
			local ot = runCalc().player.output
			res.tipos[#res.tipos + 1] = {
				tipo = t, golpes = finito(ot.TotalNumberOfHits), semEvitar = finito(ot.NumberOfDamagingHits),
				danoPorGolpe = finito(ot[t .. "EnemyDamage"]), tomadoPorGolpe = finito(ot[t .. "TakenHit"]),
			}
		end
	end)
	for _, u in ipairs(TIPOS_DANO) do input["enemy" .. u .. "Damage"] = saved[u] end
	build.configTab:BuildModList()
	build.buildFlag = true
	runCallback("OnFrame")
	if not ok then error(err) end
	return res
end

-- Opção de nó de atributo liberada? (PoB 0.25: opções com unlockedBy só valem com um desses nós pego)
local function attrOptionUnlocked(spec, opt)
	if not opt.unlockedBy then return true end
	for _, uid in ipairs(opt.unlockedBy) do
		if spec.allocNodes[uid] then return true end
	end
	return false
end

-- Ganho de cada nó da árvore ainda não pego, até maxDist pontos de distância (como o "mapa de calor" do PoB).
-- O ganho conta o caminho inteiro até o nó (node.path do PoB). Nomes e textos vêm em inglês (dados da árvore do PoB).
function commands.node_gains(p)
	requireBuild()
	local maxDist = math.min(tonumber(p.maxDist) or 1, 5)
	local spec = build.spec
	local baseEnv = runCalc()
	local base = pickStats(baseEnv.player.output)
	local granted = baseEnv.grantedPassives or {}
	local cache, out = {}, {}
	local function eligible(id, node)
		local dist = node.pathDist
		return not node.alloc and dist and dist >= 1 and dist <= maxDist and node.path and not node.ascendancyName
			and not granted[id] and node.type ~= "ClassStart"
			-- recompensa de missão (PoB 0.28) não se compra com ponto: não é sugestão de árvore
			and not (node.isQuestReward or node.isFreeAllocate)
	end
	-- ordem fixa: por número do nó, com as opções de atributo na ordem do jogo
	for id, node in C2.pares(spec.nodes) do
		if eligible(id, node) and node.isAttribute and node.options then
			-- Nó de atributo: o jogador escolhe Força, Destreza ou Inteligência. Uma linha por opção,
			-- com o nó trocado do mesmo jeito que o PoB faz (PassiveSpec:SwitchAttributeNode).
			for _, opt in ipairs(node.options) do
				-- Opção com "unlockedBy" (árvore 0.5/1.0 do PoB 0.25: Dano, Defesas, Eficiência de custo) só vale
				-- se um dos nós que a liberam estiver pego, como no jogo (PassiveSpec:SwitchAttributeNode).
				if attrOptionUnlocked(spec, opt) then
				local nn = copyTableSafe(spec.tree.nodes[id], true, true)
				spec:ReplaceNode(nn, opt)
				spec.tree:ProcessStats(nn)
				local pathNodes = {}
				for _, n in pairs(node.path) do pathNodes[n == node and nn or n] = true end
				local after = pickStats(runCalc({ addNodes = pathNodes }).player.output)
				out[#out + 1] = { id = id, name = opt.dn or opt.name, type = "Attribute", dist = node.pathDist, stats = opt.sd or opt.stats, after = after }
				end
			end
		elseif eligible(id, node) and node.modKey and node.modKey ~= "" then
			local pathNodes, key = {}, {}
			for _, n in pairs(node.path) do pathNodes[n] = true; key[#key + 1] = tostring(n.id) end
			table.sort(key)
			local k = table.concat(key, ",")
			if not cache[k] then cache[k] = pickStats(runCalc({ addNodes = pathNodes }).player.output) end
			out[#out + 1] = { id = id, name = node.dn, type = node.type, dist = node.pathDist, stats = node.sd, after = cache[k] }
		end
	end
	return { before = base, nodes = out }
end

-- número finito ou nil (para o JSON)
local function numOuNil(v) if type(v) == "number" and v == v and v ~= math.huge and v ~= -math.huge then return v end end

-- 0.1.79: número do painel de habilidade do jogo. O painel não olha o inimigo (armadura, resistência, maldição)
-- e não soma dano contínuo nem sangramento: golpe médio = dano de cada tipo antes do multiplicador do inimigo
-- (o PoB guarda <Tipo>EffMult), com o crítico na média; dano por segundo = o de golpe do PoB na mesma proporção.
local TIPOS_DANO = { "Physical", "Lightning", "Cold", "Fire", "Chaos" }
local function painelJogo(o)
	if type(o.AverageHit) ~= "number" then
		-- 0.1.101: em ataque o PoB guarda o golpe por mão (MainHand/OffHand) e só o dano por segundo no total; antes o
		-- app não achava golpe nenhum em ataque. Duas mãos: golpe médio das duas, dano por segundo na proporção do PoB.
		-- O crítico é o de antes da chance de acertar (o painel não conta o inimigo).
		local golpe, n, soma, somaPob = 0, 0, 0, 0
		for _, h in ipairs({ o.MainHand or {}, o.OffHand or {} }) do
			if type(h.AverageHit) == "number" and h.AverageHit > 0 then
				local ph = painelJogo(setmetatable({ CritChance = h.PreEffectiveCritChance }, { __index = h }))
				if ph then
					golpe, n = golpe + ph.golpe, n + 1
					if ph.dps then soma, somaPob = soma + ph.dps, somaPob + h.TotalDPS end
				end
			end
		end
		if n == 0 then return nil end
		local total = numOuNil(o.TotalDPS)
		return { golpe = golpe / n, dps = total and total > 0 and somaPob > 0 and total * soma / somaPob or nil, maos = n }
	end
	if o.AverageHit <= 0 then return nil end
	local hit = 0
	for _, t in ipairs(TIPOS_DANO) do
		local m = o[t .. "EffMult"]
		if type(m) ~= "number" or m <= 0 then m = 1 end
		-- média da faixa mínimo-máximo, como o painel ("Total damage 53 - 82" → 67,5)
		hit = hit + ((numOuNil(o[t .. "Min"]) or 0) + (numOuNil(o[t .. "Max"]) or 0)) / 2 / m
	end
	-- 0.1.88: o crítico sai do golpe sem o inimigo × multiplicador de crítico. Antes o app dividia o golpe crítico
	-- do PoB pelo mesmo EffMult do golpe normal, mas a armadura corta menos o golpe maior: o crítico ficava inflado
	-- (Entangle do Leandro 19/12: app 146/s, jogo 138; com a conta nova 138,4/s. Bonestorm sem crítico: 85,5 por
	-- golpe, jogo 85, faixa 68-103 x jogo 67-103).
	local cc = (numOuNil(o.CritChance) or 0) / 100
	local cm = numOuNil(o.CritMultiplier) or 1
	local media = hit * (1 + cc * (cm - 1))
	if media <= 0 then return nil end
	local dps = numOuNil(o.TotalDPS)
	return { golpe = media, dps = dps and dps > 0 and dps * media / o.AverageHit or nil }
end

-- Grupo de skill que vem de nó da árvore (ex.: Summon Infernal Hound do Loyal Hellhound): o PoB refaz esses grupos
-- quando a árvore muda e o número do grupo anda. O app guarda o número que leu; aqui o número lido vira o grupo
-- de hoje com a mesma origem (global: vale para toda faixa de skills e para a skill principal).
C2.grupos = { vistos = {}, vivos = setmetatable({}, { __mode = "k" }) }
-- No meio de um pedido, trocar item ou nó de verdade pode tirar ou pôr grupo (skill que o item ou o nó dá) e o número
-- dos seguintes anda: a skill X do pedido segue o grupo dela (o objeto), senão a conferência media outra skill.
-- Grupo que sumiu vira 0.
function C2.grupos.religar()
	local lista = build.skillsTab.socketGroupList
	for t, g in pairs(C2.grupos.vivos) do
		if lista[t.group] ~= g then
			t.group = 0
			for i, x in ipairs(lista) do if x == g then t.group = i; break end end
		end
	end
end
-- Quantas skills ativas o grupo tem nesta conta (a conta tem de ser a dele: mainSocketGroup = gi). A lista que o PoB
-- guarda no grupo (displaySkillList) só é refeita quando o conjunto de armas do grupo é o da skill principal: no outro
-- conjunto ela fica vazia ou velha, e as skills do grupo sumiam da lista e da build inteira conforme a ordem dos cliques.
function C2.grupos.ativas(env, gi)
	local g, n = build.skillsTab.socketGroupList[gi], 0
	for _, as in ipairs(env.player.activeSkillList or {}) do if as.socketGroup == g then n = n + 1 end end
	return n
end
-- A gema que já estava no grupo continua com o que a build trouxe dela (parte da skill, estágios, lacaio escolhido,
-- corrupção, conjunto de números, qualidade); a tela só muda o que manda. Antes tudo isso voltava ao padrão e o dano
-- mudava só de regravar o grupo. Devolve uma função: id da gema -> cópia da que estava no grupo (cada uma sai uma vez).
function C2.grupos.gemasDaBuild(g)
	local usadas = {}
	return function(id)
		for i, gem in ipairs(g.gemList or {}) do
			if gem.gemId == id and not usadas[i] then
				usadas[i] = true
				local c = {}
				for k, v in pairs(gem) do if k ~= "displayEffect" and k ~= "supportEffect" then c[k] = v end end
				return c
			end
		end
	end
end
function C2.grupos.anotar()
	local v = {}
	local mg = build.skillsTab.socketGroupList[build.mainSocketGroup or 0]
	if mg then C2.grupos.principal = mg.source and tostring(mg.source):match("^Tree:") and mg.source or nil end
	for gi, g in ipairs(build.skillsTab.socketGroupList) do v[gi] = g.source or false end
	C2.grupos.vistos = v
end
function C2.grupos.atual(n)
	n = tonumber(n)
	local list = build.skillsTab.socketGroupList
	local quer = n and C2.grupos.vistos[n]
	if not quer or (list[n] and list[n].source == quer) then return n end
	for gi, g in ipairs(list) do if g.source == quer then return gi end end
	return n
end
function commands.skills()
	requireBuild()
	C2.grupos.anotar()
	local groups = build.skillsTab.socketGroupList
	local res = { mainGroup = build.mainSocketGroup, groups = {} }
	for gi, g in ipairs(groups) do
		local entry = { index = gi, label = (g.label ~= "" and g.label) or groupLabel(g), enabled = g.enabled ~= false, slot = g.slot, mainActive = g.mainActiveSkill, actives = {} }
		if entry.enabled then
			local old = g.mainActiveSkill
			for k = 1, C2.grupos.ativas(runCalc({ mainSocketGroup = gi }), gi) do
				g.mainActiveSkill = k
				local env = runCalc({ mainSocketGroup = gi })
				local ms = mainSkillInfo(env) or {}
				local o = env.player.output
				-- 0.1.88: painel sem o elemento aleatório (só quando a skill tem esse ganho)
				local op = o
				local msk = env.player.mainSkill
				-- 0.1.101: e sem as caixas do Potencial (o painel do jogo não conta estado que não está ativo)
				local aleatorio = msk and msk.skillModList and msk.skillModList:Sum("BASE", msk.skillCfg, "DamageGainAsRandom", "PhysicalDamageGainAsRandom") > 0
				if msk and (aleatorio or Pot.on) then
					local potAntes = Pot.on
					painelModo, Pot.on = aleatorio, false
					local ok, envP = pcall(calcUmaVez, { mainSocketGroup = gi })
					painelModo, Pot.on = false, potAntes
					if ok and envP then op = envP.player.output end
				end
				entry.actives[#entry.actives + 1] = { index = k, name = ms.name, disableReason = ms.disableReason,
					-- o PoB mostra esta skill como golpe médio (ex.: Heart of Ice): o CombinedDPS dela é um golpe, não dano por segundo
					golpe = msk and msk.skillData and msk.skillData.showAverage and not o.Lacaio and true or nil,
					CombinedDPS = type(o.CombinedDPS) == "number" and o.CombinedDPS or nil,
					-- 0.1.79: o que o painel de habilidade do jogo mostra (dano de golpe por segundo e por golpe; o jogo
					-- não soma sangramento, vinhas nem dano contínuo no "Damage per second")
					TotalDPS = numOuNil(o.TotalDPS), AverageHit = numOuNil(o.AverageHit), TotalDotDPS = numOuNil(o.TotalDotDPS), Speed = numOuNil(o.Speed), painel = painelJogo(op) }
			end
			g.mainActiveSkill = old
		end
		res.groups[#res.groups + 1] = entry
	end
	return res
end

function commands.set_main_skill(p)
	requireBuild()
	local gi = C2.grupos.atual(p.group)
	local g = build.skillsTab.socketGroupList[gi]
	assert(g, "grupo de skill inexistente")
	build.mainSocketGroup = gi
	C2.grupos.principal = g.source and tostring(g.source):match("^Tree:") and g.source or nil
	if p.active then g.mainActiveSkill = p.active end
	build.buildFlag = true
	runCallback("OnFrame")
	return commands.summary()
end

-- p.troca: também o segundo conjunto de armas (equipmentSlots deixa de fora).
function commands.equipped(p)
	requireBuild()
	local list = {}
	for _, slot in ipairs(equipmentSlots()) do
		local item = build.itemsTab.items[slot.selItemId]
		list[#list + 1] = { slot = slot.slotName, item = item and itemInfo(item) or nil, raw = item and item:BuildRaw() or nil }
	end
	for _, nome in ipairs(p and p.troca and { "Weapon 1 Swap", "Weapon 2 Swap" } or {}) do
		local slot = build.itemsTab.slots[nome]
		local item = slot and build.itemsTab.items[slot.selItemId]
		if item then list[#list + 1] = { slot = nome, item = itemInfo(item) } end
	end
	return list
end

-- Fase 17: joias nos encaixes alocados da árvore (para medir mods de joia no lugar).
function commands.joias_na_arvore()
	requireBuild()
	local list = {}
	for _, slot in ipairs(build.itemsTab.orderedSlots) do
		local item = slot.nodeId and build.spec.allocNodes[slot.nodeId] and build.itemsTab.items[slot.selItemId]
		if item and item.base and item.type == "Jewel" then list[#list + 1] = { slot = slot.slotName, item = itemInfo(item) } end
	end
	return list
end

-- Valores de base (sem mods, sem qualidade) para reconhecer uma base pelas propriedades do Ctrl+C.
function commands.base_info(p)
	local out = {}
	for _, name in ipairs(p.names or {}) do
		-- PoB 0.25: data.itemBases é indexado pelo id de metadados; pelo nome, data.getItemBase (a base padrão do nome)
		local b = (data.getItemBase and data.getItemBase(name)) or data.itemBases[name]
		if b then
			local e = { name = name, type = b.type }
			if b.weapon then
				e.physMin, e.physMax = b.weapon.PhysicalMin, b.weapon.PhysicalMax
				e.attackRate, e.critChance, e.reloadTime = b.weapon.AttackRateBase, b.weapon.CritChanceBase, b.weapon.ReloadTimeBase
			end
			if b.armour then
				e.armour, e.evasion, e.energyShield = b.armour.Armour, b.armour.Evasion, b.armour.EnergyShield
			end
			e.spirit = b.spirit
			out[#out + 1] = e
		end
	end
	return out
end

local function dpsOf(env)
	local v = env.player.output.CombinedDPS
	if type(v) == "number" and v == v and v ~= math.huge then return v end
	return nil
end

-- Roda fn com a skill t (grupo, ativa) como a do cálculo; devolve a escolha da build como estava.
local function withSkill(t, fn)
	local g = build.skillsTab.socketGroupList[t.group]
	local old = g.mainActiveSkill
	if t.active then g.mainActiveSkill = t.active end
	local ok, r = pcall(fn)
	g.mainActiveSkill = old
	if not ok then error(r) end
	return r
end

-- a build como está (o "antes" da comparação), guardada enquanto só chegam pedidos de leitura
function C2.rap.antes()
	local b = C2.rap.base
	if not b then
		local env = runCalc()
		b = { env = env, before = pickStats(env.player.output), tracks = {}, estados = C2.rap.estados() }
		C2.rap.base = b
	end
	return b
end
local function itemDoTexto(raw)
	assert(type(raw) == "string" and #raw > 0, "texto do item vazio")
	local item = new("Item"):Item(raw)
	if not item.base then error("o PoB não reconheceu a base do item") end
	-- Sem NormaliseQuality: ela supõe qualidade 20 em item sem qualidade. Aqui vale só o que o texto diz.
	if not item.quality then item.quality = 0 end
	return item
end
-- Skills que a pessoa marcou para acompanhar (só as de grupo ligado).
local function acompanhadas(p)
	local tracks, ids = {}, {}
	for _, t in ipairs(p.track or {}) do
		local g = build.skillsTab.socketGroupList[t.group]
		if g and g.enabled ~= false then
			tracks[#tracks + 1] = { group = t.group, active = t.active }
			ids[#ids + 1] = t.group .. ":" .. tostring(t.active)
		end
	end
	return tracks, table.concat(ids, ",")
end

-- Compara um item (texto do Ctrl+C) com cada slot onde ele cabe.
function commands.compare(p)
	requireBuild()
	local item = itemDoTexto(p.raw)
	local base = C2.rap.antes()
	local res = { item = itemInfo(item), before = base.before, reqSourcesBefore = reqSources(base.env.player.output), mainSkillBefore = mainSkillInfo(base.env), level = build.characterLevel, slots = {} }
	-- DPS de cada skill acompanhada antes e depois da troca (cada uma calculada como principal).
	local tracks, idTracks = acompanhadas(p)
	res.tracked = {}
	for i, t in ipairs(tracks) do
		local id = t.group .. ":" .. tostring(t.active)
		base.tracks[id] = base.tracks[id] or withSkill(t, function()
			local env = runCalc({ mainSocketGroup = t.group })
			local ms = mainSkillInfo(env) or {}
			return { group = t.group, active = t.active, name = ms.name, before = dpsOf(env) }
		end)
		res.tracked[i] = base.tracks[id]
	end
	for _, slot in ipairs(equipmentSlots()) do
		local name = slot.slotName
		if (not p.slots or p.slots[name]) and build.itemsTab:IsItemValidForSlot(item, name) then
			local cur = build.itemsTab.items[slot.selItemId]
			local env = runCalc({ repSlotName = name, repItem = item })
			local trackedAfter = {}
			for i, t in ipairs(tracks) do
				trackedAfter[i] = { dps = withSkill(t, function() return dpsOf(runCalc({ mainSocketGroup = t.group, repSlotName = name, repItem = item })) end) }
			end
			res.slots[#res.slots + 1] = {
				trackedAfter = trackedAfter,
				slot = name,
				current = cur and itemInfo(cur) or nil,
				after = pickStats(env.player.output),
				reqSourcesAfter = reqSources(env.player.output),
				mainSkillAfter = mainSkillInfo(env),
			}
		end
	end
	base.ultima = { raw = p.raw, tracks = idTracks, todos = p.slots == nil, slots = res.slots }
	return res
end

-- Quais linhas do item não mexem em nenhum número mostrado: p.sem[i] = o item sem a linha i; p.mostrados = os números
-- que a tela mostra. Devolve os pares linha/slot em que tudo fica igual ao item completo (e o DPS das acompanhadas).
-- Só o CombinedDPS muda depois da conta principal (partes, empalamento, build inteira): se outro número mostrado já
-- mudou, a resposta está dada e as contas das outras skills não são feitas.
function commands.compare_linhas(p)
	requireBuild()
	local EPS = 1e-6
	local base = C2.rap.antes()
	local tracks, idTracks = acompanhadas(p)
	local u = base.ultima
	if not (u and u.todos and u.raw == p.raw and u.tracks == idTracks) then
		commands.compare({ raw = p.raw, track = p.track })
		u = base.ultima
	end
	local function igual(a, b)
		if type(a) == "number" and type(b) == "number" then return math.abs(a - b) <= EPS end
		return a == nil and b == nil
	end
	local function iguais(a, b, menosDps)
		for _, k in ipairs(p.mostrados) do
			if not (menosDps and k == "CombinedDPS") and not igual(a[k], b[k]) then return false end
		end
		return true
	end
	local out = {}
	for i, raw in ipairs(p.sem or {}) do
		local item = itemDoTexto(raw)
		for _, s in ipairs(u.slots) do
			if build.itemsTab:IsItemValidForSlot(item, s.slot) then
				local ov = { repSlotName = s.slot, repItem = item }
				local env = calcUmaVez(ov)
				local ok = iguais(s.after, pickStats(env.player.output), true)
				if ok then ok = iguais(s.after, pickStats(runCalc(ov, env).player.output)) end
				for j, t in ipairs(tracks) do
					if not ok then break end
					ok = igual(s.trackedAfter[j].dps, withSkill(t, function() return dpsOf(runCalc({ mainSocketGroup = t.group, repSlotName = s.slot, repItem = item })) end))
				end
				if ok then out[#out + 1] = { linha = i, slot = s.slot } end
			end
		end
	end
	return { iguais = out }
end

-- Fase 4a, "Acabei de equipar": põe o item (texto do Ctrl+C já no formato do PoB) no slot, como o botão de equipar
-- do PoB. Vale até a próxima importação do personagem, que confirma ou desfaz.
function commands.equip(p)
	requireBuild()
	assert(type(p.raw) == "string" and #p.raw > 0, "texto do item vazio")
	local slot = build.itemsTab.slots[p.slot]
	assert(slot, "slot desconhecido: " .. tostring(p.slot))
	local item = new("Item"):Item(p.raw)
	if not item.base then error("o PoB não reconheceu a base do item") end
	if not item.quality then item.quality = 0 end
	assert(build.itemsTab:IsItemValidForSlot(item, p.slot), "o item não cabe nesse slot")
	build.itemsTab:AddItem(item, true)
	slot:SetSelItemId(item.id)
	build.itemsTab:PopulateSlots()
	build.itemsTab:AddUndoState()
	build.buildFlag = true
	runCallback("OnFrame")
	return commands.summary()
end

-- Ranking de skills e suportes: só com as gemas que JÁ estão na build (o PoB não sabe quais outras a pessoa tem).
-- Para cada skill com dano: (1) quanto cada suporte dela vale (DPS sem ele); (2) trocar um suporte dela por um
-- suporte de outra skill da build (as duas gemas trocam de lugar): DPS das duas skills e os números de requisito.
-- Tudo calculado pelo PoB; nada é suposto. Limite de tempo para não travar o motor (resultado marcado "parcial").
local function isSupport(gem)
	return gem.gemData and gem.gemData.grantedEffect and gem.gemData.grantedEffect.support and true or false
end
local function gemName(gem)
	return (gem.gemData and gem.gemData.name) or gem.nameSpec or "?"
end
local function reqStats(env)
	local o = env.player.output
	local t = {}
	for _, k in ipairs({ "Str", "Dex", "Int", "ReqStr", "ReqDex", "ReqInt", "SpiritUnreserved", "ManaUnreserved", "ManaCost", "LifeUnreserved", "LifeCost" }) do
		if type(o[k]) == "number" and o[k] == o[k] then t[k] = o[k] end
	end
	return t
end

function commands.support_ranking(p)
	requireBuild()
	local groups = build.skillsTab.socketGroupList
	local t0 = os.clock()
	local budget = (p and p.seconds) or 20
	local partial = false
	local function overBudget()
		if os.clock() - t0 > budget then partial = true end
		return partial
	end
	-- DPS da skill principal do grupo gi (com a escolha de skill ativa que o grupo tem)
	local function groupCalc(gi)
		local env = runCalc({ mainSocketGroup = gi })
		return dpsOf(env), env
	end
	local base = runCalc()
	local res = { skills = {}, partial = false, before = reqStats(base) }
	-- quais grupos têm skill com dano
	local damaging = {}
	for gi, g in ipairs(groups) do
		if g.enabled ~= false then
			local dps, env = groupCalc(gi)
			local ms = mainSkillInfo(env) or {}
			local entry = { group = gi, name = ms.name, dps = dps, disableReason = ms.disableReason, supports = {}, swaps = {} }
			for k, gem in ipairs(g.gemList or {}) do
				if isSupport(gem) and gem.enabled ~= false then entry.supports[#entry.supports + 1] = { index = k, name = gemName(gem) } end
			end
			res.skills[#res.skills + 1] = entry
			if dps and dps > 0 then damaging[#damaging + 1] = entry end
		end
	end
	-- todos os suportes ativos da build, com o grupo onde estão
	local pool = {}
	for _, e in ipairs(res.skills) do
		for _, s in ipairs(e.supports) do pool[#pool + 1] = { group = e.group, index = s.index, name = s.name } end
	end
	local byGroup = {}
	for _, e in ipairs(res.skills) do byGroup[e.group] = e end
	for _, e in ipairs(damaging) do
		local g = groups[e.group]
		-- (1) valor de cada suporte: DPS sem ele
		for _, s in ipairs(e.supports) do
			if overBudget() then break end
			local gem = g.gemList[s.index]
			gem.enabled = false
			local ok, dps = pcall(groupCalc, e.group)
			gem.enabled = true
			s.dpsWithout = ok and dps or nil
		end
		-- (2) trocas com suportes de outras skills
		local names = {}
		for _, s in ipairs(e.supports) do names[s.name] = true end
		for _, s in ipairs(e.supports) do
			for _, c in ipairs(pool) do
				if overBudget() then break end
				if c.group ~= e.group and not names[c.name] then
					local h = groups[c.group]
					local a, b = g.gemList[s.index], h.gemList[c.index]
					g.gemList[s.index], h.gemList[c.index] = b, a
					local ok, err = pcall(function()
						local dps, env = groupCalc(e.group)
						local ms = mainSkillInfo(env) or {}
						local other = byGroup[c.group]
						local otherDps
						if other and other.dps and other.dps > 0 then otherDps = groupCalc(c.group) end
						e.swaps[#e.swaps + 1] = {
							out = s.name, ["in"] = c.name, fromGroup = c.group, fromSkill = other and other.name or nil,
							dps = dps, otherBefore = other and other.dps or nil, otherDps = otherDps,
							disableReason = ms.disableReason, after = reqStats(env),
						}
					end)
					g.gemList[s.index], h.gemList[c.index] = a, b
					if not ok then error(err) end
				end
			end
		end
	end
	res.partial = partial
	res.seconds = os.clock() - t0
	return res
end

-- ===== Ranking de gemas pelo nível do personagem (fase 10 adiantada) =====
-- Cenário declarado: cada gema no maior nível que o personagem pode usar (levelRequirement do PoB <= nível dele),
-- qualidade 0. O app não sabe quais gemas a pessoa tem: mostra o possível, não o inventário.
-- Nível da gema que o personagem pode usar. No jogo, a gema de tier T é lapidada de uma gema bruta de nível >= T
-- (a tela de lapidação mostra os tiers I, III, V...), então o menor nível possível é o tier. Devolve o maior nível
-- entre o tier e o máximo cujo requisito de nível de personagem cabe; senão nil e o nível de personagem que libera.
local function gemMinLevel(gd)
	if gd.grantedEffect and gd.grantedEffect.support then return 1 end
	return math.max(1, gd.Tier or 1)
end
local function gemUseLevel(gd, charLevel)
	local ge = gd.grantedEffect
	if not ge or not ge.levels then return nil end
	local minL = gemMinLevel(gd)
	local maxL = gd.naturalMaxLevel or #ge.levels
	if not ge.levels[maxL] then maxL = #ge.levels end
	for l = maxL, minL, -1 do
		local lv = ge.levels[l]
		if lv and (lv.levelRequirement or 0) <= charLevel then return l, lv.levelRequirement or 0 end
	end
	return nil, ge.levels[minL] and ge.levels[minL].levelRequirement or nil
end

-- Maior nível de gema de skill que o personagem usa (tabela de requisito de uma gema comum de 20 níveis).
local function maxSkillGemLevel(charLevel)
	local best = 1
	for _, gd in pairs(data.gems) do
		local ge = gd.grantedEffect
		if gd.Tier == 1 and ge and not ge.support and ge.levels and #ge.levels >= 20 then
			for l = 1, #ge.levels do
				if (ge.levels[l].levelRequirement or 0) <= charLevel and l > best then best = l end
			end
			return best
		end
	end
	return best
end

-- correção 11: tipos de arma que a skill aceita (dado do PoB, weaponTypes da skill), em ordem fixa
local function armasDe(gd)
	local ge = gd.grantedEffect
	if not ge or not ge.weaponTypes then return nil end
	local l = {}
	for t in pairs(ge.weaponTypes) do l[#l + 1] = t end
	table.sort(l)
	return l
end

-- correção 11: a base comum mais forte de um tipo de arma que o nível libera (para a build nova não ficar sem arma)
function commands.base_arma(p)
	local melhor, nivelMelhor
	for chave, b in pairs(data.itemBases) do
		local nome = b.name or chave
		local rl = b.req and b.req.level or 0
		if b.type == p.type and b.weapon and not b.hidden and rl <= (p.level or 1) and (not nivelMelhor or rl > nivelMelhor or (rl == nivelMelhor and nome < melhor)) then
			melhor, nivelMelhor = nome, rl
		end
	end
	return { name = melhor }
end

local function gemInfo(id, gd, charLevel, attrs, supportLevel)
	local isSup = gd.grantedEffect and gd.grantedEffect.support and true or false
	local lvl, reqLevel = gemUseLevel(gd, charLevel)
	local useLvl = lvl or gemMinLevel(gd)
	local needSupport = nil
	if isSup and (gd.Tier or 0) > supportLevel then lvl = nil; reqLevel = nil; needSupport = gd.Tier end
	local function reqDe(l)
		local rl = gd.grantedEffect.levels[l] and gd.grantedEffect.levels[l].levelRequirement or 0
		return {
			str = calcLib.getGemStatRequirement(rl, gd.reqStr or 0, isSup),
			dex = calcLib.getGemStatRequirement(rl, gd.reqDex or 0, isSup),
			int = calcLib.getGemStatRequirement(rl, gd.reqInt or 0, isSup),
		}
	end
	local function cabe(r) return r.str <= (attrs.Str or 0) and r.dex <= (attrs.Dex or 0) and r.int <= (attrs.Int or 0) end
	local req = reqDe(useLvl)
	-- correção 9: se os atributos não aguentam o nível mais alto, a gema serve num nível menor (o requisito cai com o
	-- nível); só fica travada se nem o nível mínimo cabe
	if lvl and not cabe(req) then
		for l = lvl - 1, gemMinLevel(gd), -1 do
			local r = reqDe(l)
			if cabe(r) then lvl = l; useLvl = l; req = r; break end
		end
	end
	local missing = {}
	if req.str > (attrs.Str or 0) then missing.str = req.str - (attrs.Str or 0) end
	if req.dex > (attrs.Dex or 0) then missing.dex = req.dex - (attrs.Dex or 0) end
	if req.int > (attrs.Int or 0) then missing.int = req.int - (attrs.Int or 0) end
	return {
		id = id, name = gd.name, support = isSup, level = lvl, needLevel = (not lvl) and reqLevel or nil, needSupportGem = needSupport,
		req = req, missing = next(missing) and missing or nil, usable = lvl ~= nil and next(missing) == nil,
		tags = gd.tagString, tier = gd.Tier, weaponTypes = armasDe(gd),
	}
end

function commands.gem_catalog(p)
	requireBuild()
	local charLevel = build.characterLevel or 1
	local autoSup = math.min(5, maxSkillGemLevel(charLevel))
	local supportLevel = (p and tonumber(p.supportLevel)) or autoSup
	local env = runCalc()
	local o = env.player.output
	local attrs = { Str = o.Str, Dex = o.Dex, Int = o.Int }
	local res = { level = build.characterLevel, skillGemLevel = maxSkillGemLevel(charLevel), supportLevel = supportLevel, autoSupportLevel = autoSup, attrs = attrs, actives = {}, supports = {}, maxSupports = 0, spiritFree = o.SpiritUnreserved, manaFree = o.ManaUnreserved }
	for id, gd in pairs(data.gems) do
		local ge = gd.grantedEffect
		if ge and not ge.hidden and gd.name and gd.tags and (gd.tags.support or gd.tags.grants_active_skill) then
			local info = gemInfo(id, gd, charLevel, attrs, supportLevel)
			if info.support then res.supports[#res.supports + 1] = info else res.actives[#res.actives + 1] = info end
		end
	end
	-- ordem fixa (nome, depois id): o pairs do Lua não garante ordem, e a lista mudava de uma abertura para outra
	local byName = function(a, b) if a.name ~= b.name then return a.name < b.name end return a.id < b.id end
	table.sort(res.actives, byName)
	table.sort(res.supports, byName)
	for _, g in ipairs(build.skillsTab.socketGroupList) do
		local n = 0
		for _, gem in ipairs(g.gemList or {}) do
			if gem.gemData and gem.gemData.grantedEffect and gem.gemData.grantedEffect.support then n = n + 1 end
		end
		if n > res.maxSupports then res.maxSupports = n end
	end
	return res
end

-- Grupo temporário com a skill e os suportes; mede o DPS dela como skill principal e tira o grupo.
local function evalGems(activeId, supportIds, partnerIds)
	local charLevel = build.characterLevel or 1
	local groups = build.skillsTab.socketGroupList
	local function gem(id)
		local gd = data.gems[id]
		assert(gd, "gema desconhecida: " .. tostring(id))
		local lvl = gemUseLevel(gd, charLevel) or gemMinLevel(gd)
		return { nameSpec = gd.name, gemId = id, skillId = gd.grantedEffectId, level = lvl, quality = 0, enabled = true, enableGlobal1 = true, enableGlobal2 = true, count = 1 }
	end
	local g = { enabled = true, label = "", gemList = { gem(activeId) }, mainActiveSkill = 1, mainActiveSkillCalcs = 1 }
	for _, id in ipairs(supportIds or {}) do g.gemList[#g.gemList + 1] = gem(id) end
	local n0 = #groups
	groups[#groups + 1] = g
	local idx = #groups
	-- skills parceiras (ex.: Parede de Fogo para a Centelha): cada uma no seu grupo, ligada, sem ser a principal
	local extra = {}
	for _, id in ipairs(partnerIds or {}) do
		local pg = { enabled = true, label = "", gemList = { gem(id) }, mainActiveSkill = 1, mainActiveSkillCalcs = 1 }
		groups[#groups + 1] = pg
		extra[#extra + 1] = pg
	end
	local ok, a = pcall(function()
		build.skillsTab:ProcessSocketGroup(g)
		for _, pg in ipairs(extra) do build.skillsTab:ProcessSocketGroup(pg) end
		local env = runCalc({ mainSocketGroup = idx })
		if not env.player.mainSkill then env = runCalc({ mainSocketGroup = idx }) end
		return env
	end)
	for i = #groups, n0 + 1, -1 do table.remove(groups, i) end
	if not ok then error(a) end
	return a
end

-- Caixas da aba Configuration do PoB ligadas a uma skill (ifSkill), só as de marcar (sim/não).
local varList
local function skillChecks(gd)
	varList = varList or LoadModule("Modules/ConfigOptions")
	local names = { [gd.name] = true }
	if gd.grantedEffect and gd.grantedEffect.name then names[gd.grantedEffect.name] = true end
	local out = {}
	for _, v in ipairs(varList) do
		if v.var and v.type == "check" and v.ifSkill then
			local list = type(v.ifSkill) == "table" and v.ifSkill or { v.ifSkill }
			for _, sname in ipairs(list) do
				if names[sname] then out[#out + 1] = v; break end
			end
		end
	end
	return out
end

local function comboResult(env)
	local ms = mainSkillInfo(env) or {}
	local o = env.player.output
	return { dps = dpsOf(env), disableReason = ms.disableReason, manaCost = o.ManaCost, manaFree = o.ManaUnreserved, spiritFree = o.SpiritUnreserved,
		speed = o.Speed, manaRegen = o.ManaRegenRecovery }
end

-- DPS de cada skill sozinha (sem suporte)
function commands.gem_actives(p)
	requireBuild()
	local out = {}
	for i, id in ipairs(p.ids or {}) do
		local ok, env = pcall(evalGems, id, {})
		local r = ok and comboResult(env) or { error = tostring(env) }
		r.id = id
		out[i] = r
	end
	return out
end

-- Suportes que servem para a skill (pelas regras do PoB: tipos exigidos/excluídos) e o DPS com cada um sozinho
function commands.gem_singles(p)
	requireBuild()
	local env = evalGems(p.active, {})
	local ms = env.player.mainSkill
	local out = { base = comboResult(env), singles = {} }
	for _, id in ipairs(p.candidates or {}) do
		local gd = data.gems[id]
		if gd and ms and calcLib.canGrantedEffectSupportActiveSkill(gd.grantedEffect, ms) then
			local ok, e2 = pcall(evalGems, p.active, { id })
			local r = ok and comboResult(e2) or { error = tostring(e2) }
			r.id = id
			out.singles[#out.singles + 1] = r
		end
	end
	return out
end

-- Várias combinações de suportes para uma skill (o app manda em lotes: progresso e cancelar)
-- Pares de skills: a skill (com os suportes dados) e cada parceira na build ao mesmo tempo, com as caixas da
-- Configuração do PoB que pertencem à parceira ligadas (ex.: Parede de Fogo: "Projectile Travelled through?").
-- Devolve o DPS da skill principal em cada caso; quem decide se a parceira ajuda é a conta do PoB.
function commands.gem_pairs(p)
	requireBuild()
	local input = build.configTab.input
	local base = comboResult(evalGems(p.active, p.supports or {}))
	local out = { base = base, pairs = {} }
	for _, pid in ipairs(p.partners or {}) do
		local gd = data.gems[pid]
		if gd and pid ~= p.active then
			local checks = skillChecks(gd)
			local saved, labels = {}, {}
			for _, v in ipairs(checks) do
				saved[v.var] = { value = input[v.var] }; input[v.var] = true
				-- rótulo sem os códigos de cor do PoB (^xRRGGBB, ^7)
				labels[#labels + 1] = (v.label or v.var):gsub("%^x%x%x%x%x%x%x", ""):gsub("%^%d", "")
			end
			if #checks > 0 then build.configTab:BuildModList() end
			local ok, env = pcall(evalGems, p.active, p.supports or {}, { pid })
			for var, sv in pairs(saved) do input[var] = sv.value end
			if #checks > 0 then build.configTab:BuildModList() end
			local r = ok and comboResult(env) or { error = tostring(env) }
			r.id = pid
			r.checks = #labels > 0 and labels or nil
			out.pairs[#out.pairs + 1] = r
		end
	end
	return out
end

function commands.gem_combos(p)
	requireBuild()
	local out = {}
	for i, combo in ipairs(p.combos or {}) do
		local ok, env = pcall(evalGems, p.active, combo)
		out[i] = ok and comboResult(env) or { error = tostring(env) }
	end
	return out
end

-- =============================================================================================
-- Grafo de condições (src/shared/data/condicoes.json, gerado por scripts/condicoes-app.py).
-- Para cada linha da build que depende de um estado (ex.: "mais dano contra inimigos congelados"):
--   ativo       o PoB já conta a condição (sozinho ou por caixa da Configuração);
--   pode-ligar  a build tem quem aplica o estado e o PoB tem caixa liga/desliga para isso;
--   fonte-sem-caixa  a build aplica o estado, mas o PoB não tem caixa simples (fica como está);
--   inativo     nada na build aplica o estado (a linha não rende nada);
--   sem-dado    o PoB não calcula a linha (stat não suportado), lida à mão.
-- Só entram linhas confirmadas: "pob" (ligar a condição mudou o número no teste) ou lidas à mão (sem-dado).
-- (condData é declarado no começo, junto da chave Potencial, que também usa o grafo)

local function normText(t)
	t = t:gsub("%(%-?[%d%.]+%-%-?[%d%.]+%)", "#")
	t = t:gsub("%d+%.%d+", "#"):gsub("%d+", "#")
	return (t:gsub("%s+", " "):gsub("^ ", ""):gsub(" $", ""):lower())
end

-- Estados que o PoB calcula sozinho a partir da habilidade (chance ou acúmulo por golpe > 0 = a build aplica).
local SAIDAS_APLICA = {
	ignite = { "IgniteChanceOnHit" }, shock = { "ShockChanceOnHit" }, chill = { "ChillChanceOnHit" },
	freeze = { "FreezeChanceOnHit", "FreezeBuildupAvg" }, bleed = { "BleedChanceOnHit" }, poison = { "PoisonChanceOnHit" },
	electrocute = { "ElectrocuteBuildupAvg" }, heavy_stun = { "HeavyStunBuildupAvg" }, pin = { "PinBuildupAvg" },
	immobilise = { "FreezeBuildupAvg", "ElectrocuteBuildupAvg", "PinBuildupAvg" },
}
-- Estados que existem sem fonte da build (todo inimigo morto deixa cadáver): nunca viram "inativo".
local SEMPRE_TEM_FONTE = { corpse = true }
-- Duração do estado que o PoB calcula para a habilidade (segundos), quando existe.
-- Congelar/eletrocutar no PoE2 vêm de acúmulo, sem duração por acerto no PoB: ficam sem tempo ativo (sem dado).
local DURACAO_SAIDA = { ignite = "IgniteDuration", shock = "ShockDuration", chill = "ChillDuration", bleed = "BleedDuration", poison = "PoisonDuration" }

-- dataPath = caminho do condicoes.json; ou data = o conteúdo (texto JSON), para o app empacotado.
-- Fica em memória: as chamadas seguintes podem mandar só o mesmo dataPath (ou nada, depois de carregado).
local function loadCondData(p)
	local key = p.dataPath or (p.data and ("data:" .. #p.data))
	if condData and (key == nil or condData.key == key) then return condData end
	local text = p.data
	if not text then
		assert(type(p.dataPath) == "string" and #p.dataPath > 0, "falta dataPath ou data (condicoes.json)")
		local f = assert(io.open(p.dataPath, "rb"))
		text = f:read("*a")
		f:close()
	end
	local raw = json.decode(text)
	assert(type(raw) == "table" and raw.consome and raw.aplica, "condicoes.json inválido")
	local d = { key = key, estados = raw.estados, consPorChave = {}, aplPorChave = {}, caixas = {} }
	for _, c in ipairs(raw.consome) do
		d.consPorChave[c.chave] = d.consPorChave[c.chave] or {}
		table.insert(d.consPorChave[c.chave], c)
		for _, cx in ipairs(c.caixas or {}) do
			d.caixas[cx.var] = d.caixas[cx.var] or { rotulo = cx.rotulo, seHabilidade = cx.seHabilidade, lado = cx.lado, estados = {} }
			d.caixas[cx.var].estados[c.estado] = true
			-- caixas liga/desliga dos casos confirmados podem ser mudadas pelo set_config
			CONFIG_ALLOWED[cx.var] = CONFIG_ALLOWED[cx.var] or { [true] = true, [false] = true }
		end
	end
	for _, a in ipairs(raw.aplica) do
		d.aplPorChave[a.chave] = d.aplPorChave[a.chave] or {}
		table.insert(d.aplPorChave[a.chave], a)
	end
	condData = d
	C2.rap.base = nil -- as caixas do Potencial vêm daqui: a conta da build muda
	return d
end

commands.grafo_condicoes = function(p) loadCondData(p); return { ok = true } end

-- O que está na build: nós pegos, linhas dos itens equipados (e joias da árvore), habilidades e suportes ativos.
local function buildSources(env)
	local src = {}
	local function add(key, origem)
		if not src[key] then src[key] = origem end
	end
	for id, node in pairs(build.spec.allocNodes) do
		add("no:" .. tostring(id), { tipo = "arvore", nome = node.dn or node.name, id = id })
	end
	local function addItem(item, slotName)
		for _, group in ipairs({ item.enchantModLines, item.runeModLines, item.implicitModLines, item.explicitModLines }) do
			for _, ml in ipairs(group or {}) do
				for line in (ml.line .. "\n"):gmatch("([^\n]*)\n") do
					if line ~= "" then add("item:" .. normText(line), { tipo = "item", nome = item.name, slot = slotName, linha = line }) end
				end
			end
		end
	end
	for _, slot in ipairs(equipmentSlots()) do
		local item = build.itemsTab.items[slot.selItemId]
		if item then addItem(item, slot.slotName) end
	end
	for nodeId, itemId in C2.pares(build.spec.jewels or {}) do
		local item = build.itemsTab.items[itemId]
		if item and build.spec.allocNodes[nodeId] then addItem(item, "Jewel") end
	end
	local skillNames = {}
	for _, as in ipairs(env.player.activeSkillList or {}) do
		for _, eff in ipairs(as.effectList or {}) do
			local ge = eff.grantedEffect
			if ge and ge.id then
				add("skill:" .. ge.id, { tipo = ge.support and "suporte" or "habilidade", nome = ge.name })
				if not ge.support and ge.name then skillNames[ge.name] = true end
			end
		end
	end
	return src, skillNames
end

local function condAtiva(env, c)
	local db = c.lado == "enemy" and env.enemyDB or env.modDB
	local kind, name = c.nome:match("^(%a+):(.+)$")
	if kind == "Condition" then
		return (db.conditions[name] and true) or db:Flag(nil, c.nome) or false
	end
	return (db.multipliers[name] or 0) > 0 or db:Sum("BASE", nil, c.nome) > 0
end

local function caixaVisivel(cx, skillNames)
	if not cx.seHabilidade then return true end
	for _, n in ipairs(cx.seHabilidade) do
		if skillNames[n] then return true end
	end
	return false
end

-- Quem aplica cada estado: linhas do catálogo nas fontes da build + o que o PoB calcula para cada grupo de habilidade.
-- Também guarda, por estado, a duração e a velocidade que o PoB calcula (para o tempo ativo).
local function aplicadoresDe(d, src)
	local aplicadores = {}
	local function addApl(estado, entry)
		aplicadores[estado] = aplicadores[estado] or {}
		table.insert(aplicadores[estado], entry)
	end
	for key, origem in C2.pares(src) do
		for _, a in ipairs(d.aplPorChave[key] or {}) do addApl(a.estado, { texto = a.texto, origem = origem }) end
	end
	-- a parte que o PoB calcula por grupo só depende da build: fica guardada junto com o "antes" da comparação
	local base = C2.rap.base
	if base and base.aplPob then
		for _, x in ipairs(base.aplPob) do addApl(x[1], x[2]) end
		return aplicadores
	end
	local doPob = {}
	for gi, g in ipairs(build.skillsTab.socketGroupList) do
		if g.enabled ~= false and #(g.gemList or {}) > 0 then
			local ok, genv = pcall(C2.rap.grupo, nil, gi)
			if ok and genv.player.mainSkill and not genv.player.mainSkill.disableReason then
				local o = genv.player.output
				local nome = mainSkillInfo(genv).name
				-- ataques com arma guardam a chance por mão (output.MainHand / OffHand)
				for estado, keys in C2.pares(SAIDAS_APLICA) do
					local achou = false
					for _, out in ipairs({ o, o.MainHand or {}, o.OffHand or {} }) do
						for _, k in ipairs(keys) do
							if not achou and type(out[k]) == "number" and out[k] > 0 then
								local dk = DURACAO_SAIDA[estado]
								local dur = dk and type(out[dk]) == "number" and out[dk] > 0 and out[dk] or nil
								local hs = (type(o.HitSpeed) == "number" and o.HitSpeed > 0) and o.HitSpeed or o.Speed
								local speed = type(hs) == "number" and hs > 0 and hs or nil
								doPob[#doPob + 1] = { estado, { pob = k, valor = out[k], duracao = dur, duracaoPob = dur and dk or nil, usosPorSeg = speed,
									origem = { tipo = "habilidade", nome = nome } } }
								addApl(estado, doPob[#doPob][2])
								achou = true
							end
						end
					end
				end
			end
		end
	end
	if base then base.aplPob = doPob end
	return aplicadores
end

local function classificar(d, env, c, origem, aplicadores, skillNames, input)
	local temFonte = aplicadores[c.estado] ~= nil or SEMPRE_TEM_FONTE[c.estado] or false
	local l = { estado = c.estado, estadoPt = d.estados[c.estado] and d.estados[c.estado].pt, texto = c.texto, origem = origem,
		aplicadores = aplicadores[c.estado] }
	if c.status == "sem-dado" then
		l.status = "sem-dado"
		return l
	end
	local ativa = true
	for _, cond in ipairs(c.conds) do
		if not condAtiva(env, cond) then ativa = false end
	end
	local caixas = {}
	for _, cx in ipairs(c.caixas or {}) do
		if caixaVisivel(cx, skillNames) then caixas[#caixas + 1] = { var = cx.var, rotulo = cx.rotulo, ligada = input[cx.var] == true } end
	end
	l.caixas = caixas
	if ativa then l.status = "ativo"
	elseif not temFonte then l.status = "inativo"
	elseif #caixas > 0 then l.status = "pode-ligar"
	else l.status = "fonte-sem-caixa" end
	return l
end

-- 0.1.85: dano no alvo (ver calcUmaVez). Partes da skill principal pela tabela revisada.
local PARTES = {}
do
	local dir = (debug.getinfo(1, "S").source or ""):match("^@(.*[/\\])") or "./"
	local f = io.open(dir .. "partes-skills.json", "rb")
	if f then
		local raw = json.decode(f:read("*a"))
		f:close()
		if type(raw) == "table" and type(raw.skills) == "table" then PARTES = raw.skills end
	end
end
local function numOk(v) return type(v) == "number" and v == v and v ~= math.huge and v ~= -math.huge end
local function statConst(ge, idx, nome)
	local ss = ge.statSets and ge.statSets[idx]
	for _, cs in ipairs(ss and ss.constantStats or {}) do if cs[1] == nome then return cs[2] end end
	for _, ss2 in ipairs(ge.statSets or {}) do
		for _, cs in ipairs(ss2.constantStats or {}) do if cs[1] == nome then return cs[2] end end
	end
end
-- 0.1.91 (P4, regra 2: limite de instâncias, global): parte que só nasce de uma instância limitada (ex.: Aftershock
-- do Earthquake: "Cannot create Jagged Ground if you already have the maximum number of active patches") não repete
-- mais que máximo / tempo de vida. Máximo = stat "base_number_of_*_allowed" da própria gema no nível dela (dados do
-- jogo); tempo = "base_skill_detonation_time" da parte (o golpe vem no fim) ou a duração que o PoB calcula para a parte.
-- Totens, armadilhas, minas e maldições ficam fora: o PoB já tem a conta deles.
local LIMITE_FORA = { totems = true, traps = true, remote_mines = true, curses = true }
local function limiteDaParte(ge, idx, lv)
	local function procura(ss)
		for i, st in ipairs(ss and ss.stats or {}) do
			local nome = st:match("^base_number_of_(.+)_allowed$")
			if nome and not LIMITE_FORA[nome] and ss.levels and ss.levels[lv] and tonumber(ss.levels[lv][i]) then return tonumber(ss.levels[lv][i]), st end
		end
		for _, cs in ipairs(ss and ss.constantStats or {}) do
			local nome = cs[1]:match("^base_number_of_(.+)_allowed$")
			if nome and not LIMITE_FORA[nome] then return tonumber(cs[2]), cs[1] end
		end
	end
	local ss = ge.statSets and ge.statSets[idx]
	local m, st = procura(ss)
	if not m then for _, s2 in ipairs(ge.statSets or {}) do m, st = procura(s2); if m then break end end end
	return m, st
end
local ACUMULO_ESTADO = { heavy_stun = "HeavyStunBuildupAvg", freeze = "FreezeBuildupAvg", electrocute = "ElectrocuteBuildupAvg", pin = "PinBuildupAvg" }
local estadosCache -- estados que a build aplica (grafo de condições), por pedido
function C2.rap.estados() return estadosCache end
partesNoEnv = function(env, override)
	local ms = env.player.mainSkill
	local ae = ms and ms.activeEffect
	local ge = ae and ae.grantedEffect
	local tab = ge and PARTES[ge.id]
	local inst = ae and ae.srcInstance
	if not (tab and inst) then return end
	local o = env.player.output
	local base = o.CombinedDPS
	if not numOk(base) then return end
	local sel = inst.statSet
	local atual = type(sel) == "table" and sel[ge.id] or 1
	if atual ~= 1 then return end -- a pessoa escolheu outra parte no PoB: fica o número do PoB
	local function parte(idx)
		local antes = inst.statSet
		inst.statSet = {}
		for k, v in pairs(type(antes) == "table" and antes or {}) do inst.statSet[k] = v end
		inst.statSet[ge.id] = idx
		local ok, e2 = pcall(calcUmaVez, override, true)
		inst.statSet = antes
		if not ok then return nil end
		return e2.player.output, e2.player.mainSkill and e2.player.mainSkill.activeEffect and e2.player.mainSkill.activeEffect.grantedEffect == ge
	end
	local function estadoAtivo(estado)
		if not condData then return nil end
		if estadosCache == nil then
			local ok, ap = pcall(function() return aplicadoresDe(condData, (buildSources(env))) end)
			estadosCache = ok and ap or {}
		end
		return estadosCache[estado] ~= nil or SEMPRE_TEM_FONTE[estado] == true
	end
	local total, lista = base, { { indice = 1, rotulo = tab.partes[1] and tab.partes[1].rotulo, tipo = "principal", dps = base, conta = true } }
	local substituiu
	for _, p in ipairs(tab.partes) do
		if p.indice ~= 1 then
			local item = { indice = p.indice, rotulo = p.rotulo, tipo = p.tipo, motivo = p.motivo, estado = p.estado, modo = p.modo, hipotese = p.hipotese }
			local mede = p.tipo == "soma" or p.tipo == "repeticao" or p.tipo == "condicao"
			-- 0.1.113: golpe final de uma sequência (tabela: "sequencia" = golpes até ele, contando com ele). O dano do golpe
			-- continua sem dado (ritmo), mas o sangramento e a queimadura que ele deixa não precisam do ritmo: se uma volta
			-- da sequência cabe na duração, o efeito não cai. Só conta com 100% de chance e só o que passa do efeito igual da
			-- parte 1, porque no alvo vale um por vez (o mais forte).
			if p.sequencia then
				local o2, mesma = parte(p.indice)
				local vel = tonumber(o.Speed)
				if o2 and mesma and vel and vel > 0 and vel < math.huge then
					local volta = p.sequencia / vel
					for _, ef in ipairs({ "Bleed", "Ignite" }) do
						local dps, dur, ch = o2[ef .. "DPS"], o2[ef .. "Duration"], o2[ef .. "Chance"]
						if numOk(dps) and dps > 0 and numOk(dur) and volta <= dur and numOk(ch) and ch >= 100 then
							local extra = dps - (numOk(o[ef .. "DPS"]) and o[ef .. "DPS"] or 0)
							if extra > 0 then
								item.efeitos = item.efeitos or {}
								item.efeitos[#item.efeitos + 1] = { tipo = ef, dps = extra, duracao = dur, volta = volta }
								item.dps = (item.dps or 0) + extra
							end
						end
					end
					if item.dps then total = total + item.dps; item.conta = true end
				end
			end
			if mede then
				local o2, mesma = parte(p.indice)
				if o2 and mesma then
					if p.tipo == "repeticao" and p.ritmo then
						local maxA = tonumber(statConst(ge, p.indice, p.ritmo.maxPorAlvo))
						local dur = tonumber(statConst(ge, p.indice, p.ritmo.duracaoMs))
						local intv = tonumber(statConst(ge, p.indice, p.ritmo.intervaloMs))
						if maxA and dur and dur > 0 and numOk(o2.AverageHit) then
							local porSeg = maxA / (dur / 1000)
							if intv and intv > 0 then porSeg = math.min(porSeg, 1000 / intv) end
							item.golpesPorSegundo = porSeg
							item.dps = o2.AverageHit * porSeg * ((o2.HitChance or 100) / 100)
						end
					else
						item.dps = numOk(o2.CombinedDPS) and o2.CombinedDPS or nil
						-- P4 regra 2: limite de instâncias
						local maxI, stI = limiteDaParte(ge, p.indice, ae.level)
						if item.dps and maxI and maxI > 0 then
							local det = tonumber(statConst(ge, p.indice, "base_skill_detonation_time"))
							local vida = (det and det > 0) and det / 1000 or (numOk(o2.Duration) and o2.Duration or nil)
							local usos = (numOk(o2.HitSpeed) and o2.HitSpeed) or (numOk(o2.Speed) and o2.Speed) or nil
							if vida and usos then
								local teto = maxI / vida
								if teto < usos then
									item.dps = item.dps * teto / usos
									item.limite = { maximo = maxI, stat = stI, vida = vida, usosPorSeg = usos, porSeg = teto }
								end
							end
						end
					end
				end
				if item.dps then
					if p.tipo == "condicao" then
						local ativo = estadoAtivo(p.estado)
						item.estadoAtivo = ativo
						-- 0.1.91 (P4, regra 1: condição com taxa). Estado que vem de acúmulo (atordoamento pesado, congelar,
						-- eletrocutar, prender): o PoB dá o acúmulo por golpe em % do limiar do inimigo (a vida/nível do
						-- inimigo da Configuração). Golpes por estado = 100 / acúmulo; a parte conta nessa fração dos golpes.
						local chaveAc = ACUMULO_ESTADO[p.estado]
						local ac = chaveAc and tonumber(o[chaveAc])
						if ativo and chaveAc and p.modo ~= "substitui" and item.dps then
							if ac and ac > 0 then
								local fr = math.min(1, ac / 100)
								item.taxa = { acumuloPorGolpe = ac, golpesPorEstado = 100 / ac, fracao = fr, pob = chaveAc }
								-- glossário (HeavyStun): "It will also be harder to Heavy Stun them again for a short time
								-- afterwards", sem número: a fração é o teto
								if p.estado == "heavy_stun" then item.taxa.teto = "depois de um atordoamento pesado o jogo dificulta o próximo por pouco tempo (glossário, sem número)" end
								item.dps = item.dps * fr
							else
								item.taxa = { acumuloPorGolpe = 0, fracao = 0, pob = chaveAc }
								item.dps = 0
							end
						end
						if ativo then
							if p.modo == "substitui" then
								if not substituiu or item.dps > substituiu then substituiu = item.dps end
							else total = total + item.dps; item.conta = true end
						end
					else
						total = total + item.dps; item.conta = true
					end
				end
			end
			lista[#lista + 1] = item
		end
	end
	if substituiu and substituiu > base then
		total = total - base + substituiu
		lista[1].conta = false
		for _, it in ipairs(lista) do if it.modo == "substitui" and it.dps == substituiu and it.estadoAtivo then it.conta = true end end
	end
	o.CombinedDPSPoB = base
	o.CombinedDPS = total
	o.DanoPartes = lista
	o.DanoNoAlvoSkill = ge.name
end

local function conditionsReport(p)
	requireBuild()
	local d = loadCondData(p)
	local env = runCalc()
	local src, skillNames = buildSources(env)
	local aplicadores = aplicadoresDe(d, src)

	local linhas, input = {}, build.configTab.input
	local keys = {}
	for key in pairs(src) do keys[#keys + 1] = key end
	table.sort(keys)
	for _, key in ipairs(keys) do
		for _, c in ipairs(d.consPorChave[key] or {}) do
			linhas[#linhas + 1] = classificar(d, env, c, src[key], aplicadores, skillNames, input)
		end
	end

	-- caixas da Configuração ligadas sem nada na build que aplique o estado
	local semFonte = {}
	local vars = {}
	for var in pairs(d.caixas) do vars[#vars + 1] = var end
	table.sort(vars)
	for _, var in ipairs(vars) do
		local cx = d.caixas[var]
		if input[var] == true and caixaVisivel(cx, skillNames) then
			local algum, lista = false, {}
			for estado in pairs(cx.estados) do
				lista[#lista + 1] = estado
				if aplicadores[estado] or SEMPRE_TEM_FONTE[estado] then algum = true end
			end
			table.sort(lista)
			if not algum then semFonte[#semFonte + 1] = { var = var, rotulo = cx.rotulo, estados = lista } end
		end
	end
	return { linhas = linhas, caixasSemFonte = semFonte }
end

function commands.conditions(p)
	return conditionsReport(p)
end

-- Linhas condicionais de nós ainda não pegos (p.nodes = ids) e de um item novo (p.raw = texto do item, em inglês),
-- classificadas contra a build atual. O próprio item novo também conta como quem aplica.
function commands.conditions_keys(p)
	requireBuild()
	local d = loadCondData(p)
	local env = C2.rap.antes().env
	local src, skillNames = buildSources(env)
	local itemLines = {}
	if type(p.raw) == "string" and #p.raw > 0 then
		local item = new("Item"):Item(p.raw)
		for _, group in ipairs({ item.enchantModLines, item.runeModLines, item.implicitModLines, item.explicitModLines }) do
			for _, ml in ipairs(group or {}) do
				for line in (ml.line .. "\n"):gmatch("([^\n]*)\n") do
					if line ~= "" then
						local key = "item:" .. normText(line)
						local origem = { tipo = "item", nome = item.name, slot = "novo", linha = line }
						itemLines[#itemLines + 1] = { key = key, origem = origem }
						if not src[key] then src[key] = origem end
					end
				end
			end
		end
	end
	local aplicadores = aplicadoresDe(d, src)
	local input = build.configTab.input
	local nodes = {}
	for _, id in ipairs(p.nodes or {}) do
		local node = build.spec.nodes[tonumber(id)]
		local linhas = {}
		for _, c in ipairs(d.consPorChave["no:" .. tostring(id)] or {}) do
			linhas[#linhas + 1] = classificar(d, env, c, { tipo = "arvore", id = tonumber(id), nome = node and (node.dn or node.name) }, aplicadores, skillNames, input)
		end
		if #linhas > 0 then nodes[#nodes + 1] = { id = tonumber(id), linhas = linhas } end
	end
	local item = {}
	for _, il in ipairs(itemLines) do
		for _, c in ipairs(d.consPorChave[il.key] or {}) do item[#item + 1] = classificar(d, env, c, il.origem, aplicadores, skillNames, input) end
	end
	return { nodes = nodes, item = item }
end

-- Para cada caixa dos casos "pode-ligar": dano por segundo da habilidade principal com só ela ligada (o PoB supõe 100% do tempo).
function commands.conditions_gain(p)
	local r = conditionsReport(p)
	local input = build.configTab.input
	local before = dpsOf(runCalc())
	local out, feito = {}, {}
	for _, l in ipairs(r.linhas) do
		if l.status == "pode-ligar" then
			for _, cx in ipairs(l.caixas) do
				if not cx.ligada and not feito[cx.var] then
					feito[cx.var] = true
					local old = input[cx.var]
					input[cx.var] = true
					build.configTab:BuildModList()
					local ok, after = pcall(function() return dpsOf(runCalc()) end)
					input[cx.var] = old
					build.configTab:BuildModList()
					out[#out + 1] = { var = cx.var, rotulo = cx.rotulo, estado = l.estado, before = before, after = ok and after or nil }
				end
			end
		end
	end
	build.buildFlag = true
	runCallback("OnFrame")
	return { ganhos = out, linhas = r.linhas, caixasSemFonte = r.caixasSemFonte }
end

-- Liga as caixas dos casos "pode-ligar" (o PoB calcula, a build tem a fonte). Volta com o resumo novo e a lista.
-- Para desfazer: set_config com value = nil em cada var.
function commands.conditions_apply(p)
	local r = conditionsReport(p)
	local input = build.configTab.input
	local ligadas, feito = {}, {}
	for _, l in ipairs(r.linhas) do
		if l.status == "pode-ligar" then
			for _, cx in ipairs(l.caixas) do
				if not cx.ligada and not feito[cx.var] then
					feito[cx.var] = true
					if originalConfig[cx.var] == nil then originalConfig[cx.var] = { value = input[cx.var] } end
					input[cx.var] = true
					ligadas[#ligadas + 1] = { var = cx.var, rotulo = cx.rotulo, estado = l.estado, linha = l.texto, aplicadores = l.aplicadores }
				end
			end
		end
	end
	if #ligadas > 0 then
		build.configTab:BuildModList()
		build.buildFlag = true
		runCallback("OnFrame")
	end
	return { ligadas = ligadas, summary = commands.summary() }
end

-- Peça 4 (15i): Configuração honesta. Desliga as caixas ligadas sem nada na build que aplique o estado (só estados do
-- grafo confirmado; caixa fora do grafo fica como está) e, com p.ligar, liga as que a build sustenta e o PoB calcula. Repete até
-- parar de mudar (ligar uma pode criar fonte de outra). Para desfazer: set_config com o valor de antes em cada var.
function commands.conditions_honest(p)
	local input = build.configTab.input
	local desligadas, ligadas = {}, {}
	for _ = 1, 4 do
		local r = conditionsReport(p)
		local mudou = false
		for _, cx in ipairs(r.caixasSemFonte) do
			if input[cx.var] == true then
				if originalConfig[cx.var] == nil then originalConfig[cx.var] = { value = input[cx.var] } end
				input[cx.var] = nil
				desligadas[#desligadas + 1] = { var = cx.var, rotulo = cx.rotulo, estados = cx.estados }
				mudou = true
			end
		end
		if mudou then build.configTab:BuildModList(); build.buildFlag = true; runCallback("OnFrame") end
		local nl = 0
		if p.ligar then
			local a = commands.conditions_apply(p)
			for _, l in ipairs(a.ligadas) do ligadas[#ligadas + 1] = l end
			nl = #a.ligadas
		end
		if not mudou and nl == 0 then break end
	end
	return { desligadas = desligadas, ligadas = ligadas, summary = commands.summary() }
end

-- O que falta para chegar na referência: caixas que a build de referência liga (com a Configuração do autor) e que esta
-- build não sustenta. Sem p.todas: as caixas ligadas (na referência); com p.todas: toda caixa visível (na build da pessoa).
function commands.conditions_supported(p)
	requireBuild()
	local d = loadCondData(p)
	local env = runCalc()
	local src, skillNames = buildSources(env)
	local aplicadores = aplicadoresDe(d, src)
	local input = build.configTab.input
	local out = {}
	local vars = {}
	for var in pairs(d.caixas) do vars[#vars + 1] = var end
	table.sort(vars)
	for _, var in ipairs(vars) do
		local cx = d.caixas[var]
		if (p.todas or input[var] == true) and caixaVisivel(cx, skillNames) then
			local estados, quem = {}, {}
			for estado in pairs(cx.estados) do
				estados[#estados + 1] = estado
				for _, a in ipairs(aplicadores[estado] or {}) do quem[#quem + 1] = a end
			end
			table.sort(estados)
			out[#out + 1] = { var = var, rotulo = cx.rotulo, estados = estados, aplicadores = quem, ligada = input[var] == true }
		end
	end
	return { caixas = out }
end

-- =============================================================================================
-- Dano por segundo de cada skill pedida (grupo, ativa), cada uma calculada como principal; false = sem dado.
-- 0.1.91 (P1): cadeia de interações da chave Potencial. Para cada caixa: quem CONSOME (linhas da build cujo efeito
-- depende da condição que a caixa liga, pelas etiquetas do PoB) e quem PRODUZ (fonte na build: grafo de condições,
-- saída do PoB por grupo, texto oficial da peça). Os nomes das condições saem da própria caixa do PoB (o que o "apply"
-- liga), então vale para qualquer caixa da lista, sem tabela à mão.
do
	local condsCache = {}
	-- condições que a caixa liga: { jogador = {nome=true}, inimigo = {nome=true} }
	function Pot.condsDaCaixa(var)
		if condsCache[var] then return condsCache[var] end
		local v = Pot.opcoes()[var]
		local r = { jogador = {}, inimigo = {} }
		if v and v.apply then
			local ml, eml = new("ModList"):ModList(), new("ModList"):ModList()
			pcall(v.apply, true, ml, eml, build)
			for _, m in ipairs(ml) do local n = m.name:match("^Condition:(.+)$"); if n then r.jogador[n] = true end end
			for _, m in ipairs(eml) do local n = m.name:match("^Condition:(.+)$"); if n then r.inimigo[n] = true end end
		end
		condsCache[var] = r
		return r
	end
	-- o mod depende de alguma das condições? (Condition do jogador ou ActorCondition do inimigo)
	local function usa(mod, conds)
		for _, tag in ipairs(mod) do
			if type(tag) == "table" then
				if tag.type == "Condition" and not tag.neg then
					if tag.var and conds.jogador[tag.var] then return true end
					for _, x in ipairs(tag.varList or {}) do if conds.jogador[x] then return true end end
				elseif tag.type == "ActorCondition" and tag.actor == "enemy" and not tag.neg then
					if tag.var and conds.inimigo[tag.var] then return true end
					for _, x in ipairs(tag.varList or {}) do if conds.inimigo[x] then return true end end
				end
			end
		end
		return false
	end
	Pot.usa = usa
	local function nomeDaFonte(src)
		src = tostring(src or "")
		local id = src:match("^Tree:(%d+)")
		if id then local n = build.spec.nodes[tonumber(id)]; return n and (n.dn or n.name) or src, "arvore" end
		local nome = src:match("^Item:%d+:(.+)$")
		if nome then return nome, "item" end
		local sk = src:match("^Skill:(.+)$")
		if sk then local g = data.skills[sk]; return g and g.name or sk, "habilidade" end
		return src, "outro"
	end
	-- linhas da build que dependem de cada caixa
	function Pot.consumidores(env, caixas)
		local out = {}
		local listas = {}
		for _, l in pairs(env.modDB.mods or {}) do listas[#listas + 1] = l end
		for _, as in ipairs(env.player.activeSkillList or {}) do if as.skillModList then listas[#listas + 1] = as.skillModList end end
		for _, c in ipairs(caixas) do
			local conds = Pot.condsDaCaixa(c.var)
			local visto, lista = {}, {}
			for _, l in ipairs(listas) do
				for _, m in ipairs(l) do
					if m.source and not tostring(m.source):match("^Config") and usa(m, conds) then
						local nome, tipo = nomeDaFonte(m.source)
						if not visto[nome] then visto[nome] = true; lista[#lista + 1] = { nome = nome, tipo = tipo } end
					end
				end
			end
			table.sort(lista, function(a, b) return a.nome < b.nome end)
			out[c.var] = lista
		end
		return out
	end
	local function textoTem(padroes)
		local achou = {}
		local function olha(nome, linha)
			local l = linha:lower()
			for _, pd in ipairs(padroes) do if l:find(pd) then achou[#achou + 1] = { nome = nome, motivo = linha }; return end end
		end
		for _, node in pairs(build.spec.allocNodes) do for _, l in ipairs(node.sd or {}) do olha(node.dn or node.name, l) end end
		for _, slot in ipairs(equipmentSlots()) do
			local item = build.itemsTab.items[slot.selItemId]
			if item then
				for _, g in ipairs({ item.enchantModLines, item.runeModLines, item.implicitModLines, item.explicitModLines }) do
					for _, ml in ipairs(g or {}) do olha(item.name, ml.line) end
				end
			end
		end
		return achou
	end
	-- quem produz cada estado na build (fontes); estados do grafo vêm do aplicadoresDe
	function Pot.fontes(env)
		local f = {}
		local function add(estado, x) f[estado] = f[estado] or {}; f[estado][#f[estado] + 1] = x end
		if condData then
			local ok, ap = pcall(function() return aplicadoresDe(condData, (buildSources(env))) end)
			for estado, lista in C2.pares(ok and ap or {}) do
				for _, a in ipairs(lista) do add(estado, { nome = a.origem and a.origem.nome or "?", motivo = a.texto or a.pob }) end
			end
		end
		for _, as in ipairs(env.player.activeSkillList or {}) do
			local ge = as.activeEffect and as.activeEffect.grantedEffect
			if ge and not ge.support and ge.skillTypes and ge.skillTypes[SkillType.Triggered] then
				add("disparo_recente", { nome = ge.name, motivo = "skill disparada (etiqueta Triggered do PoB)" })
			end
		end
		local o = env.player.output
		local ms = env.player.mainSkill
		local nomeMs = ms and ms.activeEffect and ms.activeEffect.grantedEffect and ms.activeEffect.grantedEffect.name
		if type(o.CritChance) == "number" and o.CritChance > 0 and nomeMs then
			add("crit_recente", { nome = nomeMs, motivo = string.format("chance de crítico %.1f%% (PoB)", o.CritChance) })
		end
		if type(o.CombinedDPS) == "number" and o.CombinedDPS > 0 and nomeMs and not Pot.contraChefe() then
			add("morte_recente", { nome = nomeMs, motivo = "a skill principal dá dano (inimigos comuns, não chefe único)" })
		end
		if type(o.ArmourBreakPerHit) == "number" and o.ArmourBreakPerHit > 0 and nomeMs then
			add("armour_break", { nome = nomeMs, motivo = string.format("quebra %.0f de armadura por golpe (PoB)", o.ArmourBreakPerHit) })
		end
		for _, x in ipairs(textoTem({ "gain arcane surge", "grants? arcane surge", "arcane surge on" })) do add("arcane_surge", x) end
		for _, x in ipairs(textoTem({ "breaks? armour", "break armour" })) do add("armour_break", x) end
		return f
	end
	-- "depende de X" de uma peça (mods de nó, item ou gema): caixas da lista Potencial que o mod usa
	function Pot.dependeDe(mods, fontes)
		local out, visto = {}, {}
		for _, c in ipairs(Pot.caixas()) do
			local conds = Pot.condsDaCaixa(c.var)
			for _, m in ipairs(mods or {}) do
				if not visto[c.var] and usa(m, conds) then
					visto[c.var] = true
					if type(fontes) == "function" then fontes = fontes() end
					local fl = fontes and c.estado and fontes[c.estado]
					out[#out + 1] = { var = c.var, rotulo = c.rotulo, fonte = fl and fl[1] and fl[1].nome or nil }
				end
			end
		end
		return out
	end
	function commands.set_potencial(p)
		Pot.on = p and p.on == true
		if buildLoaded then return { on = Pot.on, summary = commands.summary() } end
		return { on = Pot.on }
	end
	-- a cadeia inteira da build + os dois números: "tudo ligado" (Potencial) e "piso" (sem as caixas do Potencial)
	function commands.potencial_info(p)
		requireBuild()
		if p and (p.dataPath or p.data) then loadCondData(p) end
		local antes = Pot.on
		Pot.on = true
		local env = runCalc()
		local tudo = dpsOf(env)
		local ligadas = {}
		for _, c in ipairs(Pot.ligadas) do ligadas[c.var] = true end
		Pot.on = false
		local envPiso = runCalc()
		local piso = dpsOf(envPiso)
		Pot.on = antes
		local fontes = Pot.fontes(envPiso)
		local caixas = Pot.caixas()
		local cons = Pot.consumidores(envPiso, caixas)
		local input = build.configTab.input
		local estados = {}
		for _, c in ipairs(caixas) do
			local lista = cons[c.var] or {}
			local fl = c.estado and fontes[c.estado] or nil
			if #lista > 0 or (fl and #fl > 0) then
				estados[#estados + 1] = { var = c.var, rotulo = c.rotulo, estado = c.estado, consumidores = lista, fontes = fl or {},
					caixaDaPessoa = input[c.var] ~= nil and input[c.var] or nil, ligadaPeloApp = ligadas[c.var] == true }
			end
		end
		return { on = antes, dpsTudoLigado = tudo, dpsPiso = piso, contraChefe = Pot.contraChefe(), estados = estados }
	end
end

local function dpsPorSkill(tracks, override)
	local out = {}
	for i, t in ipairs(tracks) do
		out[i] = withSkill(t, function()
			local o = {}
			for k, v in pairs(override or {}) do o[k] = v end
			o.mainSocketGroup = t.group
			-- 0.1.91 (P2): dano de cada skill acompanhada é o dela, sem a soma da build inteira
			local antes = Inteira.rodando
			Inteira.rodando = true
			local ok, env = pcall(runCalc, o)
			Inteira.rodando = antes
			if not ok then error(env, 0) end
			return dpsOf(env)
		end) or false
	end
	return out
end
local function validTracks(p)
	local tracks = {}
	for _, t in ipairs(p.tracks or {}) do
		local gi = C2.grupos.atual(t.group)
		local g = build.skillsTab.socketGroupList[gi]
		if g and g.enabled ~= false then
			tracks[#tracks + 1] = { group = gi, active = t.active }
			C2.grupos.vivos[tracks[#tracks]] = g
		end
	end
	return tracks
end

-- Fase 9: ranking de atributos pelo tier do mod. Os mods vêm dos dados do jogo que o PoB traz (Data/ModItem.lua):
-- só prefixos e sufixos que nascem na base do item equipado em cada slot (peso de nascimento > 0 para as tags da base,
-- a mesma regra do jogo: vale a 1ª tag da lista que a base tem). De cada grupo, o mod de maior nível que cabe no nível
-- escolhido (o nível do mod é o nível do item; o app usa o do personagem como teto, e a tela diz isso), com o maior
-- valor da faixa. O teste é o mesmo do editor de itens do PoB: o item do slot com a linha a mais, calculado no lugar.
local function modSpawns(mod, tags)
	for i, key in ipairs(mod.weightKey or {}) do
		if key == "default" or tags[key] then return (mod.weightVal[i] or 0) > 0 end
	end
	return false
end
-- "+(5-8) to Strength" -> "+8 to Strength"; "Adds (2-3) to (4-5)" -> "Adds 3 to 5" (o topo da faixa)
local function topoDaFaixa(line)
	return (line:gsub("%((%-?[%d%.]+)%-(%-?[%d%.]+)%)", function(a, b)
		local x, y = tonumber(a), tonumber(b)
		if not x or not y then return nil end
		return b
	end))
end
local function modLines(mod)
	local t = {}
	for i = 1, #mod do t[#t + 1] = mod[i] end
	return t
end
-- item do slot com as linhas a mais (mods explícitos), pelo texto do item, como no editor do PoB
local function itemComLinhas(item, lines)
	local raw = item:BuildRaw()
	for _, l in ipairs(lines) do raw = raw .. "\n" .. l end
	local it = new("Item"):Item(raw)
	if not it.quality then it.quality = 0 end
	return it
end

function commands.mod_catalog(p)
	requireBuild()
	local teto = math.floor(tonumber(p.level) or build.characterLevel or 1)
	local slots = {}
	for _, slot in ipairs(equipmentSlots()) do
		local item = build.itemsTab.items[slot.selItemId]
		local entry = { slot = slot.slotName, mods = {} }
		if item and item.base then
			entry.item = item.name
			entry.baseName = item.baseName
			local tags = item.base.tags or {}
			local best = {}
			for id, mod in pairs(data.itemMods.Item) do
				if (mod.type == "Prefix" or mod.type == "Suffix") and mod.group and (mod.level or 0) <= teto and modSpawns(mod, tags) then
					local cur = best[mod.group]
					if not cur or mod.level > cur.mod.level or (mod.level == cur.mod.level and id < cur.id) then
						best[mod.group] = { id = id, mod = mod }
					end
				end
			end
			for group, b in pairs(best) do
				local lines = modLines(b.mod)
				local test = {}
				for i, l in ipairs(lines) do test[i] = topoDaFaixa(l) end
				entry.mods[#entry.mods + 1] = { id = b.id, group = group, type = b.mod.type, affix = b.mod.affix, level = b.mod.level, lines = lines, test = test, tags = b.mod.modTags }
			end
			table.sort(entry.mods, function(a, b) return a.id < b.id end)
		end
		slots[#slots + 1] = entry
	end
	return { level = teto, characterLevel = build.characterLevel, slots = slots }
end

-- Mede cada mod no slot: o item equipado com a linha a mais. Volta os números do PoB antes e depois.
function commands.mod_gains(p)
	requireBuild()
	local slot = build.itemsTab.slots[p.slot]
	assert(slot, "slot desconhecido: " .. tostring(p.slot))
	local item = build.itemsTab.items[slot.selItemId]
	assert(item, "slot vazio: " .. tostring(p.slot))
	local res = { slot = p.slot, mods = {} }
	local tracks = validTracks(p)
	if p.base then res.before = pickStats(runCalc().player.output); res.beforeDps = dpsPorSkill(tracks) end
	for _, m in ipairs(p.mods or {}) do
		local ok, r = pcall(function()
			local it = itemComLinhas(item, m.lines)
			local naoEntendeu = {}
			for _, ml in ipairs(it.explicitModLines or {}) do
				for _, l in ipairs(m.lines) do if ml.line == l and ml.extra then naoEntendeu[#naoEntendeu + 1] = l end end
			end
			local after = pickStats(runCalc({ repSlotName = p.slot, repItem = it }).player.output)
			return { id = m.id, after = after, dps = dpsPorSkill(tracks, { repSlotName = p.slot, repItem = it }), unsupported = naoEntendeu }
		end)
		res.mods[#res.mods + 1] = ok and r or { id = m.id, error = tostring(r) }
	end
	return res
end

-- Fase 10: nós da ascensão atual. Para cada nó ainda não pego: o ganho com o caminho dele (pontos = nós do caminho);
-- para cada nó pego: o que se perde tirando ele e o que depende dele (pontos devolvidos). Tudo pelo PoB (addNodes /
-- removeNodes, a mesma conta da dica da árvore do PoB). O dano sai para cada skill pedida (X, Y), cada uma como principal.
function commands.ascend_gains(p)
	requireBuild()
	local spec = build.spec
	local name = spec.curAscendClassName
	local tracks = validTracks(p)
	local base = runCalc()
	local _, ascUsed = spec:CountAllocNodes()
	-- 8 = o limite que o PoB usa no aviso "You have too many ascendancy points allocated" (Build.lua)
	local res = { ascendancy = name, before = pickStats(base.player.output), beforeDps = dpsPorSkill(tracks), add = {}, remove = {}, swaps = {}, pointsUsed = ascUsed, pointsMax = 8 }
	if not name or name == "None" or not spec.curAscendClass or not spec.curAscendClass.startNodeId then
		res.ascendancy = nil
		return res
	end
	local livres = math.max(0, 8 - (ascUsed or 0))
	local adds, rems = {}, {}
	for id, node in pairs(spec.nodes) do
		if node.ascendancyName == name and node.type ~= "AscendClassStart" then
			local info = { id = id, name = node.dn or node.name, type = node.type, stats = node.sd }
			if node.alloc then
				local rem, n, nTree = {}, 0, 0
				for _, d in ipairs(node.depends or {}) do
					if d.alloc and d.type ~= "AscendClassStart" then
						rem[d] = true
						-- ponto conta como no PoB (CountAllocNodes): nó grátis e opção de escolha múltipla não gastam ponto;
						-- nó da árvore normal que só se liga por este (ex.: The Unseen Path) devolve ponto da árvore, não da ascensão
						if d.isFreeAllocate == nil and not d.isMultipleChoiceOption then
							if d.ascendancyName == name then n = n + 1 elseif not d.ascendancyName then nTree = nTree + 1 end
						end
					end
				end
				info.refund = n
				info.refundTree = nTree
				local dep = {}
				for d in pairs(rem) do if d ~= node then dep[#dep + 1] = d.dn or d.name end end
				table.sort(dep)
				info.dependents = dep
				info.after = pickStats(runCalc({ removeNodes = rem }).player.output)
				info.dps = dpsPorSkill(tracks, { removeNodes = rem })
				res.remove[#res.remove + 1] = info
				rems[#rems + 1] = { info = info, set = rem }
			elseif node.path and node.pathDist and node.pathDist >= 1 then
				local add, path = {}, {}
				for _, n in ipairs(node.path) do add[n] = true; if n ~= node then path[#path + 1] = n.dn or n.name end end
				info.cost = node.pathDist
				info.fits = node.pathDist <= livres
				info.path = path
				info.after = pickStats(runCalc({ addNodes = add }).player.output)
				info.dps = dpsPorSkill(tracks, { addNodes = add })
				res.add[#res.add + 1] = info
				adds[#adds + 1] = { info = info, set = add, node = node }
			end
		end
	end
	-- Trocas: tirar um nó pego (com o que depende dele) e pegar outro, quando os pontos cabem e o caminho do novo
	-- continua ligado a um nó que fica (senão o caminho mudaria e o custo seria outro: fica de fora).
	for _, r in ipairs(rems) do
		for _, a in ipairs(adds) do
			if a.info.cost <= r.info.refund + livres then
				local liga = false
				local ponta = a.node.path[#a.node.path]
				for _, viz in ipairs(ponta and ponta.linked or {}) do
					if viz.alloc and not r.set[viz] and viz.ascendancyName == name then liga = true end
				end
				if liga then
					local ov = { addNodes = a.set, removeNodes = r.set }
					res.swaps[#res.swaps + 1] = { remove = r.info.id, add = a.info.id, after = pickStats(runCalc(ov).player.output), dps = dpsPorSkill(tracks, ov) }
				end
			end
		end
	end
	table.sort(res.add, function(a, b) return a.id < b.id end)
	table.sort(res.remove, function(a, b) return a.id < b.id end)
	table.sort(res.swaps, function(a, b) return a.remove < b.remove or (a.remove == b.remove and a.add < b.add) end)
	return res
end

-- Fase 12a: montagem manual. Tudo muda a build do motor pelos mesmos caminhos do PoB (SelectClass, socketGroupList +
-- ProcessSocketGroup, SetSelItemId) e a ponte devolve o resumo novo. O app guarda o XML (SaveDB) para os motores separados.
local function refresh()
	build.buildFlag = true
	runCallback("OnFrame")
	-- skill principal que vem de nó: se a árvore mudou e o PoB refez o grupo (objeto novo), volta para ele
	local quer = C2.grupos.principal
	local list = build.skillsTab.socketGroupList
	local mg = list[build.mainSocketGroup or 0]
	if quer and not (mg and mg.source == quer) then
		for gi, g in ipairs(list) do
			if g.source == quer then build.mainSocketGroup = gi; build.buildFlag = true; runCallback("OnFrame"); break end
		end
	end
	C2.grupos.religar()
	return commands.summary()
end

function commands.classes()
	if not buildLoaded then
		newBuild()
		finishLoad()
	end
	local out = {}
	for id, c in pairs(build.spec.tree.classes) do
		local asc = {}
		for aid, a in pairs(c.classes or {}) do
			if aid ~= 0 then asc[#asc + 1] = { id = aid, name = a.name } end
		end
		table.sort(asc, function(a, b) return a.id < b.id end)
		out[#out + 1] = { id = id, name = c.name, ascendancies = asc }
	end
	table.sort(out, function(a, b) return a.id < b.id end)
	return { classes = out, current = { classId = build.spec.curClassId, ascendClassId = build.spec.curAscendClassId, level = build.characterLevel } }
end

-- Build vazia (classe, ascensão, nível), como "New" no PoB.
function commands.new_build(p)
	Inteira.porGrupo = nil
	C2.grupos.vistos = {}; C2.grupos.principal = nil
	buildLoaded = false
	C2.carga.limpar()
	newBuild()
	finishLoad()
	local spec = build.spec
	local classId = tonumber(p.classId)
	assert(classId and spec.tree.classes[classId], "classe desconhecida")
	spec:SelectClass(classId)
	local asc = tonumber(p.ascendClassId) or 0
	assert(asc == 0 or spec.curClass.classes[asc], "ascensão desconhecida para essa classe")
	spec:SelectAscendClass(asc)
	-- correção 3: a build do zero começa contra inimigo comum (o padrão do PoB é chefe pináculo, que no nível baixo dá
	-- 21% de acerto e 0 golpe aguentado); a pessoa muda em "Alvo das contas"
	pcall(commands.set_config, { name = "enemyIsBoss", value = "None" })
	-- PoB 0.28: a build do zero ganha as recompensas de missão que o nível dela já alcança
	C2.missoes.ultima = nil
	commands.set_level(p)
	C2.missoes.nova = true
	pcall(C2.missoes.converter, build.characterLevel)
	return refresh()
end

-- 15g: troca a ascensão da build (ou a mesma: tira todos os nós dela), como escolher a ascensão no PoB. A árvore normal
-- fica. Devolve a lista de ascensões da classe.
function commands.asc_set(p)
	requireBuild()
	local spec = build.spec
	local asc = tonumber(p.ascendClassId)
	assert(asc and asc > 0 and spec.curClass.classes[asc], "ascensão desconhecida para essa classe")
	local function normais()
		local t = {}
		for id, nd in pairs(spec.allocNodes) do if not nd.ascendancyName then t[id] = true end end
		return t
	end
	local antes = normais()
	local mantidos = {}
	if asc == spec.curAscendClassId then
		-- a mesma ascensão do zero: tira os nós dela, menos os que a árvore normal precisa para ficar ligada (ex.: um
		-- notável que deixa começar de outro ponto da árvore). Tira das pontas para dentro, pelo DeallocNode do PoB.
		local mudou = true
		while mudou do
			mudou = false
			local ids = {}
			for id, nd in pairs(spec.allocNodes) do if nd.ascendancyName and nd.type ~= "AscendClassStart" then ids[#ids + 1] = id end end
			table.sort(ids)
			for _, id in ipairs(ids) do
				local nd = spec.allocNodes[id]
				if nd then
					-- tenta tirar; se a árvore normal perder nó (o PoB nem sempre marca essa dependência), põe tudo de volta
					local antesT = {}
					for i2, n2 in pairs(spec.allocNodes) do antesT[i2] = n2.allocMode or 0 end
					spec:DeallocNode(nd)
					spec:BuildAllDependsAndPaths()
					local perdeu = false
					for i2 in pairs(antesT) do
						local n2 = spec.nodes[i2]
						if not n2.ascendancyName and not spec.allocNodes[i2] then perdeu = true; break end
					end
					if perdeu then
						for i2, mode in pairs(antesT) do
							local n2 = spec.nodes[i2]
							if not spec.allocNodes[i2] then n2.alloc = true; n2.allocMode = mode; spec.allocNodes[i2] = n2 end
						end
						spec:BuildAllDependsAndPaths()
					else
						mudou = true
					end
				end
			end
		end
		for id, nd in pairs(spec.allocNodes) do if nd.ascendancyName and nd.type ~= "AscendClassStart" then mantidos[#mantidos + 1] = id end end
	else
		-- outra ascensão: o PoB tira o início da de antes; os nós dela (e os da árvore que dependiam deles) saem
		for id, node in pairs(spec.allocNodes) do
			if node.ascendancyName and node.type ~= "AscendClassStart" then
				node.alloc = false
				spec.allocNodes[id] = nil
			end
		end
		spec:SelectAscendClass(asc)
	end
	local depois = normais()
	local perdidos = {}
	for id in pairs(antes) do if not depois[id] then perdidos[#perdidos + 1] = id end end
	table.sort(perdidos)
	table.sort(mantidos)
	build.itemsTab:PopulateSlots()
	local r = refresh()
	r.ascMantidos = mantidos
	r.ascPerdidos = perdidos
	return r
end
function commands.asc_list()
	requireBuild()
	local spec = build.spec
	local out = {}
	for id, c in pairs(spec.curClass.classes) do
		if id > 0 and c.startNodeId then out[#out + 1] = { id = id, name = c.name } end
	end
	table.sort(out, function(a, b) return a.id < b.id end)
	return { current = spec.curAscendClassId, ascendancies = out }
end

function commands.set_level(p)
	requireBuild()
	local lvl = math.floor(tonumber(p.level) or 0)
	assert(lvl >= 1 and lvl <= 100, "nível de 1 a 100")
	build.characterLevel = lvl
	build.characterLevelAutoMode = false
	if build.controls and build.controls.characterLevel then build.controls.characterLevel:SetText(tostring(lvl)) end
	build.configTab:BuildModList()
	C2.missoes.nivelMudou(lvl)
	return refresh()
end

-- Grupos de gemas com cada gema (o que a tela de montagem mostra).
function commands.gem_groups()
	requireBuild()
	C2.grupos.anotar()
	local out = {}
	for gi, g in ipairs(build.skillsTab.socketGroupList) do
		local gems = {}
		for _, gem in ipairs(g.gemList or {}) do
			local gd = gem.gemData
			gems[#gems + 1] = {
				id = gem.gemId, name = (gd and gd.name) or gem.nameSpec, level = gem.level, quality = gem.quality,
				enabled = gem.enabled ~= false, support = gd and gd.grantedEffect and gd.grantedEffect.support and true or false,
				known = gd ~= nil,
			}
		end
		out[#out + 1] = { index = gi, label = g.label, enabled = g.enabled ~= false, slot = g.slot, source = g.source, gems = gems }
	end
	return { groups = out, mainGroup = build.mainSocketGroup }
end

-- Troca as gemas de um grupo (ou cria um grupo novo, sem `group`). Gema = { id, level, quality }.
function commands.gem_group_set(p)
	requireBuild()
	local groups = build.skillsTab.socketGroupList
	local g
	if p.group then
		g = groups[p.group]
		assert(g, "grupo inexistente")
		assert(not g.source, "grupo de habilidade que vem de item: mude o item")
	else
		g = { label = "", enabled = true, gemList = {}, mainActiveSkill = 1, mainActiveSkillCalcs = 1 }
		groups[#groups + 1] = g
	end
	local list = {}
	local daBuild = C2.grupos.gemasDaBuild(g)
	for _, x in ipairs(p.gems or {}) do
		local gd = data.gems[x.id]
		assert(gd, "gema desconhecida: " .. tostring(x.id))
		local maxL = gd.grantedEffect and gd.grantedEffect.levels and #gd.grantedEffect.levels or 1
		local lvl = math.floor(tonumber(x.level) or 1)
		assert(lvl >= 1 and lvl <= maxL, "nível da gema " .. gd.name .. " de 1 a " .. maxL)
		local q = math.floor(tonumber(x.quality) or 0)
		local gem = daBuild(x.id)
		-- acima de 20 só a gema que já veio assim (corrompida)
		local maxQ = math.max(20, gem and gem.quality or 0)
		assert(q >= 0 and q <= maxQ, "qualidade de 0 a " .. maxQ)
		gem = gem or { nameSpec = gd.name, gemId = x.id, skillId = gd.grantedEffectId, enableGlobal1 = true, enableGlobal2 = true, count = 1 }
		gem.level, gem.quality = lvl, q
		if x.enabled ~= nil or gem.enabled == nil then gem.enabled = x.enabled ~= false end
		list[#list + 1] = gem
	end
	g.gemList = list
	if p.enabled ~= nil then g.enabled = p.enabled and true or false end
	build.skillsTab:ProcessSocketGroup(g)
	-- a 1ª habilidade da build vira a principal (como no PoB, que escolhe um grupo quando não há nenhum)
	if not build.mainSocketGroup or build.mainSocketGroup < 1 or build.mainSocketGroup > #groups then build.mainSocketGroup = #groups end
	build.skillsTab:AddUndoState()
	return refresh()
end

function commands.gem_group_remove(p)
	requireBuild()
	local groups = build.skillsTab.socketGroupList
	assert(groups[p.group], "grupo inexistente")
	assert(not groups[p.group].source, "grupo de habilidade que vem de item: mude o item")
	table.remove(groups, p.group)
	if build.mainSocketGroup > #groups then build.mainSocketGroup = math.max(1, #groups)
	elseif build.mainSocketGroup > p.group then build.mainSocketGroup = build.mainSocketGroup - 1 end
	build.skillsTab:AddUndoState()
	return refresh()
end

function commands.unequip(p)
	requireBuild()
	local slot = build.itemsTab.slots[p.slot]
	assert(slot, "slot desconhecido: " .. tostring(p.slot))
	slot:SetSelItemId(0)
	build.itemsTab:PopulateSlots()
	build.itemsTab:AddUndoState()
	return refresh()
end

-- XML da build como o PoB salva (o mesmo do código de exportação, antes de comprimir).
function commands.export_xml()
	requireBuild()
	return { xml = build:SaveDB("code") }
end

-- Fase 12b: árvore passiva na montagem manual. Pegar e tirar pelos mesmos caminhos do PoB (AllocNode com o caminho
-- mais curto, DeallocNode com o que só se liga por ele, SwitchAttributeNode para o atributo escolhido). Os pontos
-- seguem a conta do PoB (CountAllocNodes e o limite de EstimatePlayerProgress em Build.lua).
local function treeNodeOk(node, asc)
	if node.type == "ClassStart" or node.type == "AscendClassStart" then return false end
	if node.ascendancyName and node.ascendancyName ~= asc then return false end
	-- PoB 0.28: recompensa de missão e nó dado de graça (isFreeAllocate, custo 0) não são escolha da build: o solver
	-- não pega nem tira (sem custo, ganhariam qualquer ordem por ponto). As missões vêm da conversão ou da importação.
	if node.isQuestReward or node.isFreeAllocate then return false end
	return node.isAttribute or node.type == "Socket" or (node.sd and #node.sd > 0)
end

local function treePoints()
	local spec = build.spec
	local used, ascUsed, _, _, ws1, ws2 = spec:CountAllocNodes()
	local out = build.calcsTab.mainOutput or {}
	local extra = out.ExtraPoints or 0
	local wsMax = (build.maxWeaponSets or 0) + (out.PassivePointsToWeaponSetPoints or 0)
	local usedMax = 99 + (build.maxWeaponSets or 0) + extra
	-- pontos pelo nível: a conta inversa do EstimatePlayerProgress do PoB (nível − 1 + pontos de missão do último ato
	-- cujo nível de área cabe no nível do personagem + pontos extras), sem passar do limite
	local lvl, act = build.characterLevel or 1, 1
	for a, info in ipairs(build.acts or {}) do if info.level <= lvl then act = a end end
	local quest = build.acts and build.acts[act] and build.acts[act].questPoints or 0
	local levelMax = math.min(usedMax, lvl - 1 + quest + extra)
	return { used = used - math.min(ws1, ws2), usedMax = usedMax, weaponSet1 = ws1, weaponSet2 = ws2,
		weaponSetMax = wsMax, ascUsed = ascUsed, ascMax = 8, levelMax = levelMax, act = act, maxActs = build.maxActs, questPoints = quest }
end

-- Leandro 13/12: arquivo .build do planejador (formato dos guias do Mobalytics) vira uma build do PoB. Nós pelo
-- stringId da árvore, gemas pelo id de metadados (gameId do PoB), itens pela base + linhas de mod, únicos pelo nome.
-- Só entra o que vale no nível pedido (level_interval). O que o PoB não reconhece volta em "faltam", nada é inventado.
-- 0.1.76 (teste do guia Plant Oracle, 17/12): únicos pelo nome, frasco/amuleto no primeiro encaixe que o PoB aceita,
-- nós que o PoB descarta e pontos acima do nível viram aviso, penalidade de resistência pelo ato do nível (conta do
-- PoB) e habilidade principal = a de maior DPS (o 1º grupo do arquivo nem sempre é a de dano).
local SLOT_PLANNER = { Weapon1 = "Weapon 1", Offhand1 = "Weapon 2", Weapon2 = "Weapon 1 Swap", Offhand2 = "Weapon 2 Swap",
	Helm1 = "Helmet", BodyArmour1 = "Body Armour", Gloves1 = "Gloves", Boots1 = "Boots", Amulet1 = "Amulet", Belt1 = "Belt",
	Ring1 = "Ring 1", Ring2 = "Ring 2", Weapon3 = "Weapon 1 Set 3", Offhand3 = "Weapon 2 Set 3" }
-- 0.1.113: conjuntos de armas do arquivo .build. O arquivo não repete a arma usada nos dois conjuntos (guia Explosive
-- Bleed: Weapon1 + Offhand2) nem diz em que conjunto cada skill é usada.
C2.plano = { ARMAS = { { "Weapon 1", "Weapon 2" }, { "Weapon 1 Swap", "Weapon 2 Swap" }, { "Weapon 1 Set 3", "Weapon 2 Set 3" } } }
-- Completa só o que o arquivo deixa claro: mão principal num conjunto e só a mão secundária no outro = o mesmo par nos
-- dois; conjunto sem arma nenhuma, mas com nós da árvore = as armas do conjunto 1. Devolve os encaixes completados.
function C2.plano.completarArmas(sets)
	local it, feitos = build.itemsTab, {}
	local function idDe(nome) local s = it.slots[nome]; return s and it.items[s.selItemId] and s.selItemId or nil end
	local function copiar(de, para)
		local id = idDe(de)
		if not id or idDe(para) or not it.slots[para] or not it:IsItemValidForSlot(it.items[id], para) then return end
		it.slots[para]:SetSelItemId(id)
		build.buildFlag = true
		runCallback("OnFrame")
		feitos[#feitos + 1] = para
	end
	local comNos = {}
	for _, ws in pairs(sets) do comNos[ws] = true end
	local a = C2.plano.ARMAS[1]
	for ws = 2, 3 do
		local b = C2.plano.ARMAS[ws]
		local a1, a2, b1, b2 = idDe(a[1]), idDe(a[2]), idDe(b[1]), idDe(b[2])
		if a1 and not a2 and b2 and not b1 then copiar(a[1], b[1]); copiar(b[2], a[2])
		elseif comNos[ws] and not b1 and not b2 then copiar(a[1], b[1]); copiar(a[2], b[2]) end
	end
	return feitos
end
-- Com nós só de um conjunto na árvore, cada skill de dano usada à mão fica no conjunto em que o PoB dá mais dano nela.
-- Empate = fica como estava. Devolve { nome = conjunto } das que ficaram fora do conjunto 1.
function C2.plano.escolherConjunto(sets)
	local usados = {}
	for _, ws in pairs(sets) do usados[ws] = true end
	if not next(usados) then return {} end
	local antes, fora = build.mainSocketGroup, {}
	for gi, g in ipairs(build.skillsTab.socketGroupList) do
		local gem = not g.source and g.enabled ~= false and g.gemList and g.gemList[1]
		local gd = gem and gem.gemId and data.gems[gem.gemId]
		local st = gd and gd.grantedEffect and gd.grantedEffect.skillTypes or {}
		if (st[SkillType.Attack] or st[SkillType.Spell]) and not st[SkillType.Persistent] and not st[SkillType.OngoingSkill] then
			local marcas = { g.set1, g.set2, g.set3 }
			local melhor, valor
			build.mainSocketGroup = gi
			for ws = 1, 3 do
				local arma = C2.plano.ARMAS[ws][1]
				local sl = build.itemsTab.slots[arma]
				if (ws == 1 or usados[ws]) and sl and build.itemsTab.items[sl.selItemId] then
					for k = 1, 3 do g["set" .. k] = k == ws end
					build.buildFlag = true
					local ok, env = pcall(runCalc)
					local v = ok and env.player.output.CombinedDPS
					if type(v) == "number" and v == v and v < math.huge and v > (valor or 0) * (1 + 1e-9) then melhor, valor = ws, v end
				end
			end
			if melhor then
				for k = 1, 3 do g["set" .. k] = k == melhor end
				if melhor > 1 then fora[#fora + 1] = { nome = gd.name, conjunto = melhor } end
			else g.set1, g.set2, g.set3 = marcas[1], marcas[2], marcas[3] end
		end
	end
	build.mainSocketGroup = antes
	refresh()
	return fora
end
local SLOTS_VARIOS = { Flask1 = { "Flask 1", "Flask 2" }, Charm1 = { "Charm 1", "Charm 2", "Charm 3" } }
-- único dos dados do PoB pelo nome (variante = a que o PoB abre; faixas no meio, porque o guia não diz o valor)
local function unicoPeloNome(nome)
	for _, l in pairs(data.uniques) do
		if type(l) == "table" then
			for _, raw in pairs(l) do
				if type(raw) == "string" and raw:match("^%s*([^\n]-)%s*\n") == nome then
					local ok, it = pcall(function() return new("Item"):Item(raw, "UNIQUE") end)
					if ok and it and it.base then
						for _, ls in ipairs({ it.explicitModLines or {}, it.implicitModLines or {} }) do
							for _, ml in ipairs(ls) do if ml.range then ml.range = 0.5 end end
						end
						it:BuildAndParseRaw()
						return it:BuildRaw()
					end
				end
			end
		end
	end
end
-- pontos que o nível dá (a mesma conta de treePoints, para outro nível)
local function pontosDoNivel(lvl)
	local act = 1
	for a, info in ipairs(build.acts or {}) do if info.level <= lvl then act = a end end
	local quest = build.acts and build.acts[act] and build.acts[act].questPoints or 0
	local extra = (build.calcsTab.mainOutput or {}).ExtraPoints or 0
	return lvl - 1 + quest + extra, act
end
-- 0.1.77: escolha do atributo de cada nó "Attribute" (o .build não traz): pelo que falta para os requisitos de gemas e
-- itens (Leandro 17/12). Um nó por vez: o atributo com mais falta; sem falta, o mais exigido. Devolve a contagem.
local ATTR_STAT = { Strength = "Str", Dexterity = "Dex", Intelligence = "Int" }
local function escolherAtributos()
	local spec = build.spec
	local lista = {}
	for id, n in pairs(spec.allocNodes) do if n.isAttribute and n.options then lista[#lista + 1] = id end end
	table.sort(lista)
	local conta = { Str = 0, Dex = 0, Int = 0 }
	for _, id in ipairs(lista) do
		local o = runCalc().player.output
		local node = spec.nodes[id]
		local melhor, mv, mr
		for idx, opt in ipairs(node.options or {}) do
			local st = ATTR_STAT[opt.name]
			if st then
				local falta = (o["Req" .. st] or 0) - (o[st] or 0)
				local req = o["Req" .. st] or 0
				if not melhor or falta > mv or (falta == mv and req > mr) then melhor, mv, mr = idx, falta, req end
			end
		end
		if melhor then
			spec:SwitchAttributeNode(id, melhor)
			spec:BuildAllDependsAndPaths()
			build.buildFlag = true
			local st = ATTR_STAT[node.options[melhor].name]
			conta[st] = conta[st] + 1
		end
	end
	return conta, #lista
end
function commands.from_planner(p)
	local nivelPedido = tonumber(p.level)
	local nivel = math.floor(nivelPedido or 100)
	local function vale(li) return type(li) ~= "table" or ((li[1] or 1) <= nivel and nivel <= (li[2] or 100)) end
	local faltam, avisos = {}, {}
	buildLoaded = false
	C2.carga.limpar()
	newBuild()
	finishLoad()
	local spec = build.spec
	local porStr = {}
	for id, node in pairs(spec.nodes) do if node.stringId then porStr[node.stringId] = id end end
	local hashes, sets, visto = {}, {}, {}
	-- 0.1.91 (P5): a árvore do arquivo termina no 1º nó repetido. O que vem depois é outra lista que o arquivo não
	-- diz o que é (no guia Endgame do Raxx: 44 nós, 22 novos, e o arquivo também traz arma do conjunto II). Ela não
	-- entra na árvore: volta em segundaLista, com aviso. Nó com weapon_set (campo do formato) entra no conjunto dele.
	local segunda, fimDaArvore = {}, false
	for _, ps in ipairs(p.passives or {}) do
		local id = porStr[ps.id]
		if id then
			if visto[id] and not ps.weapon_set then fimDaArvore = true end
			if fimDaArvore then
				if not visto[id] then
					local n = spec.nodes[id]
					segunda[#segunda + 1] = { id = id, nome = n and (n.dn or n.name) or tostring(id) }
					visto[id] = true
				end
			else
				-- 0.1.113: o arquivo repete no conjunto de armas os nós da árvore comum que ficam no caminho dele. Vale o 1º
				-- registro: nó comum continua comum (virando só do conjunto, o resto da árvore se soltava). Conferido no guia
				-- Explosive Bleed: assim cada conjunto fecha no limite de 30 pontos.
				if not visto[id] then
					visto[id] = true; hashes[#hashes + 1] = id
					if ps.weapon_set then sets[id] = ps.weapon_set end
				end
			end
		else faltam[#faltam + 1] = "nó da árvore " .. tostring(ps.id) end
	end
	local asc = p.ascendancy
	assert(type(asc) == "string" and spec.tree.internalAscendNameMap[asc], "ascensão desconhecida: " .. tostring(asc))
	spec:ImportFromNodeList(asc, nil, nil, 0, hashes, sets, {}, {}, nil)
	spec:BuildAllDependsAndPaths()
	-- o PoB tira os nós que não se ligam ao resto da árvore (guia feito em outra versão da árvore, por exemplo)
	-- 0.1.77: o .build é um plano (documentação da GGG: nós "visíveis na árvore", sem exigir ligação). A árvore da etapa
	-- é o que se liga ao início da classe (regra do jogo); o resto o guia marca para depois.
	local planejados = {}
	for _, id in ipairs(hashes) do
		local n = spec.nodes[id]
		if n and not spec.allocNodes[id] and n.type ~= "ClassStart" and n.type ~= "AscendClassStart" then planejados[#planejados + 1] = { id = id, nome = n.dn or n.name or tostring(id) } end
	end
	-- nível automático: o menor em que os pontos da árvore da etapa cabem (conta de pontos e missões do PoB)
	local nivelAuto
	if not nivelPedido then
		local usados = treePoints().used
		for l = 1, 100 do if pontosDoNivel(l) >= usados then nivelAuto = l; break end end
		nivel = nivelAuto or 100
		if not nivelAuto then avisos[#avisos + 1] = string.format("A árvore desta etapa usa %d pontos, mais do que o nível 100 dá.", usados) end
	end
	pcall(commands.set_config, { name = "enemyIsBoss", value = "None" })
	C2.missoes.nova, C2.missoes.ultima = false, nil
	commands.set_level({ level = nivel })
	-- o formato .build não traz as recompensas de missão: entram as que o nível da etapa já alcança
	pcall(C2.missoes.converter, nivel)
	if C2.missoes.ultima and #(C2.missoes.ultima.nos or {}) > 0 then avisos[#avisos + 1] = string.format("Recompensas de missão (espírito, vida, resistências): o arquivo .build não traz; o app pôs as de linha fixa das áreas até o nível %d.", nivel) end
	local porGame = {}
	for k, gd in pairs(data.gems) do porGame[k] = k; if gd.gameId then porGame[gd.gameId] = k end end
	local function gema(id)
		local k = porGame[id] or porGame[(tostring(id):gsub("/Gem/", "/Gems/"))]
		if not k then faltam[#faltam + 1] = "gema " .. tostring(id); return nil end
		return { id = k, level = gemUseLevel(data.gems[k], nivel) or 1, quality = 0 }
	end
	local ordemGuia = {} -- gema ativa de cada skill do arquivo, na ordem do autor (o índice do grupo muda com itens)
	for _, sk in ipairs(p.skills or {}) do
		if vale(sk.level_interval) then
			local gems = {}
			local g = gema(sk.id)
			if g then gems[1] = g end
			for _, su in ipairs(sk.support_skills or {}) do
				if vale(su.level_interval) then local x = gema(su.id); if x then gems[#gems + 1] = x end end
			end
			if #gems > 0 then
				local ok, err = pcall(commands.gem_group_set, { gems = gems })
				if not ok then faltam[#faltam + 1] = "grupo de " .. tostring(sk.id) .. ": " .. tostring(err)
				elseif g then ordemGuia[#ordemGuia + 1] = g.id end
			end
		end
	end
	local function semLinha(err) return (tostring(err):gsub("^.-:%d+: ", "")) end
	local unicosNoMeio = {}
	-- cinto antes dos amuletos (o cinto dá os encaixes de amuleto)
	local itens = {}
	for i, it in ipairs(p.inventory_slots or {}) do itens[#itens + 1] = { i = i, it = it } end
	table.sort(itens, function(a, b)
		local ca, cb = a.it.inventory_id == "Charm1" and 1 or 0, b.it.inventory_id == "Charm1" and 1 or 0
		if ca ~= cb then return ca < cb end
		return a.i < b.i
	end)
	for _, e in ipairs(itens) do
		local it = e.it
		if vale(it.level_interval) then
			local raw, nome
			if type(it.unique_name) == "string" and it.unique_name ~= "" then
				nome = it.unique_name
				raw = unicoPeloNome(nome)
				if raw then unicosNoMeio[#unicosNoMeio + 1] = nome
				else faltam[#faltam + 1] = "único " .. nome .. ": não está nos dados do PoB" end
			elseif type(it.additional_text) == "string" then
				local linhas = {}
				for l in it.additional_text:gmatch("[^\n]+") do linhas[#linhas + 1] = (l:gsub("^%s*%d+%.%s*", "")) end
				nome = table.remove(linhas, 1)
				raw = #linhas > 0 and ("Rarity: Rare\nItem do guia\n" .. nome .. "\n" .. table.concat(linhas, "\n") .. "\n") or ("Rarity: Normal\n" .. nome .. "\n")
			else
				faltam[#faltam + 1] = "parte " .. tostring(it.inventory_id) .. ": o arquivo não traz o item"
			end
			if raw then
				local cand = SLOTS_VARIOS[it.inventory_id] or (SLOT_PLANNER[it.inventory_id] and { SLOT_PLANNER[it.inventory_id] })
				-- frascos e amuletos vêm todos como Flask1/Charm1; slot_x diz a posição. Tenta essa primeiro e depois as
				-- outras livres (o PoB só aceita vida no Frasco 1 e mana no Frasco 2, e o guia às vezes troca a ordem)
				local x = tonumber(it.slot_x)
				if SLOTS_VARIOS[it.inventory_id] and x and cand[x + 1] then
					local ord = { cand[x + 1] }
					for _, c in ipairs(cand) do if c ~= cand[x + 1] then ord[#ord + 1] = c end end
					cand = ord
				end
				if not cand then faltam[#faltam + 1] = "parte " .. tostring(it.inventory_id) .. " (" .. tostring(nome) .. ")"
				else
					local ok, err = false, "nenhum encaixe livre"
					for _, slot in ipairs(cand) do
						local s = build.itemsTab.slots[slot]
						local livre = s and not build.itemsTab.items[s.selItemId]
						if livre or #cand == 1 then
							ok, err = pcall(commands.equip, { raw = raw, slot = slot })
							if ok then break end
						end
					end
					if not ok then faltam[#faltam + 1] = cand[1]:gsub(" 1$", "") .. " (" .. tostring(nome) .. "): " .. semLinha(err) end
				end
			end
		end
	end
	if #unicosNoMeio > 0 then
		avisos[#avisos + 1] = "Únicos montados pelo nome com os valores no meio da faixa (o guia não diz os valores): " .. table.concat(unicosNoMeio, ", ")
	end
	buildLoaded = true
	local armasCopiadas = C2.plano.completarArmas(sets)
	if #armasCopiadas > 0 then
		avisos[#avisos + 1] = "O arquivo não repete a arma usada em mais de um conjunto: o app pôs as mesmas armas nos conjuntos que ficaram incompletos. Se o guia usa outra, troque pelo Ctrl+C."
	end
	-- skill que um item equipado já dá (ex.: Eternal Screams da Screamcatcher): o arquivo lista a skill com os suportes,
	-- e o app criava um 2º grupo com a mesma gema. No jogo os suportes vão na skill do item. Os suportes do arquivo
	-- passam para o grupo do item, e o grupo repetido sai (senão a build inteira e o empalamento contam a skill 2 vezes).
	refresh()
	do
		local groups = build.skillsTab.socketGroupList
		local doItem = {}
		for _, g in ipairs(groups) do
			local a = g.sourceItem and g.gemList and g.gemList[1]
			if a and a.skillId and not doItem[a.skillId] then doItem[a.skillId] = g end
		end
		local movidas = {}
		for gi = #groups, 1, -1 do
			local g = groups[gi]
			local a = not g.source and g.gemList and g.gemList[1]
			local gd = a and a.gemId and data.gems[a.gemId]
			local alvo = gd and doItem[gd.grantedEffectId]
			if alvo and not alvo.noSupports then
				for i = 2, #g.gemList do alvo.gemList[#alvo.gemList + 1] = g.gemList[i] end
				build.skillsTab:ProcessSocketGroup(alvo)
				table.remove(groups, gi)
				if build.mainSocketGroup > gi then build.mainSocketGroup = build.mainSocketGroup - 1
				elseif build.mainSocketGroup == gi then build.mainSocketGroup = 1 end
				movidas[#movidas + 1] = gd.name
			end
		end
		if #movidas > 0 then
			refresh()
			avisos[#avisos + 1] = "Skill que o item já dá (" .. table.concat(movidas, ", ") .. "): os suportes do guia foram para a skill do item, sem grupo repetido."
		end
	end
	local conta, nAttr = escolherAtributos()
	if nAttr > 0 then
		avisos[#avisos + 1] = string.format("O guia não diz o atributo dos %d nós de atributo; o app escolheu pelo que falta para os requisitos de gemas e itens: Força %d, Destreza %d, Inteligência %d.", nAttr, conta.Str, conta.Dex, conta.Int)
	end
	-- pontos: o guia pode usar mais do que o nível dá
	local pts = treePoints()
	local nivelMinimo
	if nivelPedido and pts.used > pts.levelMax then
		for l = nivel + 1, 100 do if pontosDoNivel(l) >= pts.used then nivelMinimo = l; break end end
		avisos[#avisos + 1] = string.format("A árvore do guia usa %d pontos, e o nível %d dá %d (conta do PoB).%s", pts.used, nivel, pts.levelMax,
			nivelMinimo and (" Ela cabe a partir do nível " .. nivelMinimo .. ".") or " Ela não cabe em nenhum nível.")
	end
	-- penalidade de resistência pelo ato do nível (atos e níveis de área dos dados do PoB; valores da Configuração do PoB)
	local _, ato = pontosDoNivel(nivel)
	local maxAtos = build.maxActs or 7
	local pen = ato >= maxAtos and -60 or math.max(-60, -10 * (ato - 1))
	pcall(commands.set_config, { name = "resistancePenalty", value = pen })
	avisos[#avisos + 1] = string.format("Penalidade de resistência %d%% (%s no nível %d, pela conta de atos do PoB).", pen, ato >= maxAtos and "fim de jogo" or ("ato " .. ato), nivel)
	local foraDoUm = C2.plano.escolherConjunto(sets)
	if #foraDoUm > 0 then
		local t = {}
		for _, x in ipairs(foraDoUm) do t[#t + 1] = string.format("%s (conjunto %d)", x.nome, x.conjunto) end
		avisos[#avisos + 1] = "O arquivo não diz em que conjunto de armas cada habilidade é usada: o app pôs cada uma no conjunto em que o PoB dá mais dano. Fora do conjunto 1: " .. table.concat(t, ", ") .. "."
	end
	-- habilidade principal: a de maior DPS do PoB entre os grupos do guia. Confere escolhendo de verdade: algumas
	-- ativas de suporte (ex.: Living Bolt do Living Lightning) mostram número na lista e ficam sem DPS como principal.
	local sk = commands.skills()
	local cands = {}
	for _, g in ipairs(sk.groups) do
		for _, a in ipairs(g.actives) do
			if type(a.CombinedDPS) == "number" and a.CombinedDPS >= 1 and a.CombinedDPS < math.huge then cands[#cands + 1] = { group = g.index, active = a.index, dps = a.CombinedDPS, name = a.name } end
		end
	end
	table.sort(cands, function(x, y) return x.dps > y.dps end)
	local antes = { group = build.mainSocketGroup, active = build.skillsTab.socketGroupList[build.mainSocketGroup] and build.skillsTab.socketGroupList[build.mainSocketGroup].mainActiveSkill }
	-- 0.1.91 (P5): a principal é a 1ª skill do arquivo que dá dano (ordem do autor; no Raxx, o Entangle). O maior DPS
	-- do PoB escolhia errado (Bone Shrapnel: golpe único contado como DPS). Sem skill do arquivo com dano: maior DPS.
	local escolhida, motivo
	local porGrupo = {}
	for _, c in ipairs(cands) do if not porGrupo[c.group] then porGrupo[c.group] = c end end
	local grupoDaGema = {}
	for gi, g in ipairs(build.skillsTab.socketGroupList) do
		if not g.source and g.gemList and g.gemList[1] and g.gemList[1].gemId and not grupoDaGema[g.gemList[1].gemId] then grupoDaGema[g.gemList[1].gemId] = gi end
	end
	for _, gid in ipairs(ordemGuia) do
		local c = grupoDaGema[gid] and porGrupo[grupoDaGema[gid]]
		if c then
			local sm = commands.set_main_skill({ group = c.group, active = c.active })
			local v = sm.stats and sm.stats.CombinedDPS
			if type(v) == "number" and v > 0 then escolhida = c; motivo = "a primeira skill do guia que dá dano"; break end
		end
	end
	if not escolhida then
		for _, c in ipairs(cands) do
			local sm = commands.set_main_skill({ group = c.group, active = c.active })
			local v = sm.stats and sm.stats.CombinedDPS
			if type(v) == "number" and v > 0 then escolhida = c; motivo = "a de maior DPS no PoB entre as do guia"; break end
		end
	end
	-- papéis (0.1.77): dano de cada habilidade pelo PoB; "área" pela etiqueta Area da habilidade (dados do jogo no PoB)
	local papeis = {}
	for _, c in ipairs(cands) do
		local g = build.skillsTab.socketGroupList[c.group]
		local sk = g and g.displaySkillList and g.displaySkillList[c.active]
		local ge = sk and sk.activeEffect and sk.activeEffect.grantedEffect
		local area = ge and ge.skillTypes and ge.skillTypes[SkillType.Area] and true or false
		papeis[#papeis + 1] = { nome = c.name, dps = c.dps, area = area, principal = escolhida and c.group == escolhida.group and c.active == escolhida.active or false }
	end
	if escolhida then
		avisos[#avisos + 1] = "Habilidade principal: " .. tostring(escolhida.name) .. " (" .. motivo .. "). Troque na aba Habilidades se o guia usar outra."
	elseif antes.group and build.skillsTab.socketGroupList[antes.group] then
		commands.set_main_skill(antes)
	end
	-- 0.1.91 (P5): o que o formato .build não traz, para a pessoa completar (único/joia só por Ctrl+C ou trade)
	if #segunda > 0 then
		local temSwap = false
		for _, it in ipairs(p.inventory_slots or {}) do if it.inventory_id == "Weapon2" or it.inventory_id == "Offhand2" then temSwap = true end end
		if next(sets) then temSwap = false end -- os nós de cada conjunto já vieram marcados no arquivo
		avisos[#avisos + 1] = string.format("O arquivo traz uma 2ª lista de nós depois da árvore (%d nós novos) sem dizer o que é%s. Ela ficou fora da árvore.",
			#segunda, temSwap and "; o guia também tem arma no conjunto II, então pode ser a árvore desse conjunto" or "")
	end
	local encaixesVazios = 0
	for id, n in pairs(spec.allocNodes) do
		if n.type == "Socket" and not (spec.jewels and spec.jewels[id] and spec.jewels[id] ~= 0) then encaixesVazios = encaixesVazios + 1 end
	end
	if encaixesVazios > 0 then
		avisos[#avisos + 1] = string.format("%d encaixe(s) de joia da árvore sem joia: o arquivo .build não traz joias. Coloque pelo Ctrl+C da joia.", encaixesVazios)
	end
	avisos[#avisos + 1] = "O arquivo .build não traz unção do amuleto, joias nem nível de gema acima do que o personagem usa (+nível de itens e joias). Se o guia usa, coloque pelo Ctrl+C do item."
	local pf = treePoints()
	if pf.ascUsed > 0 and pf.ascUsed < pf.ascMax then
		avisos[#avisos + 1] = string.format("Ascensão com %d de %d pontos: o guia não marca o resto.", pf.ascUsed, pf.ascMax)
	end
	local xml = commands.export_xml().xml
	return { xml = xml, faltam = faltam, avisos = avisos, nivelMinimo = nivelMinimo, nivel = nivel, nivelAuto = nivelAuto ~= nil,
		planejados = planejados, segundaLista = segunda, papeis = papeis, pontos = pf }
end

-- Todos os nós que dá para pegar ou tirar (árvore normal e a ascensão atual), com o estado de agora.
function commands.tree_state()
	requireBuild()
	local spec = build.spec
	local asc = spec.curAscendClassName
	local nodes = {}
	for id, node in pairs(spec.nodes) do
		if treeNodeOk(node, asc) then
			local attr
			if node.isAttribute and node.alloc then
				for i, o in ipairs(node.options or {}) do if o.dn == node.dn then attr = i end end
			end
			nodes[#nodes + 1] = { id = id, name = node.dn or node.name, type = node.type, stats = node.isAttribute and not node.alloc and {} or node.sd or {},
				alloc = node.alloc and true or false, dist = (not node.alloc and node.path) and node.pathDist or nil,
				attribute = node.isAttribute and true or nil, attr = attr, ascendancy = node.ascendancyName and true or nil,
				weaponSet = (node.alloc and node.allocMode and node.allocMode > 0) and node.allocMode or nil }
			-- simplificação 24/12: posição no desenho da árvore e ligações, para a tela mostrar o caminho
			local nn = nodes[#nodes]
			if type(node.x) == "number" and type(node.y) == "number" then nn.x = math.floor(node.x + 0.5); nn.y = math.floor(node.y + 0.5) end
			local links = {}
			for _, l in ipairs(node.linked or {}) do if l.id and l.id > id then links[#links + 1] = l.id end end
			if #links > 0 then nn.links = links end
		end
	end
	table.sort(nodes, function(a, b) return a.id < b.id end)
	local attrs = {}
	for _, n in pairs(spec.nodes) do
		if n.isAttribute and n.options then
			-- liberada = o PoB deixa escolher agora (as 3 da 1.0.1 pedem o nó que libera)
			for i, o in ipairs(n.options) do attrs[i] = { name = o.dn or o.name, stats = o.sd or {}, liberada = attrOptionUnlocked(spec, o) } end
			break
		end
	end
	return { points = treePoints(), nodes = nodes, attributes = attrs }
end

-- E1: versão da árvore da build e a mais nova que o PoB tem (build salva na 0.5 fica na árvore 0.5 até converter).
function commands.tree_version()
	requireBuild()
	return { atual = build.spec.treeVersion, ultima = latestTreeVersion }
end

-- Passa a build para a árvore mais nova (como o botão "Convert" do PoB) e devolve o resumo com os nós que se perderam
-- na troca (nós que não existem mais na árvore nova).
function commands.tree_convert()
	requireBuild()
	local de, ultima = build.spec.treeVersion, latestTreeVersion
	local perdidos = {}
	if de ~= ultima then
		local antes = {}
		for id, node in pairs(build.spec.allocNodes) do
			if node.type ~= "ClassStart" and node.type ~= "AscendClassStart" then antes[id] = node.dn or node.name end
		end
		-- com o nível automático, o PoB recalcula o nível pelos pontos gastos: sem os nós perdidos o personagem
		-- "cairia" de nível. O nível do personagem não muda com a árvore: fica o de antes.
		local nivel = build.characterLevel
		build.treeTab:ConvertToVersion(ultima, true, false)
		build.buildFlag = true
		runCallback("OnFrame")
		if build.characterLevel ~= nivel then commands.set_level({ level = nivel }) end
		for id, nome in pairs(antes) do
			if not build.spec.allocNodes[id] then perdidos[#perdidos + 1] = { id = id, name = nome } end
		end
		table.sort(perdidos, function(a, b) return a.id < b.id end)
	end
	local res = commands.summary()
	res.conversao = { de = de, para = ultima, perdidos = perdidos }
	return res
end

-- E1: skill que exige cargas para usar (Spell Totem: "active_skill_requires_X_power_or_endurance_charges" = 3, dado do
-- jogo em Data/Skills). O PoB não confere essa exigência. Nós da árvore cujo texto tira a exigência ("No Charge
-- requirement for placing Totems", Ancestral Bond) liberam; os pegos voltam em `nos` (o app trava esses nós).
function commands.exige_cargas(p)
	requireBuild()
	local out = { skills = {}, nos = {}, candidatos = {} }
	local groups = build.skillsTab.socketGroupList
	for _, t in ipairs(validTracks(p)) do
		for _, gem in ipairs(groups[t.group].gemList or {}) do
			local ge = gem.gemData and gem.gemData.grantedEffect
			if gem.enabled ~= false and ge and ge.skillTypes and ge.skillTypes[SkillType.RequiresCharges] then
				for _, set in pairs(ge.statSets or {}) do
					for _, cs in ipairs(set.constantStats or {}) do
						if cs[1] == "active_skill_requires_X_power_or_endurance_charges" then
							out.skills[#out.skills + 1] = { group = t.group, skill = ge.name, cargas = cs[2] }
						end
					end
				end
			end
		end
	end
	if #out.skills == 0 then return out end
	for id, node in pairs(build.spec.nodes) do
		for _, line in ipairs(node.sd or {}) do
			if line:match("^No Charge requirement") then
				if node.alloc then out.nos[#out.nos + 1] = id else out.candidatos[#out.candidatos + 1] = { id = id, name = node.dn or node.name } end
				break
			end
		end
	end
	table.sort(out.nos)
	table.sort(out.candidatos, function(a, b) return a.id < b.id end)
	return out
end

-- Cópia de um nó de atributo com a opção escolhida (como SwitchAttributeNode, sem gravar na build).
local function attrCopy(node, idx)
	local nn = copyTableSafe(build.spec.tree.nodes[node.id], true, true)
	build.spec:ReplaceNode(nn, nn.options[idx])
	build.spec.tree:ProcessStats(nn)
	return nn
end

-- O que muda ao pegar (com o caminho) ou tirar (com o que depende) cada nó. Nó de atributo ainda não pego: uma
-- linha por escolha; os nós de atributo do caminho ficam com a mesma escolha, como faz o PoB ao pegar.
function commands.tree_gains(p)
	requireBuild()
	local spec = build.spec
	local asc = spec.curAscendClassName
	local tracks = validTracks(p)
	local base = runCalc()
	local res = { before = pickStats(base.player.output), beforeDps = dpsPorSkill(tracks), nodes = {}, potencial = Pot.on }
	-- 0.1.91 (P1): fontes da build calculadas uma vez só (para o "depende de X" de cada nó)
	local fontesCache
	local function fontesPot() if fontesCache == nil then fontesCache = Pot.fontes(base) end return fontesCache end
	local ids = p.ids or {}
	assert(#ids <= 60, "no máximo 60 nós por vez")
	for _, rid in ipairs(ids) do
		local id = tonumber(rid)
		local node = id and spec.nodes[id]
		if node and treeNodeOk(node, asc) then
			if node.alloc then
				local rem, n, nAsc, dep = {}, 0, 0, {}
				for _, d in ipairs(node.depends or {}) do
					if d.alloc then
						rem[d] = true
						if d.type ~= "ClassStart" and d.type ~= "AscendClassStart" and d.isFreeAllocate == nil then
							if d.ascendancyName then
								if not d.isMultipleChoiceOption then nAsc = nAsc + 1 end
							else n = n + 1 end
						end
						if d ~= node then dep[#dep + 1] = d.id end
					end
				end
				table.sort(dep)
				local ov = { removeNodes = rem }
				-- dependents = ids (a tela dá o nome em pt ou o efeito)
				res.nodes[#res.nodes + 1] = { id = id, op = "remove", refund = n, refundAsc = nAsc, dependents = dep,
					after = pickStats(runCalc(ov).player.output), dps = dpsPorSkill(tracks, ov) }
			elseif node.path and node.pathDist then
				local opts = { false }
				if node.isAttribute and node.options then
					opts = {}
					for i2, o in ipairs(node.options) do if attrOptionUnlocked(spec, o) then opts[#opts + 1] = i2 end end
				end
				for _, idx in ipairs(opts) do
					local add, path = {}, {}
					for _, n in ipairs(node.path) do
						local pick = n
						if n.isAttribute and n.options then pick = attrCopy(n, idx or spec.attributeIndex or 1) end
						add[pick] = true
						if n ~= node then path[#path + 1] = n.id end
					end
					local ov = { addNodes = add }
					res.nodes[#res.nodes + 1] = { id = id, op = "add", attr = idx or nil, pathAttr = idx or spec.attributeIndex or 1, cost = node.pathDist, path = path,
						after = pickStats(runCalc(ov).player.output), dps = dpsPorSkill(tracks, ov), depende = Pot.dependeDe(node.modList, fontesPot) }
				end
			end
		end
	end
	return res
end

function commands.tree_alloc(p)
	requireBuild()
	local spec = build.spec
	local node = spec.nodes[tonumber(p.id) or -1]
	assert(node and treeNodeOk(node, spec.curAscendClassName), "nó desconhecido")
	assert(not node.alloc, "o nó já está pego")
	assert(node.path, "o nó não se liga à árvore")
	local idx = tonumber(p.attr)
	if node.isAttribute then
		assert(idx and node.options and node.options[idx], "escolha o atributo do nó")
		assert(attrOptionUnlocked(spec, node.options[idx]), "atributo travado: falta pegar o nó que libera")
		spec:SwitchAttributeNode(node.id, idx)
	end
	-- a escolha também vale para os nós de atributo do caminho (o PoB usa spec.attributeIndex ao pegar)
	if idx then
		assert(idx >= 1 and idx <= 6, "atributo desconhecido")
		spec.attributeIndex = idx
	end
	spec:AllocNode(node)
	return refresh()
end

-- Fase 15a: árvore automática, um passo por vez (o app repete enquanto houver pontos). Cada candidato (nó até maxDist
-- pontos, com o caminho; nós de atributo do caminho com cada uma das 3 escolhas) é calculado pelo PoB. Enquanto houver
-- meta de defesa faltando, vence quem mais diminui a falta por ponto; depois, a maior nota por ponto (a mesma da 4b:
-- peso do dano × variação % do dano da skill X + peso da defesa × variação % dos golpes aguentados).
-- E5b: cada meta tem peso (padrão 1), escolhido pela pessoa
local function pesoMeta(metas, k)
	local w = type(metas.pesos) == "table" and tonumber(metas.pesos[k]) or nil
	return w and w >= 0 and w or 1
end
local function faltaMetas(out, metas)
	local f = 0
	local wr = pesoMeta(metas, "res")
	for _, e in ipairs(metas.res or {}) do
		local miss, res = out["Missing" .. e .. "Resist"], out[e .. "Resist"]
		if type(miss) == "number" and type(res) == "number" and miss > 0 then f = f + wr * miss / math.max(1, res + miss) end
	end
	-- mínimos: vida, mana, escudo de energia, dano por segundo da skill X (CombinedDPS do cálculo com X como principal)
	-- e (E5b) tempo de sobrevivência (EHPSurvivalTime)
	for k, key in pairs({ life = "Life", mana = "Mana", es = "EnergyShield", dps = "CombinedDPS", tempo = "EHPSurvivalTime", manaSeg = "SegundosDeMana" }) do
		local alvo, v = tonumber(metas[k]), out[key]
		if alvo and alvo > 0 and type(v) == "number" and v < alvo then f = f + pesoMeta(metas, k) * (alvo - v) / alvo end
	end
	-- E5b: spirit livre mínimo (pode ser 0: "nunca negativo"); a falta é em fração de 100 de spirit ou do alvo
	local sp, v = tonumber(metas.spirit), out.SpiritUnreserved
	if sp and sp >= 0 and type(v) == "number" and v < sp then f = f + pesoMeta(metas, "spirit") * (sp - v) / math.max(100, sp) end
	return f
end
-- cálculo com a skill X como principal (a primeira das escolhidas)
local function calcComX(tracks, ov)
	local o = {}
	for k, v in pairs(ov or {}) do o[k] = v end
	local X = tracks[1]
	if X then
		o.mainSocketGroup = X.group
		return withSkill(X, function() return runCalc(o) end)
	end
	return runCalc(o)
end
-- falta dos requisitos de atributo (o PoB soma gemas, itens e nós em output.Req<Atributo>). No jogo, gema com
-- requisito que falta cai de nível; o PoB só avisa. Por isso o requisito conta como meta (metas.req).
local function faltaReq(out)
	local f = 0
	for _, a in ipairs({ "Str", "Dex", "Int" }) do
		local req, v = out["Req" .. a], out[a]
		if type(req) == "number" and type(v) == "number" and req > 0 and v < req then f = f + (req - v) / req end
	end
	return f
end
-- falta usada pela árvore (automática, trocas e solver): metas + requisito de atributo quando pedido
local function faltaArvore(out, metas)
	return faltaMetas(out, metas) + (metas.req and faltaReq(out) or 0)
end
local function pctOf(b, a)
	if type(b) ~= "number" or type(a) ~= "number" or b <= 0 then return nil end
	return (a - b) / b * 100
end
local function notaOf(dano, defesa, pesos)
	local wd, wf = tonumber(pesos.dano) or 0.5, tonumber(pesos.defesa) or 0.5
	local temD, temF = dano ~= nil and wd > 0, defesa ~= nil and wf > 0
	if temD and temF then return wd * dano + wf * defesa end
	if temD then return dano end
	if temF then return defesa end
	return nil
end

-- varredura por mecânica: as funções ficam mais abaixo (perto dos pacotes); a árvore automática usa varredura.nosAlvo
local varredura = {}

function commands.tree_auto_step(p)
	requireBuild()
	local spec = build.spec
	local tracks = validTracks(p)
	local metas = p.metas or {}
	local pesos = p.pesos or {}
	local budget = math.floor(tonumber(p.budget) or 0)
	-- p.asc: só nós da ascensão atual, com os pontos de ascensão (budget) que a pessoa diz ter
	local asc = p.asc and spec.curAscendClassName or nil
	if p.asc and (not asc or asc == "None") then return { done = true, reason = "a build não tem ascensão" } end
	local maxDist = math.min(math.max(1, math.floor(tonumber(p.maxDist) or 4)), 6)
	if budget < 1 then return { done = true, reason = "sem pontos" } end
	-- tudo com a skill X como principal (um cálculo por candidato dá o dano de X, os golpes e as metas)
	local X = tracks[1]
	local function calc(ov)
		local o = {}
		for k, v in pairs(ov or {}) do o[k] = v end
		if X then
			o.mainSocketGroup = X.group
			return withSkill(X, function() return runCalc(o) end)
		end
		return runCalc(o)
	end
	local base = calc()
	local bOut = base.player.output
	local bX = bOut.CombinedDPS
	local bF, bHitsA = focoDe(bOut), defesaDe(bOut)
	local bFalta = faltaArvore(bOut, metas)
	local granted = base.grantedPassives or {}
	-- 1ª passada: cada caminho com os nós de atributo na escolha atual do PoB (spec.attributeIndex, como o PoB pega);
	-- 2ª passada: os 20 melhores que têm nó de atributo são refeitos com as outras duas escolhas.
	local cur = spec.attributeIndex or 1
	local cache, best, bestMeta, nCand = {}, nil, nil, 0
	local function metaSc(c) return c and (bFalta - c.falta) / c.cost end
	local function eval(id, node, idx)
		local add, key = {}, {}
		for _, n in ipairs(node.path) do
			add[(idx and n.isAttribute and n.options) and attrCopy(n, idx) or n] = true
			key[#key + 1] = tostring(n.id)
		end
		table.sort(key)
		local k = table.concat(key, ",") .. "|" .. tostring(idx)
		if cache[k] then return cache[k] end
		local out = calc({ addNodes = add }).player.output
		local nota = notaOf(pctFoco(bF, out), pctOf(bHitsA, defesaDe(out)), pesos)
		local c = { id = id, attr = idx or nil, cost = node.pathDist, nota = nota, falta = faltaArvore(out, metas) }
		cache[k] = c
		nCand = nCand + 1
		if nota and (not best or nota / c.cost > best.nota / best.cost or (nota / c.cost == best.nota / best.cost and id < best.id)) then best = c end
		if bFalta > 0 and bFalta - c.falta > 1e-9 then
			local sc, bsc = metaSc(c), metaSc(bestMeta)
			if not bestMeta or sc > bsc or (sc == bsc and ((c.nota or -1e9) > (bestMeta.nota or -1e9) or ((c.nota or -1e9) == (bestMeta.nota or -1e9) and c.id < bestMeta.id))) then bestMeta = c end
		end
		return c
	end
	local comAttr = {}
	local function scan(lo, hi)
	for id, node in pairs(spec.nodes) do
		if not node.alloc and not (node.isQuestReward or node.isFreeAllocate) and node.path and node.pathDist and node.pathDist >= lo and node.pathDist <= math.min(hi, budget)
			and ((asc and node.ascendancyName == asc and node.type ~= "AscendClassStart") or (not asc and not node.ascendancyName))
			and not granted[id] and node.type ~= "ClassStart" and node.type ~= "Socket"
			and (node.isAttribute or (node.sd and #node.sd > 0)) then
			local temAttr = false
			for _, n in ipairs(node.path) do if n.isAttribute then temAttr = true end end
			local c = eval(id, node, temAttr and cur or false)
			if temAttr then comAttr[#comAttr + 1] = c end
		end
	end
	end
	scan(1, maxDist)
	-- varredura por mecânica (Leandro 18/12): notáveis e chaves que tocam as mecânicas da skill X entram também quando
	-- estão mais longe que o alcance pedido (até 10 pontos), medidos pelo caminho inteiro e divididos pelo custo como
	-- os outros; sem isso um notável de veneno a 6 pontos nunca era olhado
	local viaVarredura = {}
	if p.varredura and not asc and X then
		for _, id in ipairs(varredura.nosAlvo(tracks, math.min(budget, 10))) do
			local node = spec.nodes[id]
			if node.pathDist > maxDist and not granted[id] then
				local temAttr = false
				for _, n in ipairs(node.path) do if n.isAttribute then temAttr = true end end
				local c = eval(id, node, temAttr and cur or false)
				viaVarredura[id] = true
				if temAttr then comAttr[#comAttr + 1] = c end
			end
		end
	end
	-- meta faltando e nenhum nó perto ajuda: olha mais longe (até 6 pontos) antes de gastar pela nota
	local longe = false
	if bFalta > 0 and not bestMeta and maxDist < 6 then
		scan(maxDist + 1, 6)
		longe = bestMeta ~= nil
		if not bestMeta then
			-- os de longe não ajudam: não entram na escolha pela nota (fica só o que estava no alcance pedido)
			best = nil
			for _, c in pairs(cache) do
				if (c.cost <= maxDist or viaVarredura[c.id]) and c.nota and (not best or c.nota / c.cost > best.nota / best.cost or (c.nota / c.cost == best.nota / best.cost and c.id < best.id)) then best = c end
			end
		end
	end
	local function score(c)
		if bFalta > 0 then return (bFalta - c.falta) / c.cost end
		return (c.nota or -1e9) / c.cost
	end
	table.sort(comAttr, function(a, b) local sa, sb = score(a), score(b); return sa > sb or (sa == sb and a.id < b.id) end)
	for i = 1, math.min(20, #comAttr) do
		local c = comAttr[i]
		-- as 6 opções da 1.0.1 (Dano/Defesas/Eficiência de custo só com o nó que libera, ex.: Traveller's Wisdom)
		-- as opções são as do nó de atributo do caminho (o destino quase nunca é um deles)
		local opcoes = {}
		for _, n in ipairs(spec.nodes[c.id].path) do if n.isAttribute and n.options then opcoes = n.options; break end end
		for idx, o in ipairs(opcoes) do if idx ~= cur and attrOptionUnlocked(spec, o) then eval(c.id, spec.nodes[c.id], idx) end end
	end
	local pick, modo = bestMeta, "meta"
	if not pick then
		modo = "nota"
		pick = best
		if not pick or pick.nota <= 1e-9 then
			return { done = true, reason = bFalta > 0 and "meta sem nó que ajude e nenhum nó melhora a nota" or "nenhum nó melhora a nota", candidates = nCand, metaFalta = bFalta > 0 }
		end
	end
	local node = spec.nodes[pick.id]
	local pathNodes = {}
	for _, n in ipairs(node.path) do if n ~= node then pathNodes[#pathNodes + 1] = n end end
	local u0, a0 = spec:CountAllocNodes()
	commands.tree_alloc({ id = pick.id, attr = pick.attr })
	local path = {}
	for _, n in ipairs(pathNodes) do if build.spec.nodes[n.id] and build.spec.nodes[n.id].alloc then path[#path + 1] = n.id end end
	local u1, a1 = build.spec:CountAllocNodes()
	-- custo real pela conta do PoB (nó grátis ou opção de escolha não gasta ponto)
	pick.cost = asc and (a1 - a0) or (u1 - u0)
	local after = runCalc()
	local pn = build.spec.nodes[pick.id]
	return { done = false, id = pick.id, name = pn and pn.dn or nil, attr = pick.attr, cost = pick.cost, path = path, modo = modo, nota = pick.nota, longe = longe or nil,
		varredura = viaVarredura[pick.id] or nil,
		semMetaPerto = (modo == "nota" and bFalta > 0) or nil,
		candidates = nCand, metaFalta = faltaArvore(calc().player.output, metas) > 0, after = pickStats(after.player.output), dps = dpsPorSkill(tracks) }
end

function commands.tree_dealloc(p)
	requireBuild()
	local spec = build.spec
	local node = spec.nodes[tonumber(p.id) or -1]
	assert(node and node.alloc, "o nó não está pego")
	assert(node.type ~= "ClassStart" and node.type ~= "AscendClassStart", "o início da classe não sai")
	spec:DeallocNode(node)
	return refresh()
end

-- Troca o atributo de um nó de atributo já pego (como o menu do PoB "Modify Attribute").
function commands.tree_attr(p)
	requireBuild()
	local spec = build.spec
	local node = spec.nodes[tonumber(p.id) or -1]
	assert(node and node.alloc and node.isAttribute, "nó de atributo pego não encontrado")
	local idx = tonumber(p.attr)
	assert(idx and node.options and node.options[idx], "atributo desconhecido")
	assert(attrOptionUnlocked(spec, node.options[idx]), "atributo travado: falta pegar o nó que libera")
	spec:SwitchAttributeNode(node.id, idx)
	spec:BuildAllDependsAndPaths()
	return refresh()
end

-- Fechar requisito de atributo trocando a escolha de um nó de atributo já pego (não gasta ponto). Vale para qualquer
-- build (regra por mecânica, não por skill): cada nó de atributo pego da árvore normal é medido com as outras duas
-- escolhas (o PoB calcula com o nó trocado). Vence quem mais diminui a falta (metas + requisito, metas.req); sem falta,
-- quem sobe a nota acima de 0,05% sem criar falta. Uma troca por chamada, feita de verdade (tree_attr) e conferida.
function commands.tree_attr_step(p)
	requireBuild()
	local spec = build.spec
	local tracks = validTracks(p)
	local metas, pesos = p.metas or {}, p.pesos or {}
	local trava = {}
	for _, id in ipairs(p.lock or {}) do trava[tonumber(id) or -1] = true end
	local bOut = calcComX(tracks).player.output
	local bFalta = faltaArvore(bOut, metas)
	local bF, bHits = focoDe(bOut), defesaDe(bOut)
	local best, n = nil, 0
	local ids = {}
	for id, node in pairs(spec.allocNodes) do
		if node.isAttribute and node.options and not node.ascendancyName and not trava[id] then ids[#ids + 1] = id end
	end
	table.sort(ids)
	for _, id in ipairs(ids) do
		local node = spec.nodes[id]
		local cur
		for i, o in ipairs(node.options) do if o.dn == node.dn then cur = i end end
		for idx = 1, #node.options do
			-- opção travada (Dano/Defesas/Eficiência de custo da 1.0.1 sem o nó que libera): o PoB não troca
			if idx ~= cur and attrOptionUnlocked(spec, node.options[idx]) then
				local out = calcComX(tracks, { removeNodes = { [node] = true }, addNodes = { [attrCopy(node, idx)] = true } }).player.output
				local f = faltaArvore(out, metas)
				local nota = notaOf(pctFoco(bF, out), pctOf(bHits, defesaDe(out)), pesos)
				n = n + 1
				local sc
				if f < bFalta - 1e-9 then sc = 1e6 * (bFalta - f) + (nota or 0)
				elseif f <= bFalta + 1e-9 and nota and nota > 0.05 then sc = nota end
				if sc and (not best or sc > best.sc) then best = { id = id, attr = idx, de = cur, sc = sc, nota = nota, falta = f } end
			end
		end
	end
	if not best then return { done = true, reason = bFalta > 0 and "nenhuma troca de atributo diminui a falta" or "nenhuma troca de atributo melhora a nota", candidates = n, metaFalta = bFalta > 0 } end
	commands.tree_attr({ id = best.id, attr = best.attr })
	local after = calcComX(tracks).player.output
	local pn = build.spec.nodes[best.id]
	return { done = false, id = best.id, name = pn and pn.dn or nil, attr = best.attr, de = best.de, nota = best.nota, modo = best.falta < bFalta - 1e-9 and "meta" or "nota",
		candidates = n, metaFalta = faltaArvore(after, metas) > 0, after = pickStats(runCalc().player.output), dps = dpsPorSkill(tracks) }
end

-- Fase 15b: trocar nós fracos. Tira um nó pego (com o que só se liga por ele) e pega outro com os pontos devolvidos
-- (mais os livres), quando o caminho do novo continua ligado a um nó que fica. A escolha usa o cálculo do PoB com o nó
-- tirado e o caminho somado; depois a troca é feita de verdade (DeallocNode + AllocNode) e medida de novo. Se o número
-- real não melhora, a build volta ao que era e a troca seguinte é tentada.
function commands.tree_swap_step(p)
	requireBuild()
	local spec = build.spec
	local tracks = validTracks(p)
	local metas, pesos = p.metas or {}, p.pesos or {}
	local livres = math.max(0, math.floor(tonumber(p.free) or 0))
	local maxDist = math.min(math.max(1, math.floor(tonumber(p.maxDist) or 3)), 6)
	local maxRem = math.min(math.max(1, math.floor(tonumber(p.maxRemove) or 4)), 8)
	local skip = {}
	for _, k in ipairs(p.skip or {}) do skip[k] = true end
	-- 15e: nós travados (peças-chave) não saem numa troca
	local trava = {}
	for _, id in ipairs(p.lock or {}) do trava[tonumber(id) or -1] = true end
	local X = tracks[1]
	local function calc(ov)
		local o = {}
		for k, v in pairs(ov or {}) do o[k] = v end
		if X then
			o.mainSocketGroup = X.group
			return withSkill(X, function() return runCalc(o) end)
		end
		return runCalc(o)
	end
	local bOut = calc().player.output
	local bFalta = faltaArvore(bOut, metas)
	local bF, bHitsS = focoDe(bOut), defesaDe(bOut)
	local function medir(out)
		return { nota = notaOf(pctFoco(bF, out), pctOf(bHitsS, defesaDe(out)), pesos), falta = faltaArvore(out, metas) }
	end
	-- melhora: com meta faltando, diminuir a falta (sem piorar a nota além de 0); sem meta, nota acima de 0,05%
	local function melhor(m)
		if m.falta > bFalta + 1e-9 then return nil end
		if bFalta > 0 and m.falta < bFalta - 1e-9 then return 1e6 * (bFalta - m.falta) + (m.nota or 0) end
		if m.nota and m.nota > 0.05 then return m.nota end
		return nil
	end
	local cur = spec.attributeIndex or 1
	-- 1) nós que dá para tirar: o conjunto que sai junto custa até maxRem pontos; os de menor perda primeiro
	local rems = {}
	for id, node in pairs(spec.nodes) do
		if node.alloc and not node.ascendancyName and node.type ~= "ClassStart" and node.type ~= "AscendClassStart" and not (node.isQuestReward or node.isFreeAllocate) then
			local set, n = {}, 0
			for _, d in ipairs(node.depends or {}) do
				if d.alloc then
					set[d] = true
					if d.type ~= "ClassStart" and d.isFreeAllocate == nil and not d.ascendancyName then n = n + 1 end
					if d.ascendancyName then n = 99 end
					-- nó de conjunto de arma: o PoB conta esses pontos à parte; tirar e pegar outro no lugar gastaria
					-- ponto da árvore normal (achado na comparação com o solver, 10/12)
					if d.allocMode and d.allocMode > 0 then n = 99 end
				end
			end
			local travado = false
			for d in pairs(set) do if trava[d.id] then travado = true end end
			if n >= 1 and n <= maxRem and not travado then
				local m = medir(calc({ removeNodes = set }).player.output)
				if m.falta <= bFalta + 1e-9 or bFalta > 0 then rems[#rems + 1] = { id = id, set = set, refund = n, nota = m.nota or -1e9, falta = m.falta } end
			end
		end
	end
	table.sort(rems, function(a, b) local x, y = a.nota / a.refund, b.nota / b.refund; return x > y or (x == y and a.id < b.id) end)
	-- 2) nós para pegar, medidos sozinhos (os 40 melhores por nota ou meta por ponto)
	local adds, seen = {}, {}
	local maxCost = math.min(maxDist, maxRem + livres)
	for id, node in pairs(spec.nodes) do
		if not node.alloc and not (node.isQuestReward or node.isFreeAllocate) and node.path and node.pathDist and node.pathDist >= 1 and node.pathDist <= maxCost
			and not node.ascendancyName and node.type ~= "ClassStart" and node.type ~= "Socket" and (node.isAttribute or (node.sd and #node.sd > 0)) then
			local temAttr = false
			for _, n in ipairs(node.path) do if n.isAttribute then temAttr = true end end
			local add = {}
			for _, n in ipairs(node.path) do add[(temAttr and n.isAttribute and n.options) and attrCopy(n, cur) or n] = true end
			local m = medir(calc({ addNodes = add }).player.output)
			adds[#adds + 1] = { id = id, node = node, attr = temAttr and cur or nil, cost = node.pathDist, add = add, nota = m.nota or -1e9, falta = m.falta }
		end
	end
	local function addSc(a) return (bFalta > 0 and (bFalta - a.falta) * 1e6 or 0) + a.nota / a.cost end
	table.sort(adds, function(a, b) local x, y = addSc(a), addSc(b); return x > y or (x == y and a.id < b.id) end)
	-- 3) pares: os 8 tiros mais fracos × os 40 melhores para pegar
	local pares = {}
	for i = 1, math.min(8, #rems) do
		local r = rems[i]
		for j = 1, math.min(40, #adds) do
			local a = adds[j]
			if a.cost <= r.refund + livres and not skip[r.id .. ":" .. a.id] then
				local ponta = a.node.path[#a.node.path]
				local liga = false
				for _, viz in ipairs(ponta and ponta.linked or {}) do
					if viz.alloc and not r.set[viz] then liga = true end
				end
				if liga then
					local sc = melhor(medir(calc({ removeNodes = r.set, addNodes = a.add }).player.output))
					if sc then pares[#pares + 1] = { r = r, a = a, sc = sc } end
				end
			end
		end
	end
	table.sort(pares, function(x, y) return x.sc > y.sc or (x.sc == y.sc and (x.r.id < y.r.id or (x.r.id == y.r.id and x.a.id < y.a.id))) end)
	if #pares == 0 then return { done = true, reason = "nenhuma troca melhora", removals = #rems, adds = #adds } end
	-- 4) faz de verdade o melhor par que melhora de fato
	local snap = build:SaveDB("code")
	for k = 1, math.min(3, #pares) do
		local par = pares[k]
		local removed = {}
		for d in pairs(par.r.set) do if d ~= spec.nodes[par.r.id] then removed[#removed + 1] = d.id end end
		table.sort(removed)
		commands.tree_dealloc({ id = par.r.id })
		local node = build.spec.nodes[par.a.id]
		if node and not node.alloc and node.path and node.pathDist and node.pathDist <= par.r.refund + livres then
			local pathNodes = {}
			for _, n in ipairs(node.path) do if n ~= node then pathNodes[#pathNodes + 1] = n end end
			local u0 = build.spec:CountAllocNodes()
			commands.tree_alloc({ id = par.a.id, attr = par.a.attr })
			-- caminho = o que o PoB pegou de fato (nó no raio de uma joia tipo Intuitive Leap entra sem caminho)
			local path = {}
			for _, n in ipairs(pathNodes) do if build.spec.nodes[n.id] and build.spec.nodes[n.id].alloc then path[#path + 1] = n.id end end
			local m = medir(calc().player.output)
			if melhor(m) then
				local used = build.spec:CountAllocNodes()
				return { done = false, remove = par.r.id, removed = removed, refund = par.r.refund, add = par.a.id, attr = par.a.attr, cost = used - u0, path = path,
					nota = m.nota, metaFalta = m.falta > 0, after = pickStats(runCalc().player.output), dps = dpsPorSkill(tracks), used = used }
			end
		end
		-- não melhorou de fato (ou o caminho mudou): volta ao que era
		local estado = { originalConfig, C2.missoes.ultima, C2.missoes.nova, C2.grupos.vistos, C2.grupos.principal }
		commands.load_xml({ xml = snap })
		-- é a mesma build: o que o app lembra dela (missões da build do zero, Configuração de antes, grupos) continua
		originalConfig, C2.missoes.ultima, C2.missoes.nova, C2.grupos.vistos, C2.grupos.principal = estado[1], estado[2], estado[3], estado[4], estado[5]
		spec = build.spec
	end
	return { done = true, reason = "as trocas previstas não melhoraram no cálculo real" }
end

-- =============================================================================================
-- Fase 15d: suportes e mods de item automáticos para a habilidade X, com as metas e a nota da árvore automática.
-- Tudo pelo PoB. Duas regras a mais que na árvore: (1) os requisitos de atributo das gemas e itens entram como meta
-- (metas.req), porque trocar mods tira atributo; (2) candidato que piora as metas não entra, nem pela nota.
-- Depois de mudar a build: um cálculo no modo principal do PoB (como na tela do PoB). Alguns números só se atualizam
-- nesse modo, por exemplo o requisito de atributo das gemas de suporte (5 por gema de cada cor).
local function recalcPrincipal()
	build.buildFlag = true
	runCallback("OnFrame")
	C2.grupos.religar()
end
local function falta15d(out, metas)
	return faltaArvore(out, metas)
end
local function resultado15d(out, metas, bFalta, bF, bHits, pesos)
	local f = falta15d(out, metas)
	return { falta = f, ganhoMeta = bFalta - f, piora = f > bFalta + 1e-9, nota = notaOf(pctFoco(bF, out), pctOf(bHits, defesaDe(out)), pesos) }
end
local function escolher(cands, bFalta, avaliar, maxEval)
	-- guloso preguiçoso: a nota guardada de um candidato (de um passo anterior) é só a ordem de quem refazer; só vence
	-- quem foi refeito neste passo. Primeiro pela meta (quem mais diminui a falta), depois pela nota.
	local evals = 0
	local function pick(scoreOf)
		while true do
			local best, bestSc
			for _, c in ipairs(cands) do
				local sc = c.r and scoreOf(c.r)
				if sc and (not best or sc > bestSc or (sc == bestSc and c.key < best.key)) then best, bestSc = c, sc end
			end
			if not best then return nil end
			if best.fresh then return best end
			if evals >= maxEval then
				-- limite de cálculos do passo: o melhor entre os refeitos
				local fb, fsc
				for _, c in ipairs(cands) do
					local sc = c.fresh and c.r and scoreOf(c.r)
					if sc and (not fb or sc > fsc or (sc == fsc and c.key < fb.key)) then fb, fsc = c, sc end
				end
				return fb
			end
			avaliar(best)
			evals = evals + 1
		end
	end
	-- r.ganhoMeta = quanto a falta diminui contra a build do passo em que foi calculado; r.piora = aumentou a falta
	if bFalta > 0 then
		local c = pick(function(r) return not r.piora and r.ganhoMeta > 1e-9 and r.ganhoMeta + 1e-6 * (r.nota or 0) or nil end)
		if c then return c, "meta", evals end
	end
	local c = pick(function(r) return not r.piora and r.nota and r.nota > 1e-9 and r.nota or nil end)
	return c, c and "nota" or nil, evals
end
local function gemFamilies(gd)
	local t = {}
	local ge = gd and gd.grantedEffect
	for _, f in ipairs(ge and ge.gemFamily or {}) do t[#t + 1] = f end
	return t
end

-- Suportes: tira os suportes do grupo da habilidade X (a não ser que `keep`) para montar do zero.
function commands.support_auto_prepare(p)
	requireBuild()
	local tracks = validTracks(p)
	local X = tracks[1]
	assert(X, "escolha a habilidade X")
	local g = build.skillsTab.socketGroupList[X.group]
	if g.source then return { fromItem = true, removed = {}, supports = 0 } end
	local removed = {}
	if not p.keep then
		local list = {}
		-- 15e: suportes travados (peças-chave) ficam
		local fica = {}
		for _, id in ipairs(p.keepIds or {}) do fica[id] = true end
		for _, gem in ipairs(g.gemList or {}) do
			if isSupport(gem) and not fica[gem.gemId or ""] then removed[#removed + 1] = { id = gem.gemId, name = gemName(gem) } else list[#list + 1] = gem end
		end
		g.gemList = list
		build.skillsTab:ProcessSocketGroup(g)
		recalcPrincipal()
	end
	local n = 0
	for _, gem in ipairs(g.gemList or {}) do if isSupport(gem) then n = n + 1 end end
	return { removed = removed, supports = n }
end

-- E5c: guardar e voltar a lista de gemas do grupo da X (para comparar dois conjuntos de suportes, ex.: com e sem um
-- suporte de linhagem que só rende sozinho, como o Uhtred's Exodus)
local snapSup = {}
function commands.support_snapshot(p)
	requireBuild()
	local X = validTracks(p)[1]
	assert(X, "escolha a habilidade X")
	local g = build.skillsTab.socketGroupList[X.group]
	local copia = {}
	for i, gem in ipairs(g.gemList or {}) do local c = {}; for k, v in pairs(gem) do c[k] = v end; copia[i] = c end
	snapSup[#snapSup + 1] = copia
	return { id = #snapSup }
end
function commands.support_restore(p)
	requireBuild()
	local X = validTracks(p)[1]
	assert(X, "escolha a habilidade X")
	local copia = assert(snapSup[tonumber(p.id) or 0], "cópia inexistente")
	local g = build.skillsTab.socketGroupList[X.group]
	local list = {}
	for i, gem in ipairs(copia) do local c = {}; for k, v in pairs(gem) do c[k] = v end; list[i] = c end
	g.gemList = list
	build.skillsTab:ProcessSocketGroup(g)
	recalcPrincipal()
	return { ok = true }
end

-- Um suporte por passo no grupo da X: o que mais ajuda nas metas e, com as metas batidas, o de maior nota.
-- Candidatos: gemas de suporte comuns (tier 1+) até o tier `supportLevel`, que o PoB deixa apoiar a X, e (E5c, com
-- p.linhagem) as de linhagem (tier 0 nos dados, uma cópia na build toda, como o PoB avisa); outro tier 0 não é obtível
-- na 1.0 (ex.: Urgent Totems III) e fica fora.
-- sem repetir família (o PoB só usa uma de cada família), com atributos que a build tem; não podem desligar a X nem
-- deixar spirit negativo ou a mana livre abaixo do custo.
-- efeitos de gema sem cálculo no PoB (definida mais abaixo, junto das peças-chave)
local statsSemMapa
function commands.support_auto_step(p)
	requireBuild()
	local tracks = validTracks(p)
	local X = tracks[1]
	assert(X, "escolha a habilidade X")
	local metas, pesos = p.metas or {}, p.pesos or {}
	local groups = build.skillsTab.socketGroupList
	local g = groups[X.group]
	local slots = math.floor(tonumber(p.slots) or 0)
	local tem, fams, usados = 0, {}, {}
	for _, gem in ipairs(g.gemList or {}) do
		if isSupport(gem) then
			tem = tem + 1
			usados[gem.gemId or ""] = true
			for _, f in ipairs(gemFamilies(gem.gemData)) do fams[f] = true end
		end
	end
	if tem >= slots then return { done = true, reason = "sem espaço de suporte" } end
	local charLevel = build.characterLevel or 1
	local supLevel = tonumber(p.supportLevel) or math.min(5, maxSkillGemLevel(charLevel))
	local base = calcComX(tracks)
	local bOut = base.player.output
	local ms = base.player.mainSkill
	if not ms then return { done = true, reason = "o PoB não achou a habilidade X" } end
	local bX, bHits, bFalta = bOut.CombinedDPS, defesaDe(bOut), falta15d(bOut, metas)
	local bF = focoDe(bOut)
	local attrs = { Str = bOut.Str, Dex = bOut.Dex, Int = bOut.Int }
	local manaOk = not (type(bOut.ManaCost) == "number" and type(bOut.ManaUnreserved) == "number" and bOut.ManaCost > bOut.ManaUnreserved)
	local spiritOk = not (type(bOut.SpiritUnreserved) == "number" and bOut.SpiritUnreserved < 0)
	local faltaAtr = C2.faltaAtributo(bOut)
	local cands = {}
	-- E5c: suportes que este passo não pode pôr (ex.: a segunda tentativa sem a linhagem que bloqueia os outros)
	local proib = {}
	for _, id in ipairs(p.proibidos or {}) do proib[id] = true end
	-- E5c: linhagem só uma cópia na build toda (o PoB avisa "too many lineage support gems")
	local linhaUsada = {}
	if p.linhagem then
		for _, gg in ipairs(groups) do
			for _, gem in ipairs(gg.gemList or {}) do if gem.gemId then linhaUsada[gem.gemId] = true end end
		end
	end
	for id, gd in pairs(data.gems) do
		local ge = gd.grantedEffect
		local lin = p.linhagem and gd.tags and gd.tags.lineage and not linhaUsada[id]
		-- 0.1.80 (regra global): com soComDado, suporte com efeito do jogo que o PoB não calcula (stat sem mapa, ex.: um custo
		-- ou uma condição) fica de fora, porque o ganho medido conta só a parte que o PoB lê
		local semDado = p.soComDado and ge and #statsSemMapa({ grantedEffect = ge }) > 0
		if not semDado and not proib[id] and ge and ge.support and not ge.hidden and gd.name and gd.tags and gd.tags.support and ((gd.Tier or 0) >= 1 or lin) and not usados[id] then
			local rep = false
			for _, f in ipairs(gemFamilies(gd)) do if fams[f] then rep = true end end
			if not rep then
				local info = gemInfo(id, gd, charLevel, attrs, supLevel)
				if info.usable and calcLib.canGrantedEffectSupportActiveSkill(ge, ms) then
					cands[#cands + 1] = { key = id, gd = gd, level = info.level }
				end
			end
		end
	end
	-- ordem fixa: o pairs do Lua não garante ordem, e o empate entre candidatos dava resultados diferentes a cada abertura
	table.sort(cands, function(x, y) return x.key < y.key end)
	local function gemOf(c)
		return { nameSpec = c.gd.name, gemId = c.key, skillId = c.gd.grantedEffectId, level = c.level, quality = 0, enabled = true, enableGlobal1 = true, enableGlobal2 = true, count = 1 }
	end
	local function avaliar(c)
		g.gemList[#g.gemList + 1] = gemOf(c)
		local ok, env = pcall(function() build.skillsTab:ProcessSocketGroup(g); return calcComX(tracks) end)
		table.remove(g.gemList)
		build.skillsTab:ProcessSocketGroup(g)
		c.fresh = true
		if not ok then c.r = nil; return end
		local out = env.player.output
		local info = mainSkillInfo(env) or {}
		local quebra = info.disableReason
			or (manaOk and type(out.ManaCost) == "number" and type(out.ManaUnreserved) == "number" and out.ManaCost > out.ManaUnreserved and "mana")
			or (spiritOk and type(out.SpiritUnreserved) == "number" and out.SpiritUnreserved < 0 and "spirit")
			or (C2.faltaAtributo(out) > faltaAtr and "atributo")
		if quebra then c.r = nil; return end
		c.r = resultado15d(out, metas, bFalta, bF, bHits, pesos)
	end
	-- suportes mudam pouco entre si de um passo para o outro? não dá para saber: todos são refeitos a cada passo
	for _, c in ipairs(cands) do avaliar(c) end
	local pick, modo = escolher(cands, bFalta, avaliar, 0)
	if not pick then
		return { done = true, reason = bFalta > 0 and "nenhum suporte ajuda na meta nem melhora a nota" or "nenhum suporte melhora a nota", candidates = #cands, metaFalta = bFalta > 0 }
	end
	g.gemList[#g.gemList + 1] = gemOf(pick)
	build.skillsTab:ProcessSocketGroup(g)
	recalcPrincipal()
	local after = calcComX(tracks).player.output
	return { done = false, id = pick.key, name = pick.gd.name, level = pick.level, modo = modo, nota = pick.r.nota, candidates = #cands,
		linhagem = pick.gd.tags.lineage and true or nil,
		metaFalta = falta15d(after, metas) > 0, after = pickStats(runCalc().player.output), dps = dpsPorSkill(tracks) }
end

-- E5c: troca de tier. Para cada suporte da X (fora os travados), a gema da mesma família de tier mais alto que cabe no
-- tier escolhido e nos atributos (ex.: Zenith I -> Zenith II), medida no PoB trocando uma pela outra; troca se melhora
-- a meta ou a nota e não quebra (X ligada, mana, spirit).
function commands.support_upgrade(p)
	requireBuild()
	local tracks = validTracks(p)
	local X = tracks[1]
	assert(X, "escolha a habilidade X")
	local metas, pesos = p.metas or {}, p.pesos or {}
	local g = build.skillsTab.socketGroupList[X.group]
	if not g or g.source then return { trocas = {} } end
	local fica = {}
	for _, id in ipairs(p.keepIds or {}) do fica[id] = true end
	local charLevel = build.characterLevel or 1
	local supLevel = tonumber(p.supportLevel) or math.min(5, maxSkillGemLevel(charLevel))
	local trocas = {}
	for i = 1, #g.gemList do
		local gem = g.gemList[i]
		if isSupport(gem) and not fica[gem.gemId or ""] and (gem.gemData.Tier or 0) >= 1 then
			local base = calcComX(tracks)
			local bOut = base.player.output
			local ms = base.player.mainSkill
			if not ms then break end
			local bHits, bFalta, bF = defesaDe(bOut), falta15d(bOut, metas), focoDe(bOut)
			local attrs = { Str = bOut.Str, Dex = bOut.Dex, Int = bOut.Int }
			local spiritMin = type(bOut.SpiritUnreserved) == "number" and math.min(0, bOut.SpiritUnreserved) or nil
			local manaOk = not (type(bOut.ManaCost) == "number" and type(bOut.ManaUnreserved) == "number" and bOut.ManaCost > bOut.ManaUnreserved)
			local fam = {}
			for _, f in ipairs(gemFamilies(gem.gemData)) do fam[f] = true end
			local best, bestR
			for id, gd in pairs(data.gems) do
				local ge = gd.grantedEffect
				local mesma = false
				for _, f in ipairs(gemFamilies(gd)) do if fam[f] then mesma = true end end
				if mesma and id ~= gem.gemId and ge and ge.support and not ge.hidden and (gd.Tier or 0) > (gem.gemData.Tier or 0) then
					local info = gemInfo(id, gd, charLevel, attrs, supLevel)
					if info.usable and calcLib.canGrantedEffectSupportActiveSkill(ge, ms) then
						local antigo = g.gemList[i]
						g.gemList[i] = { nameSpec = gd.name, gemId = id, skillId = gd.grantedEffectId, level = info.level, quality = 0, enabled = true, enableGlobal1 = true, enableGlobal2 = true, count = 1 }
						local ok, env = pcall(function() build.skillsTab:ProcessSocketGroup(g); return calcComX(tracks) end)
						g.gemList[i] = antigo
						build.skillsTab:ProcessSocketGroup(g)
						if ok and env then
							local out = env.player.output
							local inf = mainSkillInfo(env) or {}
							local quebra = inf.disableReason
								or (manaOk and type(out.ManaCost) == "number" and type(out.ManaUnreserved) == "number" and out.ManaCost > out.ManaUnreserved)
								or (spiritMin and type(out.SpiritUnreserved) == "number" and out.SpiritUnreserved < spiritMin)
								or C2.faltaAtributo(out) > C2.faltaAtributo(bOut)
							if not quebra then
								local r = resultado15d(out, metas, bFalta, bF, bHits, pesos)
								local vale = not r.piora and ((r.ganhoMeta or 0) > 1e-9 or (r.nota or 0) > 1e-9)
								if vale and (not bestR or (r.nota or 0) > (bestR.nota or 0) or ((r.nota or 0) == (bestR.nota or 0) and id < best.id)) then best, bestR = { id = id, gd = gd, level = info.level }, r end
							end
						end
					end
				end
			end
			if best then
				local antes = gemName(gem)
				g.gemList[i] = { nameSpec = best.gd.name, gemId = best.id, skillId = best.gd.grantedEffectId, level = best.level, quality = 0, enabled = true, enableGlobal1 = true, enableGlobal2 = true, count = 1 }
				build.skillsTab:ProcessSocketGroup(g)
				recalcPrincipal()
				trocas[#trocas + 1] = { de = gem.gemId, deNome = antes, id = best.id, name = best.gd.name, level = best.level, nota = bestR.nota }
			end
		end
	end
	local out = runCalc().player.output
	return { trocas = trocas, after = pickStats(out), dps = dpsPorSkill(tracks) }
end

-- E5c: encaixes que rendem 0 no PoB. Tira cada suporte da X (um por vez) e mede: se o dano da X e a defesa não mudam,
-- o encaixe rende 0 no PoB (ex.: Spell Echo num totem de feitiço). Se rende no jogo: sem dado (o PoB não calcula).
function commands.support_zero(p)
	requireBuild()
	local tracks = validTracks(p)
	local X = tracks[1]
	assert(X, "escolha a habilidade X")
	local g = build.skillsTab.socketGroupList[X.group]
	if not g then return { zero = {} } end
	local bOut = calcComX(tracks).player.output
	local bD, bF = bOut.CombinedDPS, defesaDe(bOut)
	local zero = {}
	local igual = function(a, b) return type(a) == "number" and type(b) == "number" and math.abs(a - b) <= 1e-9 * math.max(1, math.abs(b)) end
	for i = #g.gemList, 1, -1 do
		local gem = g.gemList[i]
		if isSupport(gem) and gem.enabled ~= false then
			gem.enabled = false
			local ok, out = pcall(function() build.skillsTab:ProcessSocketGroup(g); return calcComX(tracks).player.output end)
			gem.enabled = true
			build.skillsTab:ProcessSocketGroup(g)
			if ok and out and igual(out.CombinedDPS, bD) and igual(defesaDe(out), bF) then
				zero[#zero + 1] = { id = gem.gemId, name = gemName(gem) }
			end
		end
	end
	recalcPrincipal()
	return { zero = zero }
end

-- =============================================================================================
-- Fase 15h: auras, heralds, maldições, marcas e buffs (skills de apoio). Cada passo põe UMA coisa: uma skill de apoio
-- nova (num grupo próprio) ou um suporte num grupo de apoio que o app pôs. Vale o que o PoB calcula para a X (metas
-- primeiro, depois a nota). Travas: spirit livre não fica negativo, a mana livre não fica abaixo do custo da X, a X não
-- desliga, até 5 suportes por grupo, requisito de atributo conta como meta (metas.req). "Do zero" DESLIGA os grupos de
-- apoio que a build tinha (não apaga: os números dos grupos não mudam). Skill que não é persistente (marca, oferenda,
-- grito, Barrage...) o PoB conta como sempre ativa: a tela avisa que precisa ser usada.
local BUFF_TAGS = { persistent = true, aura = true, herald = true, curse = true, mark = true, buff = true, warcry = true }
local BUFF_FORA = { minion = true, companion = true, meta = true, shapeshift = true }
local buffAuto
local function ehApoio(gd)
	local t = gd and gd.tags
	if not t or t.support then return false end
	local sim = false
	for k in pairs(BUFF_TAGS) do if t[k] then sim = true end end
	if not sim then return false end
	for k in pairs(BUFF_FORA) do if t[k] then return false end end
	return true
end
local function ativaDoGrupo(g)
	for _, gem in ipairs(g.gemList or {}) do
		if gem.gemData and gem.gemData.grantedEffect and not gem.gemData.grantedEffect.support then return gem end
	end
end
local function trackGroups(tracks)
	local t = {}
	for _, x in ipairs(tracks) do t[x.group] = true end
	return t
end
local function buffGemOf(id, gd, lvl)
	return { nameSpec = gd.name, gemId = id, skillId = gd.grantedEffectId, level = lvl, quality = 0, enabled = true, enableGlobal1 = true, enableGlobal2 = true, count = 1 }
end
local function buffInfo(g)
	local a = ativaDoGrupo(g)
	local sups = {}
	for _, gem in ipairs(g.gemList or {}) do
		if isSupport(gem) then sups[#sups + 1] = { id = gem.gemId, name = gemName(gem), level = gem.level } end
	end
	local gd = a and a.gemData
	return { id = a and a.gemId, name = a and gemName(a), level = a and a.level, persistente = gd and gd.tags and gd.tags.persistent and true or false,
		tags = gd and gd.tagString, supports = sups }
end

function commands.buff_auto_prepare(p)
	requireBuild()
	local tracks = validTracks(p)
	local tg = trackGroups(tracks)
	local desligados = {}
	-- E5b: skills travadas pela pessoa (ex.: a gema de um pacote aplicado) ficam, mesmo sem "manter"
	local fica = {}
	for _, id in ipairs(p.keepIds or {}) do fica[id] = true end
	buffAuto = { grupos = {}, ruins = {}, cache = {} }
	for i, g in ipairs(build.skillsTab.socketGroupList) do
		local a = ativaDoGrupo(g)
		if not g.source and not tg[i] and g.enabled ~= false and a and ehApoio(a.gemData) then
			if p.keep or fica[a.gemId or ""] then
				buffAuto.grupos[#buffAuto.grupos + 1] = i
			else
				g.enabled = false
				desligados[#desligados + 1] = { group = i, name = gemName(a) }
			end
		end
	end
	recalcPrincipal()
	return { desligados = desligados, mantidos = #buffAuto.grupos, spiritLivre = runCalc().player.output.SpiritUnreserved }
end

function commands.buff_auto_step(p)
	requireBuild()
	assert(buffAuto, "rode buff_auto_prepare antes")
	local tracks = validTracks(p)
	local X = tracks[1]
	assert(X, "escolha a habilidade X")
	local metas, pesos = p.metas or {}, p.pesos or {}
	local maxSkills = tonumber(p.maxSkills)
	local groups = build.skillsTab.socketGroupList
	local charLevel = build.characterLevel or 1
	local supLevel = tonumber(p.supportLevel) or math.min(5, maxSkillGemLevel(charLevel))
	local base = calcComX(tracks)
	local bOut = base.player.output
	if not base.player.mainSkill then return { done = true, reason = "o PoB não achou a habilidade X" } end
	local bHits, bFalta = defesaDe(bOut), falta15d(bOut, metas)
	local bF = focoDe(bOut)
	local attrs = { Str = bOut.Str, Dex = bOut.Dex, Int = bOut.Int }
	local manaOk = not (type(bOut.ManaCost) == "number" and type(bOut.ManaUnreserved) == "number" and bOut.ManaCost > bOut.ManaUnreserved)
	-- spirit: não pode ficar negativo; se a build já está negativa, não pode piorar
	local spiritMin = type(bOut.SpiritUnreserved) == "number" and math.min(0, bOut.SpiritUnreserved) or nil
	-- skills que já estão ligadas na build (não repete a mesma skill)
	local tem = {}
	for _, g in ipairs(groups) do
		if g.enabled ~= false then
			for _, gem in ipairs(g.gemList or {}) do if gem.gemId and not isSupport(gem) then tem[gem.gemId] = true end end
		end
	end
	local cands = {}
	local nSkills = #buffAuto.grupos
	if not maxSkills or nSkills < maxSkills then
		for id, gd in pairs(data.gems) do
			local ge = gd.grantedEffect
			if ge and not ge.support and not ge.hidden and gd.name and (gd.Tier or 0) >= 1 and not tem[id] and not buffAuto.ruins[id] and ehApoio(gd) then
				local info = gemInfo(id, gd, charLevel, attrs, supLevel)
				if info.usable then cands[#cands + 1] = { key = "skill:" .. id, id = id, gd = gd, level = info.level } end
			end
		end
	end
	-- suportes nos grupos de apoio (os que o app pôs ou manteve)
	for _, gi in ipairs(buffAuto.grupos) do
		local g = groups[gi]
		local n, usados, fams = 0, {}, {}
		for _, gem in ipairs(g.gemList or {}) do
			if isSupport(gem) then
				n = n + 1
				usados[gem.gemId or ""] = true
				for _, f in ipairs(gemFamilies(gem.gemData)) do fams[f] = true end
			end
		end
		local act = (g.displaySkillListCalcs or g.displaySkillList or {})[1]
		if n < 5 and act and not g.source then
			for id, gd in pairs(data.gems) do
				local ge = gd.grantedEffect
				if ge and ge.support and not ge.hidden and gd.name and gd.tags and gd.tags.support and (gd.Tier or 0) >= 1 and not usados[id] then
					local rep = false
					for _, f in ipairs(gemFamilies(gd)) do if fams[f] then rep = true end end
					if not rep then
						local info = gemInfo(id, gd, charLevel, attrs, supLevel)
						if info.usable and calcLib.canGrantedEffectSupportActiveSkill(ge, act) then
							cands[#cands + 1] = { key = "sup:" .. gi .. ":" .. id, id = id, gd = gd, level = info.level, group = gi }
						end
					end
				end
			end
		end
	end
	-- ordem fixa (ver gem_catalog): empate entre candidatos não pode depender da ordem do pairs
	table.sort(cands, function(x, y) return x.key < y.key end)
	if #cands == 0 then return { done = true, reason = "nenhuma skill de apoio ou suporte que caiba", metaFalta = bFalta > 0 } end
	local function por(c)
		if c.group then
			local g = groups[c.group]
			g.gemList[#g.gemList + 1] = buffGemOf(c.id, c.gd, c.level)
			build.skillsTab:ProcessSocketGroup(g)
			return function() table.remove(g.gemList); build.skillsTab:ProcessSocketGroup(g) end
		end
		local g = { enabled = true, label = "", gemList = { buffGemOf(c.id, c.gd, c.level) }, mainActiveSkill = 1, mainActiveSkillCalcs = 1 }
		groups[#groups + 1] = g
		build.skillsTab:ProcessSocketGroup(g)
		return function() table.remove(groups) end, #groups
	end
	-- a skill de apoio posta precisa funcionar (o PoB desliga, por exemplo, skill que pede outra arma)
	local function desligada(env, c)
		local g = c.group and groups[c.group] or groups[#groups]
		for _, as in ipairs(env.player.activeSkillList or {}) do
			if as.socketGroup == g and as.disableReason then return as.disableReason end
		end
	end
	local calculos = 0
	local function avaliar(c)
		local tirar = por(c)
		local ok, env = pcall(calcComX, tracks)
		local off = ok and desligada(env, c)
		tirar()
		calculos = calculos + 1
		c.fresh = true
		c.r = nil
		if not ok then return end
		local out = env.player.output
		local info = mainSkillInfo(env) or {}
		local quebra = info.disableReason or off
			or (manaOk and type(out.ManaCost) == "number" and type(out.ManaUnreserved) == "number" and out.ManaCost > out.ManaUnreserved and "mana")
			or (spiritMin and type(out.SpiritUnreserved) == "number" and out.SpiritUnreserved < spiritMin and "spirit")
			or (C2.faltaAtributo(out) > C2.faltaAtributo(bOut) and "atributo")
		if quebra then buffAuto.cache[c.key] = false; return end
		c.r = resultado15d(out, metas, bFalta, bF, bHits, pesos)
		buffAuto.cache[c.key] = c.r
	end
	-- guloso preguiçoso: o resultado de um passo anterior só ordena quem refazer (como nos únicos)
	local novos = 0
	for _, c in ipairs(cands) do
		local old = buffAuto.cache[c.key]
		if old == nil then avaliar(c); novos = novos + 1 elseif old then c.r = old; c.fresh = false end
	end
	local pick, modo = escolher(cands, bFalta, avaliar, tonumber(p.maxEval) or 40)
	if not pick then
		return { done = true, reason = bFalta > 0 and "nenhuma skill de apoio ou suporte ajuda na meta nem melhora a nota" or "nenhuma skill de apoio ou suporte melhora a nota",
			candidates = #cands, evals = calculos, metaFalta = bFalta > 0 }
	end
	local _, gi = por(pick)
	if gi then buffAuto.grupos[#buffAuto.grupos + 1] = gi end
	recalcPrincipal()
	local after = calcComX(tracks).player.output
	return { done = false, tipo = pick.group and "suporte" or "skill", id = pick.id, name = pick.gd.name, level = pick.level,
		grupo = pick.group and buffInfo(groups[pick.group]).name or nil, persistente = pick.gd.tags.persistent and true or false,
		modo = modo, nota = pick.r.nota, candidates = #cands, evals = calculos, metaFalta = falta15d(after, metas) > 0,
		after = pickStats(runCalc().player.output), dps = dpsPorSkill(tracks) }
end

-- Grupos de apoio no fim: os que o app pôs ou manteve (com os suportes)
function commands.buff_list()
	requireBuild()
	local out = {}
	for _, gi in ipairs(buffAuto and buffAuto.grupos or {}) do
		local g = build.skillsTab.socketGroupList[gi]
		if g then out[#out + 1] = buffInfo(g) end
	end
	return { grupos = out, spiritLivre = runCalc().player.output.SpiritUnreserved }
end

-- Itens: o "molde" é um item raro na MESMA base do item equipado, com as implícitas, a qualidade e as runas dele e
-- sem nenhum mod explícito; os mods entram pelo editor de craft do próprio PoB (Prefix/Suffix com o id do mod e a
-- faixa). Únicos, corrompidos, frascos, patuás (charms) e joias ficam como estão.
local function semMolde(item)
	if not item or not item.base then return "parte vazia" end
	if item.rarity == "UNIQUE" or item.rarity == "RELIC" then return "único" end
	if item.corrupted then return "corrompido" end
	if item.type == "Flask" or item.type == "Charm" or item.type == "Jewel" then return "frasco, patuá ou joia" end
	return nil
end
local function moldar(item)
	item.rarity = "RARE"
	item.crafted = true
	item.title = "Molde do app"
	item.prefixes, item.suffixes = {}, {}
	wipeTable(item.explicitModLines)
	item:BuildAndParseRaw()
end
local function linhasDoMod(mod, range)
	local t = {}
	for i = 1, #mod do t[#t + 1] = itemLib.applyRange(mod[i], range) end
	return t
end
local function moldeInfo(slotName, item)
	local mods = {}
	for _, list in ipairs({ "prefixes", "suffixes" }) do
		for _, a in ipairs(item[list] or {}) do
			local m = a.modId and item.affixes[a.modId]
			if m then mods[#mods + 1] = { list = list, modId = a.modId, range = a.range, affix = m.affix, level = m.level, lines = linhasDoMod(m, a.range or 0.5) } end
		end
	end
	return { slot = slotName, baseName = item.baseName, raw = item:BuildRaw(), mods = mods }
end
local itemAuto

function commands.item_auto_prepare(p)
	requireBuild()
	local want = {}
	for _, s in ipairs(p.slots or {}) do want[s] = true end
	local feitos, pulados = {}, {}
	for _, slot in ipairs(equipmentSlots()) do
		local name = slot.slotName
		if want[name] then
			local item = build.itemsTab.items[slot.selItemId]
			local why = semMolde(item)
			if why then pulados[#pulados + 1] = { slot = name, reason = why, item = item and item.name or nil }
			else
				moldar(item)
				feitos[#feitos + 1] = name
			end
		end
	end
	recalcPrincipal()
	itemAuto = { slots = feitos, stale = {} }
	return { slots = feitos, skipped = pulados, after = pickStats(runCalc().player.output), dps = dpsPorSkill(validTracks(p)) }
end

-- Os mods que ainda cabem no molde: de cada grupo que nasce na base e não está no item, o de maior nível até o teto.
local function modsQueCabem(item, teto)
	local livre, usados = {}, {}
	for _, list in ipairs({ "prefixes", "suffixes" }) do
		for i, a in ipairs(item[list] or {}) do
			local m = a.modId and item.affixes[a.modId]
			if m then usados[m.group or a.modId] = true elseif not livre[list] then livre[list] = i end
		end
	end
	local best = {}
	for id, mod in pairs(item.affixes) do
		local list = (mod.type == "Prefix" and "prefixes") or (mod.type == "Suffix" and "suffixes") or nil
		if list and livre[list] and mod.group and not usados[mod.group] and (mod.level or 0) <= teto and item:GetModSpawnWeight(mod) > 0 then
			local cur = best[mod.group]
			if not cur or mod.level > cur.mod.level or (mod.level == cur.mod.level and id < cur.id) then best[mod.group] = { id = id, mod = mod, list = list, idx = livre[list] } end
		end
	end
	return best
end

-- Um mod por passo, no item onde ele mais ajuda: primeiro as metas, depois a nota. Guloso preguiçoso: depois de um
-- passo só a parte que mudou é refeita inteira; nas outras, os candidatos são refeitos na ordem da nota guardada
-- até o melhor ser um refeito (até `maxEval` cálculos por passo).
function commands.item_auto_step(p)
	requireBuild()
	assert(itemAuto, "prepare os moldes primeiro")
	local tracks = validTracks(p)
	local metas, pesos = p.metas or {}, p.pesos or {}
	local teto = math.floor(tonumber(p.level) or build.characterLevel or 1)
	local range = math.min(1, math.max(0, tonumber(p.range) or 0.5))
	local maxEval = math.floor(tonumber(p.maxEval) or 40)
	local base = calcComX(tracks)
	local bOut = base.player.output
	local bX, bHits, bFalta = bOut.CombinedDPS, defesaDe(bOut), falta15d(bOut, metas)
	local bF = focoDe(bOut)
	local cands = {}
	local function avaliar(c)
		local slot = build.itemsTab.slots[c.slot]
		local item = build.itemsTab.items[slot.selItemId]
		local ok, r = pcall(function()
			local t = new("Item"):Item(item:BuildRaw())
			t[c.list][c.idx] = { modId = c.modId, range = range }
			t:Craft()
			local out = calcComX(tracks, { repSlotName = c.slot, repItem = t }).player.output
			return resultado15d(out, metas, bFalta, bF, bHits, pesos)
		end)
		c.fresh = true
		c.r = ok and r or nil
		itemAuto.stale[c.key] = c.r
	end
	for _, name in ipairs(itemAuto.slots) do
		local slot = build.itemsTab.slots[name]
		local item = build.itemsTab.items[slot.selItemId]
		for group, b in pairs(modsQueCabem(item, teto)) do
			local key = name .. "|" .. group
			local c = { key = key, slot = name, list = b.list, idx = b.idx, modId = b.id, mod = b.mod }
			c.r = itemAuto.stale[key]
			cands[#cands + 1] = c
			if itemAuto.dirty == nil or itemAuto.dirty == name or c.r == nil then avaliar(c) end
		end
	end
	if #cands == 0 then return { done = true, reason = "os moldes estão cheios (3 prefixos e 3 sufixos)" } end
	local pick, modo, evals = escolher(cands, bFalta, avaliar, maxEval)
	if not pick then
		return { done = true, reason = bFalta > 0 and "nenhum mod ajuda na meta nem melhora a nota" or "nenhum mod melhora a nota", candidates = #cands, metaFalta = bFalta > 0 }
	end
	local slot = build.itemsTab.slots[pick.slot]
	local item = build.itemsTab.items[slot.selItemId]
	item[pick.list][pick.idx] = { modId = pick.modId, range = range }
	item:Craft()
	recalcPrincipal()
	itemAuto.dirty = pick.slot
	local after = calcComX(tracks).player.output
	return { done = false, slot = pick.slot, modId = pick.modId, list = pick.list, affix = pick.mod.affix, level = pick.mod.level, lines = linhasDoMod(pick.mod, range),
		modo = modo, nota = pick.r.nota, candidates = #cands, evals = evals, metaFalta = falta15d(after, metas) > 0,
		after = pickStats(runCalc().player.output), dps = dpsPorSkill(tracks) }
end

-- Os moldes como estão (texto do item no formato do PoB e os mods)
function commands.item_molds(p)
	requireBuild()
	local out = {}
	for _, name in ipairs(p.slots or (itemAuto and itemAuto.slots) or {}) do
		local slot = build.itemsTab.slots[name]
		local item = slot and build.itemsTab.items[slot.selItemId]
		if item and item.crafted then out[#out + 1] = moldeInfo(name, item) end
	end
	return { molds = out }
end

-- Aplica um molde numa parte (o mesmo caminho do motor separado: moldar e os mods pelo craft do PoB)
function commands.item_mold_apply(p)
	requireBuild()
	for _, m in ipairs(p.molds or {}) do
		local slot = build.itemsTab.slots[m.slot]
		assert(slot, "slot desconhecido: " .. tostring(m.slot))
		local item = build.itemsTab.items[slot.selItemId]
		local why = semMolde(item)
		assert(not why, m.slot .. ": " .. tostring(why))
		moldar(item)
		for _, a in ipairs(m.mods or {}) do
			assert(a.list == "prefixes" or a.list == "suffixes", "lista inválida")
			assert(item.affixes[a.modId], "mod desconhecido: " .. tostring(a.modId))
			local idx
			for i, x in ipairs(item[a.list]) do if not item.affixes[x.modId] then idx = i; break end end
			assert(idx, m.slot .. ": sem espaço para " .. tostring(a.modId))
			item[a.list][idx] = { modId = a.modId, range = tonumber(a.range) or 0.5 }
		end
		item:Craft()
	end
	build.itemsTab:PopulateSlots()
	build.itemsTab:AddUndoState()
	return refresh()
end

-- 15f (pedido do Leandro 11/12: "o app deixa de ser funcional, estou tendo que falar a build inteira"): únicos e
-- joias únicas automáticos. Candidatos = todos os únicos dos dados do PoB (data.uniques) que cabem na parte (regra do
-- próprio PoB, IsItemValidForSlot), com nível exigido até o do personagem, sem passar do "Limited to"; a variante é a
-- mais nova (a que o PoB abre); faixas no meio ou no topo, qualidade 0 (o que cai). Frascos, patuás e amuletos de
-- runa ficam de fora (o efeito depende da Configuração). Um por passo, o que mais ajuda nas metas e depois na nota,
-- contra o item que está na parte; confirmado equipando de verdade (se piorar, volta e o único sai da lista).
local UNIQ_FORA = { race = true, flask = true, tincture = true, soulcore = true, incursionlimb = true, fishing = true }
local uniqCache = {}
local function linhasDoItem(item)
	local t = {}
	for _, ml in ipairs(item.explicitModLines or {}) do
		if not ml.variantList or not item.variant or ml.variantList[item.variant] then
			t[#t + 1] = itemLib.applyRange(ml.line, ml.range or 0.5)
		end
	end
	return t
end
local function uniquesComFaixa(range)
	local key = tostring(range)
	if uniqCache[key] then return uniqCache[key] end
	local list, visto = {}, {}
	for tipo, l in pairs(data.uniques) do
		if not UNIQ_FORA[tipo] and type(l) == "table" then
			for _, raw in pairs(l) do
				local ok, it = pcall(function() return new("Item"):Item(raw, "UNIQUE") end)
				if ok and it and it.base and it.name and not visto[it.name] and it.type ~= "Flask" and it.type ~= "Charm" and it.type ~= "Tincture" and it.base.subType ~= "Charm" then
					for _, ls in ipairs({ it.explicitModLines or {}, it.implicitModLines or {} }) do
						for _, ml in ipairs(ls) do if ml.range then ml.range = range end end
					end
					local ok2 = pcall(function() it:BuildAndParseRaw() end)
					if ok2 and it.base then
						visto[it.name] = true
						list[#list + 1] = it
					end
				end
			end
		end
	end
	table.sort(list, function(a, b) return a.name < b.name end)
	uniqCache[key] = list
	return list
end
local function slotsUnicos(p)
	local want = {}
	for _, s in ipairs(p.slots or {}) do want[s] = true end
	local list = {}
	for _, slot in ipairs(equipmentSlots()) do
		local n = slot.slotName
		if want[n] and not n:match("Flask") and not n:match("Charm") then list[#list + 1] = n end
	end
	if p.jewels then
		for nodeId, slot in pairs(build.itemsTab.sockets) do
			local node = build.spec.allocNodes[nodeId]
			if node and not node.charmSocket and not node.containJewelSocket and not node.sinister then list[#list + 1] = slot.slotName end
		end
	end
	table.sort(list)
	return list
end
local function itemNaParte(name)
	local slot = build.itemsTab.slots[name]
	return slot and build.itemsTab.items[slot.selItemId] or nil
end
-- p.keepUniques: a pessoa quer manter os únicos que já tem (partes e encaixes com único ficam de fora)
local function slotsUnicosLivres(p)
	local list = {}
	for _, n in ipairs(slotsUnicos(p)) do
		local it = itemNaParte(n)
		if not (p.keepUniques and it and (it.rarity == "UNIQUE" or it.rarity == "RELIC")) then list[#list + 1] = n end
	end
	return list
end
local function maosDe(item) return item and item.base and item.base.tags and item.base.tags.twohand and 2 or 1 end
-- quantas cópias de um único (pelo nome) estão equipadas fora da parte `fora`
local function copiasEquipadas(nome, fora)
	local n = 0
	for name, slot in pairs(build.itemsTab.slots) do
		if name ~= fora and not name:match("Swap") and (not slot.nodeId or build.spec.allocNodes[slot.nodeId]) then
			local it = build.itemsTab.items[slot.selItemId]
			if it and it.name == nome then n = n + 1 end
		end
	end
	return n
end
local function uniqueCabe(t, name, nivel)
	if (t.requirements and t.requirements.level or 0) > nivel then return false end
	if not build.itemsTab:IsItemValidForSlot(t, name) then return false end
	local cur = itemNaParte(name)
	if cur and cur.name == t.name then return false end
	-- arma principal: troca de uma mão por uma mão e de duas por duas (a outra mão continua valendo)
	if name == "Weapon 1" and cur and itemNaParte("Weapon 2") and maosDe(t) ~= maosDe(cur) then return false end
	if t.limit and copiasEquipadas(t.name, name) >= t.limit then return false end
	return true
end
local uniqAuto

function commands.unique_auto_prepare(p)
	requireBuild()
	local range = math.min(1, math.max(0, tonumber(p.range) or 0.5))
	local slots = slotsUnicosLivres(p)
	-- saiu: o que já saiu de cada parte não volta (a nota é % contra a build do passo, então A→B e B→A podem "melhorar"
	-- os dois, por exemplo trocando dano por defesa: sem isso a troca anda em círculo)
	-- E5b (Leandro 13/12): modo dos únicos. "livre" = qualquer único; "sem" = nenhum único novo (os que a build tem e a
	-- pessoa manteve ficam); "proibidos" = todos menos os da lista (pelo nome do PoB)
	local modo = (p.modo == "sem" or p.modo == "proibidos") and p.modo or "livre"
	local proib = {}
	if modo == "proibidos" then for _, n in ipairs(p.proibidos or {}) do if type(n) == "string" then proib[n] = true end end end
	uniqAuto = { slots = slots, stale = {}, ruins = {}, saiu = {}, postos = {}, range = range, modo = modo, proib = proib }
	local n = 0
	for _, t in ipairs(uniquesComFaixa(range)) do if not (modo == "sem" or proib[t.name]) then n = n + 1 end end
	return { slots = slots, uniques = n }
end
local function uniqueProibido(nome)
	return uniqAuto and (uniqAuto.modo == "sem" or uniqAuto.proib[nome]) or false
end

-- E5b: os nomes dos únicos que o app pode sugerir (para a lista de proibidos)
function commands.unique_names()
	local out = {}
	for _, t in ipairs(uniquesComFaixa(0.5)) do out[#out + 1] = { name = t.name, type = t.type } end
	return { uniques = out }
end

-- 0.1.91 (P0b): auditoria de cobertura. Compara as listas oficiais (trade da GGG e dados do jogo) com o que o PoB
-- deste motor conhece. Só lê. p.unicos = { {name, type} } do trade; p.gemas = { {id, name, ge = {efeitos}} } dos dados
-- do jogo (gemas reais); p.nos = { ids de texto } (PassiveSkills: notáveis, chaves, ascensão); p.mods = { ids } (Mods).
do
	function commands.cobertura_dados(p)
		requireBuild()
		local out = { unicosSemPoB = {}, unicosSoNoPoB = {}, gemasSemPoB = {}, nosSemPoB = {}, nosSoNoPoB = 0, modsSoNoPoB = 0, modsSoNoPoBExemplos = {} }
		-- nomes de todos os únicos dos dados do PoB (1ª linha do texto), inclusive frascos e amuletos
		local pobUnicos = {}
		for _, l in pairs(data.uniques) do
			if type(l) == "table" then
				for _, raw in pairs(l) do
					local nome = type(raw) == "string" and raw:match("^%s*([^\n]-)%s*\n")
					if nome then pobUnicos[nome] = true end
				end
			end
		end
		local tradeUnicos = {}
		for _, u in ipairs(p.unicos or {}) do
			tradeUnicos[u.name] = true
			if not pobUnicos[u.name] then out.unicosSemPoB[#out.unicosSemPoB + 1] = { name = u.name, type = u.type } end
		end
		if #(p.unicos or {}) > 0 then
			for nome in pairs(pobUnicos) do if not tradeUnicos[nome] then out.unicosSoNoPoB[#out.unicosSoNoPoB + 1] = nome end end
			table.sort(out.unicosSoNoPoB)
		end
		local pobGe, pobGameId = {}, {}
		for k, gd in pairs(data.gems) do
			pobGameId[k] = true
			if gd.gameId then pobGameId[gd.gameId] = true; pobGameId[(gd.gameId:gsub("/Gems/", "/Gem/"))] = true end
		end
		for id in pairs(data.skills) do pobGe[id] = true end
		for _, g in ipairs(p.gemas or {}) do
			if not pobGameId[g.id] then
				local efeitos = {}
				for _, ge in ipairs(g.ge or {}) do efeitos[#efeitos + 1] = { id = ge, temEfeito = pobGe[ge] == true } end
				out.gemasSemPoB[#out.gemasSemPoB + 1] = { id = g.id, name = g.name, efeitos = efeitos }
			end
		end
		local porStr = {}
		for _, node in pairs(build.spec.nodes) do if node.stringId then porStr[node.stringId] = node end end
		local jogoNos = {}
		for _, id in ipairs(p.nos or {}) do
			jogoNos[id] = true
			if not porStr[id] then out.nosSemPoB[#out.nosSemPoB + 1] = id end
		end
		if #(p.nos or {}) > 0 then
			for sid, n in pairs(porStr) do
				if (n.type == "Notable" or n.type == "Keystone" or n.isNotable or n.ascendancyName) and n.type ~= "AscendClassStart" and not jogoNos[sid] then out.nosSoNoPoB = out.nosSoNoPoB + 1 end
			end
		end
		if #(p.mods or {}) > 0 then
			local jogoMods = {}
			for _, id in ipairs(p.mods) do jogoMods[id] = true end
			for id in pairs(data.itemMods.Item) do
				if not jogoMods[id] then
					out.modsSoNoPoB = out.modsSoNoPoB + 1
					if #out.modsSoNoPoBExemplos < 30 then out.modsSoNoPoBExemplos[#out.modsSoNoPoBExemplos + 1] = id end
				end
			end
			table.sort(out.modsSoNoPoBExemplos)
		end
		table.sort(out.unicosSemPoB, function(a, b) return a.name < b.name end)
		table.sort(out.gemasSemPoB, function(a, b) return a.id < b.id end)
		table.sort(out.nosSemPoB)
		return out
	end
end

-- 0.1.91 (P0b parte 3): complemento de únicos que o PoB deste motor não tem. Só entra texto de item REAL: Ctrl+C do
-- jogo ou texto de anúncio da API do trade oficial (fonte gravada junto). Nada escrito à mão. O PoB lê o texto do item
-- (o mesmo leitor do "colar item" do PoB); os valores são os do item copiado (faixa = sem dado). Único que o PoB já
-- tem fica com o do PoB (o do complemento sai da lista). Arquivos: engine/unicos-complemento.json (vai com o motor) e
-- o da pessoa (POE2_UNICOS_COMPLEMENTO, guardado pelo app).
do
	local Comp = { nomes = {}, aceitos = {} }
	local function nomesDoPoB()
		local t = {}
		for tipo, l in pairs(data.uniques) do
			if tipo ~= "complemento" and type(l) == "table" then
				for _, raw in pairs(l) do
					local nome = type(raw) == "string" and raw:match("^%s*([^\n]-)%s*\n")
					if nome then t[nome] = true end
				end
			end
		end
		return t
	end
	function Comp.adicionar(itens)
		local pob = nomesDoPoB()
		data.uniques.complemento = data.uniques.complemento or {}
		local aceitos, recusados = {}, {}
		for _, it in ipairs(itens or {}) do
			local fonte = tostring(it.fonte or "")
			local texto = tostring(it.texto or ""):gsub("\r\n", "\n")
			local motivo
			if fonte ~= "ctrlc" and fonte ~= "trade" then motivo = "fonte não aceita (só Ctrl+C do jogo ou anúncio do trade oficial)" end
			local ok, item = false, nil
			if not motivo then ok, item = pcall(function() return new("Item"):Item(texto) end) end
			if not motivo and not (ok and item and item.base) then motivo = "o PoB não leu o texto do item" end
			if not motivo and item.rarity ~= "UNIQUE" then motivo = "não é único" end
			local nome = item and (item.title or item.name)
			if not motivo and pob[nome] then motivo = "o PoB já tem este único (fica o do PoB)" end
			if not motivo and Comp.nomes[nome] then motivo = "já está no complemento" end
			if motivo then
				recusados[#recusados + 1] = { nome = nome, motivo = motivo }
			else
				local raw = item:BuildRaw():gsub("^Rarity: [^\n]*\n", "")
				data.uniques.complemento[#data.uniques.complemento + 1] = raw
				Comp.nomes[nome] = fonte
				aceitos[#aceitos + 1] = { nome = nome, base = item.baseName, fonte = fonte }
				Comp.aceitos[#Comp.aceitos + 1] = aceitos[#aceitos]
				if main and main.uniqueDB and main.uniqueDB.list then main.uniqueDB.list[nome] = new("Item"):Item("Rarity: UNIQUE\n" .. raw) end
			end
		end
		for k in pairs(uniqCache) do uniqCache[k] = nil end
		return aceitos, recusados
	end
	local function lerArquivo(caminho)
		if not caminho or caminho == "" then return end
		local f = io.open(caminho, "rb")
		if not f then return end
		local ok, raw = pcall(json.decode, f:read("*a"))
		f:close()
		if ok and type(raw) == "table" and type(raw.itens) == "table" then Comp.adicionar(raw.itens) end
	end
	local dir = (debug.getinfo(1, "S").source or ""):match("^@(.*[/\\])") or "./"
	lerArquivo(dir .. "unicos-complemento.json")
	lerArquivo(os.getenv("POE2_UNICOS_COMPLEMENTO"))
	-- p.itens = { { fonte = "ctrlc"|"trade", texto } }: confere e aplica neste motor (o app grava o arquivo da pessoa)
	function commands.unicos_complemento(p)
		local aceitos, recusados = Comp.adicionar(p and p.itens)
		return { aceitos = aceitos, recusados = recusados, total = Comp.aceitos }
	end
end

-- E5b: quanto a restrição custa. Mede, contra a build de agora, cada único que a pessoa deixou de fora nas partes
-- escolhidas (só informação: nada é trocado). Devolve os melhores pela nota.
function commands.unique_custo(p)
	requireBuild()
	assert(uniqAuto, "prepare os únicos primeiro")
	if uniqAuto.modo == "livre" then return { medidos = 0, total = 0, melhores = {} } end
	local tracks = validTracks(p)
	local metas, pesos = p.metas or {}, p.pesos or {}
	local nivel = math.floor(tonumber(p.level) or build.characterLevel or 1)
	local maxEval = math.floor(tonumber(p.maxEval) or 400)
	local bOut = calcComX(tracks).player.output
	local bHits, bFalta, bF = defesaDe(bOut), falta15d(bOut, metas), focoDe(bOut)
	local cands = {}
	for _, name in ipairs(uniqAuto.slots) do
		for _, t in ipairs(uniquesComFaixa(uniqAuto.range)) do
			if uniqueProibido(t.name) and uniqueCabe(t, name, nivel) then cands[#cands + 1] = { slot = name, item = t } end
		end
	end
	local melhores, medidos = {}, 0
	for _, c in ipairs(cands) do
		if medidos >= maxEval then break end
		medidos = medidos + 1
		local ok, out = pcall(function() return calcComX(tracks, { repSlotName = c.slot, repItem = c.item }).player.output end)
		if ok and out then
			local r = resultado15d(out, metas, bFalta, bF, bHits, pesos)
			if r.nota and r.nota > 1e-9 and not r.piora then
				melhores[#melhores + 1] = { slot = c.slot, name = c.item.name, nota = r.nota, dano = pctFoco(bF, out), defesa = pctOf(bHits, defesaDe(out)),
					spirit = finito(out.SpiritUnreserved) }
			end
		end
	end
	table.sort(melhores, function(a, b) return a.nota > b.nota end)
	-- um por nome (o melhor encaixe dele), no máximo 5
	local top, visto = {}, {}
	for _, m in ipairs(melhores) do
		if not visto[m.name] and #top < 5 then visto[m.name] = true; top[#top + 1] = m end
	end
	return { medidos = medidos, total = #cands, melhores = top }
end

function commands.unique_auto_step(p)
	requireBuild()
	assert(uniqAuto, "prepare os únicos primeiro")
	local tracks = validTracks(p)
	local metas, pesos = p.metas or {}, p.pesos or {}
	local nivel = math.floor(tonumber(p.level) or build.characterLevel or 1)
	local maxEval = math.floor(tonumber(p.maxEval) or 40)
	local base = calcComX(tracks)
	local bOut = base.player.output
	local bHits, bFalta = defesaDe(bOut), falta15d(bOut, metas)
	local bF = focoDe(bOut)
	-- E2: como nas skills de apoio (15h), o único não pode deixar o spirit negativo (ou mais negativo, se a build
	-- já está) nem tirar a mana que a skill principal precisa para ser usada
	local manaOk = not (type(bOut.ManaCost) == "number" and type(bOut.ManaUnreserved) == "number" and bOut.ManaCost > bOut.ManaUnreserved)
	local spiritMin = type(bOut.SpiritUnreserved) == "number" and math.min(0, bOut.SpiritUnreserved) or nil
	-- nem desligar a skill principal (ex.: arma que ela não usa)
	local ligada = not (mainSkillInfo(base) or {}).disableReason
	local function quebra(env)
		local out = env.player.output
		return (ligada and (mainSkillInfo(env) or {}).disableReason) or (manaOk and type(out.ManaCost) == "number" and type(out.ManaUnreserved) == "number" and out.ManaCost > out.ManaUnreserved and "mana")
			or (spiritMin and type(out.SpiritUnreserved) == "number" and out.SpiritUnreserved < spiritMin and "spirit") or nil
	end
	local lista = uniquesComFaixa(uniqAuto.range)
	local cands = {}
	local calculos = 0
	local function avaliar(c)
		calculos = calculos + 1
		local ok, r = pcall(function()
			local env = calcComX(tracks, { repSlotName = c.slot, repItem = c.item })
			if quebra(env) then return nil end
			return resultado15d(env.player.output, metas, bFalta, bF, bHits, pesos)
		end)
		c.fresh = true
		c.r = ok and r or nil
		uniqAuto.stale[c.key] = c.r
	end
	for _, name in ipairs(uniqAuto.slots) do
		for _, t in ipairs(lista) do
			local key = name .. "|" .. t.name
			if not uniqAuto.ruins[key] and not uniqAuto.saiu[key] and not uniqueProibido(t.name) and uniqueCabe(t, name, nivel) then
				local c = { key = key, slot = name, item = t }
				c.r = uniqAuto.stale[key]
				cands[#cands + 1] = c
				if uniqAuto.dirty == nil or uniqAuto.dirty == name or c.r == nil then avaliar(c) end
			end
		end
	end
	if #cands == 0 then
		return { done = true, reason = uniqAuto.modo == "sem" and "sem únicos novos (escolha sua)" or "nenhum único cabe nas partes escolhidas" .. (uniqAuto.modo == "proibidos" and " (fora os proibidos)" or "") }
	end
	for _ = 1, 3 do
		local pick, modo = escolher(cands, bFalta, avaliar, maxEval)
		local evalsTot = calculos
		if not pick then
			return { done = true, reason = bFalta > 0 and "nenhum único ajuda na meta nem melhora a nota" or "nenhum único melhora a nota", candidates = #cands, evals = evalsTot, metaFalta = bFalta > 0 }
		end
		-- equipar de verdade e conferir (um item novo pode tirar habilidades que o item antigo dava)
		local slot = build.itemsTab.slots[pick.slot]
		local antigo = itemNaParte(pick.slot)
		local oldId = slot.selItemId
		local t = new("Item"):Item(pick.item:BuildRaw())
		if not t.quality then t.quality = 0 end
		-- a joia que está no soquete pode ser a que segura nós fora do caminho: sem ela o PoB solta esses nós, e pôr a
		-- joia de volta não os pega de novo
		local arvore = build.spec:CreateUndoState()
		build.itemsTab:AddItem(t, true)
		slot:SetSelItemId(t.id)
		build.itemsTab:PopulateSlots()
		recalcPrincipal()
		-- a skill X saiu junto com o item antigo (era ele que dava): não vale
		local existe = not tracks[1] or tracks[1].group > 0
		local soltou = false
		for _, id in ipairs(arvore.hashList) do if not build.spec.allocNodes[id] then soltou = true; break end end
		local envDepois = existe and calcComX(tracks) or base
		local after = envDepois.player.output
		local r2 = resultado15d(after, metas, bFalta, bF, bHits, pesos)
		local vale = existe and not soltou and not r2.piora and not quebra(envDepois) and ((modo == "meta" and r2.ganhoMeta > 1e-9) or (r2.nota or 0) > 1e-9)
		if vale then
			uniqAuto.dirty = pick.slot
			if antigo and antigo.name then uniqAuto.saiu[pick.slot .. "|" .. antigo.name] = true end
			uniqAuto.postos[pick.slot] = t:BuildRaw()
			return { done = false, slot = pick.slot, name = t.name, baseName = t.baseName, raw = t:BuildRaw(), lines = linhasDoItem(t), antes = antigo and antigo.name or nil,
				level = t.requirements and t.requirements.level or 0, modo = modo, nota = r2.nota, prevista = pick.r.nota, candidates = #cands, evals = evalsTot,
				metaFalta = falta15d(after, metas) > 0, after = pickStats(runCalc().player.output), dps = dpsPorSkill(tracks) }
		end
		-- não valeu de verdade: volta e tira da lista
		slot:SetSelItemId(oldId)
		build.itemsTab:DeleteItem(t)
		build.itemsTab:PopulateSlots()
		if soltou then build.spec:RestoreUndoState(arvore) end
		recalcPrincipal()
		uniqAuto.ruins[pick.key] = true
		for i, c in ipairs(cands) do if c == pick then table.remove(cands, i); break end end
	end
	return { done = true, reason = "os melhores únicos medidos pioraram ao equipar de verdade", candidates = #cands, evals = calculos, metaFalta = bFalta > 0 }
end

-- Os únicos postos pelo app (texto do item no formato do PoB), para aplicar na build com "equip"
function commands.unique_list()
	requireBuild()
	local out = {}
	for _, name in ipairs(uniqAuto and uniqAuto.slots or {}) do
		local raw = uniqAuto.postos[name]
		local it = itemNaParte(name)
		if raw and it and it.rarity == "UNIQUE" then out[#out + 1] = { slot = name, name = it.name, raw = raw, lines = linhasDoItem(it) } end
	end
	return { uniques = out }
end

-- Suportes de um grupo de uma vez (aplicar o resultado): mantém as gemas que não são suporte e troca os suportes.
function commands.support_set(p)
	requireBuild()
	local g = build.skillsTab.socketGroupList[p.group]
	assert(g and not g.source, "grupo inexistente ou de item")
	local charLevel = build.characterLevel or 1
	local list, daBuild = {}, C2.grupos.gemasDaBuild(g)
	for _, gem in ipairs(g.gemList or {}) do if not isSupport(gem) then list[#list + 1] = gem end end
	for _, s in ipairs(p.supports or {}) do
		local gd = data.gems[s.id]
		assert(gd and gd.grantedEffect and gd.grantedEffect.support, "suporte desconhecido: " .. tostring(s.id))
		local lvl = tonumber(s.level) or gemUseLevel(gd, charLevel) or gemMinLevel(gd)
		local gem = daBuild(s.id) or { nameSpec = gd.name, gemId = s.id, skillId = gd.grantedEffectId, quality = 0, enableGlobal1 = true, enableGlobal2 = true, count = 1 }
		gem.level, gem.enabled = lvl, true
		list[#list + 1] = gem
	end
	g.gemList = list
	build.skillsTab:ProcessSocketGroup(g)
	build.skillsTab:AddUndoState()
	return refresh()
end

-- 15h: aplicar as skills de apoio: desliga os grupos `off` e põe os grupos novos (skill + suportes) no fim.
function commands.buff_set(p)
	requireBuild()
	local groups = build.skillsTab.socketGroupList
	for _, gi in ipairs(p.off or {}) do
		local g = groups[gi]
		assert(g and not g.source, "grupo inexistente ou de item")
		g.enabled = false
	end
	local charLevel = build.characterLevel or 1
	for _, s in ipairs(p.add or {}) do
		local gd = data.gems[s.id]
		assert(gd and gd.grantedEffect and not gd.grantedEffect.support, "skill desconhecida: " .. tostring(s.id))
		local g = { enabled = true, label = "", gemList = { buffGemOf(s.id, gd, tonumber(s.level) or gemUseLevel(gd, charLevel) or gemMinLevel(gd)) }, mainActiveSkill = 1, mainActiveSkillCalcs = 1 }
		for _, sp in ipairs(s.supports or {}) do
			local sd = data.gems[sp.id]
			assert(sd and sd.grantedEffect and sd.grantedEffect.support, "suporte desconhecido: " .. tostring(sp.id))
			g.gemList[#g.gemList + 1] = buffGemOf(sp.id, sd, tonumber(sp.level) or gemUseLevel(sd, charLevel) or gemMinLevel(sd))
		end
		groups[#groups + 1] = g
		build.skillsTab:ProcessSocketGroup(g)
	end
	build.skillsTab:AddUndoState()
	return refresh()
end

-- =============================================================================================
-- E5a (plano de evolução; desenho em planejamento-evolucao/e4-desenho-criador.md): detector de pacotes, só leitura.
-- Papéis lidos das etiquetas que o próprio PoB pôs em cada efeito (nada de ler frase em inglês):
--   escalonador = efeito que vale para a skill X e cresce com um recurso (etiqueta PerStat/PercentStat num recurso, ou
--                 Multiplier de cargas); conversor = efeito "<A>ConvertTo<B>" que leva a um recurso.
-- Fontes olhadas: nós da árvore (notáveis e chaves que a build alcança) e skills de apoio que o personagem pode usar.
-- Cada peça e cada pacote (escalonador + conversor que chega no recurso dele) é medido no PoB: sozinho e junto.
local RECURSO_PACOTE = { Mana = true, Life = true, EnergyShield = true, Spirit = true, Str = true, Dex = true, Int = true, Armour = true, Evasion = true }
local MULT_PACOTE = { PowerCharge = "PowerCharges", FrenzyCharge = "FrenzyCharges", EnduranceCharge = "EnduranceCharges" }
local function recursoDoMod(mod)
	for _, tag in ipairs(mod) do
		if tag.type == "PerStat" or tag.type == "PercentStat" then
			local st = tag.stat or (tag.statList and tag.statList[1])
			if st and RECURSO_PACOTE[st] then return st end
		elseif tag.type == "Multiplier" and tag.var and MULT_PACOTE[tag.var] then
			return MULT_PACOTE[tag.var]
		end
	end
end
local function modValeParaSkill(mod, cfg)
	if not cfg then return true end
	local f = mod.flags or 0
	if bit.band(cfg.flags or 0, f) ~= f then return false end
	if MatchKeywordFlags then return MatchKeywordFlags(cfg.keywordFlags or 0, mod.keywordFlags or 0) end
	return true
end
local NOME_DANO = { "Damage", "GainAs", "Crit", "Speed", "Penetrat", "Exposure" }
local function modDeDano(mod)
	if mod.name:match("ConvertTo") then return false end
	for _, k in ipairs(NOME_DANO) do if mod.name:find(k, 1, true) then return true end end
	return false
end
-- efeitos de uma gema ativa (stats do nível usado, como o PoB monta: statMap de cada conjunto + baseMods)
local function modsDaGema(gd)
	local out = {}
	local ge = gd.grantedEffect
	for _, set in pairs(ge.statSets or {}) do
		local nomes = {}
		for _, st in ipairs(set.stats or {}) do nomes[#nomes + 1] = st end
		for _, cs in ipairs(set.constantStats or {}) do nomes[#nomes + 1] = cs[1] end
		for _, st in ipairs(nomes) do
			local map = set.statMap and set.statMap[st]
			for _, m in ipairs(map or {}) do
				if m.name then out[#out + 1] = m else for _, mm in ipairs(m) do if mm.name then out[#out + 1] = mm end end end
			end
		end
		for _, m in ipairs(set.baseMods or {}) do if m.name then out[#out + 1] = m end end
	end
	return out
end
local function modsDoNo(spec, node)
	if node.type == "Keystone" then
		local ks = spec.tree.keystoneMap and spec.tree.keystoneMap[node.dn or node.name]
		return ks and ks.modList or node.modList or {}
	end
	return node.modList or {}
end

function commands.pacotes(p)
	requireBuild()
	local tracks = validTracks(p)
	assert(tracks[1], "escolha a skill X")
	local spec = build.spec
	local asc = spec.curAscendClassName
	local charLevel = build.characterLevel or 1
	local base = calcComX(tracks)
	local cfg = base.player.mainSkill and base.player.mainSkill.skillCfg
	local bOut = base.player.output
	local attrs = { Str = bOut.Str, Dex = bOut.Dex, Int = bOut.Int }
	local maxPecas = math.floor(tonumber(p.maxPecas) or 40)
	-- 1) peças com papel
	local esc, conv = {}, {}
	local function olhar(peca, mods)
		for _, m in ipairs(mods) do
			local a, b = m.name:match("^(%a+)ConvertTo(%a+)$")
			if a and RECURSO_PACOTE[b] then
				conv[#conv + 1] = { peca = peca, de = a, para = b, mod = m.name }
				break
			end
		end
		for _, m in ipairs(mods) do
			local r = recursoDoMod(m)
			if r and modDeDano(m) and modValeParaSkill(m, cfg) then
				esc[#esc + 1] = { peca = peca, recurso = r, mod = m.name }
				break
			end
		end
	end
	for id, node in pairs(spec.nodes) do
		if treeNodeOk(node, asc) and not node.alloc and node.path and node.pathDist and (node.type == "Keystone" or node.type == "Notable" or node.isNotable) then
			olhar({ tipo = "no", id = id, nome = node.dn or node.name, custo = node.pathDist }, modsDoNo(spec, node))
		end
	end
	local presentes = {}
	for _, g in ipairs(build.skillsTab.socketGroupList) do
		for _, gem in ipairs(g.gemList or {}) do if gem.gemId then presentes[gem.gemId] = true end end
	end
	for id, gd in pairs(data.gems) do
		local ge = gd.grantedEffect
		if ge and not ge.hidden and gd.name and not presentes[id] and ehApoio(gd) then
			local info = gemInfo(id, gd, charLevel, attrs, 5)
			-- atributo que falta não tira a gema: é um buraco que árvore e itens tapam (fica marcado)
			if info.level then olhar({ tipo = "gema", id = id, nome = gd.name, nivel = info.level, faltaAtributo = info.missing }, modsDaGema(gd)) end
		end
	end
	-- 2) medir no PoB
	local groups = build.skillsTab.socketGroupList
	local function aplicar(pecas)
		local add, novos = nil, {}
		for _, pc in ipairs(pecas) do
			if pc.tipo == "no" then
				add = add or {}
				for _, n in ipairs(spec.nodes[pc.id].path or {}) do
					add[(n.isAttribute and n.options) and attrCopy(n, spec.attributeIndex or 1) or n] = true
				end
			else
				local gd = data.gems[pc.id]
				local g = { enabled = true, label = "", gemList = { buffGemOf(pc.id, gd, pc.nivel) }, mainActiveSkill = 1, mainActiveSkillCalcs = 1 }
				groups[#groups + 1] = g
				build.skillsTab:ProcessSocketGroup(g)
				novos[#novos + 1] = g
			end
		end
		return add and { addNodes = add } or nil, function()
			for i = #groups, 1, -1 do for _, g in ipairs(novos) do if groups[i] == g then table.remove(groups, i) end end end
		end
	end
	local bD = dpsOf(base)
	local bF = defesaDe(bOut)
	local function medir(pecas)
		local ov, desfaz = aplicar(pecas)
		local ok, env = pcall(calcComX, tracks, ov)
		desfaz()
		if not ok then return { erro = tostring(env) } end
		local o = env.player.output
		local d = dpsOf(env)
		return { dps = pctOf(bD, d), defesa = pctOf(bF, defesaDe(o)), spiritLivre = finito(o.SpiritUnreserved), manaLivre = finito(o.ManaUnreserved) }
	end
	for _, e in ipairs(esc) do e.sozinho = medir({ e.peca }) end
	for _, c in ipairs(conv) do c.sozinho = medir({ c.peca }) end
	table.sort(esc, function(a, b) return ((a.sozinho.dps or -1e9) > (b.sozinho.dps or -1e9)) or ((a.sozinho.dps or -1e9) == (b.sozinho.dps or -1e9) and a.peca.nome < b.peca.nome) end)
	while #esc > maxPecas do table.remove(esc) end
	-- 3) pacotes: escalonador + cada conversor que chega no recurso dele
	local pacotes = {}
	for _, e in ipairs(esc) do
		for _, c in ipairs(conv) do
			if c.para == e.recurso and not (c.peca.tipo == e.peca.tipo and c.peca.id == e.peca.id) then
				local j = medir({ e.peca, c.peca })
				local sinergia
				if j.dps and e.sozinho.dps and c.sozinho.dps then
					sinergia = (1 + j.dps / 100) / ((1 + e.sozinho.dps / 100) * (1 + c.sozinho.dps / 100))
				end
				pacotes[#pacotes + 1] = { recurso = e.recurso, escalonador = e.peca, conversor = c.peca, junto = j, sinergia = sinergia }
			end
		end
	end
	table.sort(pacotes, function(a, b)
		local x, y = a.junto.dps or -1e9, b.junto.dps or -1e9
		if x ~= y then return x > y end
		if a.escalonador.nome ~= b.escalonador.nome then return a.escalonador.nome < b.escalonador.nome end
		return tostring(a.conversor.nome) .. tostring(a.conversor.id) < tostring(b.conversor.nome) .. tostring(b.conversor.id)
	end)
	local function so(l) local out = {} for _, x in ipairs(l) do out[#out + 1] = { peca = x.peca, recurso = x.recurso, de = x.de, para = x.para, mod = x.mod, sozinho = x.sozinho } end return out end
	return { skill = base.player.mainSkill and base.player.mainSkill.activeEffect.grantedEffect.name, escalonadores = so(esc), conversores = so(conv), pacotes = pacotes }
end

-- =============================================================================================
-- 0.1.91 (P3, desenho respondido pelo Leandro em 24/12): pacotes do grafo de condições. Para cada estado da lista do
-- Potencial (crítico há pouco, disparou, Arcane Surge, preso, chocado, armadura quebrada...), junta QUEM PRODUZ
-- (skill, suporte, nó notável/chave) com QUEM CONSOME (suporte, nó) em pacotes de até 3 peças (1 produtor + 1 ou 2
-- consumidores). Cada pacote é medido no PoB de verdade: sem a chave Potencial, com as peças e com a caixa do estado
-- ligada (o pacote traz a fonte, então o estado é real) contra a build de agora sem Potencial (o piso). Ao lado, o
-- número com tudo ligado. Ordem: ganho por custo (pontos da árvore + encaixes de gema). Trava padrão: dano e
-- sobrevivência ≥ 100% da build de agora (metas p.minDano / p.minDefesa, em %). Pacote cortado pela trava é contado.
-- Únicos entram (um por pacote, no lugar do item da parte); raros ficam para o item automático. Só leitura.
do
	local function custoDe(pecas, spec)
		local nos, enc = {}, 0
		for _, pc in ipairs(pecas) do
			if pc.tipo == "no" then for _, n in ipairs(spec.nodes[pc.id].path or {}) do nos[n.id] = true end
			else enc = enc + 1 end
		end
		local pts = 0
		for _ in pairs(nos) do pts = pts + 1 end
		return pts, enc
	end
	function commands.pacotes_grafo(p)
		requireBuild()
		if p and (p.condData or p.dataPath) then loadCondData({ data = p.condData, dataPath = p.dataPath }) end
		assert(condData, "falta o grafo de condições (condData)")
		local tracks = validTracks(p)
		if not tracks[1] and build.mainSocketGroup then
			local g = build.skillsTab.socketGroupList[build.mainSocketGroup]
			if g then tracks = { { group = build.mainSocketGroup, active = g.mainActiveSkill or 1 } } end
		end
		local X = tracks[1]
		assert(X, "escolha a skill X")
		local minDano = tonumber(p.minDano) or 100
		local minDefesa = tonumber(p.minDefesa) or 100
		local porEstado = math.floor(tonumber(p.porEstado) or 4)
		local maxMedidas = math.floor(tonumber(p.maxMedidas) or 400)
		local spec = build.spec
		local asc = spec.curAscendClassName
		local charLevel = build.characterLevel or 1
		local groups = build.skillsTab.socketGroupList
		local input = build.configTab.input
		local potAntes = Pot.on
		local medidas = 0
		-- o pacote é medido no dano da X: com a build inteira somada, o dano próprio do produtor (ex.: uma armadilha) entrava
		-- como se fosse ganho da X (Contagion com Freezing Trap: +20.924%)
		local inteiraAntes = Inteira.rodando
		local ok, res = pcall(function()
			Pot.on = false
			Inteira.rodando = true
			local base = calcComX(tracks)
			local bOut = base.player.output
			local bD, bF = dpsOf(base), defesaDe(bOut)
			Pot.on = true
			local okT, baseT = pcall(calcComX, tracks)
			Pot.on = false
			local bDT = okT and dpsOf(baseT) or nil
			local ms = base.player.mainSkill
			local attrs = { Str = bOut.Str, Dex = bOut.Dex, Int = bOut.Int }
			local caixas = Pot.caixas()
			local porVar = {}
			for _, c in ipairs(caixas) do porVar[c.var] = c end
			-- estados que a build já produz (aí o pacote só precisa do consumidor; é a peça avulsa de sempre)
			local fontesJa = Pot.fontes(base)
			-- suportes que já estão no grupo da X
			local gX = groups[X.group]
			local atuais, temSup = {}, {}
			for _, gem in ipairs(gX.gemList or {}) do
				if isSupport(gem) and gem.enabled ~= false then atuais[#atuais + 1] = { id = gem.gemId, level = gem.level }; temSup[gem.gemId or ""] = true end
			end
			local presentes = {}
			for _, g in ipairs(groups) do for _, gem in ipairs(g.gemList or {}) do if gem.gemId then presentes[gem.gemId] = true end end end
			-- 1) candidatos por estado
			local prod, cons = {}, {}
			local function addTo(t, var, pc) t[var] = t[var] or {}; t[var][#t[var] + 1] = pc end
			local function varsDoEstado(estado)
				local out = {}
				for _, c in ipairs(caixas) do if c.estado == estado then out[#out + 1] = c.var end end
				return out
			end
			-- consumidores: nós notáveis/chaves ao alcance e suportes que cabem na X, cujos mods usam a caixa
			for id, node in pairs(spec.nodes) do
				if treeNodeOk(node, asc) and not node.alloc and node.path and node.pathDist and (node.type == "Keystone" or node.type == "Notable" or node.isNotable) then
					for _, d in ipairs(Pot.dependeDe(modsDoNo(spec, node))) do
						addTo(cons, d.var, { tipo = "no", id = id, nome = node.dn or node.name, custo = node.pathDist })
					end
					for _, a in ipairs(condData.aplPorChave["no:" .. tostring(id)] or {}) do
						for _, var in ipairs(varsDoEstado(a.estado)) do addTo(prod, var, { tipo = "no", id = id, nome = node.dn or node.name, custo = node.pathDist, motivo = a.texto }) end
					end
				end
			end
			local supLevel = math.min(5, maxSkillGemLevel(charLevel))
			for id, gd in pairs(data.gems) do
				local ge = gd.grantedEffect
				if ge and not ge.hidden and gd.name and (gd.Tier or 0) >= 1 and not presentes[id] then
					local info = gemInfo(id, gd, charLevel, attrs, supLevel)
					if info.usable then
						if ge.support then
							if ms and #atuais < 5 and calcLib.canGrantedEffectSupportActiveSkill(ge, ms) then
								local pc = { tipo = "suporte", id = id, nome = gd.name, nivel = info.level }
								for _, d in ipairs(Pot.dependeDe(modsDaGema(gd))) do addTo(cons, d.var, pc) end
								for _, a in ipairs(condData.aplPorChave["skill:" .. tostring(ge.id)] or {}) do
									for _, var in ipairs(varsDoEstado(a.estado)) do addTo(prod, var, { tipo = "suporte", id = id, nome = gd.name, nivel = info.level, motivo = a.texto }) end
								end
							end
						else
							for _, a in ipairs(condData.aplPorChave["skill:" .. tostring(ge.id)] or {}) do
								for _, var in ipairs(varsDoEstado(a.estado)) do addTo(prod, var, { tipo = "gema", id = id, nome = gd.name, nivel = info.level, motivo = a.texto }) end
							end
						end
					end
				end
			end
			-- únicos (Leandro 24/12: entram; raros não): todos os únicos dos dados do PoB que cabem numa parte do personagem
			-- (regra do próprio PoB) e no nível dele, faixas no meio. Consome: mods que usam a caixa. Produz: linha do
			-- único que o grafo diz que aplica o estado. Um único por pacote; ele entra no lugar do item da parte.
			if p.unicos ~= false then
				local okU, lista = pcall(uniquesComFaixa, 0.5)
				for _, t in ipairs(okU and lista or {}) do
					local slotOk
					for _, sl in ipairs(equipmentSlots()) do
						local n = sl.slotName
						if not n:match("Flask") and not n:match("Charm") and uniqueCabe(t, n, charLevel) then slotOk = n; break end
					end
					if slotOk then
						local pc = { tipo = "unico", id = t.name, nome = t.name, slot = slotOk, item = t }
						local mods = t.modList or (t.slotModList and t.slotModList[1]) or {}
						for _, d in ipairs(Pot.dependeDe(mods)) do addTo(cons, d.var, pc) end
						for _, line in ipairs(linhasDoItem(t)) do
							for _, a2 in ipairs(condData.aplPorChave["item:" .. normText(line)] or {}) do
								for _, var in ipairs(varsDoEstado(a2.estado)) do
									addTo(prod, var, { tipo = "unico", id = t.name, nome = t.name, slot = slotOk, item = t, motivo = a2.texto })
								end
							end
						end
					end
				end
			end
			-- 2) medir
			local function aplicar(pecas)
				local add, novos, supAdd = nil, {}, 0
				local rep
				for _, pc in ipairs(pecas) do
					if pc.tipo == "unico" then
						rep = pc
					elseif pc.tipo == "no" then
						add = add or {}
						for _, n in ipairs(spec.nodes[pc.id].path or {}) do add[(n.isAttribute and n.options) and attrCopy(n, spec.attributeIndex or 1) or n] = true end
					elseif pc.tipo == "suporte" then
						gX.gemList[#gX.gemList + 1] = buffGemOf(pc.id, data.gems[pc.id], pc.nivel)
						supAdd = supAdd + 1
					else
						local g = { enabled = true, label = "", gemList = { buffGemOf(pc.id, data.gems[pc.id], pc.nivel) }, mainActiveSkill = 1, mainActiveSkillCalcs = 1 }
						groups[#groups + 1] = g
						build.skillsTab:ProcessSocketGroup(g)
						novos[#novos + 1] = g
					end
				end
				if supAdd > 0 then build.skillsTab:ProcessSocketGroup(gX) end
				local ov = add and { addNodes = add } or nil
				if rep then ov = ov or {}; ov.repSlotName = rep.slot; ov.repItem = rep.item end
				return ov, function()
					for _ = 1, supAdd do table.remove(gX.gemList) end
					if supAdd > 0 then build.skillsTab:ProcessSocketGroup(gX) end
					for i = #groups, 1, -1 do for _, g in ipairs(novos) do if groups[i] == g then table.remove(groups, i) end end end
				end, novos
			end
			local function medir(pecas, var, tudo)
				medidas = medidas + 1
				local ov, desfaz, novos = aplicar(pecas)
				local old = input[var]
				if var and old == nil then input[var] = true; build.configTab:BuildModList() end
				Pot.on = tudo and true or false
				local okM, env = pcall(calcComX, tracks, ov)
				Pot.on = false
				if var and old == nil then input[var] = nil; build.configTab:BuildModList() end
				desfaz()
				if not okM then return nil end
				-- gema do pacote que o PoB desliga na build (ex.: Escape Shot sem arco) não produz nada: pacote impossível
				for _, as in ipairs(env.player.activeSkillList or {}) do
					if as.disableReason then for _, g in ipairs(novos) do if as.socketGroup == g then return nil end end end
				end
				local o = env.player.output
				-- o que a build não consegue manter no jogo por causa das peças: spirit negativo ou mana menor que o custo (o que já
				-- faltava antes delas não conta). Atributo que falta não corta: árvore e itens tapam, então fica marcado
				local faltaAtr = C2.faltaAtributo(o)
				local semRecurso = (finito(o.SpiritUnreserved) or 0) < math.min(0, finito(bOut.SpiritUnreserved) or 0)
					or ((finito(o.ManaCost) or 0) > (finito(o.ManaUnreserved) or math.huge) and (finito(bOut.ManaCost) or 0) <= (finito(bOut.ManaUnreserved) or math.huge))
				return { semRecurso = semRecurso or nil, faltaAtributo = faltaAtr > C2.faltaAtributo(bOut) and faltaAtr or nil, dpsSeg = finito(dpsOf(env)), golpes = finito(defesaDe(o)), dps = pctOf(tudo and bDT or bD, dpsOf(env)), defesa = pctOf(bF, defesaDe(o)), spiritLivre = finito(o.SpiritUnreserved), manaLivre = finito(o.ManaUnreserved) }
			end
			local cards, cortados, vistos = {}, { dano = 0, defesa = 0, recurso = 0 }, {}
			local vars = {}
			for var in pairs(cons) do if porVar[var] and prod[var] and not (fontesJa[porVar[var].estado]) then vars[#vars + 1] = var end end
			table.sort(vars)
			for _, var in ipairs(vars) do
				-- poda: os consumidores que mais rendem sozinhos com o estado ligado (o teto da peça)
				local cs = {}
				for _, c in ipairs(cons[var]) do
					if medidas >= maxMedidas then break end
					c.teto = medir({ c }, var, false)
					if c.teto and c.teto.dps and c.teto.dps > 0 then cs[#cs + 1] = c end
				end
				table.sort(cs, function(a, b) return a.teto.dps > b.teto.dps or (a.teto.dps == b.teto.dps and tostring(a.id) < tostring(b.id)) end)
				while #cs > porEstado do table.remove(cs) end
				local ps = {}
				for _, x in ipairs(prod[var]) do ps[#ps + 1] = x end
				table.sort(ps, function(a, b) return (a.custo or 1) < (b.custo or 1) or ((a.custo or 1) == (b.custo or 1) and tostring(a.id) < tostring(b.id)) end)
				while #ps > porEstado do table.remove(ps) end
				local combos = {}
				for _, pr in ipairs(ps) do
					for i, c in ipairs(cs) do
						if not (pr.tipo == c.tipo and pr.id == c.id) then
							combos[#combos + 1] = { pr, c }
							for j = i + 1, #cs do if not (pr.tipo == cs[j].tipo and pr.id == cs[j].id) then combos[#combos + 1] = { pr, c, cs[j] } end end
						end
					end
				end
				for _, pecas in ipairs(combos) do
					if medidas >= maxMedidas then break end
					local nSup, nUni = 0, 0
					for _, pc in ipairs(pecas) do if pc.tipo == "suporte" then nSup = nSup + 1 elseif pc.tipo == "unico" then nUni = nUni + 1 end end
					local chave = {}
					for _, pc in ipairs(pecas) do chave[#chave + 1] = pc.tipo .. ":" .. tostring(pc.id) end
					table.sort(chave)
					local k = table.concat(chave, "+")
					if #atuais + nSup <= 5 and nUni <= 1 and not vistos[k] then
						vistos[k] = true
						local real = medir(pecas, var, false)
						if real and real.dps then
							if real.semRecurso then cortados.recurso = cortados.recurso + 1
							elseif (100 + real.dps) < minDano then cortados.dano = cortados.dano + 1
							elseif real.defesa and (100 + real.defesa) < minDefesa then cortados.defesa = cortados.defesa + 1
							elseif real.dps > 0 then
								local tudo = medir(pecas, var, true)
								local pts, enc = custoDe(pecas, spec)
								local custo = math.max(1, pts + enc)
								local lista = {}
								for _, pc in ipairs(pecas) do
									local x = { tipo = pc.tipo, id = pc.id, nome = pc.nome, nivel = pc.nivel, custo = pc.custo, motivo = pc.motivo, slot = pc.slot }
									if pc.tipo == "unico" then
										x.raw = pc.item:BuildRaw()
										local cur = itemNaParte(pc.slot)
										x.sai = cur and cur.name or nil
									end
									if pc.tipo == "suporte" then
										local sups = {}
										for _, a in ipairs(atuais) do sups[#sups + 1] = a end
										sups[#sups + 1] = { id = pc.id, level = pc.nivel }
										x.suportesDepois = sups
									end
									lista[#lista + 1] = x
								end
								cards[#cards + 1] = { estado = porVar[var].estado, var = var, rotulo = porVar[var].rotulo, pecas = lista,
									pontos = pts, encaixes = enc, real = real, tudoLigado = tudo, porCusto = real.dps / custo }
							end
						end
					end
				end
			end
			table.sort(cards, function(a, b) return a.porCusto > b.porCusto or (a.porCusto == b.porCusto and a.real.dps > b.real.dps) end)
			-- mesmo estado e mesmos consumidores com outro produtor: um cartão só, os outros produtores viram alternativas
			local porChave, unicos = {}, {}
			for _, c in ipairs(cards) do
				local ks = {}
				for i = 2, #c.pecas do ks[#ks + 1] = c.pecas[i].tipo .. ":" .. tostring(c.pecas[i].id) end
				table.sort(ks)
				local k = c.var .. "|" .. table.concat(ks, "+")
				if porChave[k] then
					local alt = porChave[k].alternativas
					if #alt < 6 then alt[#alt + 1] = { tipo = c.pecas[1].tipo, id = c.pecas[1].id, nome = c.pecas[1].nome, dps = c.real.dps } end
				else
					c.alternativas = {}
					porChave[k] = c
					unicos[#unicos + 1] = c
				end
			end
			cards = unicos
			local maxCards = math.floor(tonumber(p.maxCards) or 12)
			while #cards > maxCards do table.remove(cards) end
			return { skill = ms and ms.activeEffect and ms.activeEffect.grantedEffect.name, pacotes = cards, cortados = cortados,
				minDano = minDano, minDefesa = minDefesa, medidas = medidas, limiteMedidas = medidas >= maxMedidas or nil,
				estadosOlhados = #vars, pontosLivres = math.max(0, treePoints().levelMax - treePoints().used) }
		end)
		Pot.on = potAntes
		Inteira.rodando = inteiraAntes
		build.configTab:BuildModList()
		if not ok then error(res, 0) end
		return res
	end
end

-- 0.1.109: cartão "quem extrai o empalamento" (P1b + P3, regras do Leandro 24/12: até 3 peças, só aplica no clique).
-- Quando a build empala e nada extrai (Imp.noEnv: "nenhum ataque extrai"), o empalamento vale 0. Por mecânica: cada gema
-- ativa que ataca (a própria skill ou os lacaios dela, etiquetas do PoB) entra num grupo novo e é medida no PoB com a
-- regra do glossário; as melhores ganham até 2 suportes que extraem mais (stat oficial
-- "extract_up_to_X_additional_impale_stacks_on_hit"). Mede o dano da skill X (que empala), sem a build inteira somada.
-- Recusa gema que o PoB desliga (disableReason) e peça que aumenta a falta de atributo. Só leitura.
do
	local function extraDoSuporte(gd)
		local maior = 0
		for _, ss in ipairs(gd.grantedEffect and gd.grantedEffect.statSets or {}) do
			for _, cs in ipairs(ss.constantStats or {}) do
				if cs[1] == "extract_up_to_X_additional_impale_stacks_on_hit" and tonumber(cs[2]) then maior = math.max(maior, tonumber(cs[2])) end
			end
		end
		return maior
	end
	local function ataca(ge)
		local st, mst = ge.skillTypes or {}, ge.minionSkillTypes or {}
		return (st[SkillType.Attack] or mst[SkillType.Attack]) and true or false
	end
	-- 0.1.111: cartão "skill que soma" (Build inteira). O otimizador monta a skill principal e os apoios; uma segunda skill
	-- de dano que não divide o tempo com a principal (lacaio persistente, totem, skill persistente; as que a Build inteira
	-- soma, regra única Inteira.ehPropria) ele não acrescenta sozinho. Este cartão mede cada gema dessas que a build ainda
	-- não tem (usável no nível e com os atributos de agora) num grupo novo, e as melhores ganham até 2 suportes que o PoB
	-- aplica nela. Regras de desenho-pacotes (Leandro 24/12): até 3 peças, mesma régua de metas, só aplica no clique.
	-- Recusa gema que o PoB desliga, que deixa o Spirit negativo ou que aumenta a falta de atributo. Só leitura.
	function commands.pacotes_soma(p)
		requireBuild()
		local tracks = validTracks(p)
		if not tracks[1] and build.mainSocketGroup then
			local g = build.skillsTab.socketGroupList[build.mainSocketGroup]
			if g then tracks = { { group = build.mainSocketGroup, active = g.mainActiveSkill or 1 } } end
		end
		assert(tracks[1], "escolha a skill X")
		local vazio = { pacotes = {}, cortados = { dano = 0, defesa = 0 }, minDano = 100, minDefesa = 100, medidas = 0, estadosOlhados = 0 }
		if not Inteira.on then vazio.motivo = "ligue a Build inteira (a segunda skill só soma nela)"; return vazio end
		local minDano = tonumber(p and p.minDano) or 100
		local minDefesa = tonumber(p and p.minDefesa) or 100
		local porGema = math.floor(tonumber(p and p.porGema) or 4)
		local maxMedidas = math.floor(tonumber(p and p.maxMedidas) or 400)
		local maxCards = math.floor(tonumber(p and p.maxCards) or 3)
		local groups = build.skillsTab.socketGroupList
		local charLevel = build.characterLevel or 1
		local potAntes = Pot.on
		local medidas = 0
		local ok, res = pcall(function()
			Pot.on = false
			local base = calcComX(tracks)
			local bOut = base.player.output
			local bD, bF, bReq = dpsOf(base), defesaDe(bOut), C2.faltaAtributo(bOut)
			Pot.on = true
			local okT, baseT = pcall(calcComX, tracks)
			Pot.on = false
			local bDT = okT and dpsOf(baseT) or nil
			local attrs = { Str = bOut.Str, Dex = bOut.Dex, Int = bOut.Int }
			local supLevel = math.min(5, maxSkillGemLevel(charLevel))
			local presentes = {}
			for _, g in ipairs(groups) do
				if g.enabled ~= false then for _, gem in ipairs(g.gemList or {}) do if gem.gemId then presentes[gem.gemId] = true end end end
			end
			-- mede o grupo novo; devolve a medida e a skill ativa dele (para saber que suportes o PoB aplica)
			local function medir(gemas, tudo)
				medidas = medidas + 1
				local g = { enabled = true, label = "", gemList = {}, mainActiveSkill = 1, mainActiveSkillCalcs = 1 }
				for _, x in ipairs(gemas) do g.gemList[#g.gemList + 1] = buffGemOf(x.id, data.gems[x.id], x.nivel) end
				groups[#groups + 1] = g
				local gi = #groups
				local okP = pcall(function() build.skillsTab:ProcessSocketGroup(g) end)
				Pot.on = tudo and true or false
				local okM, env = false, nil
				if okP then okM, env = pcall(calcComX, tracks) end
				Pot.on = false
				local ativa, desligada = nil, false
				if okM then
					for _, as in ipairs(env.player.activeSkillList or {}) do
						if as.socketGroup == g then
							if as.disableReason then desligada = true end
							ativa = ativa or as
						end
					end
				end
				for i = #groups, 1, -1 do if groups[i] == g then table.remove(groups, i) end end
				if not okM or desligada then return nil end
				local o = env.player.output
				local parte
				for _, pt in ipairs(o.BuildInteira and o.BuildInteira.partes or {}) do
					if pt.grupo == gi and pt.soma then parte = (parte or 0) + pt.dps end
				end
				return { dps = pctOf(tudo and bDT or bD, dpsOf(env)), defesa = pctOf(bF, defesaDe(o)), spiritLivre = finito(o.SpiritUnreserved),
					manaLivre = finito(o.ManaUnreserved), falta = C2.faltaAtributo(o), dpsSeg = finito(dpsOf(env)), golpes = finito(defesaDe(o)),
					parte = parte }, ativa
			end
			-- 1) gemas ativas que a build inteira soma (pelos tipos da própria gema), usáveis no nível e com os atributos de agora
			local cands, sups = {}, {}
			for id, gd in pairs(data.gems) do
				local ge = gd.grantedEffect
				if ge and not ge.hidden and gd.name and (gd.Tier or 0) >= 1 and not presentes[id] then
					local info = gemInfo(id, gd, charLevel, attrs, supLevel)
					if info.usable then
						if ge.support then
							sups[#sups + 1] = { id = id, nome = gd.name, nivel = info.level, ge = ge }
						else
							local st = ge.skillTypes or {}
							local tipos = {}
							for nome, tid in pairs(SkillType) do if st[tid] then tipos[#tipos + 1] = nome end end
							if not st[SkillType.Triggered] and (Inteira.ehPropria(table.concat(tipos, ","), nil) or st[SkillType.SummonsTotem] or st[SkillType.SummonsAttackTotem]) then
								cands[#cands + 1] = { id = id, nome = gd.name, nivel = info.level }
							end
						end
					end
				end
			end
			table.sort(cands, function(a, b) return a.id < b.id end)
			table.sort(sups, function(a, b) return a.id < b.id end)
			local function aceita(m)
				return m and m.dps and m.dps > 0 and (m.parte or 0) > 0 and (m.falta or 0) <= bReq + 1e-9
					and (m.spiritLivre == nil or m.spiritLivre >= 0)
			end
			local sozinhas = {}
			for _, a in ipairs(cands) do
				if medidas >= maxMedidas then break end
				local m, ativa = medir({ a })
				if aceita(m) then a.m = m; a.ativa = ativa; sozinhas[#sozinhas + 1] = a end
			end
			table.sort(sozinhas, function(a, b) return a.m.dps > b.m.dps or (a.m.dps == b.m.dps and a.id < b.id) end)
			while #sozinhas > porGema do table.remove(sozinhas) end
			-- 2) até 2 suportes que o PoB aplica na skill nova e que aumentam o total
			local cortados = { dano = 0, defesa = 0 }
			local cards = {}
			for _, a in ipairs(sozinhas) do
				local melhor = { gemas = { a }, m = a.m }
				local bons = {}
				for _, sp in ipairs(sups) do
					if medidas >= maxMedidas then break end
					if a.ativa and calcLib.canGrantedEffectSupportActiveSkill(sp.ge, a.ativa) then
						local m = medir({ a, sp })
						if aceita(m) and m.dps > a.m.dps then bons[#bons + 1] = { s = sp, m = m } end
					end
				end
				table.sort(bons, function(x, y) return x.m.dps > y.m.dps or (x.m.dps == y.m.dps and x.s.id < y.s.id) end)
				if bons[1] then melhor = { gemas = { a, bons[1].s }, m = bons[1].m } end
				if bons[2] and medidas < maxMedidas then
					local gemas = { a, bons[1].s, bons[2].s }
					local m = medir(gemas)
					if aceita(m) and m.dps > melhor.m.dps then melhor = { gemas = gemas, m = m } end
				end
				local m = melhor.m
				if (100 + m.dps) < minDano then cortados.dano = cortados.dano + 1
				elseif m.defesa and (100 + m.defesa) < minDefesa then cortados.defesa = cortados.defesa + 1
				else
					local tudo = medir(melhor.gemas, true)
					local lista, todas = {}, {}
					for _, x in ipairs(melhor.gemas) do todas[#todas + 1] = { id = x.id, level = x.nivel, quality = 0 } end
					for i, x in ipairs(melhor.gemas) do
						if i == 1 then
							lista[#lista + 1] = { tipo = "gema", id = x.id, nome = x.nome, nivel = x.nivel, gemas = todas,
								motivo = string.format("soma na Build inteira sem dividir o tempo da principal (%.0f de dano/s)", m.parte or 0) }
						else
							lista[#lista + 1] = { tipo = "suporte", id = x.id, nome = x.nome, nivel = x.nivel, noGrupoNovo = true,
								motivo = "o PoB aplica na skill nova e o total sobe" }
						end
					end
					local enc = #melhor.gemas
					cards[#cards + 1] = { estado = "soma", var = "soma", rotulo = "Segunda skill que soma (Build inteira)", pecas = lista,
						pontos = 0, encaixes = enc, real = { dps = m.dps, defesa = m.defesa, dpsSeg = m.dpsSeg, golpes = m.golpes, spiritLivre = m.spiritLivre, manaLivre = m.manaLivre },
						tudoLigado = tudo and { dps = tudo.dps, defesa = tudo.defesa, dpsSeg = tudo.dpsSeg, golpes = tudo.golpes, spiritLivre = tudo.spiritLivre, manaLivre = tudo.manaLivre } or nil,
						porCusto = m.dps / math.max(1, enc), alternativas = {} }
				end
			end
			table.sort(cards, function(a, b) return a.porCusto > b.porCusto or (a.porCusto == b.porCusto and a.real.dps > b.real.dps) end)
			while #cards > maxCards do table.remove(cards) end
			local ms = base.player.mainSkill
			return { skill = ms and ms.activeEffect and ms.activeEffect.grantedEffect.name, pacotes = cards, cortados = cortados,
				minDano = minDano, minDefesa = minDefesa, medidas = medidas, limiteMedidas = medidas >= maxMedidas or nil, estadosOlhados = 1 }
		end)
		Pot.on = potAntes
		build.configTab:BuildModList()
		if not ok then error(res, 0) end
		return res
	end
	function commands.pacotes_empalamento(p)
		requireBuild()
		local tracks = validTracks(p)
		if not tracks[1] and build.mainSocketGroup then
			local g = build.skillsTab.socketGroupList[build.mainSocketGroup]
			if g then tracks = { { group = build.mainSocketGroup, active = g.mainActiveSkill or 1 } } end
		end
		assert(tracks[1], "escolha a skill X")
		local vazio = { pacotes = {}, cortados = { dano = 0, defesa = 0 }, minDano = 100, minDefesa = 100, medidas = 0, estadosOlhados = 0 }
		if not danoNoAlvo then vazio.motivo = "ligue o Dano no alvo (o empalamento só é contado nele)"; return vazio end
		local minDano = tonumber(p and p.minDano) or 100
		local minDefesa = tonumber(p and p.minDefesa) or 100
		local porEstado = math.floor(tonumber(p and p.porEstado) or 4)
		local maxMedidas = math.floor(tonumber(p and p.maxMedidas) or 200)
		local maxCards = math.floor(tonumber(p and p.maxCards) or 4)
		local groups = build.skillsTab.socketGroupList
		local charLevel = build.characterLevel or 1
		local potAntes, inteiraAntes = Pot.on, Inteira.on
		local medidas = 0
		local ok, res = pcall(function()
			Pot.on, Inteira.on = false, false
			local base = calcComX(tracks)
			local bOut = base.player.output
			local imp = bOut.Empalamento
			if not imp or not imp.produtores or #imp.produtores == 0 or (imp.extratores and #imp.extratores > 0) then return vazio end
			local bD, bF, bReq = dpsOf(base), defesaDe(bOut), C2.faltaAtributo(bOut)
			Pot.on = true
			local okT, baseT = pcall(calcComX, tracks)
			Pot.on = false
			local bDT = okT and dpsOf(baseT) or nil
			local attrs = { Str = bOut.Str, Dex = bOut.Dex, Int = bOut.Int }
			local supLevel = math.min(5, maxSkillGemLevel(charLevel))
			local presentes = {}
			for _, g in ipairs(groups) do
				if g.enabled ~= false then for _, gem in ipairs(g.gemList or {}) do if gem.gemId then presentes[gem.gemId] = true end end end
			end
			-- mede o grupo novo (gemas) contra a build de agora; nil = o PoB desliga a skill ou a conta falha
			local function medir(gemas, tudo)
				medidas = medidas + 1
				local g = { enabled = true, label = "", gemList = {}, mainActiveSkill = 1, mainActiveSkillCalcs = 1 }
				for _, x in ipairs(gemas) do g.gemList[#g.gemList + 1] = buffGemOf(x.id, data.gems[x.id], x.nivel) end
				groups[#groups + 1] = g
				local okP = pcall(function() build.skillsTab:ProcessSocketGroup(g) end)
				Pot.on = tudo and true or false
				local okM, env = false, nil
				if okP then okM, env = pcall(calcComX, tracks) end
				Pot.on = false
				local desligada = false
				if okM then
					for _, as in ipairs(env.player.activeSkillList or {}) do
						if as.socketGroup == g and as.disableReason then desligada = true end
					end
				end
				for i = #groups, 1, -1 do if groups[i] == g then table.remove(groups, i) end end
				if not okM or desligada then return nil end
				local o = env.player.output
				local e = o.Empalamento
				return { dps = pctOf(tudo and bDT or bD, dpsOf(env)), defesa = pctOf(bF, defesaDe(o)), spiritLivre = finito(o.SpiritUnreserved),
					manaLivre = finito(o.ManaUnreserved), falta = C2.faltaAtributo(o), dpsSeg = finito(dpsOf(env)), golpes = finito(defesaDe(o)), extracoes = e and finito(e.extracoesPorSeg), empalamento = e and finito(e.dps) }
			end
			-- 1) gemas ativas que atacam, usáveis no nível e com os atributos de agora
			local ativas, sups = {}, {}
			for id, gd in pairs(data.gems) do
				local ge = gd.grantedEffect
				if ge and not ge.hidden and gd.name and (gd.Tier or 0) >= 1 and not presentes[id] then
					local info = gemInfo(id, gd, charLevel, attrs, supLevel)
					if info.usable then
						if ge.support then
							local x = extraDoSuporte(gd)
							if x > 0 then sups[#sups + 1] = { id = id, nome = gd.name, nivel = info.level, extra = x } end
						elseif ataca(ge) then
							ativas[#ativas + 1] = { id = id, nome = gd.name, nivel = info.level }
						end
					end
				end
			end
			table.sort(ativas, function(a, b) return a.id < b.id end)
			table.sort(sups, function(a, b) return a.extra > b.extra or (a.extra == b.extra and a.id < b.id) end)
			local function aceita(m)
				return m and m.dps and m.dps > 0 and (m.empalamento or 0) > 0 and (m.falta or 0) <= bReq + 1e-9
					and (m.spiritLivre == nil or m.spiritLivre >= 0)
			end
			local cortados = { dano = 0, defesa = 0 }
			local sozinhas = {}
			for _, a in ipairs(ativas) do
				if medidas >= maxMedidas then break end
				local m = medir({ a })
				if aceita(m) then a.m = m; sozinhas[#sozinhas + 1] = a end
			end
			table.sort(sozinhas, function(a, b) return a.m.dps > b.m.dps or (a.m.dps == b.m.dps and a.id < b.id) end)
			while #sozinhas > porEstado do table.remove(sozinhas) end
			-- 2) com até 2 suportes que extraem mais (que caibam na skill nova: regra do PoB)
			local cards = {}
			for _, a in ipairs(sozinhas) do
				local melhor = { gemas = { a }, m = a.m }
				-- suporte que não cabe na skill o PoB não aplica: sem ganho, fica fora. Com o Potencial ligado no app, a escolha
				-- do suporte olha a conta com os estados ligados (mais críticos = mais empalamentos criados, e aí extrair 2
				-- por acerto rende); o número do cartão continua o "real" (desligado) e o "tudo ligado"
				local function nota(gemas, m)
					if not potAntes then return m and m.dps end
					local t = medir(gemas, true)
					return t and t.dps
				end
				local notaA = nota({ a }, a.m) or a.m.dps
				local bons = {}
				for _, s in ipairs(sups) do
					if medidas >= maxMedidas then break end
					local m = medir({ a, s })
					local n = aceita(m) and nota({ a, s }, m)
					if n and n > notaA then bons[#bons + 1] = { s = s, m = m, n = n } end
				end
				table.sort(bons, function(x, y) return x.n > y.n or (x.n == y.n and x.s.id < y.s.id) end)
				local melhorN = notaA
				if bons[1] then melhor = { gemas = { a, bons[1].s }, m = bons[1].m }; melhorN = bons[1].n end
				if bons[2] and medidas < maxMedidas then
					local gemas = { a, bons[1].s, bons[2].s }
					local m = medir(gemas)
					local n = aceita(m) and nota(gemas, m)
					if n and n > melhorN then melhor = { gemas = gemas, m = m } end
				end
				local m = melhor.m
				if (100 + m.dps) < minDano then cortados.dano = cortados.dano + 1
				elseif m.defesa and (100 + m.defesa) < minDefesa then cortados.defesa = cortados.defesa + 1
				else
					local tudo = medir(melhor.gemas, true)
					local lista, todas = {}, {}
					for _, x in ipairs(melhor.gemas) do todas[#todas + 1] = { id = x.id, level = x.nivel, quality = 0 } end
					for i, x in ipairs(melhor.gemas) do
						if i == 1 then
							lista[#lista + 1] = { tipo = "gema", id = x.id, nome = x.nome, nivel = x.nivel, gemas = todas,
								motivo = string.format("ataca e extrai o empalamento (%.1f extrações/s)", m.extracoes or 0) }
						else
							lista[#lista + 1] = { tipo = "suporte", id = x.id, nome = x.nome, nivel = x.nivel, noGrupoNovo = true,
								motivo = string.format("extrai até %d a mais por acerto", x.extra) }
						end
					end
					local enc = #melhor.gemas
					cards[#cards + 1] = { estado = "empalamento", var = "empalamento", rotulo = "Empalamento (quem extrai)", pecas = lista,
						pontos = 0, encaixes = enc, real = { dps = m.dps, defesa = m.defesa, dpsSeg = m.dpsSeg, golpes = m.golpes, spiritLivre = m.spiritLivre, manaLivre = m.manaLivre },
						tudoLigado = tudo and { dps = tudo.dps, defesa = tudo.defesa, dpsSeg = tudo.dpsSeg, golpes = tudo.golpes, spiritLivre = tudo.spiritLivre, manaLivre = tudo.manaLivre } or nil,
						porCusto = m.dps / math.max(1, enc), alternativas = {} }
				end
			end
			table.sort(cards, function(a, b) return a.porCusto > b.porCusto or (a.porCusto == b.porCusto and a.real.dps > b.real.dps) end)
			while #cards > maxCards do table.remove(cards) end
			local ms = base.player.mainSkill
			return { skill = ms and ms.activeEffect and ms.activeEffect.grantedEffect.name, pacotes = cards, cortados = cortados,
				minDano = minDano, minDefesa = minDefesa, medidas = medidas, limiteMedidas = medidas >= maxMedidas or nil, estadosOlhados = 1 }
		end)
		Pot.on, Inteira.on = potAntes, inteiraAntes
		build.configTab:BuildModList()
		if not ok then error(res, 0) end
		return res
	end
end

-- =============================================================================================
-- Varredura por mecânica (Leandro 18/12/2026, regra "fale comigo antes de pensar"): a partir das TAGs e mecânicas da
-- skill X, todos os únicos com nível exigido até o da etapa e os nós da árvore que tocam qualquer uma delas, em 4 tipos:
--   1 = mais dano da mecânica (dano, efeito/magnitude, penetração, contra inimigo com o estado);
--   2 = mais vezes ou mais forte (chance, acúmulos, duração, mais projéteis/área);
--   3 = espalhar (passar o efeito para outros inimigos);
--   4 = ligar a mecânica onde ela não existia (ex. Plaguefinger: a skill passa a envenenar; dano que vira outro tipo).
-- Regra global (por mecânica, nunca skill por skill). A mecânica de cada linha vem das etiquetas que o próprio PoB pôs
-- no efeito (nome do efeito, ModFlag, KeywordFlag e condição "inimigo envenenado" etc.). Linha que o PoB não entende é
-- classificada pelo texto e fica "sem dado" (não entra na medida). Cada peça achada é medida no PoB contra a build
-- de agora (dano da skill X e golpes aguentados); só leitura, nada muda na build.
do
local MECS = {
	{ id = "Poison", kw = KeywordFlag.Poison, cond = "Poisoned", ailment = true, txt = { "poison" } },
	{ id = "Bleed", kw = KeywordFlag.Bleed, cond = "Bleeding", ailment = true, txt = { "bleed" } },
	{ id = "Ignite", kw = KeywordFlag.Ignite, cond = "Ignited", ailment = true, txt = { "ignite" } },
	{ id = "Shock", cond = "Shocked", ailment = true, txt = { "shock" } },
	{ id = "Chill", cond = "Chilled", ailment = true, txt = { "chill" } },
	{ id = "Freeze", cond = "Frozen", ailment = true, txt = { "freez", "frozen" } },
	{ id = "Electrocute", cond = "Electrocuted", ailment = true, txt = { "electrocut" } },
	{ id = "Physical", kw = KeywordFlag.Physical, dano = true, txt = { "physical" } },
	{ id = "Fire", kw = KeywordFlag.Fire, dano = true, txt = { "fire" } },
	{ id = "Cold", kw = KeywordFlag.Cold, dano = true, txt = { "cold" } },
	{ id = "Lightning", kw = KeywordFlag.Lightning, dano = true, txt = { "lightning" } },
	{ id = "Chaos", kw = KeywordFlag.Chaos, dano = true, txt = { "chaos" } },
	{ id = "Projectile", flag = ModFlag.Projectile, txt = { "projectile" } },
	{ id = "Area", flag = ModFlag.Area, nome = "AreaOfEffect", txt = { "area of effect", "area damage" } },
	{ id = "Melee", flag = ModFlag.Melee, txt = { "melee" } },
	{ id = "Minion", kw = KeywordFlag.Minion, txt = { "minion" } },
	{ id = "Totem", kw = KeywordFlag.Totem, txt = { "totem" } },
	{ id = "Dot", flag = ModFlag.Dot, nome = "DamageOverTime", txt = { "damage over time" } },
}
local MEC_POR_ID = {}
for _, m in ipairs(MECS) do MEC_POR_ID[m.id] = m end
-- nomes de efeito que são defesa do próprio personagem (resistir, evitar, imunidade, dano recebido): não tocam a skill
local NOME_DEFESA = { "Resist", "Self", "Avoid", "Immune", "Taken", "Cannot", "Leech", "Reduction", "Recoup", "Recovery" }
-- partes que a checagem de "vale para a skill" ignora: são as próprias mecânicas (a skill não tem etiqueta Poison no
-- golpe; o veneno é calculado à parte), então elas entram pela mecânica e não pelo filtro
local KW_MEC = OR64(KeywordFlag.Poison, KeywordFlag.Bleed, KeywordFlag.Ignite, KeywordFlag.Physical, KeywordFlag.Fire, KeywordFlag.Cold,
	KeywordFlag.Lightning, KeywordFlag.Chaos, KeywordFlag.Ailment, KeywordFlag.Hit, KeywordFlag.PhysicalDot, KeywordFlag.LightningDot,
	KeywordFlag.ColdDot, KeywordFlag.FireDot, KeywordFlag.ChaosDot, KeywordFlag.MatchAll)
local FLAG_MEC = OR64(ModFlag.Ailment, ModFlag.Dot, ModFlag.Hit)
local function valeParaSkillVarredura(mod, cfg)
	if not cfg then return true end
	local f = AND64(mod.flags or 0, NOT64(FLAG_MEC))
	if AND64(cfg.flags or 0, f) ~= f then return false end
	local kw = AND64(mod.keywordFlags or 0, NOT64(KW_MEC))
	if kw ~= 0 then
		if AND64(mod.keywordFlags or 0, KeywordFlag.MatchAll) ~= 0 then return AND64(cfg.keywordFlags or 0, kw) == kw end
		return AND64(cfg.keywordFlags or 0, kw) ~= 0
	end
	return true
end
-- as mecânicas que a skill X tem hoje, pelo que o PoB calculou
-- Um efeito pequeno de outra fonte (um pouco de frio de um item, 1% de chance de choque) não faz a mecânica ser da
-- skill: tipo de dano conta com 5% ou mais do dano por golpe (ou com a etiqueta da própria skill); estado conta com
-- 5% ou mais de chance, dano por segundo próprio ou acúmulo médio de 5% ou mais por golpe.
local PISO_MEC = 5
local function maior(out, k)
	local best = 0
	for _, o in ipairs({ out, out.MainHand or {}, out.OffHand or {} }) do
		local v = o[k]
		if type(v) == "number" and v == v and v ~= math.huge and v > best then best = v end
	end
	return best
end
local function mecanicasDaSkill(env)
	local ms = env.player.mainSkill
	local cfg = ms and ms.skillCfg or {}
	local out = env.player.output
	local somaGolpe = 0
	for _, m in ipairs(MECS) do if m.dano then somaGolpe = somaGolpe + maior(out, m.id .. "HitAverage") end end
	local t = {}
	for _, m in ipairs(MECS) do
		local tem = false
		if m.ailment then
			tem = maior(out, m.id .. "Chance") >= PISO_MEC or maior(out, m.id .. "DPS") > 0 or maior(out, m.id .. "BuildupAvg") >= PISO_MEC
		elseif m.dano then
			tem = (somaGolpe > 0 and maior(out, m.id .. "HitAverage") / somaGolpe * 100 >= PISO_MEC) or (m.kw and AND64(cfg.keywordFlags or 0, m.kw) ~= 0)
		elseif m.flag then
			tem = AND64(cfg.flags or 0, m.flag) ~= 0
		elseif m.kw then
			tem = AND64(cfg.keywordFlags or 0, m.kw) ~= 0
		end
		if m.id == "Minion" and ms and ms.minion then tem = true end
		if m.id == "Totem" and ms and ms.skillFlags and ms.skillFlags.totem then tem = true end
		if m.id == "Dot" and maior(out, "TotalDotDPS") > 0 then tem = true end
		if tem then t[m.id] = true end
	end
	return t
end
local function contemAlgum(s, lista)
	for _, k in ipairs(lista) do if s:find(k, 1, true) then return true end end
	return false
end
-- tipo do efeito para a mecânica m, pelo nome do efeito do PoB
local function tipoPeloNome(nome, m, tem)
	local liga = nome:find("Can" .. m.id, 1, true) or nome:find(m.id .. "Chance", 1, true) or nome:find("ConvertTo" .. m.id, 1, true)
		or nome:find("GainAs" .. m.id, 1, true) or nome:find("As" .. m.id, 1, true)
	if liga then return tem[m.id] and (nome:find("Chance", 1, true) and 2 or 1) or 4 end
	if contemAlgum(nome, { "Duration", "Stack", "Faster", "Buildup", "Count", "Chance" }) then return 2 end
	if contemAlgum(nome, { "Damage", "Magnitude", "Effect", "Penetration", "Exposure", "Multiplier", "Crit" }) or nome:match("Min$") or nome:match("Max$") then return 1 end
	return 2
end
-- as mecânicas que um efeito do PoB toca, com o tipo; vazio = não toca nenhuma
local function achadosDoMod(mod, cfg, tem)
	local nome = mod.name or ""
	if contemAlgum(nome, NOME_DEFESA) then return {} end
	local cond
	for _, tag in ipairs(mod) do
		if tag.type == "ActorCondition" and tag.actor == "enemy" and tag.var then cond = tag.var end
	end
	local res = {}
	for _, m in ipairs(MECS) do
		local toca = nome:find(m.nome or m.id, 1, true) ~= nil
			or (m.kw and AND64(mod.keywordFlags or 0, m.kw) ~= 0)
			or (m.flag and AND64(mod.flags or 0, m.flag) ~= 0)
			or (m.cond and cond == m.cond)
		if m.dano and not toca and nome:find("Elemental", 1, true) and not nome:find("Ailment", 1, true) and (m.id == "Fire" or m.id == "Cold" or m.id == "Lightning") then toca = true end
		if toca then
			local tipo = (m.cond and cond == m.cond) and 1 or tipoPeloNome(nome, m, tem)
			-- só o que a skill tem, ou o que liga uma mecânica nova; e o efeito tem de poder valer para a skill
			if (tem[m.id] or tipo == 4) and valeParaSkillVarredura(mod, cfg) then res[#res + 1] = { mec = m.id, tipo = tipo } end
		end
	end
	return res
end
local function txtEspalha(l)
	return l:find("spread", 1, true) or l:find("contagio", 1, true) or l:find("nearby enem", 1, true) and (l:find("inflict", 1, true) or l:find("appl", 1, true))
end
-- linha de texto (entendida ou não pelo PoB): espalhar só se lê no texto; linha não entendida é classificada pelo texto
-- linha sobre o próprio personagem (remover, evitar, imunidade, dano recebido): não toca a skill
local TXT_DEFESA = { "%f[%a]you are%f[%A]", "%f[%a]on you%f[%A]", "%f[%a]remove", "immun", "%f[%a]avoid", "%f[%a]taken%f[%A]", "against you" }
local function temPalavra(l, lista)
	for _, k in ipairs(lista) do if l:find("%f[%a]" .. k) then return true end end
	return false
end
local function achadosDoTexto(linha, tem, lida)
	local l = linha:lower()
	local res = {}
	for _, k in ipairs(TXT_DEFESA) do if l:find(k) then return res end end
	for _, m in ipairs(MECS) do
		if temPalavra(l, m.txt) then
			local tipo
			if txtEspalha(l) then tipo = 3
			elseif not lida then
				if l:find("chance to", 1, true) or l:find(" can ", 1, true) or l:find("as extra", 1, true) or l:find("converted to", 1, true) then tipo = tem[m.id] and 2 or 4
				elseif contemAlgum(l, { "damage", "magnitude", "effect" }) then tipo = 1
				else tipo = 2 end
			end
			if tipo and (tem[m.id] or tipo == 4) then res[#res + 1] = { mec = m.id, tipo = tipo } end
		end
	end
	return res
end
-- junta os achados de uma linha: { linha, lida, achados = { {mec, tipo} } }
local function linhaVarredura(texto, mods, lida, cfg, tem)
	local vistos, ach = {}, {}
	local function por(a)
		local k = a.mec .. "|" .. a.tipo
		if not vistos[k] then vistos[k] = true; ach[#ach + 1] = a end
	end
	if lida then for _, mod in ipairs(mods or {}) do for _, a in ipairs(achadosDoMod(mod, cfg, tem)) do por(a) end end end
	for _, a in ipairs(achadosDoTexto(texto, tem, lida)) do por(a) end
	if not ach[1] then return nil end
	return { linha = texto, lida = lida, achados = ach }
end
local function linhasDoUnicoVarredura(item, cfg, tem)
	local out = {}
	for _, group in ipairs({ item.implicitModLines or {}, item.explicitModLines or {} }) do
		for _, ml in ipairs(group) do
			if not ml.variantList or not item.variant or ml.variantList[item.variant] then
				local texto = itemLib.applyRange(ml.line, ml.range or 0.5)
				local lv = linhaVarredura(texto, ml.modList, not ml.extra, cfg, tem)
				if lv then out[#out + 1] = lv end
			end
		end
	end
	return out
end
local function linhasDoNoVarredura(node, cfg, tem)
	local out = {}
	for i, l in ipairs(node.sd or {}) do
		local m = node.mods and node.mods[i] or {}
		if not m.combined then
			local lv = linhaVarredura(l, m.list, m.list ~= nil and not m.extra, cfg, tem)
			if lv then out[#out + 1] = lv end
		end
	end
	if node.type == "Keystone" then
		local ks = build.spec.tree.keystoneMap and build.spec.tree.keystoneMap[node.dn or node.name]
		if ks and ks.modList and not out[1] then
			local lv = linhaVarredura(node.dn or node.name, ks.modList, true, cfg, tem)
			if lv then out[#out + 1] = lv end
		end
	end
	return out
end
-- tipos que a peça tem (os 4 da varredura), em ordem
local function tiposDe(linhas)
	local t, l = {}, {}
	for _, lv in ipairs(linhas) do for _, a in ipairs(lv.achados) do t[a.tipo] = true end end
	for i = 1, 4 do if t[i] then l[#l + 1] = i end end
	return l
end
local function mecsDe(linhas)
	local t, l = {}, {}
	for _, lv in ipairs(linhas) do for _, a in ipairs(lv.achados) do if not t[a.mec] then t[a.mec] = true; l[#l + 1] = a.mec end end end
	return l
end
local function semDadoDe(linhas)
	for _, lv in ipairs(linhas) do if not lv.lida then return true end end
	return false
end

-- o que a varredura acha, sem medir: base para a tela (com medida) e para as funções automáticas (prioridade)
local function varrerSemMedir(tracks, nivel, maxCusto)
	local base = calcComX(tracks)
	local cfg = base.player.mainSkill and base.player.mainSkill.skillCfg
	local tem = mecanicasDaSkill(base)
	local spec = build.spec
	local asc = spec.curAscendClassName
	local unicos = {}
	for _, t in ipairs(uniquesComFaixa(0.5)) do
		local req = t.requirements and t.requirements.level or 0
		if req <= nivel then
			local linhas = linhasDoUnicoVarredura(t, cfg, tem)
			if linhas[1] then unicos[#unicos + 1] = { item = t, nome = t.name, tipoItem = t.type, nivel = req, linhas = linhas } end
		end
	end
	-- nós: um por texto (o mais perto), para os pequenos iguais não repetirem
	local porTexto = {}
	for id, node in pairs(spec.nodes) do
		if treeNodeOk(node, asc) and not node.alloc and not node.isAttribute and node.type ~= "Socket" and node.path and node.pathDist
			and node.pathDist <= maxCusto then
			local linhas = linhasDoNoVarredura(node, cfg, tem)
			if linhas[1] then
				local k = table.concat(node.sd or {}, "|") .. "|" .. tostring(node.ascendancyName)
				local cur = porTexto[k]
				if not cur or node.pathDist < cur.custo or (node.pathDist == cur.custo and id < cur.id) then
					porTexto[k] = { id = id, nome = node.dn or node.name, custo = node.pathDist, tipoNo = node.type == "Keystone" and "chave" or (node.isNotable or node.type == "Notable") and "notavel" or (node.ascendancyName and "ascensao" or "pequeno"),
						ascensao = node.ascendancyName and true or nil, linhas = linhas }
				end
			end
		end
	end
	local nos = {}
	for _, n in pairs(porTexto) do nos[#nos + 1] = n end
	table.sort(nos, function(a, b) return a.custo < b.custo or (a.custo == b.custo and a.id < b.id) end)
	table.sort(unicos, function(a, b) return a.nome < b.nome end)
	return base, tem, unicos, nos
end

varredura.semMedir = varrerSemMedir
-- para a árvore automática: notáveis e chaves que a varredura acha (com alguma linha que o PoB lê, senão a medida
-- não diz nada), até maxCusto pontos. Só os ids; quem chama mede pelo caminho, como os outros candidatos.
function varredura.nosAlvo(tracks, maxCusto)
	local base = calcComX(tracks)
	local cfg = base.player.mainSkill and base.player.mainSkill.skillCfg
	local tem = mecanicasDaSkill(base)
	local ids = {}
	for id, node in pairs(build.spec.nodes) do
		if not node.alloc and not node.ascendancyName and (node.type == "Keystone" or node.type == "Notable" or node.isNotable)
			and node.path and node.pathDist and node.pathDist <= maxCusto then
			for _, lv in ipairs(linhasDoNoVarredura(node, cfg, tem)) do
				if lv.lida then ids[#ids + 1] = id; break end
			end
		end
	end
	table.sort(ids)
	return ids
end

function commands.varredura(p)
	requireBuild()
	local tracks = validTracks(p)
	assert(tracks[1], "escolha a skill X")
	local nivel = math.floor(tonumber(p.level) or build.characterLevel or 1)
	local maxCusto = math.floor(tonumber(p.maxCusto) or 12)
	local maxEval = math.floor(tonumber(p.maxEval) or 400)
	local pesos = p.pesos or {}
	local base, tem, unicos, nos = varredura.semMedir(tracks, nivel, maxCusto)
	local bOut = base.player.output
	local bF, bHits = focoDe(bOut), defesaDe(bOut)
	local skill = base.player.mainSkill and base.player.mainSkill.activeEffect and base.player.mainSkill.activeEffect.grantedEffect.name
	local calculos = 0
	local function medir(ov)
		if calculos >= maxEval then return { semMedida = "limite de cálculos" } end
		calculos = calculos + 1
		local ok, env = pcall(calcComX, tracks, ov)
		if not ok then return { semMedida = "erro no cálculo" } end
		local o = env.player.output
		local dano, defesa = pctFoco(bF, o), pctOf(bHits, defesaDe(o))
		return { dano = dano, defesa = defesa, nota = notaOf(dano, defesa, pesos) }
	end
	-- partes onde um único pode entrar (as do PoB, sem frascos e amuletos; joias só nos encaixes pegos)
	local partes = slotsUnicos({ slots = { "Weapon 1", "Weapon 2", "Helmet", "Body Armour", "Gloves", "Boots", "Amulet", "Ring 1", "Ring 2", "Belt" }, jewels = true })
	local outU = {}
	for _, u in ipairs(unicos) do
		local r = { nome = u.nome, tipoItem = u.tipoItem, nivel = u.nivel, tipos = tiposDe(u.linhas), mecanicas = mecsDe(u.linhas), semDado = semDadoDe(u.linhas), linhas = u.linhas }
		local parte
		for _, s in ipairs(partes) do if uniqueCabe(u.item, s, nivel) then parte = s; break end end
		if copiasEquipadas(u.nome, nil) > 0 then
			r.semMedida = "já está na build"
		elseif parte then
			r.parte = parte
			local m = medir({ repSlotName = parte, repItem = u.item })
			r.dano, r.defesa, r.nota, r.semMedida = m.dano, m.defesa, m.nota, m.semMedida
		else
			r.semMedida = "não cabe nas partes de agora"
		end
		outU[#outU + 1] = r
	end
	local spec = build.spec
	local outN = {}
	for _, n in ipairs(nos) do
		local r = { id = n.id, nome = n.nome, custo = n.custo, tipoNo = n.tipoNo, tipos = tiposDe(n.linhas), mecanicas = mecsDe(n.linhas), semDado = semDadoDe(n.linhas), linhas = n.linhas }
		local add = {}
		for _, pn in ipairs(spec.nodes[n.id].path or {}) do
			add[(pn.isAttribute and pn.options) and attrCopy(pn, spec.attributeIndex or 1) or pn] = true
		end
		local m = medir({ addNodes = add })
		r.dano, r.defesa, r.nota, r.semMedida = m.dano, m.defesa, m.nota, m.semMedida
		outN[#outN + 1] = r
	end
	local mecs = {}
	for _, m in ipairs(MECS) do if tem[m.id] then mecs[#mecs + 1] = m.id end end
	return { skill = skill, nivel = nivel, maxCusto = maxCusto, mecanicas = mecs, unicos = outU, nos = outN, calculos = calculos, limite = calculos >= maxEval or nil }
end
end

-- =============================================================================================
-- Fase 15e: peças-chave da build (pensado para a build de referência, num motor separado). Teste de remoção: tira só
-- uma peça e mede no PoB (dano da habilidade X como principal, golpes aguentados, vida, escudo, resistências).
-- Peças: itens equipados, suportes da X, outros grupos de habilidade (auras, maldições, buffs), notáveis, chaves e
-- nós de ascensão pegos. Linhas de item que o PoB não entende ficam listadas ("sem dado": não entram na conta).
-- Pares: candidatos do grafo de condições (uma peça aplica um estado que a outra usa) e das peças mais fortes entre
-- si; sinergia confirmada quando tirar as duas juntas perde mais do que a soma de tirar cada uma sozinha.
local copiasManuais
-- Grupos de habilidade que existem por causa de uma peça (nó ou item): o grupo da própria fonte e grupos postos à mão
-- que repetem a mesma skill (ex.: Virtuous Barrier do nó Essence of Virtue). No jogo a skill só existe por causa da
-- fonte; sem tirar o grupo junto, a fonte parecia render zero (auditoria 12/12).
copiasManuais = function(ehFonte)
	local ids = {}
	for _, g in ipairs(build.skillsTab.socketGroupList) do
		if g.source and ehFonte(g) then
			for _, gem in ipairs(g.gemList or {}) do if gem.skillId then ids[gem.skillId] = true end end
		end
	end
	local out = {}
	-- o próprio grupo da fonte também sai: o PoB não tira a skill dada pelo nó quando o nó sai só na conta (removeNodes)
	for _, g in ipairs(build.skillsTab.socketGroupList) do if g.source and ehFonte(g) and g.enabled ~= false then out[#out + 1] = g end end
	if not next(ids) then return out end
	for _, g in ipairs(build.skillsTab.socketGroupList) do
		if not g.source and g.enabled ~= false then
			for _, gem in ipairs(g.gemList or {}) do
				if gem.skillId and ids[gem.skillId] and not isSupport(gem) then out[#out + 1] = g; break end
			end
		end
	end
	return out
end
local function pecaRemover(id, X)
	local juntos = id:sub(1, 1) == "+"
	if juntos then id = id:sub(2) end
	local tipo, ref = id:match("^(%a+):(.+)$")
	if tipo == "item" then
		local slot = build.itemsTab.slots[ref]
		assert(slot, "parte desconhecida: " .. ref)
		local old = slot.selItemId
		-- skill que o item dá e que a build também tem num grupo posto à mão: o grupo sai junto com o item
		local copias = copiasManuais(function(g) return g.source and g.slot == ref end)
		local olds = {}
		return { aplicar = function() slot.selItemId = 0; for i, g in ipairs(copias) do olds[i] = g.enabled; g.enabled = false end end,
			voltar = function() slot.selItemId = old; for i, g in ipairs(copias) do g.enabled = olds[i] end end }
	elseif tipo == "sup" or tipo == "grupo" then
		local g = build.skillsTab.socketGroupList[tipo == "sup" and X.group or tonumber(ref)]
		local alvo = tipo == "sup" and g.gemList[tonumber(ref)] or g
		assert(alvo, "peça desconhecida: " .. id)
		local old = alvo.enabled
		return { aplicar = function() alvo.enabled = false end, voltar = function() alvo.enabled = old end }
	elseif tipo == "no" then
		local node = build.spec.nodes[tonumber(ref)]
		assert(node and node.alloc, "nó não está pego: " .. ref)
		-- auditoria 12/12: id "+no:N" = o nó junto com os nós pegos que só se ligam por ele (caminho e nó de escolha,
		-- ex.: Implanted Gems -> Neurological Implants; o PoB guarda essa lista em node.depends). "no:N" = só o nó.
		local nos = { node }
		if juntos then for _, d in ipairs(node.depends or {}) do if d ~= node and d.alloc then nos[#nos + 1] = d end end end
		local r = { nos = nos }
		-- skill que o nó dá e que a build também tem num grupo posto à mão: o grupo sai junto
		local copias = copiasManuais(function(g) return g.source == "Tree:" .. ref end)
		if #copias > 0 then
			local olds = {}
			r.aplicar = function() for i, g in ipairs(copias) do olds[i] = g.enabled; g.enabled = false end end
			r.voltar = function() for i, g in ipairs(copias) do g.enabled = olds[i] end end
		end
		return r
	end
	error("peça desconhecida: " .. id)
end
local function semPecas(ids, X, fn)
	local rs, rem = {}, nil
	for _, id in ipairs(ids) do
		local r = pecaRemover(id, X)
		rs[#rs + 1] = r
		for _, n in ipairs(r.nos or {}) do rem = rem or {}; rem[n] = true end
	end
	for _, r in ipairs(rs) do if r.aplicar then r.aplicar() end end
	local ok, res = pcall(fn, rem and { removeNodes = rem } or nil)
	for i = #rs, 1, -1 do if rs[i].voltar then rs[i].voltar() end end
	if not ok then error(res) end
	return res
end
-- auditoria 12/12: além de dano e golpes, os números que o PoB calcula e que uma peça pode mexer sozinha
-- (spirit, regeneração, tempo de sobrevivência, totem...). Sem eles, peça útil aparecia como "rende zero".
local MAIS_KEYS = { "Spirit", "SpiritUnreserved", "ManaUnreserved", "LifeUnreserved", "ManaRegenRecovery", "LifeRegenRecovery",
	"EnergyShieldRegenRecovery", "EHPSurvivalTime", "TotalEHP", "Armour", "Evasion", "EffectiveMovementSpeedMod", "ManaCost",
	"ManaPerSecondCost", "Speed", "CritChance", "TotemLife", "TotemPlacementTime", "TotemDurationMod", "ActiveTotemLimit",
	"LifeLeechGainRate", "ManaLeechGainRate", "StunThreshold", "AilmentThreshold" }
local function medidaPeca(tracks, ov)
	local out = calcComX(tracks, ov).player.output
	local mais = {}
	for _, k in ipairs(MAIS_KEYS) do mais[k] = finito(out[k]) end
	local req = {}
	for _, a in ipairs({ "Str", "Dex", "Int" }) do
		local r, v = finito(out["Req" .. a]), finito(out[a])
		if r and v and r > v then req[a] = { req = r, tem = v } end
	end
	return { dps = finito(out.CombinedDPS), foco = focoDe(out), golpes = finito(out.TotalNumberOfHits), defesa = defesaDe(out), Life = finito(out.Life), EnergyShield = finito(out.EnergyShield), Mana = finito(out.Mana),
		FireResist = finito(out.FireResist), ColdResist = finito(out.ColdResist), LightningResist = finito(out.LightningResist), ChaosResist = finito(out.ChaosResist),
		mais = mais, reqFalta = next(req) and req or nil }
end
-- linhas de um nó que o PoB não entende (node.mods[i].extra): "sem dado", como as linhas de item
local function nodeSemDado(node)
	local lines = {}
	for i, m in ipairs(node.mods or {}) do
		if m.extra and node.sd and node.sd[i] then lines[#lines + 1] = node.sd[i] end
	end
	return lines
end
-- Custom Modifiers da aba Configuração: texto livre digitado por quem fez a build, sem fonte no jogo. Mede quanto
-- tudo isso pesa e cada linha sozinha (tirar a linha e recalcular); diz também se o PoB entende a linha.
local function customBlocks()
	local cs = build.configTab.configSets and build.configTab.configSets[build.configTab.activeConfigSetId]
	local list = cs and cs.customModsList or {}
	local blocos, temTexto = {}, false
	for _, b in ipairs(list) do
		if b.enabled ~= false and b.text and #b.text > 0 then temTexto = true; blocos[#blocos + 1] = { dono = b, campo = "text" } end
	end
	local input = build.configTab.input
	if not temTexto and type(input.customMods) == "string" and #input.customMods > 0 then blocos[#blocos + 1] = { dono = input, campo = "customMods" } end
	return blocos
end
local function medirManuais(tracks)
	local blocos = customBlocks()
	local linhas = {}
	for bi, b in ipairs(blocos) do
		b.orig = b.dono[b.campo]
		b.linhas = {}
		for line in b.orig:gmatch("([^\n]*)\n?") do b.linhas[#b.linhas + 1] = line end
		for li, line in ipairs(b.linhas) do
			local t = StripEscapes(line):match("^%s*(.-)%s*$")
			if t ~= "" then
				local mods, extra = modLib.parseMod(t)
				linhas[#linhas + 1] = { bloco = bi, i = li, texto = t, entende = (mods ~= nil and #mods > 0 and not extra) or false }
			end
		end
	end
	if #linhas == 0 then return nil end
	local function medirCom(semLinha)
		for _, b in ipairs(blocos) do
			local keep = {}
			for li, line in ipairs(b.linhas) do if not semLinha(b, li) then keep[#keep + 1] = line end end
			b.dono[b.campo] = table.concat(keep, "\n")
		end
		build.configTab:BuildModList()
		local ok, m = pcall(medidaPeca, tracks)
		for _, b in ipairs(blocos) do b.dono[b.campo] = b.orig end
		build.configTab:BuildModList()
		if not ok then error(m) end
		return m
	end
	local res = { sem = medirCom(function() return true end), linhas = {} }
	for _, ln in ipairs(linhas) do
		local item = { texto = ln.texto, entende = ln.entende }
		if ln.entende then item.sem = medirCom(function(b, li) return b == blocos[ln.bloco] and li == ln.i end) end
		res.linhas[#res.linhas + 1] = item
	end
	return res
end
-- Caixas da Configuração ligadas (diferentes do padrão do PoB, visíveis para esta build): quanto cada uma pesa.
-- O app só confere a fonte das caixas do grafo de condições; o peso das outras fica à vista.
local function medirCaixas(tracks)
	local okList, vl = pcall(LoadModule, "Modules/ConfigOptions")
	if not okList then return {} end
	local input = build.configTab.input
	local out = {}
	for _, v in ipairs(vl) do
		local val = v.var and input[v.var]
		if val ~= nil and val ~= false and val ~= "" and type(val) ~= "string" and v.label and v.var ~= "customMods" then
			local default = v.defaultState
			local ctrl = build.configTab.varControls and build.configTab.varControls[v.var]
			local shown = true
			if ctrl and ctrl.IsShown then local okS, s = pcall(ctrl.IsShown, ctrl); shown = okS and s or false end
			if shown and val ~= default then
				input[v.var] = nil
				build.configTab:BuildModList()
				local ok, m = pcall(medidaPeca, tracks)
				input[v.var] = val
				build.configTab:BuildModList()
				if ok then out[#out + 1] = { var = v.var, rotulo = (v.label:gsub("%^x%x%x%x%x%x%x", ""):gsub("%^%d", "")), valor = val, sem = m } end
			end
		end
	end
	return out
end
-- efeitos da gema que o PoB não calcula: stats do jogo sem mapa (statMap) no PoB. Ex.: Sione's Temper (chance de 8
-- projéteis extras) não tem nenhum. Lista os ids do jogo, sem tradução inventada.
statsSemMapa = function(gem)
	local out = {}
	local ge = gem.gemData and gem.gemData.grantedEffect or gem.grantedEffect
	if not ge then return out end
	local visto = {}
	for _, set in ipairs(ge.statSets or {}) do
		local names = {}
		for _, cs in ipairs(set.constantStats or {}) do names[#names + 1] = cs[1] end
		for _, st in ipairs(set.stats or {}) do names[#names + 1] = st end
		for _, n in ipairs(names) do
			local mapa = (set.statMap and set.statMap[n]) or data.skillStatMap[n]
			if not mapa and not visto[n] and not n:match("^quality_display") then visto[n] = true; out[#out + 1] = n end
		end
	end
	return out
end
local function pecasDaBuild(X)
	local pecas = {}
	for _, slot in ipairs(equipmentSlots()) do
		local item = build.itemsTab.items[slot.selItemId]
		if item then
			local copias = {}
			for _, g in ipairs(copiasManuais(function(g) return g.source and g.slot == slot.slotName end)) do copias[#copias + 1] = groupLabel(g) end
			-- frasco e patuá só entram na conta do PoB se estiverem ligados na tela de itens
			local desligado = (slot.slotName:match("^Flask") or slot.slotName:match("^Charm")) and not slot.active or nil
			pecas[#pecas + 1] = { id = "item:" .. slot.slotName, tipo = "item", slot = slot.slotName, nome = item.name, raridade = item.rarity,
				semDado = unsupportedLines(item), raw = item:BuildRaw(), skillsJunto = #copias > 0 and copias or nil, desligado = desligado }
		end
	end
	local groups = build.skillsTab.socketGroupList
	if X then
		for i, gem in ipairs(groups[X.group].gemList or {}) do
			if isSupport(gem) and gem.enabled ~= false then
				local semMapa = statsSemMapa(gem)
				pecas[#pecas + 1] = { id = "sup:" .. i, tipo = "suporte", nome = gemName(gem), gemId = gem.gemId, nivel = gem.level,
					statsSemDado = #semMapa > 0 and semMapa or nil }
			end
		end
	end
	for gi, g in ipairs(groups) do
		if (not X or gi ~= X.group) and g.enabled ~= false and #(g.gemList or {}) > 0 then
			local gems, nomes = {}, {}
			for _, gem in ipairs(g.gemList) do
				if gem.gemId then gems[#gems + 1] = { id = gem.gemId, level = gem.level, quality = gem.quality } end
				nomes[#nomes + 1] = gemName(gem)
			end
			pecas[#pecas + 1] = { id = "grupo:" .. gi, tipo = "habilidade", nome = table.concat(nomes, " + "), daItem = g.source and true or nil, gems = gems }
		end
	end
	for id, node in pairs(build.spec.allocNodes) do
		if node.type == "Notable" or node.type == "Keystone" or (node.ascendancyName and node.type ~= "AscendClassStart") then
			local junto = {}
			for _, d in ipairs(node.depends or {}) do if d ~= node and d.alloc then junto[#junto + 1] = { id = d.id, nome = d.dn or d.name } end end
			table.sort(junto, function(a, b) return a.id < b.id end)
			local copias = {}
			for _, g in ipairs(copiasManuais(function(g) return g.source == "Tree:" .. id end)) do copias[#copias + 1] = groupLabel(g) end
			pecas[#pecas + 1] = { id = "no:" .. id, tipo = node.ascendancyName and "ascensao" or (node.type == "Keystone" and "chave" or "notavel"), nome = node.dn or node.name, noId = id,
				ascensao = node.ascendancyName, semDado = nodeSemDado(node), junto = #junto > 0 and junto or nil, skillsJunto = #copias > 0 and copias or nil,
				conjunto = (node.allocMode or 0) ~= 0 and node.allocMode or nil }
		end
	end
	table.sort(pecas, function(a, b) return a.id < b.id end)
	return pecas
end
-- pares do grafo de condições: quem aplica um estado (item, nó, habilidade) e quem usa o mesmo estado
local function paresDoGrafo(d, X, porId)
	local env = runCalc()
	local src = buildSources(env)
	local aplicadores = aplicadoresDe(d, src)
	local groups = build.skillsTab.socketGroupList
	local function pecaDe(origem)
		if not origem then return nil end
		if origem.tipo == "item" and origem.slot then return "item:" .. origem.slot end
		if origem.tipo == "arvore" then return "no:" .. tostring(origem.id) end
		if origem.tipo == "habilidade" or origem.tipo == "suporte" then
			for gi, g in ipairs(groups) do
				for i, gem in ipairs(g.gemList or {}) do
					local gd = gem.gemData
					if gd and (gd.name == origem.nome or (gd.grantedEffect and gd.grantedEffect.name == origem.nome)) then
						if X and gi == X.group then return isSupport(gem) and ("sup:" .. i) or nil end
						return "grupo:" .. gi
					end
				end
			end
		end
		return nil
	end
	local pares, visto = {}, {}
	for key, origem in C2.pares(src) do
		for _, c in ipairs(d.consPorChave[key] or {}) do
			local b = pecaDe(origem)
			for _, a in ipairs(aplicadores[c.estado] or {}) do
				local pa = pecaDe(a.origem)
				if pa and b and pa ~= b and porId[pa] and porId[b] then
					local k = pa < b and (pa .. "|" .. b) or (b .. "|" .. pa)
					if not visto[k] then
						visto[k] = true
						pares[#pares + 1] = { a = pa, b = b, estado = c.estado, estadoPt = d.estados[c.estado] and d.estados[c.estado].pt or c.estado, linha = c.texto }
					end
				end
			end
		end
	end
	table.sort(pares, function(x, y) return x.a .. x.b < y.a .. y.b end)
	return pares
end

function commands.pecas_chave(p)
	requireBuild()
	local tracks = validTracks(p)
	local X = tracks[1]
	local pesos = p.pesos or {}
	local base = medidaPeca(tracks)
	local pecas = pecasDaBuild(X)
	local porId = {}
	for _, pc in ipairs(pecas) do
		porId[pc.id] = pc
		local ok, m = pcall(semPecas, { pc.id }, X, function(ov) return medidaPeca(tracks, ov) end)
		if ok then
			pc.sem = m
			local pf
			if type(base.foco) == "number" and type(m.foco) == "number" and base.foco > 0 then
				pf = (m.foco - base.foco) / base.foco * 100
				if FOCOS[foco].menor then pf = -pf end
			end
			pc.nota = notaOf(pf, pctOf(base.defesa, m.defesa), pesos)
		else pc.erro = tostring(m) end
		-- nó de caminho: quanto rende com os nós que só se ligam por ele (à parte; a nota fica a do nó sozinho)
		if pc.junto then
			local okJ, mj = pcall(semPecas, { "+" .. pc.id }, X, function(ov) return medidaPeca(tracks, ov) end)
			if okJ then pc.semJunto = mj end
		end
	end
	-- candidatos a par: grafo + as 8 peças que mais pesam (pela nota), duas a duas
	local pares = {}
	if p.condData or p.dataPath then
		local okD, d = pcall(loadCondData, { data = p.condData, dataPath = p.dataPath })
		if okD then pares = paresDoGrafo(d, X, porId) end
	end
	local fortes = {}
	for _, pc in ipairs(pecas) do if pc.nota and pc.nota < -0.5 then fortes[#fortes + 1] = pc end end
	table.sort(fortes, function(a, b) return a.nota < b.nota or (a.nota == b.nota and a.id < b.id) end)
	local visto = {}
	for _, pr in ipairs(pares) do visto[pr.a < pr.b and (pr.a .. "|" .. pr.b) or (pr.b .. "|" .. pr.a)] = true end
	for i = 1, math.min(8, #fortes) do
		for j = i + 1, math.min(8, #fortes) do
			local a, b = fortes[i].id, fortes[j].id
			local k = a < b and (a .. "|" .. b) or (b .. "|" .. a)
			if not visto[k] then visto[k] = true; pares[#pares + 1] = { a = a, b = b } end
		end
	end
	local maxPares = math.floor(tonumber(p.maxPares) or 60)
	local out = {}
	for i = 1, math.min(maxPares, #pares) do
		local pr = pares[i]
		local ok, m = pcall(semPecas, { pr.a, pr.b }, X, function(ov) return medidaPeca(tracks, ov) end)
		if ok then pr.sem = m; out[#out + 1] = pr end
	end
	for _, pc in ipairs(pecas) do pc.semDado = (pc.semDado and #pc.semDado > 0) and pc.semDado or nil end
	-- 0.1.91 (P2): papel "habilitadora". Peça que produz um estado que alguma linha da build consome (cadeia da P1) é
	-- marcada, mesmo que tirá-la não mude o número (com a chave Potencial o estado já conta ligado): ela é a fonte.
	pcall(function()
		local envH = calcComX(tracks)
		local fontes = Pot.fontes(envH)
		local caixas = Pot.caixas()
		local cons = Pot.consumidores(envH, caixas)
		for _, c in ipairs(caixas) do
			local quem = {}
			for _, q in ipairs(cons[c.var] or {}) do if q.nome ~= "Base" and q.nome ~= "?" then quem[#quem + 1] = q end end
			if #quem > 0 and c.estado and fontes[c.estado] then
				for _, f in ipairs(fontes[c.estado]) do
					for _, pc in ipairs(pecas) do
						local bate = f.nome and pc.nome and (pc.nome == f.nome or (pc.tipo == "habilidade" and pc.nome:find(f.nome, 1, true)))
						-- quem consome tem que ser outra peça (a mesma peça produzir e consumir não habilita nada)
						local outro = false
						for _, q in ipairs(quem) do if not (pc.nome == q.nome or (pc.tipo == "habilidade" and pc.nome:find(q.nome, 1, true))) then outro = true end end
						if bate and outro then
							pc.habilita = pc.habilita or {}
							local ja = false
							for _, h in ipairs(pc.habilita) do if h.var == c.var then ja = true end end
							if not ja then
								local nomes = {}
								for i = 1, math.min(5, #quem) do nomes[i] = quem[i].nome end
								pc.habilita[#pc.habilita + 1] = { var = c.var, rotulo = c.rotulo, consumidores = nomes }
							end
						end
					end
				end
			end
		end
	end)
	-- auditoria 12/12: o que mexe no número sem ser peça (texto à mão e caixas), conjunto de arma e limite de totens
	local okM, manuais = pcall(medirManuais, tracks)
	local okC, caixas = pcall(medirCaixas, tracks)
	local env = calcComX(tracks)
	local set2 = 0
	for _, g in ipairs(build.skillsTab.socketGroupList) do if g.enabled ~= false and g.set1 == false and g.set2 ~= false then set2 = set2 + 1 end end
	local totens
	local cfgTot = build.configTab.input.TotemsSummoned
	local lim = finito(env.player.output.ActiveTotemLimit)
	if type(cfgTot) == "number" and lim then
		-- "dobro não calculado" só quando o PoB não leu a linha do limite dobrado (o PoB 868135a já lê;
		-- antes ela caía em "sem dado" na peça da keystone)
		local naoLida = false
		for _, pc in ipairs(pecas) do
			for _, l in ipairs(pc.semDado or {}) do if l:find("Totem Limit is doubled", 1, true) then naoLida = true end end
		end
		local dobro = env.player.modDB:Flag(nil, "AncestralBond") and naoLida
		totens = { config = cfgTot, limitePob = lim, dobroNaoCalculado = dobro or nil }
	end
	return { base = base, pecas = pecas, pares = out, candidatos = #pares,
		manuais = okM and manuais or nil, caixas = okC and caixas or nil,
		conjuntoPob = env.weaponSet, gruposSoConjunto2 = set2, totens = totens }
end

-- =============================================================================================
-- Solver da árvore (fase 15, modo pesado): dados para o modelo. Cada nó da árvore normal (sem ascensão) com os
-- vizinhos e o que ele muda sozinho no PoB: nó não pego = a build com ele a mais; nó pego = a build sem ele
-- (quanto ele vale hoje). Nó de atributo não pego: as 3 escolhas. O solver junta os nós ligados dentro dos pontos.
local MED_KEYS = { "CombinedDPS", "TotalNumberOfHits", "Life", "Mana", "EnergyShield", "FireResist", "ColdResist", "LightningResist", "ChaosResist",
	"FireResistTotal", "ColdResistTotal", "LightningResistTotal", "ChaosResistTotal",
	"MissingFireResist", "MissingColdResist", "MissingLightningResist", "MissingChaosResist", "Str", "Dex", "Int", "ReqStr", "ReqDex", "ReqInt",
	-- E5b: metas de tempo de sobrevivência e spirit livre
	"EHPSurvivalTime", "SpiritUnreserved",
	-- 0.1.91 (P8): segundos de mana lançando sem parar
	"SegundosDeMana" }
local function medArvore(out, ref, pesos)
	local t = { nota = notaOf(pctFoco(ref.Foco, out), pctOf(ref.Defesa, defesaDe(out)), pesos) }
	for _, k in ipairs(MED_KEYS) do t[k] = finito(out[k]) end
	-- o foco (as chaves dele): para a referência das próximas medidas
	for _, k in ipairs(FOCOS[foco]) do t[k] = finito(out[k]) end
	t.Foco = focoDe(out)
	t.Defesa = defesaDe(out)
	return t
end
-- nós pegos ligados ao início da classe, como o PoB anda (CanPathThroughAllocMode): nó normal só por nós normais; nó de
-- conjunto de arma por nós normais e do mesmo conjunto. Nó pego "sem ligação" (joia/ascensão) não é caminho.
local function ligadosAoInicio(spec)
	local visto = {}
	local function andar(modo)
		local fila, viu = {}, {}
		for _, node in pairs(spec.nodes) do
			if node.type == "ClassStart" and node.alloc then viu[node.id] = true; fila[#fila + 1] = node end
		end
		local i = 1
		while fila[i] do
			for _, l in ipairs(fila[i].linked or {}) do
				local m = l.allocMode or 0
				if l.alloc and not l.ascendancyName and not viu[l.id] and (m == 0 or m == modo) then viu[l.id] = true; fila[#fila + 1] = l end
			end
			i = i + 1
		end
		for id in pairs(viu) do
			local m = spec.nodes[id].allocMode or 0
			if m == modo then visto[id] = true end
		end
	end
	andar(0); andar(1); andar(2)
	return visto
end
-- quem deixa pegar o nó sem ligação ("Passives in radius ... can be Allocated without being connected"): ids das fontes
local function fontesSalto(node)
	local t = {}
	for _, s in ipairs(node.intuitiveLeapLikesAffecting or {}) do t[#t + 1] = s.id end
	return #t > 0 and t or nil
end
function commands.tree_model(p)
	requireBuild()
	local spec = build.spec
	local tracks = validTracks(p)
	local pesos = p.pesos or {}
	local maxDist = math.floor(tonumber(p.maxDist) or 999)
	-- p.fixos: nós pegos que o solver não vai tirar (não precisa medir "sem")
	local fixos = {}
	for _, id in ipairs(p.fixos or {}) do fixos[tonumber(id) or -1] = true end
	if p.fixosPegos then for id in pairs(spec.allocNodes) do fixos[id] = true end end
	local out0 = calcComX(tracks).player.output
	local ref0 = { Foco = focoDe(out0), Defesa = defesaDe(out0) }
	local function med(out) return medArvore(out, ref0, pesos) end
	local nodes = {}
	local granted = runCalc().grantedPassives or {}
	local ligado = ligadosAoInicio(spec)
	-- PoB 0.28: recompensa de missão / nó grátis não é escolha: o que não está pego fica fora; o pego fica parado
	local function livreFora(id, node)
		if not (node.isQuestReward or (node.isFreeAllocate and not granted[id])) then return false end
		if node.alloc then fixos[id] = true; return false end
		return true
	end
	for id, node in pairs(spec.nodes) do
		if not node.ascendancyName and node.type ~= "AscendClassStart" and (node.type ~= "ClassStart" or node.alloc) and not livreFora(id, node) then
			local linked = {}
			for _, l in ipairs(node.linked or {}) do
				if not l.ascendancyName and (l.type ~= "ClassStart" or l.alloc) then linked[#linked + 1] = l.id end
			end
			table.sort(linked)
			local e = { id = id, alloc = node.alloc and true or nil, start = node.type == "ClassStart" or nil, linked = linked, attribute = node.isAttribute or nil,
				dist = node.pathDist, free = (node.isFreeAllocate or granted[id]) and true or nil,
				-- nó pego num conjunto de arma (o PoB conta esses pontos à parte): o solver não mexe
				ws = (node.alloc and node.allocMode and node.allocMode > 0) and node.allocMode or nil,
				-- pode ser pego sem ligação (joia/ascensão): as fontes; nó pego só fica assim se não se liga ao início
				salto = (not node.alloc or not ligado[id]) and fontesSalto(node) or nil }
			-- pego e solto: não se liga ao início nem entra "sem ligação" (ex.: build de outra versão da árvore). O PoB
			-- conta os números dele; o solver deixa ficar ou sair, mas não usa de caminho
			if node.alloc and node.type ~= "ClassStart" and not ligado[id] and not e.salto then e.solto = true end
			if node.alloc and node.isAttribute then
				for i, o in ipairs(node.options or {}) do if o.dn == node.dn then e.attr = i end end
			end
			if node.type ~= "ClassStart" and (node.alloc or (node.pathDist and node.pathDist <= maxDist)) then
				if node.alloc then
					if not fixos[id] and not e.ws then e.sem = med(calcComX(tracks, { removeNodes = { [node] = true } }).player.output) end
				elseif node.isAttribute and node.options then
					e.opcoes = {}
					-- opções liberadas, em ordem (as travadas da 1.0.1 ficam no fim da lista do PoB: para no 1º travado,
					-- a lista segue sem buraco)
					for idx, o in ipairs(node.options) do
						if not attrOptionUnlocked(spec, o) then break end
						e.opcoes[idx] = med(calcComX(tracks, { addNodes = { [attrCopy(node, idx)] = true } }).player.output)
					end
				elseif node.sd and #node.sd > 0 then
					e.com = med(calcComX(tracks, { addNodes = { [node] = true } }).player.output)
				end
			end
			nodes[#nodes + 1] = e
		end
	end
	table.sort(nodes, function(a, b) return a.id < b.id end)
	local used = spec:CountAllocNodes()
	return { base = med(out0), nodes = nodes, used = used }
end

-- Liga ou desliga nós da árvore normal até ficar exatamente o conjunto pedido (a ascensão e o início da classe
-- não mudam). Mesmo caminho do PoB ao carregar uma árvore (alloc + BuildAllDependsAndPaths). Se algum nó ficar sem
-- ligação com o início da classe, volta ao que era e dá erro.
function commands.tree_set(p)
	requireBuild()
	local spec = build.spec
	local want = {}
	for _, e in ipairs(p.nodes or {}) do
		local id = tonumber(e.id)
		local node = id and spec.nodes[id]
		assert(node and not node.ascendancyName and node.type ~= "ClassStart" and node.type ~= "AscendClassStart", "nó desconhecido: " .. tostring(e.id))
		want[id] = tonumber(e.attr) or true
	end
	-- recompensa de missão não gasta ponto e tree_state não a lista: trocar a árvore (ex.: pela do guia) não a tira
	for id, node in pairs(spec.allocNodes) do if node.isQuestReward and want[id] == nil then want[id] = true end end
	local antes = {}
	for id, node in pairs(spec.allocNodes) do
		if not node.ascendancyName and node.type ~= "ClassStart" then
			local attr
			if node.isAttribute then for i, o in ipairs(node.options or {}) do if o.dn == node.dn then attr = i end end end
			antes[id] = { mode = node.allocMode, attr = attr }
		end
	end
	local function aplicar(alvo)
		for id in pairs(antes) do
			local node = spec.nodes[id]
			if node.alloc and alvo[id] == nil then
				if node.isAttribute then spec.hashOverrides[id] = nil end
				spec:DeallocSingleNode(node)
			end
		end
		for id, v in pairs(alvo) do
			local node = spec.nodes[id]
			if node.isAttribute then
				local idx = type(v) == "table" and v.attr or (type(v) == "number" and v) or nil
				-- nó de atributo pego sem escolha (build antiga sem AttributeOverride): o PoB, ao pegar, põe o atributo
				-- da vez (ou Força); aqui também, para a árvore aplicada dar o mesmo que a medida
				if idx or not node.alloc or not spec.hashOverrides[id] then spec:SwitchAttributeNode(id, idx or spec.attributeIndex or 1) end
			end
			if not node.alloc then
				node.alloc = true
				node.allocMode = type(v) == "table" and v.mode or 0
				spec.allocNodes[id] = node
			end
		end
		spec:BuildAllDependsAndPaths()
	end
	aplicar(want)
	-- todos os nós pegos ligados ao início da classe pela árvore normal, ou que o PoB deixa pegar sem ligação
	local visto = ligadosAoInicio(spec)
	local soltos = {}
	-- nó que já estava pego e solto (build de outra versão da árvore) pode ficar; nó novo tem que se ligar
	-- (p.soltosOk: os que estavam soltos na build de partida, para voltar a ela depois de uma tentativa)
	local ok = {}
	for _, id in ipairs(p.soltosOk or {}) do ok[tonumber(id) or -1] = true end
	for id in pairs(want) do if not visto[id] and not fontesSalto(spec.nodes[id]) and not antes[id] and not ok[id] then soltos[#soltos + 1] = id end end
	if #soltos > 0 then
		for id in pairs(want) do if not antes[id] then spec.nodes[id].alloc = false; spec.nodes[id].allocMode = 0; spec.allocNodes[id] = nil end end
		aplicar(antes)
		refresh()
		table.sort(soltos)
		error("árvore sem ligação com o início da classe (nós " .. table.concat(soltos, ", ", 1, math.min(5, #soltos)) .. ")")
	end
	return refresh()
end

-- A árvore de agora medida contra uma referência (a build de antes do solver): nota, falta das metas e números.
function commands.tree_measure(p)
	requireBuild()
	local tracks = validTracks(p)
	local out = calcComX(tracks).player.output
	local metas = p.metas or {}
	local m = medArvore(out, p.ref or { Foco = focoDe(out), Defesa = defesaDe(out) }, p.pesos or {})
	m.falta = faltaArvore(out, metas)
	m.used = treePoints().used
	return m
end

-- Fase 15c: build de referência. As etapas são as do próprio PoB (árvores, conjuntos de itens, de gemas e de
-- configuração, com o título que o autor deu, ex.: "Lvl 1-30"). O app escolhe uma de cada e lê os números.
function commands.ref_sets()
	requireBuild()
	local t, it, sk, cf = build.treeTab, build.itemsTab, build.skillsTab, build.configTab
	local function lista(order, sets)
		local out = {}
		for _, id in ipairs(order or {}) do out[#out + 1] = { id = id, title = (sets[id] and sets[id].title) or "Default" } end
		return out
	end
	-- pontos de cada árvore pela conta do PoB (CountAllocNodes); a árvore só tem os nós montados quando está ativa
	local specs, ativo = {}, t.activeSpec
	for i, s in ipairs(t.specList or {}) do
		if i ~= t.activeSpec then t:SetActiveSpec(i, true); refresh() end
		local used, ascUsed = build.spec:CountAllocNodes()
		specs[#specs + 1] = { id = i, title = s.title or "Default", points = used, ascPoints = ascUsed }
	end
	if t.activeSpec ~= ativo then t:SetActiveSpec(ativo, true); refresh() end
	return { specs = specs, itemSets = lista(it.itemSetOrderList, it.itemSets), skillSets = lista(sk.skillSetOrderList, sk.skillSets),
		configSets = lista(cf.configSetOrderList, cf.configSets),
		active = { spec = t.activeSpec, itemSet = it.activeItemSetId, skillSet = sk.activeSkillSetId, configSet = cf.activeConfigSetId } }
end

-- =============================================================================================
-- Roteiro rumo ao alvo (12/12): a build de referência vira uma lista em ordem, etapa por etapa (as árvores que o autor
-- salvou). Em cada etapa: os nós que entram (na ordem em que dá para pegar, ligados ao que já está pego; entre os que dá,
-- primeiro o de maior nota medida no PoB com a skill X) e os que saem (respec). Gemas e itens: o autor salva um conjunto
-- por build ou por etapa; o app diz o nível que o jogo pede para cada um (requisito de nível da gema e do item), sem
-- inventar quando o autor trocou. Pontos de ascensão: o PoB não diz em que nível cada provação é feita ("sem dado").
local function nosDaArvore()
	local t = {}
	for id, n in pairs(build.spec.allocNodes) do
		if n.type ~= "ClassStart" and n.type ~= "AscendClassStart" then t[id] = n end
	end
	return t
end
local function nomeNo(n)
	return n.dn or n.name or tostring(n.id)
end
function commands.roteiro_ref(p)
	requireBuild()
	local t = build.treeTab
	local ativo = t.activeSpec
	local tracks = validTracks(p)
	local X = tracks[1]
	local pesos = p.pesos or {}
	local function calc(ov)
		ov = ov or {}
		if X then
			ov.mainSocketGroup = X.group
			return withSkill(X, function() return runCalc(ov) end)
		end
		return runCalc(ov)
	end
	-- nós de cada etapa
	local etapas = {}
	for i, s in ipairs(t.specList or {}) do
		if i ~= t.activeSpec then t:SetActiveSpec(i, true); refresh() end
		local used, ascUsed = build.spec:CountAllocNodes()
		local nos = {}
		for id, n in pairs(nosDaArvore()) do nos[id] = { name = nomeNo(n), asc = n.ascendancyName and true or false, attr = n.isAttribute and true or nil } end
		local o = calc().player.output
		etapas[i] = { id = i, title = s.title or "Default", points = used, ascPoints = ascUsed, nos = nos,
			stats = { dps = dpsOf(calc()), life = o.Life, es = o.EnergyShield, hits = o.TotalNumberOfHits } }
	end
	local calculos = 0
	local nosDe = {}
	for i, e in ipairs(etapas) do nosDe[i] = e.nos end
	-- ordem dos nós novos de cada etapa, medida na árvore da etapa anterior (a 1ª parte do início da classe)
	for i, e in ipairs(etapas) do
		local prev = i > 1 and nosDe[i - 1] or {}
		local add, rem = {}, {}
		for id, x in pairs(e.nos) do if not prev[id] then add[#add + 1] = id end end
		for id, x in pairs(prev) do if not e.nos[id] then rem[#rem + 1] = { id = id, name = x.name, asc = x.asc } end end
		table.sort(add); table.sort(rem, function(a, b) return a.id < b.id end)
		if i > 1 then t:SetActiveSpec(i - 1, true) else t:SetActiveSpec(i, true) end
		refresh()
		local spec = build.spec
		local remove = {}
		local tem = {}
		if i > 1 then
			for _, r in ipairs(rem) do local n = spec.nodes[r.id]; if n then remove[n] = true; remove[r.id] = true end end
			for id in pairs(prev) do if e.nos[id] then tem[id] = true end end
		end
		-- na 1ª etapa a medida parte da árvore sem nada (só o início da classe)
		if i == 1 then for id, n in pairs(nosDaArvore()) do remove[n] = true; remove[id] = true end end
		for id, n in pairs(spec.allocNodes) do if n.type == "ClassStart" or n.type == "AscendClassStart" then tem[id] = true end end
		local postos = {}
		local base = calc({ addNodes = {}, removeNodes = remove }).player.output
		local bF, bH = focoDe(base), defesaDe(base)
		local falta = {}
		for _, id in ipairs(add) do falta[id] = true end
		local ordem = {}
		while next(falta) do
			local best, bestNota, livres = nil, nil, {}
			for _, id in ipairs(add) do
				local n = spec.nodes[id]
				if falta[id] and n then
					local ligado = false
					for _, l in ipairs(n.linked or {}) do if tem[l.id] then ligado = true; break end end
					if ligado then livres[#livres + 1] = id end
				end
			end
			-- nó que o PoB deixa pegar sem ligação (joia, ascensão de outra raiz): entra pela ordem do número
			if #livres == 0 then
				for _, id in ipairs(add) do if falta[id] then livres[1] = id; break end end
			end
			for _, id in ipairs(livres) do
				local n = spec.nodes[id]
				local nota
				if n then
					local addN = {}
					for _, o in ipairs(postos) do addN[o] = true end
					addN[n] = true
					local out = calc({ addNodes = addN, removeNodes = remove }).player.output
					calculos = calculos + 1
					nota = notaOf(pctFoco(bF, out), pctOf(bH, defesaDe(out)), pesos)
				end
				if not best or (nota or -1e9) > (bestNota or -1e9) or ((nota or -1e9) == (bestNota or -1e9) and id < best) then best, bestNota = id, nota end
			end
			local n = spec.nodes[best]
			ordem[#ordem + 1] = { id = best, name = e.nos[best].name, asc = e.nos[best].asc, attr = e.nos[best].attr, nota = bestNota }
			falta[best] = nil
			tem[best] = true
			if n then
				postos[#postos + 1] = n
				local addN = {}
				for _, o in ipairs(postos) do addN[o] = true end
				local out = calc({ addNodes = addN, removeNodes = remove }).player.output
				calculos = calculos + 1
				bF, bH = focoDe(out), defesaDe(out)
			end
		end
		e.add, e.remove, e.nos = ordem, rem, nil
	end
	if t.activeSpec ~= ativo then t:SetActiveSpec(ativo, true) end
	refresh()
	-- gemas: nível do jogo que libera cada uma (requisito da gema no nível 1 dela) e o nível posto pelo autor
	local gemas = {}
	for gi, g in ipairs(build.skillsTab.socketGroupList) do
		for _, gem in ipairs(g.gemList or {}) do
			local gd = gem.gemData
			if gd and gd.grantedEffect and gd.grantedEffect.levels then
				local lv1 = gd.grantedEffect.levels[gemMinLevel(gd)]
				local lvA = gd.grantedEffect.levels[gem.level or 1]
				gemas[#gemas + 1] = { grupo = gi, rotulo = g.label, name = gemName(gem), id = gem.gemId, support = isSupport(gem), level = gem.level, tier = gd.Tier,
					libera = lv1 and lv1.levelRequirement or nil, pedeNivel = lvA and lvA.levelRequirement or nil, daItem = g.source and true or nil, enabled = g.enabled ~= false and gem.enabled ~= false }
			end
		end
	end
	-- itens equipados: requisito de nível do item (o que o PoB lê do item)
	local itens = {}
	for _, slot in ipairs(equipmentSlots()) do
		local item = build.itemsTab.items[slot.selItemId]
		if item then
			itens[#itens + 1] = { slot = slot.slotName, name = item.name, base = item.baseName, rarity = item.rarity,
				nivel = (item.requirements and (item.requirements.level or 0) > 0 and item.requirements.level) or (item.base and item.base.req and (item.base.req.level or 0) > 0 and item.base.req.level) or nil }
		end
	end
	for nodeId, itemId in C2.pares(build.spec.jewels or {}) do
		local item = build.itemsTab.items[itemId]
		if item and build.spec.allocNodes[nodeId] then
			itens[#itens + 1] = { slot = "Jewel " .. nodeId, name = item.name, base = item.baseName, rarity = item.rarity, nivel = item.requirements and (item.requirements.level or 0) > 0 and item.requirements.level or nil }
		end
	end
	return { etapas = etapas, gemas = gemas, itens = itens, calculos = calculos, conjuntos = { itens = #(build.itemsTab.itemSetOrderList or {}), gemas = #(build.skillsTab.skillSetOrderList or {}) } }
end

-- Escolhe a etapa e devolve o perfil: resumo do PoB, falta de resistência até o limite e o dano de cada habilidade.
function commands.ref_profile(p)
	requireBuild()
	local t, it, sk, cf = build.treeTab, build.itemsTab, build.skillsTab, build.configTab
	if tonumber(p.spec) and t.specList[tonumber(p.spec)] and tonumber(p.spec) ~= t.activeSpec then t:SetActiveSpec(tonumber(p.spec), true) end
	if p.itemSet and it.itemSets[p.itemSet] and p.itemSet ~= it.activeItemSetId then it:SetActiveItemSet(p.itemSet, true) end
	if p.skillSet and sk.skillSets[p.skillSet] and p.skillSet ~= sk.activeSkillSetId then sk:SetActiveSkillSet(p.skillSet, true) end
	if p.configSet and cf.configSets[p.configSet] and p.configSet ~= cf.activeConfigSetId then cf:SetActiveConfigSet(p.configSet, false, true) end
	local summary = refresh()
	local out = runCalc().player.output
	local missing = {}
	for _, e in ipairs({ "Fire", "Cold", "Lightning", "Chaos" }) do missing[e] = out["Missing" .. e .. "Resist"] end
	return { summary = summary, missingResist = missing, skills = commands.skills() }
end

-- Fase 2: "Por que esse número?". A conta do PoB (breakdown, o mesmo da aba Calcs) e de onde vem cada parte
-- (modDB:Tabulate guarda a origem de cada mod: item, nó, gema, missão, atributo). Nada é calculado aqui.
local EXPLAIN_MODS = {
	Life = { "Life" }, EnergyShield = { "EnergyShield" }, Mana = { "Mana" }, Spirit = { "Spirit" },
	ManaRegenRecovery = { "ManaRegen", "ManaRecoveryRate" },
	FireResist = { "FireResist", "ElementalResist" }, ColdResist = { "ColdResist", "ElementalResist" },
	LightningResist = { "LightningResist", "ElementalResist" }, ChaosResist = { "ChaosResist" },
	CombinedDPS = { "Damage", "PhysicalDamage", "FireDamage", "ColdDamage", "LightningDamage", "ChaosDamage", "ElementalDamage",
		"Speed", "CritChance", "CritMultiplier" },
	-- fase 3: aba Dano e defesa. Sem mod na lista = só a conta do PoB (o número sai de outros números, não de mods diretos).
	TotalDPS = { "Damage", "PhysicalDamage", "FireDamage", "ColdDamage", "LightningDamage", "ChaosDamage", "ElementalDamage", "Speed" },
	AverageHit = { "Damage", "PhysicalDamage", "FireDamage", "ColdDamage", "LightningDamage", "ChaosDamage", "ElementalDamage", "CritChance", "CritMultiplier" },
	AverageDamage = { "Damage", "PhysicalDamage", "FireDamage", "ColdDamage", "LightningDamage", "ChaosDamage", "ElementalDamage", "CritChance", "CritMultiplier", "Accuracy" },
	Speed = { "Speed" }, CritChance = { "CritChance" }, CritMultiplier = { "CritMultiplier" }, HitChance = { "Accuracy" },
	TotalDotDPS = {}, IgniteDPS = {}, BleedDPS = {}, PoisonDPS = {},
	Armour = { "Armour", "ArmourAndEvasion", "Defences" }, Evasion = { "Evasion", "ArmourAndEvasion", "Defences" },
	MeleeEvadeChance = {}, ProjectileEvadeChance = {}, SpellEvadeChance = {},
	EffectiveBlockChance = { "BlockChance" }, EffectiveSpellBlockChance = { "SpellBlockChance" },
	DeflectChance = { "DeflectionRating", "EvasionGainAsDeflection", "ArmourGainAsDeflection" },
	TotalEHP = {}, TotalNumberOfHits = {}, PhysicalMaximumHitTaken = {}, FireMaximumHitTaken = {}, ColdMaximumHitTaken = {}, LightningMaximumHitTaken = {}, ChaosMaximumHitTaken = {},
	LifeRegenRecovery = { "LifeRegen", "LifeRegenPercent", "LifeRecoveryRate" },
	EnergyShieldRegenRecovery = { "EnergyShieldRegen", "EnergyShieldRegenPercent", "EnergyShieldRecoveryRate" },
	EnergyShieldRecharge = { "EnergyShieldRecharge" }, StunThreshold = { "StunThreshold" },
	EffectiveMovementSpeedMod = { "MovementSpeed" },
}
-- números da habilidade principal: os mods vêm da lista da habilidade (com o skillCfg), como na aba Calcs do PoB
local EXPLAIN_SKILL = { CombinedDPS = true, TotalDPS = true, AverageHit = true, AverageDamage = true, Speed = true, CritChance = true, CritMultiplier = true, HitChance = true,
	TotalDotDPS = true, IgniteDPS = true, BleedDPS = true, PoisonDPS = true }
local function cleanLine(l)
	if type(l) ~= "string" then return nil end
	return (l:gsub("%^x%x%x%x%x%x%x", ""):gsub("%^%d", ""))
end
local function breakdownLines(b)
	local out = {}
	if type(b) ~= "table" then return out end
	for _, l in ipairs(b) do
		local c = cleanLine(l)
		if c and c ~= "" then out[#out + 1] = c end
	end
	return out
end
-- origem do mod em texto do PoB ("Tree:123", "Skill:Id", "Item:3:Nome") -> com o nome do nó ou da gema
local function fonte(t, name, row)
	local src = cleanLine(tostring(row.mod.source or "?"))
	local f = { tipo = t, mod = name, valor = row.value, origem = src }
	local nodeId = src:match("^Tree:(%d+)")
	if nodeId then
		local n = build.spec.nodes[tonumber(nodeId)]
		f.no = tonumber(nodeId)
		f.nome = n and (n.dn or n.name)
	end
	local skillId = src:match("^Skill:(.+)$")
	if skillId then
		local ge = data.skills and data.skills[skillId]
		f.nome = ge and ge.name
	end
	if row.mod.regraApp then f.regra = row.mod.regraApp; f.nome = "Regra do app: " .. row.mod.regraApp end
	return f
end

local function explainEnv(p)
	local override = nil
	if type(p.raw) == "string" and #p.raw > 0 and type(p.slot) == "string" then
		local item = new("Item"):Item(p.raw)
		if not item.quality then item.quality = 0 end
		override = { repSlotName = p.slot, repItem = item }
	end
	-- E3: no modo CALCS (o que gera as contas detalhadas) o PoB usa a skill escolhida na aba Calcs, não a principal;
	-- sem isto, o "por que esse número?" podia explicar outra skill do grupo (ex.: o Spell Totem no lugar do Arc)
	local g = build.skillsTab.socketGroupList[build.mainSocketGroup]
	if g then
		build.calcsTab.input.skill_number = build.mainSocketGroup
		g.mainActiveSkillCalcs = g.mainActiveSkill
	end
	local calcs = build.calcsTab.calcs
	local env
	for _ = 1, 2 do
		env = calcs.initEnv(build, "CALCS", override or {})
		regrasNoEnv(env)
		manaCheia(env)
		Pot.noEnv(env)
		Pot.andandoNoEnv(env)
		C2.Media.noEnv(env)
		env.override = override or {}
		calcs.perform(env)
		C2.Media.depois(env)
		lacaioNoEnv(env)
		aftershockNoEnv(env)
		rajadaNoEnv(env)
		segundosDeMana(env)
		if estagiosCheios(env) == 0 then break end
	end
	return env
end

function commands.explain(p)
	requireBuild()
	local stat = p.stat
	assert(EXPLAIN_MODS[stat], "número sem explicação: " .. tostring(stat))
	-- a explicação usa a aba Calcs do PoB; a escolha que a build trouxe nela volta depois (ela vai no .xml exportado)
	local g = build.skillsTab.socketGroupList[build.mainSocketGroup]
	local calcAntes, ativaAntes = build.calcsTab.input.skill_number, g and g.mainActiveSkillCalcs
	local okE, env = pcall(explainEnv, p)
	build.calcsTab.input.skill_number = calcAntes
	if g then g.mainActiveSkillCalcs = ativaAntes end
	if not okE then error(env, 0) end
	local o, bd = env.player.output, env.player.breakdown or {}
	local res = { stat = stat, value = o[stat], pobVersion = readPobVersion(), conta = {}, partes = {}, fontes = {} }
	if stat == "CombinedDPS" then
		local ms = env.player.mainSkill
		res.skill = mainSkillInfo(env)
		local base = o.TotalDPS
		res.conta = breakdownLines(bd.TotalDPS)
		local function parte(nome, v, op) if type(v) == "number" and v == v and v ~= 0 then res.partes[#res.partes + 1] = { nome = nome, valor = v, op = op } end end
		-- 0.1.85: dano no alvo (as outras partes da skill, pela tabela revisada); o valor passa a ser o do app
		if danoNoAlvo then
			local okP, envP = pcall(runCalc)
			local op = okP and envP.player.output
			if op and op.DanoPartes then res.danoPartes = op.DanoPartes; res.value = op.CombinedDPS; res.valorPoB = op.CombinedDPSPoB end
		end
		parte("TotalDPS", base, "=")
		parte("TotalDotDPS", o.TotalDotDPS, "+")
		parte("ImpaleDPS", o.ImpaleDPS, "+")
		if type(o.CullMultiplier) == "number" and o.CullMultiplier > 1 then parte("CullMultiplier", o.CullMultiplier, "x") end
		if type(o.ReservationDpsMultiplier) == "number" and o.ReservationDpsMultiplier ~= 1 then parte("ReservationDpsMultiplier", o.ReservationDpsMultiplier, "x") end
		res.mods = {}
		local cfg = ms and ms.skillCfg
		local list = ms and ms.skillModList or env.player.modDB
		for _, t in ipairs({ "BASE", "INC", "MORE" }) do
			for _, name in ipairs(EXPLAIN_MODS[stat]) do
				for _, row in ipairs(list:Tabulate(t, cfg, name)) do
					if type(row.value) == "number" and row.value ~= 0 then
						res.fontes[#res.fontes + 1] = fonte(t, name, row)
					end
				end
			end
		end
	else
		res.conta = breakdownLines(bd[stat])
		local ms = EXPLAIN_SKILL[stat] and env.player.mainSkill
		if ms then res.skill = mainSkillInfo(env) end
		local list = ms and ms.skillModList or env.player.modDB
		local cfg = ms and ms.skillCfg or nil
		for _, t in ipairs({ "BASE", "INC", "MORE" }) do
			for _, name in ipairs(EXPLAIN_MODS[stat]) do
				for _, row in ipairs(list:Tabulate(t, cfg, name)) do
					if type(row.value) == "number" and row.value ~= 0 then
						res.fontes[#res.fontes + 1] = fonte(t, name, row)
					end
				end
			end
		end
	end
	-- caixas da Configuração do PoB com valor (o que mexe na conta sem estar nos itens)
	local cfgList = {}
	local okList, varList = pcall(require, "Modules.ConfigOptions")
	local input = build.configTab.input
	if okList then
		for _, v in ipairs(varList) do
			-- só o que a tela de Configuração do PoB mostra para esta build, e diferente do padrão do PoB
			local ctrl = build.configTab.varControls and build.configTab.varControls[v.var]
			local okShown, shown = false, false
			if ctrl and ctrl.IsShown then okShown, shown = pcall(ctrl.IsShown, ctrl) end
			local val = input[v.var]
			local default = v.defaultState
			if v.type == "list" and v.list and v.defaultIndex then default = v.list[v.defaultIndex] and v.list[v.defaultIndex].val end
			if okShown and shown and v.label and val ~= nil and val ~= false and val ~= "" and val ~= default then
				cfgList[#cfgList + 1] = { var = v.var, rotulo = cleanLine(v.label), valor = tostring(input[v.var]) }
			end
		end
	end
	res.config = cfgList
	-- linhas dos itens equipados que o PoB não entendeu
	local nao = {}
	for _, slot in ipairs(equipmentSlots()) do
		local item = build.itemsTab.items[slot.selItemId]
		if item then for _, l in ipairs(unsupportedLines(item)) do nao[#nao + 1] = { slot = slot.slotName, item = item.name, linha = l } end end
	end
	res.naoEntendidas = nao
	return res
end

-- Número de grupo estável (E1, defeito achado em 13/12/2026). O PoB tira o grupo da skill dada por um item quando o
-- item sai e põe um grupo novo no fim da lista quando ele volta (CalcSetup: t_insert / remoção dos não marcados).
-- Assim, moldar ou trocar uma arma que dá skill muda o número dos grupos que vinham depois, e as funções passavam a
-- medir a skill errada (ou DPS 0). Aqui, o número que o app usa fica preso ao grupo (o objeto) da primeira vez que
-- aparece, e cada pedido é traduzido para a posição atual desse grupo. Grupo que sumiu vira 0 (não existe: fica fora).
-- As âncoras recomeçam quando o app lê ou muda a lista de propósito (aí o número que ele tem é o atual).
local ancoras = {}
local RELE_GRUPOS = { load_xml = true, load_character_json = true, new_build = true, gem_group_set = true,
	gem_group_remove = true, buff_set = true, skills = true, gem_groups = true }
local function grupoAtual(i)
	if type(i) ~= "number" or not build or not build.skillsTab then return i end
	local list = build.skillsTab.socketGroupList
	local g = ancoras[i]
	if g == nil then
		if list[i] then ancoras[i] = list[i] end
		return i
	end
	for j, x in ipairs(list) do if x == g then return j end end
	return 0
end
local function traduzGrupos(cmd, p)
	if type(p) ~= "table" then return end
	for _, key in ipairs({ "tracks", "track" }) do
		if type(p[key]) == "table" then
			for _, t in ipairs(p[key]) do if type(t) == "table" then t.group = grupoAtual(t.group) end end
		end
	end
	if type(p.group) == "number" then p.group = grupoAtual(p.group) end
end

-- =============================================================================================
-- Fase 11 (Leandro 20/12, "implemente"): comprar pela build de referência. Mesmo método da busca por peso do PoB2
-- (Classes/TradeQueryGenerator.lua, GenerateModWeights/FinishQuery): um item raro vazio da base no lugar da peça;
-- cada mod da lista do trade (Data/QueryMods.lua, gerada pelo PoB a partir da lista oficial do trade) entra sozinho,
-- com o valor do meio da faixa daquele tipo de item, e o PoB calcula. A conta da nota fica no app (src/shared/nota.ts),
-- a mesma do Ctrl+C: aqui só saem os números do PoB.
local queryMods
local function statsNota(out)
	local t = {}
	for _, k in ipairs({ "CombinedDPS", "TotalNumberOfHits" }) do
		local v = out[k]
		if type(v) == "number" and v == v and v ~= math.huge and v ~= -math.huge then t[k] = v end
	end
	t.Defesa = defesaDe(out)
	return t
end
-- a linha do mod com o valor de teste, como o PoB monta (sinal, inverso, "(Local)")
local function linhaDoMod(entry, valor)
	local scd = entry.specialCaseData or {}
	local modLine
	if (valor == 1 or valor == -1) and scd.overrideModLineSingular then modLine = scd.overrideModLineSingular
	elseif valor ~= 1 and valor ~= -1 and scd.overrideModLinePlural then modLine = scd.overrideModLinePlural
	elseif scd.overrideModLine then modLine = scd.overrideModLine
	else modLine = entry.tradeMod.text end
	if entry.invertOnNegative and valor < 0 then
		if modLine:match("increased") then modLine = modLine:gsub("([^ ]+) increased", "%1 reduced")
		elseif modLine:match("reduced") then modLine = modLine:gsub("([^ ]+) reduced", "%1 increased")
		elseif modLine:match("more") then modLine = modLine:gsub("([^ ]+) more", "%1 less")
		elseif modLine:match("less") then modLine = modLine:gsub("([^ ]+) less", "%1 more")
		elseif modLine:match("expires ([^ ]+) slower") then modLine = modLine:gsub("([^ ]+) slower", "%1 faster")
		elseif modLine:match("expires ([^ ]+) faster") then modLine = modLine:gsub("([^ ]+) faster", "%1 slower") end
		valor = -valor
	end
	if modLine:find("+#", 1, true) and valor >= 0 then modLine = modLine:gsub("#", tostring(valor))
	elseif entry.usePositiveSign and valor >= 0 then modLine = modLine:gsub("#", "+" .. tostring(valor))
	else modLine = modLine:gsub("+?#", tostring(valor)) end
	return (modLine:gsub("%(Local%)", ""):gsub("%s+$", ""))
end

function commands.peso_mods(p)
	requireBuild()
	assert(type(p.slot) == "string", "falta o lugar da peça")
	local slot = build.itemsTab.slots[p.slot]
	assert(slot, "lugar desconhecido: " .. tostring(p.slot))
	queryMods = queryMods or LoadModule("Data/QueryMods.lua")
	local tradeHelpers = LoadModule("Classes/TradeHelpers")
	local daRef = build.itemsTab.items[slot.selItemId]
	local daPessoa
	if type(p.raw) == "string" and #p.raw > 0 then
		daPessoa = new("Item"):Item(p.raw)
		if not daPessoa.base then daPessoa = nil end
	end
	-- a base do teste: a peça da build de referência nesse lugar; sem ela, a da pessoa (a tela diz qual)
	local baseItem, baseDe = daRef, "referência"
	if not (baseItem and baseItem.base) then baseItem, baseDe = daPessoa, "sua peça" end
	if not (baseItem and baseItem.base) then error("sem peça nesse lugar na referência nem na sua build: sem dado da base para a busca") end
	local catQuery, cat = tradeHelpers.getTradeCategory(p.slot, baseItem)
	if not cat then error("o PoB não monta busca por peso para este lugar (" .. p.slot .. ")") end
	local testItem = new("Item"):Item("Rarity: RARE\nStat Tester\n" .. baseItem.baseName)
	local baseOut = runCalc().player.output
	local vazioOut = runCalc({ repSlotName = p.slot, repItem = testItem }).player.output
	local res = { slot = p.slot, categoria = catQuery, categoriaPob = cat, base = baseItem.baseName, baseDe = baseDe,
		antes = statsNota(baseOut), vazio = statsNota(vazioOut), mods = {} }
	local feitos = {}
	local grupos = { "Explicit", "Implicit" }
	if p.corrompidos ~= false then grupos[#grupos + 1] = "Corrupted" end
	local t0 = os.clock()
	for _, g in ipairs(grupos) do
		for _, entry in pairs(queryMods[g] or {}) do
			local faixa = entry[cat]
			if faixa and entry.tradeMod and not feitos[entry.tradeMod.id] then
				feitos[entry.tradeMod.id] = true
				-- valor do meio da faixa daquele tipo de item (o padrão do PoB, "Item Affix Quality" 0,5)
				local valor = math.ceil((faixa.max - faixa.min) * 0.5 + faixa.min)
				if valor ~= 0 then
					local linha = linhaDoMod(entry, valor)
					testItem.explicitModLines = { { line = linha, custom = true } }
					testItem:BuildAndParseRaw()
					local naoLeu = (testItem.modList ~= nil and #testItem.modList == 0)
						or (testItem.slotModList ~= nil and #testItem.slotModList[1] == 0 and #testItem.slotModList[2] == 0)
					local out = runCalc({ repSlotName = p.slot, repItem = testItem }).player.output
					res.mods[#res.mods + 1] = { id = entry.tradeMod.id, texto = entry.tradeMod.text, tipo = g, linha = linha, valor = valor,
						faixa = { faixa.min, faixa.max }, depois = statsNota(out), naoLeu = naoLeu or nil }
				end
			end
		end
	end
	table.sort(res.mods, function(a, b) return a.id < b.id end)
	-- a peça que a pessoa usa hoje (ou a da referência), só com as linhas de mod, na mesma base vazia: a soma mínima
	local atualItem = daPessoa or daRef
	if atualItem then
		local linhas = {}
		for _, ml in ipairs(atualItem.explicitModLines or {}) do linhas[#linhas + 1] = ml end
		for _, ml in ipairs(atualItem.implicitModLines or {}) do linhas[#linhas + 1] = ml end
		testItem.explicitModLines = linhas
		testItem:BuildAndParseRaw()
		res.atual = statsNota(runCalc({ repSlotName = p.slot, repItem = testItem }).player.output)
		res.atualDe = daPessoa and "sua peça" or "peça da referência"
		res.atualNome = atualItem.name
	end
	res.segundos = os.clock() - t0
	return res
end

-- Vários itens (texto do PoB) no mesmo lugar: os números do PoB antes e com cada um. Um pedido só para a lista.
function commands.compare_lista(p)
	requireBuild()
	assert(type(p.slot) == "string" and build.itemsTab.slots[p.slot], "lugar desconhecido: " .. tostring(p.slot))
	local res = { slot = p.slot, before = C2.rap.antes().before, itens = {} }
	for i, raw in ipairs(p.raws or {}) do
		local ok, r = pcall(function()
			local item = new("Item"):Item(raw)
			if not item.base then return { error = "o PoB não reconheceu a base" } end
			if not item.quality then item.quality = 0 end
			if not build.itemsTab:IsItemValidForSlot(item, p.slot) then return { error = "não cabe nesse lugar nesta build", name = item.name } end
			return { name = item.name, baseName = item.baseName, after = pickStats(runCalc({ repSlotName = p.slot, repItem = item }).player.output), unsupported = unsupportedLines(item) }
		end)
		res.itens[i] = ok and r or { error = tostring(r) }
	end
	return res
end

-- (bloco do ... end: o Lua aceita no máximo 200 locais no arquivo principal)
do
-- Simplificação para leigos (24/12): tela "Dano, área e propagação". Só leitura: os números da habilidade X que o PoB
-- já calcula (dano por segundo, raio da área, projéteis, encadear, perfurar, bifurcar) e cada suporte que cabe nela
-- medido nessas mesmas saídas: no encaixe livre ou, sem encaixe livre, no lugar de cada suporte atual (fica a troca de
-- maior nota no peso pedido). Regra nº 1: o efeito de suporte que o PoB não calcula volta como "semMapa" (sem dado).
local function dapDe(env)
	local o = env.player.output
	local ms = env.player.mainSkill
	-- no PoE2 as marcas da habilidade (área, projétil) ficam no conjunto de stats ativo, como o CalcOffence lê
	local st = ms and ms.activeEffect and (ms.activeEffect.statSet or ms.activeEffect.statSetCalcs)
	local f = (st and st.skillFlags) or (ms and ms.skillFlags) or {}
	local function n(v) return (type(v) == "number" and v == v and v ~= math.huge and v ~= -math.huge) and v or nil end
	return {
		dps = dpsOf(env), area = f.area and n(o.AreaOfEffectRadiusMetres) or nil,
		projeteis = f.projectile and n(o.ProjectileCount) or nil,
		encadeia = n(o.ChainMax), perfura = n(o.PierceCount), bifurca = n(o.ForkCountMax), divide = n(o.SplitCount),
		custo = n(o.ManaCost), temArea = f.area and true or false, temProjetil = f.projectile and true or false,
	}
end
-- mesma conta da tela (src/shared/propagacao.ts): só para escolher a melhor troca de cada candidato
local function dapNota(a, b, w)
	local function pc(x, y) if type(x) ~= "number" or type(y) ~= "number" or x <= 0 then return nil end return (y - x) / x * 100 end
	local function teto(d)
		local enc = math.max(0, d.encadeia or 0)
		if d.temProjetil and d.projeteis then return d.projeteis * (1 + enc) end
		if enc > 0 then return 1 + enc end
	end
	local function m2(d) return d.temArea and d.area and d.area > 0 and math.pi * d.area * d.area or nil end
	local partes, soma = 0, 0
	for _, v in ipairs({ pc(m2(a), m2(b)) or false, pc(teto(a), teto(b)) or false }) do if v then partes = partes + 1; soma = soma + v end end
	local l = partes > 0 and soma / partes or nil
	local d = pc(a.dps, b.dps)
	if d and l then return w * d + (1 - w) * l end
	return d or l
end
function commands.propagacao(p)
	requireBuild()
	local tracks = validTracks(p)
	local X = tracks[1]
	assert(X, "escolha a habilidade")
	local g = build.skillsTab.socketGroupList[X.group]
	local env0 = calcComX(tracks)
	local ms = env0.player.mainSkill
	if not ms then return { erro = "o PoB não achou a habilidade", group = X.group, deItem = false, slots = 0, base = { temArea = false, temProjetil = false }, atuais = {}, cands = {} } end
	local base = dapDe(env0)
	local w = tonumber(p.pesoDano) or 0.6
	local limite = os.clock() + (tonumber(p.seconds) or 25)
	local charLevel = build.characterLevel or 1
	local supLevel = tonumber(p.supportLevel) or math.min(5, maxSkillGemLevel(charLevel))
	local bOut = env0.player.output
	local attrs = { Str = bOut.Str, Dex = bOut.Dex, Int = bOut.Int }
	local res = { skill = (mainSkillInfo(env0) or {}).name, group = X.group, deItem = g.source and true or false, base = base, atuais = {}, cands = {} }
	local function desc(gd) return gd and gd.grantedEffect and gd.grantedEffect.description or nil end
	local function medir(nova)
		local salvo = g.gemList
		g.gemList = nova
		local ok, env = pcall(function() build.skillsTab:ProcessSocketGroup(g); return calcComX(tracks) end)
		g.gemList = salvo
		build.skillsTab:ProcessSocketGroup(g)
		if not ok then return nil, "o PoB não conseguiu calcular" end
		local info = mainSkillInfo(env) or {}
		if info.disableReason then return nil, info.disableReason end
		return dapDe(env)
	end
	local sups, usados, fams = {}, {}, {}
	for i, gem in ipairs(g.gemList or {}) do
		if isSupport(gem) then
			sups[#sups + 1] = i
			usados[gem.gemId or ""] = true
			fams[i] = gemFamilies(gem.gemData)
		end
	end
	res.slots = math.max(#sups, math.floor(tonumber(p.slots) or #sups))
	-- o que cada suporte atual vale: a habilidade sem ele
	for _, i in ipairs(sups) do
		local gem = g.gemList[i]
		local nova = {}
		for j, gm in ipairs(g.gemList) do if j ~= i then nova[#nova + 1] = gm end end
		local sem, q = medir(nova)
		res.atuais[#res.atuais + 1] = { id = gem.gemId, nome = gemName(gem), nivel = gem.level, semMapa = #statsSemMapa(gem), semMapaStats = statsSemMapa(gem), descricao = desc(gem.gemData), sem = sem, quebra = q }
	end
	if g.source then return res end
	local livre = #sups < res.slots
	local cands = {}
	for id, gd in pairs(data.gems) do
		local ge = gd.grantedEffect
		if ge and ge.support and not ge.hidden and gd.name and gd.tags and gd.tags.support and (gd.Tier or 0) >= 1 and not usados[id]
			and calcLib.canGrantedEffectSupportActiveSkill(ge, ms) then
			local info = gemInfo(id, gd, charLevel, attrs, supLevel)
			local trava = nil
			if not info.usable then trava = { needLevel = info.needLevel, needSupportGem = info.needSupportGem, missing = info.missing } end
			if not trava or p.travados then
				cands[#cands + 1] = { id = id, gd = gd, level = info.level or gemUseLevel(gd, 100) or gemMinLevel(gd), trava = trava }
			end
		end
	end
	table.sort(cands, function(x, y) return x.id < y.id end)
	local function gemOf(c)
		return { nameSpec = c.gd.name, gemId = c.id, skillId = c.gd.grantedEffectId, level = c.level, quality = 0, enabled = true, enableGlobal1 = true, enableGlobal2 = true, count = 1 }
	end
	for _, c in ipairs(cands) do
		if os.clock() > limite then res.parcial = true; break end
		local fc = {}
		for _, f in ipairs(gemFamilies(c.gd)) do fc[f] = true end
		local function repete(exceto)
			for _, i in ipairs(sups) do
				if i ~= exceto then for _, f in ipairs(fams[i]) do if fc[f] then return true end end end
			end
			return false
		end
		local sm = statsSemMapa({ grantedEffect = c.gd.grantedEffect })
		local item = { id = c.id, nome = c.gd.name, nivel = c.level, descricao = desc(c.gd), semMapa = #sm, semMapaStats = sm,
			familias = gemFamilies(c.gd), trava = c.trava }
		if livre and not repete(nil) then
			local nova = {}
			for j, gm in ipairs(g.gemList) do nova[j] = gm end
			nova[#nova + 1] = gemOf(c)
			item.modo = "por"
			item.depois, item.quebra = medir(nova)
			res.cands[#res.cands + 1] = item
		elseif not livre then
			local melhor, melhorNota, melhorQ
			for _, i in ipairs(sups) do
				if not repete(i) then
					local nova = {}
					for j, gm in ipairs(g.gemList) do nova[j] = (j == i) and gemOf(c) or gm end
					local d, q = medir(nova)
					local nt = d and dapNota(base, d, w)
					if d and (not melhor or (nt or -1e9) > (melhorNota or -1e9)) then melhor, melhorNota = { i = i, d = d }, nt
					elseif not d and not melhor then melhorQ = { i = i, q = q } end
				end
			end
			if melhor or melhorQ then
				local i = (melhor or melhorQ).i
				item.modo = "troca"
				item.sai = { id = g.gemList[i].gemId, nome = gemName(g.gemList[i]) }
				item.depois = melhor and melhor.d or nil
				item.quebra = (not melhor) and melhorQ.q or nil
				res.cands[#res.cands + 1] = item
			end
		end
	end
	return res
end
end

-- =============================================================================================
-- Fase 5 (calibração com o jogo, pedido do Leandro 24/12): os números que o painel do personagem e o painel da
-- habilidade mostram, como o PoB calcula, e um teste de cada suspeita: o que muda nesses números se uma caixa da
-- Configuração estiver diferente, se a penalidade de resistência for a de outro ato, se a gema tiver outro nível, se
-- o jogo mostrar outra parte da habilidade ou não contar a chance de acertar. Tudo sai do PoB recalculado; o app não
-- inventa correção. A comparação com o que a pessoa digitou fica no app (src/shared/calibracao.ts). Só leitura:
-- cada troca é desfeita. Regra global: as suspeitas são as mesmas para toda habilidade.
-- (dentro de uma função: o escopo principal está no limite de 200 locais do LuaJIT)
;(function()
	local PERSONAGEM = { "Life", "EnergyShield", "Mana", "Spirit", "Str", "Dex", "Int", "Armour", "Evasion",
		"FireResist", "ColdResist", "LightningResist", "ChaosResist" }
	local PENALIDADES = { 0, -10, -20, -30, -40, -50, -60 }

	-- faixa "Dano total mín - máx" do painel: sem o inimigo (mesma regra de painelJogo)
	local function faixa(o)
		local mn, mx = 0, 0
		for _, t in ipairs(TIPOS_DANO) do
			local m = o[t .. "EffMult"]
			if type(m) ~= "number" or m <= 0 then m = 1 end
			mn = mn + (numOuNil(o[t .. "Min"]) or 0) / m
			mx = mx + (numOuNil(o[t .. "Max"]) or 0) / m
		end
		if mx > 0 then return mn, mx end
	end

	local res
	local function medir(gi)
		local env = calcUmaVez({ mainSocketGroup = gi })
		local ms = env.player.mainSkill
		if ms and ms.skillModList and ms.skillModList:Sum("BASE", ms.skillCfg, "DamageGainAsRandom", "PhysicalDamageGainAsRandom") > 0 then
			painelModo = true
			local ok, e2 = pcall(calcUmaVez, { mainSocketGroup = gi })
			painelModo = false
			if ok and e2 then env = e2 end
		end
		local o = env.player.output
		local v = {}
		for _, k in ipairs(PERSONAGEM) do v[k] = numOuNil(o[k]) end
		if ms and not ms.disableReason then
			local p = painelJogo(o)
			-- ataque: o PoB guarda o golpe por mão (com duas armas, a faixa é a da mão principal)
			local mao = type(o.AverageHit) ~= "number" and ((o.MainHand and o.MainHand.AverageHit and o.MainHand) or (o.OffHand and o.OffHand.AverageHit and o.OffHand)) or o
			v.golpeMin, v.golpeMax = faixa(mao)
			res.maos = p and p.maos
			v.dps = p and numOuNil(p.dps) or nil
			local usos = numOuNil(o.HitSpeed) or numOuNil(o.Speed)
			v.usos = usos and usos > 0 and usos or nil
			-- a chance de crítico do painel não passa pela chance de acertar o inimigo
			v.critico = v.golpeMax and (numOuNil(o.PreEffectiveCritChance) or numOuNil(o.CritChance)) or nil
			v.custoMana = numOuNil(o.ManaCost)
			v.recarga = numOuNil(o.Cooldown)
		end
		return v, env
	end

	local function difere(a, b)
		local d, algum = {}, false
		for k, x in pairs(b) do
			local y = a[k]
			if y == nil or math.abs(x - y) > math.max(1e-6, math.abs(y) * 1e-6) then d[k] = x; algum = true end
		end
		if algum then return d end
	end

	local function naoLidas(env, g)
		local out = {}
		for _, slot in ipairs(equipmentSlots()) do
			local item = build.itemsTab.items[slot.selItemId]
			if item then for _, l in ipairs(unsupportedLines(item)) do out[#out + 1] = { tipo = "item", onde = item.name, slot = slot.slotName, linha = l } end end
		end
		for _, node in C2.pares(build.spec.allocNodes) do
			for i, m in ipairs(node.mods or {}) do
				if not m.combined and (m.extra or not m.list) and node.sd and node.sd[i] then
					out[#out + 1] = { tipo = "no", onde = node.dn, id = node.id, linha = node.sd[i] }
				end
			end
		end
		for _, gem in ipairs(g.gemList or {}) do
			local ge = gem.grantedEffect or (gem.gemData and gem.gemData.grantedEffect)
			if gem.enabled ~= false and ge then
				for _, s in ipairs(statsSemMapa({ grantedEffect = ge })) do out[#out + 1] = { tipo = "gema", onde = gemName(gem), linha = type(s) == "table" and (s.stat or s[1]) or tostring(s) } end
			end
		end
		table.sort(out, function(x, y)
			if x.tipo ~= y.tipo then return x.tipo < y.tipo end
			if x.onde ~= y.onde then return tostring(x.onde) < tostring(y.onde) end
			return x.linha < y.linha
		end)
		return out
	end

	function commands.calibracao(p)
		requireBuild()
		local gi = tonumber(p.group) or build.mainSocketGroup
		local g = build.skillsTab.socketGroupList[gi]
		assert(g, "escolha a habilidade")
		local input = build.configTab.input
		local limite = os.clock() + (tonumber(p.seconds) or 25)
		local comoAntes, potAntes, ativaAntes = comoNoJogo, Pot.on, g.mainActiveSkill
		local andandoAntes = Pot.andando
		res = { group = gi, hipoteses = {} }

		-- roda f com a troca feita e desfaz, mesmo se o PoB der erro
		local function testar(h, por, tirar)
			if os.clock() > limite then res.parcial = true; return end
			local ok, v = pcall(function() por(); return (medir(gi)) end)
			local okT, errT = pcall(tirar)
			if not okT then error(errT, 0) end
			if ok then
				local d = difere(res.valores, v)
				if d then h.valores = d; res.hipoteses[#res.hipoteses + 1] = h end
			end
		end
		local function comConfig(h, var, valor)
			local antes = input[var]
			testar(h, function() input[var] = valor; build.configTab:BuildModList() end,
				function() input[var] = antes; build.configTab:BuildModList() end)
		end

		local ok, err = pcall(function()
			-- o ponto de partida é o painel do jogo: estágios no máximo, mana cheia, sem as caixas do Potencial
			comoNoJogo, Pot.on, Pot.andando = true, false, false
			if tonumber(p.active) then g.mainActiveSkill = tonumber(p.active) end
			local env
			res.valores, env = medir(gi)
			local ms = env.player.mainSkill
			local info = mainSkillInfo(env) or {}
			res.skill, res.desligada = info.name, info.disableReason
			res.manaCheia = manaCheiaAplicada
			res.estagios = estagiosAvisos(env)
			res.penalidade = tonumber(env.configInput.resistancePenalty) or -60
			res.naoLidas = naoLidas(env, g)

			-- 1) condições da Configuração do PoB (só as caixas que ele mostra para esta build)
			local okL, lista = pcall(require, "Modules.ConfigOptions")
			for _, v in ipairs(okL and type(lista) == "table" and lista or {}) do
				local ctrl = v.var and v.type == "check" and build.configTab.varControls and build.configTab.varControls[v.var]
				local okS, visivel = false, false
				if ctrl and ctrl.IsShown then okS, visivel = pcall(ctrl.IsShown, ctrl) end
				if okS and visivel then
					local ligada = input[v.var]
					-- a mana cheia pode ter sido ligada pelo app: a troca é desligar
					if v.var == "conditionFullMana" and manaCheiaAplicada then ligada = true end
					if ligada == nil then ligada = v.defaultState == true end
					comConfig({ tipo = "caixa", var = v.var, rotulo = cleanLine(v.label or v.var), ligar = not ligada }, v.var, not ligada)
				end
			end
			-- 1b) recompensas de missão: o PoB marca todas; personagem no meio da história ainda não tem as dos atos seguintes
			local missoes = {}
			for _, v in ipairs(okL and type(lista) == "table" and lista or {}) do
				local ato = v.var and v.type == "check" and tonumber(v.var:match("^questAct (%d+)"))
				if v.var and v.type == "check" and (ato or v.var:match("^questInterlude")) then
					local on = input[v.var]
					if on == nil then on = v.defaultState == true end
					if on then missoes[#missoes + 1] = { var = v.var, ato = ato or 5 } end
				end
			end
			-- PoB 0.28: sem caixas de missão. Build convertida pelo app (nós ou linhas que o PoB 0.26 ligava): tira as
			-- missões depois do ato, nós desalocados ou linhas fora da conta, e volta como estava
			local conv = C2.missoes.ultima
			if #missoes == 0 and conv then
				local lista2 = {}
				for _, e2 in ipairs(conv.modo == "nos" and conv.nos or conv.entradas or {}) do
					local ch2 = tostring(e2.chave or "")
					-- questNova = missão da 1.0.1 sem ato na árvore: sai em todo corte (conta como da última parte)
					local ato = tonumber(ch2:match("^questAct (%d+)")) or (ch2:match("^questInterlude") and 5) or (ch2:match("^questNova") and 6) or nil
					if ato then lista2[#lista2 + 1] = { e = e2, ato = ato } end
				end
				for ate = 0, 4 do
					local fora2 = {}
					for _, m in ipairs(lista2) do if m.ato > ate then fora2[#fora2 + 1] = m.e end end
					if #fora2 > 1 then
						-- nó de missão com escolha: tirar apaga a opção escolhida; ela volta junto com o nó
						local escolha = {}
						for _, e2 in ipairs(conv.modo == "nos" and fora2 or {}) do
							local troca = build.spec.hashOverrides[e2.id]
							escolha[e2.id] = troca and troca.variantEffectId
						end
						testar({ tipo = "missoes", valor = ate, quantas = #fora2 }, function()
							if conv.modo == "nos" then
								for _, e2 in ipairs(fora2) do local nd = build.spec.nodes[e2.id]; if nd and nd.alloc then build.spec:DeallocSingleNode(nd) end end
								build.spec:BuildAllDependsAndPaths()
							else
								local g = C2.missoes.grupo()
								local fora = {}
								for _, e2 in ipairs(fora2) do fora[e2.chave] = true end
								local t = {}
								for _, e2 in ipairs(conv.entradas or {}) do if not fora[e2.chave] then t[#t + 1] = e2.linha end end
								if g then C2.missoes.textoAntes = g.text; g.text = table.concat(t, "\n") end
								build.configTab:BuildModList()
							end
						end, function()
							if conv.modo == "nos" then
								for _, e2 in ipairs(fora2) do 
									if escolha[e2.id] then build.spec:SwitchVariantNode(e2.id, escolha[e2.id]) end
									local nd = build.spec.nodes[e2.id]
									if nd and not nd.alloc then build.spec:AllocNode(nd) end
								end
								build.spec:BuildAllDependsAndPaths()
							else
								local g = C2.missoes.grupo()
								if g and C2.missoes.textoAntes then g.text = C2.missoes.textoAntes; C2.missoes.textoAntes = nil end
								build.configTab:BuildModList()
							end
							C2.missoes.ultima = conv
						end)
					end
				end
			end
			for ate = 0, 4 do
				local fora, antes = {}, {}
				for _, m in ipairs(missoes) do if m.ato > ate then fora[#fora + 1] = m.var; antes[m.var] = input[m.var] end end
				if #fora > 1 then
					testar({ tipo = "missoes", valor = ate, quantas = #fora }, function()
						for _, var in ipairs(fora) do input[var] = false end
						build.configTab:BuildModList()
					end, function()
						for _, var in ipairs(fora) do input[var] = antes[var] end
						build.configTab:BuildModList()
					end)
				end
			end
			-- 2) penalidade de resistência de outro ato
			for _, pen in ipairs(PENALIDADES) do
				if pen ~= res.penalidade then comConfig({ tipo = "penalidade", valor = pen }, "resistancePenalty", pen) end
			end
			-- 3) habilidade com o mínimo de estágios
			if #res.estagios > 0 then
				testar({ tipo = "estagios" }, function()
					comoNoJogo = false
					for src in pairs(estagioAuto) do src.skillStageCount = nil; src.skillStageCountCalcs = nil end
				end, function() comoNoJogo = true end)
			end
			local ae = ms and ms.activeEffect
			local ge, inst = ae and ae.grantedEffect, ae and ae.srcInstance
			-- 4) o painel do jogo mostrando outra parte da habilidade
			if ge and inst and ge.statSets and #ge.statSets > 1 then
				local antes = inst.statSet
				local atual = type(antes) == "table" and antes[ge.id] or 1
				for idx, set in ipairs(ge.statSets) do
					if idx ~= atual then
						testar({ tipo = "parte", indice = idx, rotulo = set.label }, function()
							local novo = {}
							for k, x in pairs(type(antes) == "table" and antes or {}) do novo[k] = x end
							novo[ge.id] = idx
							inst.statSet = novo
						end, function() inst.statSet = antes end)
					end
				end
			end
			-- 5) nível da gema diferente do importado
			if inst and inst.level and not g.source and inst.gemData then
				local antes = inst.level
				for _, d in ipairs({ -2, -1, 1, 2 }) do
					if antes + d >= 1 then
						testar({ tipo = "nivel", valor = antes + d, de = antes }, function()
							inst.level = antes + d; build.skillsTab:ProcessSocketGroup(g)
						end, function() inst.level = antes; build.skillsTab:ProcessSocketGroup(g) end)
					end
				end
			end
			-- 6) o painel sem a chance de acertar (o PoB põe a precisão contra o inimigo no dano por segundo)
			local hc = numOuNil(env.player.output.HitChance)
			if hc and hc > 0 and hc < 100 and res.valores.dps then
				res.hipoteses[#res.hipoteses + 1] = { tipo = "acerto", valor = hc, valores = { dps = res.valores.dps / (hc / 100) } }
			end
		end)
		comoNoJogo, Pot.on, Pot.andando = comoAntes, potAntes, andandoAntes
		if not comoAntes then
			for src in pairs(estagioAuto) do src.skillStageCount = nil; src.skillStageCountCalcs = nil end
			for k in pairs(estagioAuto) do estagioAuto[k] = nil end
		end
		g.mainActiveSkill = ativaAntes
		build.configTab:BuildModList()
		build.buildFlag = true
		runCallback("OnFrame")
		if not ok then error(err, 0) end
		return res
	end
end)()

local function encode(t)
	return json.encode(t, { exception = function() return "null" end })
end

local function reply(t)
	stdout:write(encode(t), "\n")
	stdout:flush()
end

reply({ id = 0, ok = true, result = { event = "ready", pobVersion = readPobVersion(), bootSeconds = bootSeconds } })

-- dentro de uma função: o escopo principal está no limite de 200 locais do LuaJIT
;(function()
for line in io.stdin:lines() do
	if line:match("%S") then
		local req, _, err = json.decode(line)
		if type(req) ~= "table" then
			reply({ id = nil, ok = false, error = "JSON inválido: " .. tostring(err) })
		elseif req.cmd == "quit" then
			reply({ id = req.id, ok = true, result = {} })
			break
		else
			local fn = commands[req.cmd]
			if not fn then
				reply({ id = req.id, ok = false, error = "comando desconhecido: " .. tostring(req.cmd) })
			else
				local params = req.params or {}
				if not C2.rap.LEITURA[req.cmd] then C2.rap.base = nil end
				estadosCache = C2.rap.base and C2.rap.base.estados
				if buildLoaded then traduzGrupos(req.cmd, params) end
				local ok, result = xpcall(function() return fn(params) end, debug.traceback)
				if RELE_GRUPOS[req.cmd] then ancoras = {} end
				if ok then
					reply({ id = req.id, ok = true, result = result })
				else
					reply({ id = req.id, ok = false, error = tostring(result) })
				end
			end
		end
	end
end
end)()
