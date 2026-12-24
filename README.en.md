# TekKapı

[Türkçe](README.md) · **English**

A customizable launcher for roleplay servers. Players can only join your server through it.
**FiveM · RedM · Garry's Mod · MTA:SA · SA-MP / open.mp**

![Launcher](docs/launcher-en.png)

## How it works

1. When the launcher opens, it starts a short-lived session with your login service and sends a heartbeat while it runs.
2. When the player presses **CONNECT**, the service writes a one-time join grant for that server (5 minutes by default).
3. A plugin on the game server asks the service about each connecting player. No grant means the player is dropped.
4. If the launcher is closed during play, the player is dropped within a minute (2-3 minutes if the PC or network goes away).

The check happens **on the server side**: typing the IP by hand does not get anyone in.

## Setup

### 1. Login service (Node 18+)

```sh
cd server
npm run init -- en fivem 1.2.3.4:30120 "Server Name"   # game: fivem, redm, gmod, mta, samp
npm start
```

This writes `config.json` for your one server, with a random `serverKey` and `adminKey` and the server id `sunucu`,
which the plugins use by default. `en` makes the launcher, the admin panel and player messages English
(`"lang": "en"` in `config.json`). For several servers, add them to the `servers` list as in `config.example.en.json`.
The service re-reads the file when you save it, and launchers update within seconds.

The service listens on `127.0.0.1` only. To let players reach it, put an HTTPS reverse proxy (Caddy, nginx) in front,
set `trustProxy` to `true`, and have the proxy add `X-Forwarded-For`. The service and the game server must both
see the player's real IPv4 address.

To keep it running on Linux:

```sh
docker compose -f deploy/docker-compose.yml up -d --build   # settings are created in deploy/data/
```

Without Docker, use the systemd unit `deploy/tekkapi.service`. The Docker setup creates a Turkish `config.json`;
set `"lang": "en"` in it and edit the texts.

### 2. Game server plugin

| Game | Folder | Install |
| --- | --- | --- |
| FiveM / RedM | `plugins/fivem/tekkapi` | Copy into `resources`; in `server.cfg`: `set tekkapi_url`, `set tekkapi_key`, `set tekkapi_server`, `set tekkapi_lang "en"`, `ensure tekkapi` |
| Garry's Mod | `plugins/gmod/tekkapi` | Copy into `garrysmod/addons`; in `server.cfg`: `tekkapi_url`, `tekkapi_key`, `tekkapi_server`, `tekkapi_lang "en"`. If the service is on the same machine, start with `-allowlocalhttp` |
| MTA:SA | `plugins/mta/tekkapi` | Copy into `resources`; fill in the settings in `meta.xml` (`@lang` = `en`); `aclrequest allow tekkapi all`, `start tekkapi` |
| SA-MP / open.mp | `plugins/samp/tekkapi.pwn` | Set the values at the top of the file (`TEKKAPI_EN 1`), compile, `filterscripts tekkapi`. Uses plain HTTP, so run the service on the same machine |

`tekkapi_key` is the `serverKey` from `config.json`. Keep it secret.

### 3. Launcher (Windows)

Put your service address in `launcher/brand.json` (add `"lang": "en"` so it is English even while the service is
unreachable), then:

```sh
cd launcher
npm ci
npm start          # try it
npm run dist       # dist/TekKapi-<version>.exe
```

For RedM and SA-MP the player points to `RedM.exe` / `samp.exe` once.

## Customizing (`config.json`)

| Field | What it does |
| --- | --- |
| `lang` | `en` or `tr` (default) |
| `brand` | `name`, `subtitle`, `tagline`, `accent` (theme colour), `logo`, `background`, and `video` / `music` for the connecting screen |
| `servers` | One or more servers; `map`, `maxPlayers`, `whitelist`, `status`: `soon` / `maintenance` |
| `news` | Update notes; `"new": true` adds a NEW badge |
| `staff` | Staff list: `name`, `role`, `avatar` |
| `tips` | Rule tips shown while connecting |
| `links` | Support buttons (website, Discord) |
| `launcher` | With `version` and `url` set, older launchers show an update window |

Players can hide the connecting screen.

## Admin panel

Open `https://your-service/admin` and sign in with `adminKey`. It lists whitelist requests (approve in one click),
who is in game, the whitelist and bans, and lets you edit names, colours, news and staff. With an empty `adminKey`
the panel is off.

## Whitelist and bans

With `"whitelist": true` on a server, only listed players get in. The player copies their **player code** from the
launcher and sends it to staff. In the `server` folder:

```sh
npm run wh -- add 1A2B-3C4D-5E6F "Alex"      # add fivem-ana,samp-rp at the end to limit to those servers
npm run wh -- list
npm run wh -- remove 1A2B-3C4D-5E6F
npm run ban -- add 1A2B-3C4D-5E6F "cheating" 7   # 7 days; leave the days out for a permanent ban
npm run ban -- add 203.0.113.7 "troll"           # IP ban
```

A code ban can be avoided on a server without a whitelist by deleting the launcher settings, so ban the IP too.

## Discord

**Log:** put a channel webhook URL in `discordWebhook`. Joins and refusals are posted, without IP addresses.

**Role whitelist:** create an app at <https://discord.com/developers/applications>, add
`https://your-service/v1/discord/callback` as a redirect, and fill in `discord` in `config.json`: `clientId`,
`clientSecret`, `guildId`, `roleIds`, `redirectUri`. The launcher then shows **Sign in with Discord**.
Give the service address an IPv4 (A) record only, because sign-in must come from the launcher's IP.

## Limits

- This is **not anti-cheat**. The source is open, so a skilled person can write a tool that talks to the service like
  the launcher does. The aim is that ordinary players cannot join without it.
- Players are matched by IP (plus SteamID or SA-MP nickname when available). Two players in one home share an IP.
- If the service is down, servers accept no new players.
- **FiveM / RedM:** Cfx.re has published no clear approval for requiring a third-party launcher. Check the current
  platform licence agreement first; the server owner is responsible.
- The **SA-MP / open.mp** plugin is tested end to end on a real open.mp server in CI (with a server-side NPC).
  **FiveM, RedM, Garry's Mod and MTA** plugins were tried on real servers with fake players or bots.
  No real game client has been used yet.

## License

[AGPL-3.0-or-later](LICENSE). Additional term: the author signature in the corner must stay ([NOTICE](NOTICE)).
