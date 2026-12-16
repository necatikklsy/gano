# GANO · KTÜN Öğrenci Takip

Konya Teknik Üniversitesi öğrencileri için not, GANO, harf notu, devamsızlık ve ders programı takip sitesi.
Kurulum ya da sunucu gerektirmez; her tarayıcıda (Chrome, Safari, Firefox, Edge) çalışır ve telefona uygulama gibi eklenebilir (PWA).

## Özellikler

- **Bölüm seçimi:** ilk açılışta fakültelere göre gruplanmış, sembollü ve pastel renkli bölüm kartları → sınıf (1–4, MYO'da 1–2) → Güz / Bahar. Seçilen yarıyılın zorunlu dersleri KTÜN öğretim planından kodu, kredisi, AKTS'si ve hocasıyla gelir; seçmeliler tek dokunuşla eklenir (`data/ktun-dersler.json`, 43 program, 2.922 ders)
- **Notlarım:** her ders için Vize 1, Vize 2, Final (ve Büt) girişi. Vize girildiği anda "geçmek için finalden en az kaç" ve her harf notu için gereken final puanı görünür; harf aralıkları şeridi üstte
- **Derslerim:** ders kodu, adı, öğretim üyesi, e-posta, derslik, teorik + uygulama saati, kredi, AKTS, seçmeli/zorunlu, ders saatleri
- **Notlar:** yarıyıl içi, final ve bütünleme girişi; başarı puanı, harf notu, geçti/şartlı/kaldı durumu; YANO ve GANO (AKTS ağırlıklı, tekrar edilen dersin son notu sayılır)
- **Devamsızlık:** ders başına kalan hak, sınır çizgili animasyonlu çubuk, 14 haftalık animasyonlu çizelge, tarihli kayıtlar
- **Ders programı:** ayrı bölmede animasyonlu haftalık program; boş saate dokunarak ders saati ekleme, bugünün sütunu ve anlık saat çizgisi, haftalık saat özeti
- **KTÜN akademik takvimi (2026-2027):** ders dönemleri, ara sınav, final, bütünleme, kayıt ve not ilanı tarihleri, resmî tatiller; takvimde işaretli ve geri sayımlı (`js/academic.js`, kaynak: ktun.edu.tr Akademik Takvim)
- **Takvim:** vize, final, bütünleme, ödev ve proje tarihleri; aylık takvim ve "kaç gün kaldı" geri sayımı
- **Transkript:** tüm dönemler, katsayı ve ağırlıklı puanlarla; yazdırılabilir / PDF
- **Ana sayfa:** GANO, dönem ortalaması, ders ve devamsızlık özet kartları; bu dönemin dersleri (vize ortalaması, not ya da gereken final, devamsızlık çubuğu); bugünkü dersler; yaklaşan sınav/ödevler, YANO-GANO gidişat grafiği, harf notu dağılımı
- **Hesapla:** "finalden kaç almalıyım?" hesaplayıcısı ve harf notu tablosu
- **Ayarlar:** profil ve danışman bilgileri (hepsi zorunlu değil), harf notu tablosu seçimi, ağırlıklar, sınırlar, dönem yönetimi, JSON yedek alma/yükleme
- Çevrimdışı çalışır, karanlık modu destekler, "hareketi azalt" tercihinde animasyonları kapatır

Veriler yalnızca kullanıcının kendi tarayıcısında (localStorage) saklanır; hiçbir sunucuya gönderilmez.

## Uygulanan kurallar

Kaynak: KTÜN Önlisans ve Lisans Eğitim-Öğretim ve Sınav Yönetmeliği (RG 21.04.2019/30752) ve değişikliği (RG 10.07.2026/33306, 15. madde 2026-2027 başında yürürlükte).

| Puan (2026-2027+) | Harf | Katsayı |
|---|---|---|
| 90–100 | AA | 4,00 |
| 82–89 | BA | 3,50 |
| 75–81 | BB | 3,00 |
| 67–74 | CB | 2,50 |
| 60–66 | CC | 2,00 |
| 50–59 | DC | 1,50 |
| 45–49 | DD | 1,00 |
| 0–44 | FF | 0,00 |

- DC ve DD şartlı geçer: YANO 2,50 ve üzeriyse başarılı sayılır.
- Eski (2019) tablo da Ayarlar'dan seçilebilir: AA 82, BA 74, BB 65, CB 58, CC 50, DC 40, DD 35, FD 25 alt sınırlarıyla.
- Başarı notu: yarıyıl içi %40 + final/bütünleme %60. Final/bütünlemeden 35 altı FF.
- Devamsızlık sınırı: teorik %30, uygulamalı %20 (14 hafta).
- Ondalıklı başarı puanı en yakın tam sayıya yuvarlanarak harfe çevrilir (varsayım; Ayarlar'dan değiştirilemez, gerekirse `js/rules.js` içindeki `letterFor`).

## Yerelde çalıştırma

```bash
npx http-server -p 8080 .
# http://localhost:8080
node --test tests/   # kural testleri
```

## Yayınlama (ücretsiz)

Derleme adımı yoktur; depo kökü olduğu gibi yayınlanır.

- **Netlify / Vercel / Cloudflare Pages:** depoyu bağla, build komutu boş, yayın klasörü `/`.
- **GitHub Pages:** Settings → Pages → "Deploy from a branch" → `main` / `(root)`. Özel (private) depolarda GitHub Pages ücretli plan ister; depoyu herkese açık yap ya da Netlify/Vercel kullan.

## Telefona ekleme

- **Android (Chrome):** menü → "Ana ekrana ekle" / "Uygulamayı yükle"
- **iPhone (Safari):** Paylaş → "Ana Ekrana Ekle"

## KTÜN ders kataloğu

`data/ktun-dersler.json` (45 program, 3.079 ders), KTÜN bölüm sayfalarındaki "Eğitim Öğretim Planı" PDF/XLSX dosyalarından okundu (2026-12-16). Ham veriden üretmek için: `python3 tools/build_catalog.py ham.json data/ktun-dersler.json`, ardından düzeltmeler için `python3 tools/fix_catalog.py data/ktun-dersler.json`.

- `tools/fix_catalog.py`, planlar yeniden okunarak bulunan kayma hatalarını (`tools/raw/fix.txt`) düzeltir. Ayrıca Mimarlık'ın 2026-2027 öğretim planını (MIM kodlu, `tools/raw/mim-plan.txt`) ve Çevre Mühendisliği'nin 2026-2027 Güz planlarını (`tools/raw/cev-guz.txt`) işler, Makine ve İnşaat İkinci Öğretim planlarını ekler.
- Çevre'nin Bahar dersleri ve İç Mimarlık "Bölüm Dersleri" listesinden gelir; bu listede kredi ve haftalık saat yoktur.
- Endüstri Ürünleri Tasarımı'nın sitede ders listesi yoktur.
- Öğrenci her dersin adını, hocasını, kredisini, AKTS'sini ve devam türünü kendi kaydında düzeltebilir.

## Sınıf ortalaması

`js/share.js`, claude.ai bağlantısında Artifact `db` yeteneğiyle çalışır. Her kişi isterse, ders ders, puanlarını `sinif/<anonim kimlik>` belgesine yazar; isim, numara ya da bölüm gönderilmez. Bir dersin ortalaması en az 3 kişi girince gösterilir. Başka bir sunucuda bu bölüm yalnızca kişinin kendi notlarını gösterir.
