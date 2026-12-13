-- Imprime em JSON {id: nome} dos nós de uma árvore do PoB (TreeData/<versão>/tree.lua). Uso: luajit scripts/tree-names.lua <tree.lua>
local t = dofile(arg[1])
local out = {}
for id, n in pairs(t.nodes) do
  if type(n) == "table" and n.name then
    out[#out+1] = string.format('%q:%q', tostring(id), n.name)
  end
end
io.write("{" .. table.concat(out, ",") .. "}")
