-- Fase 14 (alerta de patch): foto dos dados do PoB, para comparar uma versão com a outra.
-- Roda com o LuaJIT do app dentro de <pob>/src e grava JSON no caminho do 1º argumento. Só lê.
-- Todo texto sai do próprio PoB (que vem dos arquivos do jogo); nada é escrito à mão aqui.
local POB = assert(os.getenv("POB_DIR"), "falta POB_DIR")
local LUAMODS = assert(os.getenv("LUAMODS_DIR"), "falta LUAMODS_DIR")
package.path = POB.."/runtime/lua/?.lua;"..POB.."/runtime/lua/?/init.lua;./?.lua;"..package.path
package.cpath = LUAMODS.."/?.so;"..package.cpath
local function lf(name)
  local f, e = io.open(name, "rb"); if not f then return nil, e end
  local s = f:read("*a"); f:close(); s = s:gsub("^#[^\n]*", "")
  return loadstring(s, "@"..name)
end
loadfile = lf
function dofile(name) local fn = assert(lf(name)); return fn() end
table.insert(package.loaders, 2, function(mod)
  local p = package.searchpath and package.searchpath(mod, package.path)
  if p then return assert(lf(p)) end
end)
local SAIDA = assert(arg and arg[1], "uso: luajit foto-dados.lua <saida.json>")
dofile("HeadlessWrapper.lua")
local json = require("dkjson")
local vazia = setmetatable({}, { __jsontype = "array" })
local function lista(t) return #t > 0 and t or vazia end
local function chaves(t) local k = {} for x in pairs(t or {}) do k[#k+1] = x end table.sort(k, function(a, b) return tostring(a) < tostring(b) end) return k end
local function num(v) return type(v) == "number" and string.format("%.4g", v) or tostring(v) end
local function linhasDe(texto, out) for l in tostring(texto):gmatch("[^\n]+") do out[#out+1] = l end end

-- 1. habilidades e suportes: as linhas do PoB em cada nível, mais custo, recarga, tempo etc.
local CAMPOS = { "critChance", "baseMultiplier", "attackSpeedMultiplier", "attackTime", "cooldown", "storedUses", "spiritReservationFlat", "spiritReservationPercent", "reservationMultiplier", "manaMultiplier", "duration", "soulPreventionDuration" }
local function fotoSkill(id, ge)
  local s = { id = id, nome = ge.name, suporte = ge.support or nil, descricao = ge.description, tempo = ge.castTime, niveis = {}, qualidade = {} }
  for _, nv in ipairs(chaves(ge.levels)) do
    if type(nv) == "number" and nv <= 40 then
      local lv, cp, tx = ge.levels[nv], {}, {}
      for _, c in ipairs(CAMPOS) do if lv[c] then cp[c] = lv[c] end end
      for tipo, v in pairs(lv.cost or {}) do cp["custo"..tipo] = v end
      for _, set in ipairs(ge.statSets or {}) do
        local ok, stats = pcall(calcLib.buildSkillInstanceStats, { level = nv, quality = 0 }, ge, set, false)
        if ok then
          local ok2, ls = pcall(data.describeStats, stats, set.statDescriptionScope)
          if ok2 then for _, l in ipairs(ls) do linhasDe((#ge.statSets > 1 and set.label) and (set.label..": "..l) or l, tx) end end
        end
      end
      s.niveis[tostring(nv)] = { campos = cp, linhas = lista(tx) }
    end
  end
  for _, q in ipairs(ge.qualityStats or {}) do
    local set = ge.statSets and (ge.statSets[(q[3] and q[3][1] or 0) + 1] or ge.statSets[1])
    if set then
      local ok, ls = pcall(data.describeStats, { [q[1]] = q[2] * 20 }, set.statDescriptionScope, true)
      if ok then for _, l in ipairs(ls) do linhasDe(l, s.qualidade) end end
    end
  end
  s.qualidade = lista(s.qualidade)
  return s
end
local skills = {}
for _, id in ipairs(chaves(data.skills)) do
  local ge = data.skills[id]
  if not (ge.hidden and not ge.fromItem and not ge.fromTree) or true then skills[id] = fotoSkill(id, ge) end
end

-- 2. gemas: a que efeitos cada uma leva e o que ela exige
local gemas = {}
for _, id in ipairs(chaves(data.gems)) do
  local g = data.gems[id]
  local ef = {}
  for _, k in ipairs(chaves(g)) do
    if type(k) == "string" and k:match("[gG]rantedEffectId") and type(g[k]) == "string" then ef[#ef+1] = g[k] end
  end
  gemas[id] = { nome = g.name, tipo = g.gemType, efeitos = lista(ef), tags = g.tagString, tier = g.Tier, forca = g.reqStr, destreza = g.reqDex, inteligencia = g.reqInt, nivelMax = g.naturalMaxLevel }
end

-- 3. árvore e ascensões
local nos = {}
local tree = main.tree[latestTreeVersion] or build.spec.tree
for id, n in pairs(tree.nodes) do
  if n.type ~= "ClassStart" and n.type ~= "AscendClassStart" then
    local l, viz = {}, {}
    for _, x in ipairs(n.sd or {}) do linhasDe(x, l) end
    for _, v in ipairs(n.linkedId or {}) do viz[#viz+1] = v end
    table.sort(viz)
    nos[tostring(id)] = { nome = n.dn, tipo = n.type, ascensao = n.ascendancyName, linhas = lista(l), vizinhos = lista(viz) }
  end
end

-- 4. linhas possíveis em item (afixos, runas, joias, frascos, corrupção)
local mods = {}
for _, tipo in ipairs(chaves(data.itemMods)) do
  for _, id in ipairs(chaves(data.itemMods[tipo])) do
    local m, l = data.itemMods[tipo][id], {}
    if type(m) == "table" then
      if m[1] then for _, x in ipairs(m) do if type(x) == "string" then linhasDe(x, l) end end
      else -- runas: uma lista por tipo de item
        for _, onde in ipairs(chaves(m)) do
          if type(m[onde]) == "table" then for _, x in ipairs(m[onde]) do if type(x) == "string" then linhasDe(onde..": "..x, l) end end end
        end
      end
      if #l > 0 then mods[tipo..":"..id] = { linhas = l, nivel = m.level, grupo = m.group, afixo = m.affix, tipo = m.type } end
    end
  end
end

-- 5. bases e únicos
local bases = {}
for _, nome in ipairs(chaves(data.itemBases)) do
  local b, l = data.itemBases[nome], {}
  for _, parte in ipairs({ "weapon", "armour", "flask", "charm", "req" }) do
    for _, k in ipairs(chaves(b[parte])) do
      local v = b[parte][k]
      if type(v) == "number" then l[#l+1] = parte.."."..k.."="..num(v) end
    end
  end
  if b.implicit then linhasDe(b.implicit, l) end
  bases[nome] = { nome = b.name or nome, tipo = b.type, linhas = lista(l) }
end
local unicos = {}
for _, tipo in ipairs(chaves(data.uniques)) do
  if type(data.uniques[tipo]) == "table" then
    for _, texto in ipairs(data.uniques[tipo]) do
      if type(texto) == "string" then
        local l = {}
        linhasDe(texto, l)
        if #l >= 2 then unicos[l[1]:gsub("^%s+", "").."|"..tipo] = lista(l) end
      end
    end
  end
end

local f = assert(io.open(SAIDA, "wb"))
f:write(json.encode({ arvoreVersao = latestTreeVersion, skills = skills, gemas = gemas, nos = nos, mods = mods, bases = bases, unicos = unicos }))
f:close()
io.stderr:write("foto pronta\n")
