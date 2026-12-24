-- Lê as bases e os mods de item do PoB (vendor/pob) e escreve em JSON na saída (usado por filtro-dados.py).
-- Uso: vendor/luajit/src/luajit scripts/filtro-dados.lua vendor/pob/src/Data
local dir = arg[1]
local function s(v) return '"' .. tostring(v):gsub('[\\"]', '\\%0'):gsub("\n", "\\n") .. '"' end
local function lista(t, f) local o = {}; for i, v in ipairs(t) do o[i] = f(v) end; return "[" .. table.concat(o, ",") .. "]" end
local tipos = { "amulet", "belt", "body", "boots", "bow", "crossbow", "dagger", "flask", "focus", "gloves", "helmet", "jewel", "mace", "quiver", "ring", "sceptre", "shield", "spear", "staff", "sword", "talisman", "traptool", "wand", "axe", "claw", "flail" }
local bases = {}
for _, t in ipairs(tipos) do assert(loadfile(dir .. "/Bases/" .. t .. ".lua"))()(bases) end
local ids = {}
for id in pairs(bases) do ids[#ids + 1] = id end
table.sort(ids)
io.write('{"bases":[')
for i, id in ipairs(ids) do
	local b = bases[id]
	local tags = {}
	for t, on in pairs(b.tags or {}) do if on then tags[#tags + 1] = t end end
	table.sort(tags)
	local a = b.armour or {}
	io.write(i > 1 and "," or "", "{", '"id":', s(id), ',"name":', s(b.name), ',"hidden":', tostring(b.hidden == true), ',"level":', (b.req or {}).level or 0,
		',"ar":', a.Armour or 0, ',"ev":', a.Evasion or 0, ',"es":', a.EnergyShield or 0, ',"tags":', lista(tags, s), "}")
end
io.write('],"mods":[')
local mods = assert(loadfile(dir .. "/ModItem.lua"))()
local mids = {}
for id, m in pairs(mods) do if (m.type == "Prefix" or m.type == "Suffix") and m.affix and m.affix ~= "" and m.group then mids[#mids + 1] = id end end
table.sort(mids)
for i, id in ipairs(mids) do
	local m = mods[id]
	io.write(i > 1 and "," or "", "{", '"id":', s(id), ',"affix":', s(m.affix), ',"group":', s(m.group), ',"type":', s(m.type), ',"level":', m.level or 0,
		',"keys":', lista(m.weightKey or {}, s), ',"vals":', lista(m.weightVal or {}, tostring), "}")
end
io.write("]}\n")
