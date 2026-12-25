# Naik Gunung: Bantu vs Sabotase

Game interaktif untuk **TikTok Live**. Penonton mengirim like, komentar, follow, dan gift;
seorang pendaki 2D di layar host langsung naik menuju puncak atau terpental karena batu dan
badai salju. Ringan di HP: **Node.js + Express + Socket.IO** di belakang, **HTML5 Canvas 2D +
Vanilla JS** di depan, tanpa framework dan tanpa aset gambar.

```
TikTok Live ─▶ tiktok-live-connector ─▶ Express + Socket.IO ─▶ Browser HP (Canvas 2D)
                                                                      │
                                                                      ▼
                                                               Screen Cast TikTok
```

## Fitur

- **Dua kubu:** like/komentar/follow/gift bantu menaikkan pendaki; gift sabotase menjatuhkannya.
- **Layar 9:16 terkunci** dengan **zona aman 25% bawah** agar kolom komentar TikTok tidak tertutup.
- **Lima zona ketinggian:** Basecamp, Hutan, Tebing Batu, Zona Salju, Puncak, dengan latar yang
  berubah bertahap dan kamera scrolling vertikal.
- **Animasi pendaki:** memanjat, jetpack, terpental, aura follow, gelembung komentar.
- **Gravitasi:** diam 3 detik → pendaki melorot sampai 12 m/s.
- **Ronde & MVP:** target tercapai → kembang api 6 detik → **Pahlawan Puncak** &
  **Tukang Sabotase** → gunung berikutnya otomatis (Semeru → Rinjani → Cartenz → Everest).
- **Narator Bahasa Indonesia** memakai Web Speech API (`id-ID`) dengan antrean agar suara tidak
  bertabrakan, plus efek suara WebAudio tanpa file aset.
- **Mode simulasi** dengan panel melayang untuk menguji Like, Komen, Follow, Jetpack, Batu, dan
  Badai tanpa harus live.

## Mulai Cepat

```bash
npm install
npm start
```

Buka `http://localhost:3000` di browser HP (atau desktop untuk uji coba), lalu:

1. Isi **Username TikTok** (opsional — kosongkan untuk mode simulasi).
2. Atur **Target Ketinggian** (default 3000 m).
3. Tekan **"Mulai & Aktifkan Suara"** (wajib, agar browser HP mengizinkan audio).
4. Buka TikTok di HP → **Go Live** → **Screen Cast** halaman game.
5. Uji efek lewat panel 🧪, lalu sembunyikan panel sebelum siaran.

> Server memakai `process.env.PORT || 3000`, jadi siap dipasang di Render.com tanpa ubahan.

## Aturan Permainan (default)

| Aksi penonton | Efek | Visual |
| --- | --- | --- |
| Like | **+2 m** per like | Hati beterbangan |
| Komentar | **+5 m** | Gelembung nama + komentar |
| Komentar kata kunci (`semangat`, `gas`, `naik`, `ayo`, `maju`, `bantu`, `puncak`) | **+8 m** | Gelembung emas |
| Follow | **+20 m** | Aura emas |
| Gift Rose / Mawar | **+50 m** | Jetpack menyala |
| Gift TikTok / Kopi | **−80 m** | Batu jatuh + layar bergetar |
| Gift Doughnut / Topi | **−200 m** | Badai salju + layar bergetar |
| Gift lain | **+10 m** | Percikan kecil |

Semua angka, zona, nama gunung, dan pemetaan gift dapat diubah di
[`config/gameConfig.js`](config/gameConfig.js) — tidak perlu menyentuh mesin permainan.

## Struktur Singkat

```
server.js                 Express + Socket.IO, broadcast state 5 Hz
config/gameConfig.js      Poin, zona, gunung, aturan gift, audio
src/gameEngine.js         Mesin otoritatif (altitude, skor, ronde, MVP)
src/giftResolver.js       Pemetaan gift → efek
src/liveSession.js        Koneksi TikTok + retry + status ramah
src/httpApp.js            Route /health, /api/config, file statis
src/simulation.js         Event palsu untuk panel simulasi
public/index.html         Layout 9:16, HUD, setup, panel simulasi, MVP
public/styles.css         Zona aman 25% bawah, gaya HUD
public/js/                App, scene canvas, effects, audio, UI, net, format
test/                     Test mesin, gift, LiveSession, HTTP/Socket.IO
docs/PRD.md               Spesifikasi produk
docs/DOCUMENTATION.md     Dokumentasi teknis + deployment + troubleshooting
AGENTS.md                 Panduan untuk AI agent / kontributor
```

## Perintah

| Perintah | Fungsi |
| --- | --- |
| `npm start` | Jalankan server produksi |
| `npm run dev` | Jalankan server dengan restart otomatis |
| `npm run check` | Periksa sintaks semua file JS |
| `npm test` | Test mesin, pemetaan gift, LiveSession, dan alur Socket.IO |

## Deployment ke Render.com

Panduan langkah demi langkah (termasuk Free Tier dan troubleshooting) ada di
[`docs/DOCUMENTATION.md`](docs/DOCUMENTATION.md#deployment-rendercom-free-tier).
Ringkasnya:

1. Push repo ke GitHub.
2. Render → **New +** → **Web Service** → pilih repo.
3. Build Command: `npm install` · Start Command: `npm start` · Plan: **Free**.
4. Set `NODE_ENV=production` (opsional: `LOG_GIFTS=1` untuk memetakan gift baru).
5. Deploy, tunggu build, buka URL `https://<nama>.onrender.com`.

## Dokumentasi

- [Product Requirements Document](docs/PRD.md)
- [Dokumentasi teknis](docs/DOCUMENTATION.md)
- [Panduan AI agent](AGENTS.md)

## Catatan Penting

- Aplikasi ini membaca event live publik lewat `tiktok-live-connector`; tidak menyimpan kredensial
  TikTok dan tidak mengirim chat.
- Satu instance server melayani **satu sesi live** (state global di memori).
- TikTok dapat membatasi koneksi (rate limit). Server tidak akan crash; status dan tombol
  **Coba lagi** muncul di layar host.
- Tidak ada database: skor hilang saat server restart.
