-- Números de referência calculados pelo PoB sozinho, pelo mesmo caminho da tela do PoB
-- (loadBuildFromXML + build.calcsTab.mainOutput), sem a ponte do app no meio.
-- Uso (cwd = pasta src/ do PoB): luajit pob-oficial.lua <arquivo.xml> [None|Boss|Pinnacle|Uber|""] [Physical|Fire|Cold|Lightning|Chaos]
-- Saída: uma linha JSON no stdout com { version, output = { campo = número } }.
local out = io.stdout
print = function(...) io.stderr:write(table.concat({ ... }, "\t"), "\n") end
io.write = function(...) return io.stderr:write(...) end
local file = arg[1]
local alvo = arg[2] ~= "" and arg[2] or nil -- o HeadlessWrapper sobrescreve arg
-- 3º argumento opcional: um tipo de dano só (os outros "Enemy Skill X Damage" = 0 na Configuração), fase 4a
local soTipo = arg[3]
package.path = "../runtime/lua/?.lua;../runtime/lua/?/init.lua;lua/?.lua;lua/?/init.lua;./?.lua;" .. package.path
-- alguns arquivos do PoB começam com uma linha "#@"
local function loadStripped(name)
	local f, err = io.open(name, "rb")
	if not f then return nil, err end
	local src = f:read("*a")
	f:close()
	return loadstring(src:gsub("^\239\187\191", ""):gsub("^#[^\n]*", ""), "@" .. name)
end
loadfile = loadStripped
function dofile(name) return assert(loadStripped(name))() end
table.insert(package.loaders, 2, function(mod)
	local p = package.searchpath and package.searchpath(mod, package.path)
	if p then return assert(loadStripped(p)) end
end)
dofile("HeadlessWrapper.lua")
local json = require("dkjson")
local f = assert(io.open(file, "rb"))
local xml = f:read("*a")
f:close()
loadBuildFromXML(xml, "golden")
runCallback("OnFrame")
-- 2º argumento opcional: o alvo (caixa "Is the enemy a Boss?"), escolhido como na tela de Configuração do PoB
if alvo then
	build.configTab.input.enemyIsBoss = alvo
	build.configTab:BuildModList()
	build.buildFlag = true
	runCallback("OnFrame")
end
if soTipo then
	for _, u in ipairs({ "Physical", "Fire", "Cold", "Lightning", "Chaos" }) do
		if u ~= soTipo then build.configTab.input["enemy" .. u .. "Damage"] = 0 end
	end
	build.configTab:BuildModList()
	build.buildFlag = true
	runCallback("OnFrame")
end
local o = build.calcsTab.mainOutput
local t = {}
for k, v in pairs(o) do
	if type(k) == "string" and type(v) == "number" and v == v and v ~= math.huge and v ~= -math.huge then t[k] = v end
end
local mf = io.open("../manifest.xml", "rb")
local version = mf and mf:read("*a"):match('<Version number="([^"]+)"')
if mf then mf:close() end
out:write(json.encode({ version = version, output = t }), "\n")
