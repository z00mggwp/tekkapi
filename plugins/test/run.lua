-- Eklentileri sahte oyun API'leriyle çalıştırır: lua5.4 plugins/test/run.lua
local function env(extra)
  local e = setmetatable(extra, { __index = _G })
  e.print = function() end
  return e
end
local function load_in(path, e) assert(loadfile(path, 't', e))() end

-- FiveM
local handlers, reply, final, loop, dropped = {}, nil, 'bekliyor', nil, 0
load_in('plugins/fivem/tekkapi/server.lua', env({
  GetConvar = function(_, d) return d end,
  GetPlayerEndpoint = function() return '203.0.113.7' end,
  GetPlayerIdentifierByType = function() return nil end,
  PerformHttpRequest = function(_, cb) cb(reply and 200 or 0, reply) end,
  AddEventHandler = function(n, f) handlers[n] = f end,
  CreateThread = function(f) loop = coroutine.create(f) end,
  Wait = function() if coroutine.isyieldable() then coroutine.yield() end end,
  GetPlayers = function() return { '1' } end,
  DropPlayer = function() dropped = dropped + 1 end,
  source = 1,
}))
local function connect(r)
  reply = r
  handlers.playerConnecting('x', nil, { defer = function() end, update = function() end, done = function(m) final = m end })
end
connect('ALLOW'); assert(final == nil)
connect('DENY|yok'); assert(final == 'yok')
connect(nil); assert(final:match('ulaşılamadı'), 'servis kapalıysa reddet')
reply = 'KICK'
coroutine.resume(loop); coroutine.resume(loop); assert(dropped == 0)
coroutine.resume(loop); assert(dropped == 1)

-- GMod
local hooks, kicked, nabiz = {}, nil, nil
local ply = { IsBot = function() return false end, IsListenServerHost = function() return false end,
  IPAddress = function() return '203.0.113.7:27005' end, SteamID64 = function() return '76561197960265729' end,
  Kick = function(_, m) kicked = m end }
local sent
load_in('plugins/gmod/tekkapi/lua/autorun/server/tekkapi.lua', env({
  CreateConVar = function(_, d) return { GetString = function() return d end } end,
  FCVAR_PROTECTED = 0,
  string = setmetatable({ Explode = function(sep, s) return { s:match('^([^' .. sep .. ']*)') } end }, { __index = string }),
  http = { Post = function(_, params, ok) sent = params; ok(reply, 0, {}, 200) end },
  hook = { Add = function(n, _, f) hooks[n] = f end },
  timer = { Simple = function(_, f) f() end, Create = function(_, _, _, f) nabiz = f end },
  player = { GetHumans = function() return { ply } end },
  IsValid = function() return true end,
}))
reply = 'ALLOW'; hooks.PlayerInitialSpawn(ply); assert(kicked == nil and sent.ip == '203.0.113.7')
reply = 'DENY|yok'; hooks.PlayerInitialSpawn(ply); assert(kicked == 'yok')
kicked = nil; reply = 'KICK'; nabiz(); assert(kicked == nil); nabiz(); assert(kicked)

-- MTA
local events, mtaKick, beat = {}, nil, nil
load_in('plugins/mta/tekkapi/server.lua', env({
  get = function(k) return k end, root = {}, source = 'p',
  getPlayerIP = function() return '203.0.113.7' end, getPlayerName = function() return 'Ali & Veli' end,
  fetchRemote = function(_, options, cb)
    -- Gerçek MTA: formFields multipart olur ve servis okuyamaz.
    assert(not options.formFields, 'formFields kullanma')
    assert(options.headers['Content-Type'] == 'application/x-www-form-urlencoded')
    assert(options.postData == 'key=key&serverId=server&ip=203.0.113.7&nick=Ali%20%26%20Veli', options.postData)
    cb(reply, { success = true, statusCode = 200 })
  end,
  isElement = function() return true end, kickPlayer = function(_, m) mtaKick = m end,
  addEventHandler = function(n, _, f) events[n] = f end,
  setTimer = function(f) beat = f end, getElementsByType = function() return { 'p' } end,
  outputServerLog = function() end,
}))
reply = 'ALLOW'; events.onPlayerJoin(); assert(mtaKick == nil)
reply = 'DENY|yok'; events.onPlayerJoin(); assert(mtaKick == 'yok')
mtaKick = nil; reply = 'KICK'; beat(); assert(mtaKick == nil); beat(); assert(mtaKick)

io.write('eklenti testleri geçti\n')
