// TekKapı · Engin — AGPL-3.0-or-later (SA-MP / open.mp filterscript)
// server.cfg: filterscripts tekkapi
#define FILTERSCRIPT
#include <a_samp>
#include <a_http>

// HTTP() adresinde "http://" yazılmaz. Servis aynı makinede çalışmalı (HTTPS yok).
#define TEKKAPI_URL    "127.0.0.1:8787"
#define TEKKAPI_KEY    "config.json-icindeki-serverKey"
#define TEKKAPI_SERVER "sunucu"
#define TEKKAPI_EN     0 // 1: İngilizce mesaj / English messages

#if TEKKAPI_EN
    #define TEKKAPI_DENY "You can only join this server through its launcher."
#else
    #define TEKKAPI_DENY "Bu sunucuya yalnizca launcher uzerinden girilebilir."
#endif

new gMissed[MAX_PLAYERS];
new gPending[MAX_PLAYERS]; // cevap beklenirken slot el değiştirirse eski cevap yok sayılır

forward OnGateCheck(playerid, code, data[]);
forward OnGateAlive(playerid, code, data[]);
forward GateHeartbeat();
forward GateKick(playerid);

Ask(playerid, const path[], const callback[])
{
    new url[96], body[256], ip[16], nick[MAX_PLAYER_NAME + 1];
    GetPlayerIp(playerid, ip, sizeof ip);
    GetPlayerName(playerid, nick, sizeof nick);
    format(url, sizeof url, "%s%s", TEKKAPI_URL, path);
    // SA-MP nickleri yalnızca harf, rakam ve []()$@._= içerir; "+&%" olamaz.
    format(body, sizeof body, "key=%s&serverId=%s&ip=%s&nick=%s", TEKKAPI_KEY, TEKKAPI_SERVER, ip, nick);
    HTTP(playerid, HTTP_POST, url, body, callback);
}

public OnFilterScriptInit()
{
    SetTimer("GateHeartbeat", 30000, true);
    print("TekKapi - Engin: launcher korumasi acik");
    return 1;
}

public OnPlayerConnect(playerid)
{
    if (IsPlayerNPC(playerid)) return 1;
    gMissed[playerid] = 0;
    gPending[playerid] = 1;
    Ask(playerid, "/v1/check", "OnGateCheck");
    return 1;
}

public OnPlayerDisconnect(playerid, reason)
{
    gPending[playerid] = 0;
    return 1;
}

public OnGateCheck(playerid, code, data[])
{
    if (!gPending[playerid] || !IsPlayerConnected(playerid)) return 0;
    gPending[playerid] = 0;
    if (code == 200 && !strcmp(data, "ALLOW", false)) return 1;
    SendClientMessage(playerid, 0xFF5555FF, TEKKAPI_DENY);
    SetTimerEx("GateKick", 500, false, "i", playerid);
    return 1;
}

public GateKick(playerid)
{
    Kick(playerid);
}

public GateHeartbeat()
{
    for (new i = 0; i < MAX_PLAYERS; i++)
    {
        if (IsPlayerConnected(i) && !IsPlayerNPC(i) && !gPending[i]) Ask(i, "/v1/alive", "OnGateAlive");
    }
}

public OnGateAlive(playerid, code, data[])
{
    if (!IsPlayerConnected(playerid) || code != 200 || !data[0]) return 0;
    if (!strcmp(data, "KICK", false))
    {
        if (++gMissed[playerid] >= 2) Kick(playerid);
    }
    else gMissed[playerid] = 0;
    return 1;
}
