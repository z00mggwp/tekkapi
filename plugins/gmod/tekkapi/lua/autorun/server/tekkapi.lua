-- TekKapı · Engin — AGPL-3.0-or-later (Garry's Mod)
-- server.cfg: tekkapi_url, tekkapi_key, tekkapi_server, tekkapi_lang (tr/en)
-- Servis aynı makinedeyse srcds'i -allowlocalhttp ile başlat.
local URL = CreateConVar("tekkapi_url", "http://127.0.0.1:8787", FCVAR_PROTECTED)
local KEY = CreateConVar("tekkapi_key", "", FCVAR_PROTECTED)
local SERVER = CreateConVar("tekkapi_server", "sunucu", FCVAR_PROTECTED)

local LANG = CreateConVar("tekkapi_lang", "tr", FCVAR_PROTECTED)
local function word(tr, en) if LANG:GetString() == "en" then return en end return tr end

local function ask(path, ply, done)
  http.Post(URL:GetString() .. path, {
    key = KEY:GetString(),
    serverId = SERVER:GetString(),
    ip = string.Explode(":", ply:IPAddress())[1],
    steam = ply:SteamID64() or "",
  }, function(text, _, _, code)
    done(code == 200 and text or nil)
  end, function()
    done(nil)
  end)
end

hook.Add("PlayerInitialSpawn", "TekKapiGiris", function(ply)
  if ply:IsBot() or ply:IsListenServerHost() then return end
  timer.Simple(0, function()
    if not IsValid(ply) then return end
    ask("/v1/check", ply, function(text)
      if not IsValid(ply) or text == "ALLOW" then return end
      ply:Kick(text and string.match(text, "^DENY|(.*)$") or word("Giriş servisine ulaşılamadı.", "The login service is unreachable."))
    end)
  end)
end)

timer.Create("TekKapiNabiz", 30, 0, function()
  for _, ply in ipairs(player.GetHumans()) do
    if not ply:IsListenServerHost() then
      ask("/v1/alive", ply, function(text)
        if not IsValid(ply) then return end
        if text == "KICK" then
          ply.tekkapiMissed = (ply.tekkapiMissed or 0) + 1
          if ply.tekkapiMissed >= 2 then ply:Kick(word("Launcher kapandı.", "Your launcher was closed.")) end
        elseif text == "OK" then
          ply.tekkapiMissed = 0
        end
      end)
    end
  end
end)

print("TekKapı · Engin — launcher koruması açık")
