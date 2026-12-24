# TekKapı

**Türkçe** · [English](README.en.md)

Roleplay sunucuları için özelleştirilebilir launcher. Oyuncular sunucuya yalnızca launcher üzerinden girebilir.
**FiveM · RedM · Garry's Mod · MTA:SA · SA-MP / open.mp**

*A customizable launcher for roleplay servers: players can only join through it. [Read in English](README.en.md).*

![Launcher](docs/launcher.png)
![Bağlanma ekranı](docs/baglanma.png)

## Nasıl çalışır?

1. Launcher açılınca giriş servisinde kısa ömürlü bir oturum açar ve açık kaldığı sürece nabız gönderir.
2. Oyuncu **OYNA**'ya basınca servis, o sunucu için tek kullanımlık bir giriş izni yazar (varsayılan 5 dakika).
3. Oyun sunucusundaki eklenti bağlanan oyuncuyu servise sorar. İzin yoksa oyuncu atılır.
4. Oyundayken launcher kapatılırsa oyuncu en geç 1 dakikada atılır (bilgisayar/internet giderse 2-3 dakika).

Kontrol **sunucu tarafındadır**: IP'yi elle yazarak bağlanan oyuncu reddedilir.

## Kurulum

### 1. Giriş servisi (Node 18+)

```sh
cd server
npm run init -- fivem 1.2.3.4:30120 "Sunucu Adı"   # oyun: fivem, redm, gmod, mta, samp
npm start
```

Bu, tek sunucun için `config.json` ve rastgele `serverKey` üretir (sunucu kimliği `sunucu`, eklentilerde de
varsayılan bu). Argümansız `npm run init` tek FiveM sunuculu ayar yazar; birden fazla sunucu istersen `config.example.json` içindeki
gibi `servers` listesine ekle. `config.json` içinde sunucu adı, renk, logo, arka plan, sunucu listesi, haberler ve bağlantılar değiştirilir.
Dosya kaydedilince servis yeniden başlatmadan okur ve launcherlar birkaç saniye içinde güncellenir.

Servis varsayılan olarak yalnızca `127.0.0.1` dinler. Oyuncuların erişmesi için önüne HTTPS veren bir
ters vekil (Caddy, nginx) koy ve `trustProxy` değerini `true` yap. Vekil `X-Forwarded-For` eklemeli.
Servis oyuncuların gerçek IPv4 adresini görmeli; oyun sunucusu da aynı adresi görmeli.

Sunucuda sürekli çalışması için (Linux):

```sh
docker compose -f deploy/docker-compose.yml up -d --build   # ayarlar deploy/data/ içinde oluşur
docker compose -f deploy/docker-compose.yml exec tekkapi node whitelist.js list
```

Docker kullanmıyorsan `deploy/tekkapi.service` systemd birimi hazır. Servis yeniden başlasa da oyundakiler düşmez
(oturumlar `state.json` içinde tutulur). Çalışıp çalışmadığını `/v1/health` adresinden izleyebilirsin.

### 2. Oyun sunucusu eklentisi

| Oyun | Klasör | Kurulum |
| --- | --- | --- |
| FiveM / RedM | `plugins/fivem/tekkapi` | `resources` içine kopyala; `server.cfg`: `set tekkapi_url`, `set tekkapi_key`, `set tekkapi_server`, `ensure tekkapi` |
| Garry's Mod | `plugins/gmod/tekkapi` | `garrysmod/addons` içine kopyala; `server.cfg`: `tekkapi_url`, `tekkapi_key`, `tekkapi_server`. Servis aynı makinedeyse `-allowlocalhttp` |
| MTA:SA | `plugins/mta/tekkapi` | `resources` içine kopyala; `meta.xml` ayarlarını doldur; `aclrequest allow tekkapi all`, `start tekkapi` |
| SA-MP / open.mp | `plugins/samp/tekkapi.pwn` | Dosyanın başındaki 3 ayarı doldur, derle, `filterscripts tekkapi`. Servis HTTP ile aynı makinede çalışmalı |

`tekkapi_key` = `config.json` içindeki `serverKey`. Bunu kimseyle paylaşma.

### 3. Launcher (Windows)

`launcher/brand.json` içine servis adresini yaz, sonra:

```sh
cd launcher
npm ci
npm start          # dene
npm run dist       # dist/TekKapi-<sürüm>.exe
```

RedM ve SA-MP için oyuncu bir kez `RedM.exe` / `samp.exe` dosyasını gösterir.

## Özelleştirme (`config.json`)

| Alan | Ne yapar |
| --- | --- |
| `lang` | `tr` (varsayılan) veya `en`: launcher, panel ve oyuncu mesajlarının dili. `npm run init -- en ...` İngilizce ayar yazar |
| `brand` | `name`, `subtitle`, `tagline`, `accent` (tema rengi), `logo`, `background`, bağlanma ekranı `video` ve `music` adresleri |
| `servers` | 1 veya daha fazla sunucu; `map`, `maxPlayers`, `whitelist`, `status`: `soon` / `maintenance` |
| `news` | Güncelleme notları; `"new": true` "YENİ" etiketi koyar |
| `staff` | İdari ekip: `name`, `role`, `avatar` (GIF olabilir) |
| `tips` | Bağlanırken dönen kural ipuçları |
| `links` | Destek düğmeleri (website, Discord) |
| `launcher` | `version` ve `url` doluysa eski launcher'larda "yeni sürüm" penceresi çıkar |

