-- TekKapı · Engin — AGPL-3.0-or-later (FiveM ve RedM)
-- server.cfg:
--   set tekkapi_url "http://127.0.0.1:8787"
--   set tekkapi_key "config.json içindeki serverKey"
--   set tekkapi_server "sunucu"
--   set tekkapi_lang "tr"   (veya "en")
--   ensure tekkapi
local URL = GetConvar('tekkapi_url', 'http://127.0.0.1:8787')
local KEY = GetConvar('tekkapi_key', '')
local SERVER = GetConvar('tekkapi_server', 'sunucu')
local EN = GetConvar('tekkapi_lang', 'tr') == 'en'
local function word(tr, en) if EN then return en end return tr end
local DOWN = word('Giriş servisine ulaşılamadı, biraz sonra tekrar dene.', 'The login service is unreachable, try again shortly.')
local missed = {}

local function encode(v)
  return (tostring(v):gsub('[^%w%-%._~]', function(c) return ('%%%02X'):format(c:byte()) end))
end

local function ask(path, src, done)
  local body = ('key=%s&serverId=%s&ip=%s&steam=%s'):format(encode(KEY), encode(SERVER),
    encode(GetPlayerEndpoint(src) or ''), encode(GetPlayerIdentifierByType(src, 'steam') or ''))
  PerformHttpRequest(URL .. path, function(status, text)
    done(status == 200 and text or nil)
  end, 'POST', body, { ['Content-Type'] = 'application/x-www-form-urlencoded' })
end

AddEventHandler('playerConnecting', function(_, _, deferrals)
  local src = source
  deferrals.defer()
  Wait(0)
  deferrals.update(word('TekKapı: launcher kontrol ediliyor...', 'TekKapı: checking your launcher...'))
  ask('/v1/check', src, function(text)
    if text == 'ALLOW' then
      deferrals.done()
    else
      deferrals.done(text and text:match('^DENY|(.*)$') or DOWN)
    end
  end)
end)

-- Launcher kapanırsa oyuncu düşer. Tek bir ağ hatası yüzünden atmamak için iki "KICK" gerekir.
CreateThread(function()
  while true do
    Wait(30000)
    for _, id in ipairs(GetPlayers()) do
      ask('/v1/alive', id, function(text)
        if text == 'KICK' then
          missed[id] = (missed[id] or 0) + 1
          if missed[id] >= 2 then DropPlayer(id, word('Launcher kapandı.', 'Your launcher was closed.')) end
        elseif text == 'OK' then
          missed[id] = nil
        end
      end)
    end
  end
end)

AddEventHandler('playerDropped', function() missed[tostring(source)] = nil end)

print('^3TekKapı · Engin^7 — launcher koruması açık (' .. SERVER .. ')')
