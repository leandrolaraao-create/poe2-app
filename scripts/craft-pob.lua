-- Tira do PoB (vendor/pob) os mods de equipamento e as bases, para scripts/craft-dados.mjs. Uso: luajit scripts/craft-pob.lua <raiz do repo>
local raiz = arg[1] or "."
package.path = raiz .. "/vendor/pob/runtime/lua/?.lua;" .. package.path
local json = require("dkjson")
local src = raiz .. "/vendor/pob/src/Data/"
local mods = {}
for id, m in pairs(dofile(src .. "ModItem.lua")) do
	local txt, hash = {}, {}
	for i = 1, #m do txt[i] = m[i] end
	for h, l in pairs(m.tradeHashes or {}) do hash[#hash + 1] = { tostring(h), l[1] or "" } end
	table.sort(hash, function(a, b) return a[1] < b[1] end)
	mods[id] = { tipo = m.type, nome = m.affix, nivel = m.level, grupo = m.group, chave = m.weightKey, peso = m.weightVal, txt = txt, hash = hash }
end
local bases = {}
for _, f in ipairs({ "amulet", "axe", "belt", "body", "boots", "bow", "claw", "crossbow", "dagger", "flail", "focus", "gloves", "helmet", "mace", "quiver", "ring", "sceptre", "shield", "spear", "staff", "sword", "talisman", "wand" }) do
	local t = {}
	local r = dofile(src .. "Bases/" .. f .. ".lua")
	if type(r) == "function" then r(t) end
	for id, b in pairs(t) do
		local tags = {}
		for k, v in pairs(b.tags or {}) do if v then tags[#tags + 1] = k end end
		table.sort(tags)
		bases[id] = { nome = b.name, tags = tags, oculta = b.hidden or nil }
	end
end
io.write(json.encode({ mods = mods, bases = bases }))