Bağlanma ekranını oyuncu **Gizle** düğmesiyle kapatabilir veya ayarlardan tamamen kapatabilir.

Oyuncu sayısı, launcher ile girip eklentinin hâlâ gördüğü oyunculardır.

## Yönetim paneli

`https://servis-adresin/admin` adresini aç, `config.json` içindeki `adminKey` ile gir (`npm run init` üretir).

- **Başvurular:** whitelist'te olmayan biri bağlanmayı denerse adı ve koduyla burada çıkar; **Onayla** yeterli.
- **Oyunda olanlar**, whitelist ve ban listesi; ekleme, çıkarma.
- **Görünüm ve sunucu:** ad, renk, logo, adres, haberler, ekip; `config.json` elle düzenlemeye gerek yok.

`adminKey` boşsa panel kapalıdır. Anahtar düz HTTP üzerinden gitmesin: internetten erişeceksen HTTPS kullan.

![Yönetim paneli](docs/yonetim.png)

## Whitelist

`config.json` içinde bir sunucuda `"whitelist": true` ise yalnızca listedeki oyuncular girebilir
(örnek ayarda hepsinde açık; `false` yaparsan herkes girer).

1. Oyuncu launcher'da **oyuncu kodunu** kopyalayıp yetkiliye gönderir.
2. Yetkili, `server` klasöründe: `npm run wh -- add 1A2B-3C4D-5E6F "Ali"`
   (yalnızca belli sunucular için sona `fivem-ana,samp-rp` ekle).
3. Çıkarmak için `npm run wh -- remove KOD`, görmek için `npm run wh -- list`.

Servisi yeniden başlatmak gerekmez. Listeden çıkarılan oyuncu oyundaysa 1-2 dakika içinde atılır.
Kod, launcher'ın sakladığı gizli anahtardan türetilir; kodu başkasının görmesi onun yerine girmesine yetmez.
Oyuncu bilgisayar değiştirir veya launcher ayarlarını silerse kodu değişir.

## Ban

```sh
npm run ban -- add 1A2B-3C4D-5E6F "hile" 7   # 7 gün; gün yazmazsan süresiz
npm run ban -- add 203.0.113.7 "troll"       # IP banı
npm run ban -- list
npm run ban -- remove 1A2B-3C4D-5E6F
```

Banlı oyuncu oyundaysa 1-2 dakika içinde atılır. `discord:ID` de banlanabilir (Discord girişi açıksa).
Kod banı, launcher ayarlarını silen oyuncuda yeni kod üretildiği için whitelist'siz sunucuda aşılabilir; IP banını da kullan.

## Discord

**Log:** kanal ayarlarından bir webhook oluşturup adresini `discordWebhook` alanına yaz. Girişler, reddedilenler
ve banlı denemeler düşer. IP adresi yazılmaz.

**Rol whitelist'i:**

1. <https://discord.com/developers/applications> adresinde uygulama aç, **OAuth2** bölümünden Client ID ve
   Client Secret al.
2. Redirect olarak `https://servis-adresin/v1/discord/callback` ekle.
3. `config.json` içinde `discord` alanını doldur: `clientId`, `clientSecret`, `guildId` (Discord sunucu id),
   `roleIds` (whitelist rolleri), `redirectUri` (2. adımdaki adresin aynısı).

Launcher'da "Discord ile giriş" düğmesi çıkar. Kimliği ve rolleri Discord söyler, oyuncu uyduramaz.
Tek tek eklemek için: `npm run wh -- add discord:123456789012345678 "Ali"`.
Servis adresinin yalnızca IPv4 (A) kaydı olsun: giriş, launcher ile aynı IP'den tamamlanmalı.

## Sınırlar

- Bu bir **hile koruması değildir**. Kaynak açık olduğu için bilgili biri servise launcher gibi istek atan
  bir araç yazabilir. Amaç, sıradan oyuncunun launcher olmadan girememesidir.
- Eşleşme IP ile yapılır (SteamID ve SA-MP nicki varsa onlar da kontrol edilir). Aynı evdeki iki oyuncu
  aynı IP'yi paylaşır.
- Giriş servisi kapalıysa sunucular yeni oyuncu almaz.
- **FiveM / RedM:** Cfx.re'nin üçüncü taraf launcher zorunluluğu hakkında yayımlanmış net bir onayı yok.
  Kullanmadan önce güncel platform lisans sözleşmesini kontrol et; sorumluluk sunucu sahibindedir.
- **SA-MP / open.mp** eklentisi gerçek bir open.mp sunucusunda uçtan uca test ediliyor
  (`test/openmp/run.js`, sunucu tarafı NPC ile; gerçek oyun istemcisiyle denenmedi).
- **FiveM, RedM, Garry's Mod ve MTA** eklentileri gerçek sunucularda denendi: yükleniyor, izin, red ve düşme
  çalışıyor. Gerçek oyun istemcisi yerine sunucu içinde sahte oyuncu veya bot kullanıldı.

## Lisans

[AGPL-3.0-or-later](LICENSE). Ek koşul: köşedeki yazar imzası korunmalıdır ([NOTICE](NOTICE)).
