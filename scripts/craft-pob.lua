-- Tira do PoB (vendor/pob) os mods de equipamento e as bases, para scripts/craft-dados.mjs. Uso: luajit scripts/craft-pob.lua <raiz do repo>
local raiz = arg[1] or "."
package.path = raiz .. "/vendor/pob/runtime/lua/?.lua;" .. package.path
local json = require("dkjson")
local src = raiz .. "/vendor/pob/src/Data/"
-- joia de raio: o jogo escreve de quais nós é o efeito antes da linha (os mesmos textos de Modules/Data.lua do PoB)
local RAIO = { "Small Passive Skills in Radius also grant ", "Notable Passive Skills in Radius also grant " }
local function lerMods(arquivo)
	local mods = {}
	for id, m in pairs(dofile(src .. arquivo)) do
		local txt, hash = {}, {}
		for i = 1, #m do txt[i] = (RAIO[m.nodeType] or "") .. m[i] end
		for h, l in pairs(m.tradeHashes or {}) do if l[1] ~= "" then hash[#hash + 1] = { tostring(h), l[1] or "" } end end
		table.sort(hash, function(a, b) return a[1] < b[1] end)
		mods[id] = { tipo = m.type, nome = m.affix, nivel = m.level, grupo = m.group, chave = m.weightKey, peso = m.weightVal, txt = txt, hash = hash }
	end
	return mods
end
local mods, joias, profanados = lerMods("ModItem.lua"), lerMods("ModJewel.lua"), lerMods("ModVeiled.lua")
local bases = {}
for _, f in ipairs({ "amulet", "axe", "belt", "body", "boots", "bow", "buckler", "claw", "crestshield", "crossbow", "dagger", "flail", "focus", "gloves", "helmet", "jewel", "mace", "quarterstaff", "quiver", "ring", "sceptre", "spear", "staff", "sword", "talisman", "targe", "towershield", "traptool", "wand" }) do
	local t = {}
	local r = dofile(src .. "Bases/" .. f .. ".lua")
	if type(r) == "function" then r(t) end
	for id, b in pairs(t) do
		local tags = {}
		for k, v in pairs(b.tags or {}) do if v then tags[#tags + 1] = k end end
		table.sort(tags)
		-- em que tipos de runa a base entra: a mesma regra do PoB (Item.lua, GetSocketedAugmentTypes)
		local t = b.tags or {}
		local geral = b.weapon and "weapon" or b.armour and "armour" or (t.wand or t.staff or t.sceptre) and "caster" or nil
		bases[id] = { nome = b.name, tags = tags, oculta = b.hidden or nil, encaixes = b.socketLimit, runaDe = b.socketLimit and { geral or b.type:lower(), b.type:lower() } or nil }
	end
end
-- runas, núcleos, ídolos: o efeito por tipo de equipamento
local runas = {}
for nome, r in pairs(dofile(src .. "ModRunes.lua")) do
	local em = {}
	for tipo, m in pairs(r) do
		local txt, junto = {}, {}
		for i = 1, #m do txt[i] = m[i] end
		for i = 1, #(m.bonded or {}) do junto[i] = m.bonded[i] end
		em[tipo] = { txt = txt, junto = junto, nivel = m.levelReq }
	end
	runas[nome] = em
end
io.write(json.encode({ mods = mods, joias = joias, profanados = profanados, bases = bases, runas = runas }))
