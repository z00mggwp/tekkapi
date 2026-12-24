-- TekKapı · Engin — AGPL-3.0-or-later (MTA:SA)
-- Kurulumdan sonra: aclrequest allow tekkapi all
local missed = {}

-- fetchRemote'un formFields seçeneği multipart gönderir; servis bunu okumaz. Gövdeyi kendimiz kodluyoruz.
local function encode(v)
  return (tostring(v):gsub("[^%w%-%._~]", function(c) return ("%%%02X"):format(c:byte()) end))
end

local function ask(path, player, done)
  fetchRemote(get("url") .. path, {
    method = "POST",
    headers = { ["Content-Type"] = "application/x-www-form-urlencoded" },
    postData = ("key=%s&serverId=%s&ip=%s&nick=%s"):format(encode(get("key")), encode(get("server")),
      encode(getPlayerIP(player)), encode(getPlayerName(player))),
  }, function(text, info)
    done(info.success and info.statusCode == 200 and text or nil)
  end)
end

addEventHandler("onPlayerJoin", root, function()
  local player = source
  ask("/v1/check", player, function(text)
    if not isElement(player) or text == "ALLOW" then return end
    kickPlayer(player, text and text:match("^DENY|(.*)$") or "Giriş servisine ulaşılamadı.")
  end)
end)

setTimer(function()
  for _, player in ipairs(getElementsByType("player")) do
    ask("/v1/alive", player, function(text)
      if not isElement(player) then return end
      if text == "KICK" then
        missed[player] = (missed[player] or 0) + 1
        if missed[player] >= 2 then kickPlayer(player, "Launcher kapandı.") end
      elseif text == "OK" then
        missed[player] = nil
      end
    end)
  end
end, 30000, 0)

addEventHandler("onPlayerQuit", root, function() missed[source] = nil end)

outputServerLog("TekKapı · Engin — launcher koruması açık")
