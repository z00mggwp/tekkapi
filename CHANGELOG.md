# Değişiklikler

## 0.9.0
- İngilizce dil seçeneği (`"lang": "en"`): launcher, yönetim paneli, oyuncu mesajları, komutlar ve eklentiler.
- İngilizce kurulum rehberi ([README.en.md](README.en.md)) ve örnek ayar.
## 0.8.2
- MTA eklentisi her oyuncuyu atıyordu (istek biçimi servisle uyuşmuyordu); düzeltildi.

## 0.8.1
- `npm run wh` / `npm run ban`, ayar dosyası başka klasördeyken servisin okuduğu dosyaya yazar.

## 0.8.0
- Servis yeniden başlayınca oyundaki oyuncular düşmez.
- Panelde son olaylar; `/v1/health` ucu.
- Docker ve systemd kurulum dosyaları.

## 0.7.0
- Panelden görünüm, sunucu, haber, ekip, ipucu ve bağlantı düzenleme.
- Whitelist başvuru listesi tek IP'den doldurulamaz (saatte 3 farklı kod).

## 0.6.0
- Tarayıcıdan yönetim paneli (`/admin`): whitelist başvurularını onaylama, ban, oyundakiler.
- Launcher kapanınca servise haber verir; oyuncu en geç 1 dakikada düşer.
- Gerçek open.mp sunucusunda uçtan uca test.

## 0.5.0
- Ban sistemi: oyuncu kodu, Discord id veya IP; süreli ya da süresiz (`npm run ban`).
- Discord webhook log'u (IP yazılmaz).
- Discord ile giriş: whitelist rolü olan veya `discord:ID` listede olan oyuncu girer.

## 0.4.1
- Köşedeki imza "kerB" oldu ve küçüldü.

## 0.4.0
- Tek sunucuda liste yerine tek kart; `npm run init` artık tek sunuculu ayar yazar.
- Bağlanma ekranı "Gizle" ile kapatılabilir veya ayarlardan tamamen kapatılır.

## 0.3.0
- Yeni arayüz: başlık, sunucu listesi, güncelleme notları, istatistikler, idari ekip, destek.
- Bağlanma ekranı (video, müzik, aşamalar, ipuçları, iptal), ayarlar, güncelleme ve hata pencereleri.
- "Yakında" / "bakımda" sunucu durumu, oyuncu sayısı.

## 0.2.0
- Whitelist: oyuncu kodu, `npm run wh` komutu, sunucu başına açma/kapama.
- Tek sunuculu kurulum: `npm run init -- <oyun> <adres> "Ad"`; tek sunucuda liste gizlenir.

## 0.1.0
- İlk sürüm: giriş servisi, Windows launcher, FiveM/RedM, Garry's Mod, MTA:SA ve SA-MP eklentileri.
