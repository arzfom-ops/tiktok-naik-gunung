# Dokumentasi Teknis — Naik Gunung: Bantu vs Sabotase

Dokumen ini menjelaskan arsitektur, event Socket.IO, konfigurasi, deployment, dan troubleshooting.
Untuk spesifikasi perilaku lihat [`docs/PRD.md`](./PRD.md); untuk aturan kontribusi lihat
[`AGENTS.md`](../AGENTS.md).

---

## 1. Arsitektur Sistem

Server adalah **otoritas tunggal** untuk ketinggian, skor, zona, dan ronde. Browser hanya
menampilkan state dan memainkan animasi; browser tidak boleh mengubah ketinggian sendiri.

```
┌──────────────┐   event live    ┌──────────────────────┐   action    ┌──────────────────┐
│  TikTok Live │ ──────────────▶ │  tiktok-live-connector│ ──────────▶ │  LiveSession     │
│ chat/like/   │                 │  (WebSocket + sign)   │             │  (retry/status)  │
│ follow/gift  │                 └──────────────────────┘             └────────┬─────────┘
└──────────────┘                                                               │
                                                                               ▼
┌──────────────────────┐     game:state 5 Hz      ┌──────────────────────────────────────┐
│ Browser HP           │ ◀─────────────────────── │ Express 5 + Socket.IO                │
│ Canvas 2D + Vanilla  │     game:event           │ GameEngine (altitude, skor, ronde)   │
│ 9:16, audio id-ID    │ ───────────────────────▶ │ sim:event, session:start, game:next  │
└─────────┬────────────┘                          └──────────────────────────────────────┘
          │ screen cast
          ▼
      TikTok Live
```

### Alur satu event

1. Penonton mengirim like/komentar/follow/gift di TikTok.
2. `tiktok-live-connector` memancarkan event mentah (`chat`, `like`, `follow`, `gift`).
3. `LiveSession` menormalkan event menjadi `action` internal (`{ type, user, ... }`).
   Like digabung per 400 ms di `server.js` agar tidak membanjiri layar.
4. `GameEngine.applyAction()` menghitung delta ketinggian, skor penonton, perubahan zona,
   dan kondisi menang.
5. Server mengirim `game:event` (untuk animasi) dan `game:state` (snapshot 5×/detik).
6. Browser memperhalus ketinggian (`displayAlt`) lalu menggambar canvas dan memutar suara.

Jika target tercapai, `phase` menjadi `finish` selama 6 detik. `GameEngine.tick()` otomatis
memulai ronde baru pada gunung berikutnya.

---

## 2. Struktur Folder

```
.
├── server.js                  # Bootstrap HTTP + Socket.IO + loop broadcast
├── config/
│   └── gameConfig.js          # Sumber tunggal semua angka permainan
├── src/
│   ├── gameEngine.js          # Mesin otoritatif + helper murni
│   ├── giftResolver.js        # giftId/nama → efek + aturan combo
│   ├── liveSession.js         # Koneksi TikTok, retry, terjemahan error
│   ├── simulation.js          # Event palsu (user demo) untuk panel uji
│   └── httpApp.js             # Express app: /health, /api/config, statis
├── public/
│   ├── index.html             # Struktur UI 9:16
│   ├── styles.css             # Layout + zona aman 25% bawah
│   └── js/
│       ├── app.js             # Orkestrasi socket ↔ scene ↔ audio ↔ UI
│       ├── net.js             # Socket.IO client + ack timeout
│       ├── scene.js           # Renderer canvas (langit, gunung, pendaki)
│       ├── effects.js         # Partikel, shake, batu, badai, kembang api, bubble
│       ├── audio.js           # Antrean speechSynthesis + SFX WebAudio
│       ├── ui.js              # HUD, feed, setup, panel simulasi, MVP
│       └── format.js          # Helper murni (angka, warna, zona)
├── scripts/
│   └── check.js               # `node --check` untuk semua file JS
├── test/
│   ├── engine.test.js
│   ├── giftResolver.test.js
│   ├── liveSession.test.js
│   └── server.test.js
├── docs/
│   ├── PRD.md
│   └── DOCUMENTATION.md
├── render.yaml                # Blueprint opsional Render
├── AGENTS.md
└── README.md
```

---

## 3. API Socket.IO

Semua payload adalah objek JSON. Callback (ack) memakai argumen terakhir.

### 3.1 Client → Server

| Event | Payload | Ack | Keterangan |
| --- | --- | --- | --- |
| `session:start` | `{ username?: string, target?: number }` | `{ ok, mode, target, state, live }` atau `{ ok:false, error }` | Reset permainan. `username` kosong → mode simulasi. |
| `session:stop` | `{}` | `{ ok:true }` | Putuskan TikTok dan hentikan fase permainan. |
| `sim:event` | `{ action: 'like'\|'comment'\|'follow'\|'jetpack'\|'rock'\|'blizzard', userName?: string, text?: string, count?: number }` | `{ ok, action, altitude?, round? }` | Maksimum 20 aksi/detik per socket. |
| `game:next` | `{}` | `{ ok, round, mountain }` | Pindah ke gunung berikutnya secara manual. |
| `game:state:request` | _(tanpa payload)_ | snapshot state | Berguna untuk sinkronisasi ulang. |

### 3.2 Server → Client

| Event | Payload | Kapan |
| --- | --- | --- |
| `game:config` | konfigurasi publik (poin, zona, gunung, gift, audio) | Saat socket terhubung |
| `game:state` | snapshot state (lihat 3.3) | 5×/detik + setiap perubahan penting |
| `game:event` | `{ kind, seq?, ... }` | Setiap aksi yang diterima |
| `live:status` | `{ status, message, username, at, attempt?, retryInMs?, viewers }` | Setiap perubahan koneksi TikTok |
| `game:session` | `{ mode:'live'\|'simulation', username, target, startedAt }` | Setelah `session:start` berhasil |
| `game:viewers` | `{ viewers }` | Saat jumlah penonton aktif bertambah |

### 3.3 Bentuk `game:event`

| `kind` | Field tambahan | Contoh |
| --- | --- | --- |
| `like` | `user {id,name,avatar?}`, `count`, `points`, `altitude` | `{ kind:'like', count:12, points:24 }` |
| `comment` | `user`, `text`, `keyword`, `points`, `altitude` | `{ kind:'comment', keyword:'semangat', points:8 }` |
| `follow` | `user`, `points`, `altitude` | `{ kind:'follow', points:20 }` |
| `gift` | `user`, `effect`, `gift {id,name,label,icon}`, `combo`, `points`, `altitude` | `{ effect:'rock', points:-80 }` |
| `zone` | `zone {id,name,min,max}` | `{ zone:{id:'salju'} }` |
| `win` | `round`, `mountain`, `target`, `altitude`, `finishMs`, `winners {hero, saboteur}` | Fase `finish` dimulai |
| `round:start` | `round`, `mountain`, `target` | Ronde baru otomatis/manual |

`effect` gift: `jetpack` | `rock` | `blizzard` | `small`.

### 3.4 Snapshot `game:state`

```jsonc
{
  "phase": "playing",              // idle | playing | finish
  "round": 2,
  "mountain": { "id": "rinjani", "name": "Rinjani", "tagline": "Danau Segara Anak",
                "index": 1, "number": 2, "total": 4 },
  "nextMountain": { "id": "cartenz", "name": "Cartenz", "tagline": "Puncak Jaya Wijaya" },
  "altitude": 1240.5,
  "target": 3000,
  "percent": 41.4,
  "peakAltitude": 1240.5,
  "zone": { "id": "hutan", "name": "Hutan", "min": 500, "max": 1500 },
  "gravity": { "active": false, "idleMs": 1200, "speed": 0 },
  "players": {
    "helpers": [{ "id": "budi", "name": "Budi", "score": 120 }],
    "saboteurs": [{ "id": "joko", "name": "Joko", "score": 80 }]
  },
  "totals": { "help": 900, "sabotage": -280, "likes": 210, "comments": 12,
              "follows": 2, "gifts": 6 },
  "winners": null,                 // diisi saat phase = finish
  "finishMs": 6000,
  "finishAt": 0,
  "viewers": 8,
  "live": "live",                  // status koneksi TikTok
  "serverTime": 1766660000000
}
```

---

## 4. Cara Mengubah Permainan

Semua perubahan dilakukan di [`config/gameConfig.js`](../config/gameConfig.js).

### 4.1 Mengubah bobot poin

```js
export const POINTS = {
  like: 2,                 // meter per like
  comment: 5,              // meter per komentar
  commentKeywordBonus: 3,  // tambahan bila komentar memuat kata kunci
  follow: 20,
  giftFallback: 10,
  maxLikesPerEvent: 200,   // batas like per pesan (anti lonjakan)
};
```

### 4.2 Menambah / mengubah gift

```js
export const GIFT_RULES = [
  {
    id: 'jetpack',            // id aturan internal
    effect: 'jetpack',        // efek visual: jetpack | rock | blizzard | small
    label: 'Jetpack',
    icon: '🚀',
    points: 50,               // negatif = sabotase
    maxCombo: 20,             // batas repeatCount agar tidak melompat ekstrem
    giftIds: ['5655'],        // cocok berdasarkan giftId (prioritas pertama)
    keywords: ['rose', 'mawar', 'bunga', 'love', 'hati'],
  },
  // ...
];
```

Urutan aturan menentukan prioritas. Pencocokan:

1. `giftId` persis (string, tanpa `#`).
2. Nama gift dinormalisasi (huruf kecil, tanpa spasi/tanda baca) lalu `includes` kata kunci.
3. Jika tidak cocok → `GIFT_FALLBACK` (+10 m).

Untuk menemukan `giftId` dan nama gift yang benar di live Anda, jalankan server dengan
`LOG_GIFTS=1`, lalu kirim gift dari akun uji:

```bash
LOG_GIFTS=1 npm start
# [gift] Budi id=5655 name=Rose combo=1
```

### 4.3 Mengubah nama gunung / urutan

```js
export const MOUNTAINS = [
  { id: 'semeru', name: 'Semeru', tagline: 'Jalur Mahameru' },
  { id: 'rinjani', name: 'Rinjani', tagline: 'Danau Segara Anak' },
  { id: 'cartenz', name: 'Cartenz', tagline: 'Puncak Jaya Wijaya' },
  { id: 'everest', name: 'Everest', tagline: 'Atap Dunia' },
];
```

Urutan array adalah urutan ronde; setelah elemen terakhir kembali ke elemen pertama.
Target ketinggian tetap mengikuti input host, bukan tinggi gunung asli.

### 4.4 Mengubah zona ketinggian

```js
export const ZONES = [
  { id: 'basecamp', name: 'Basecamp', min: 0, max: 500, palette: { ... } },
  // ...
];
```

`min` zona harus naik berurutan. `palette` berisi `skyTop`, `skyBottom`, `far`, `mid`,
`near`, `accent` (semua string CSS color). Warna diinterpolasi di 140 m sebelum batas zona.

### 4.5 Mengubah kata kunci komentar

```js
export const COMMENT_KEYWORDS = ['semangat', 'gas', 'naik', 'ayo', 'maju', 'bantu', 'puncak'];
```

### 4.6 Mengubah gravitasi dan durasi kemenangan

```js
export const GRAVITY = { graceMs: 3000, startSpeed: 6, maxSpeed: 12, rampMs: 3000 };
export const ROUND = { finishMs: 6000 };
```

### 4.7 Mengubah antrean suara

```js
export const AUDIO = {
  lang: 'id-ID',
  rate: 1.05,
  pitch: 1,
  volume: 1,
  minGapMs: 1200,   // jarak minimum antar ucapan
  maxQueue: 4,      // maksimum ucapan menunggu
  dedupeMs: 2500,   // teks sama dalam jendela ini diabaikan
};
```

Konfigurasi ini dikirim ke browser lewat `game:config`; setelah server di-restart, klien akan
memakai nilai baru.

---

## 5. Detail Frontend

### 5.1 Layout 9:16 dan zona aman

`public/styles.css`:

```css
.stage {
  width: min(100vw, calc(100dvh * 9 / 16));
  height: min(100dvh, calc(100vw * 16 / 9));
}
:root { --safe-bottom: 25%; }
```

- Semua HUD, bar ketinggian, feed, panel, dan overlay MVP berada **di atas** garis 75%.
- `quick-help` tepat di atas batas aman; 25% bawah hanya berisi canvas (pemandangan).
- Tombol **"Zona aman"** di panel simulasi menampilkan garis putus-putus untuk verifikasi.
- Saat halaman setup terbuka, `.stage.is-setup` menyembunyikan HUD/panel agar layar bersih.

### 5.2 Renderer canvas

`public/js/scene.js` menggambar:

- gradien langit + bintang + matahari/bulan sesuai ketinggian;
- dua lapis pegunungan (parallax) dan tebing kiri/kanan bertekstur;
- properti dunia (tenda, pinus, batu, salju) yang berulang berdasarkan ketinggian;
- penanda tiap 500 m, bendera puncak di target;
- pendaki 2D (animasi kaki/tangan, jetpack, terpental, tali);
- memanggil `effects.drawBack()` dan `effects.drawFront()`.

Kamera mengikuti `displayAlt` yang dihaluskan (`lerp`) dari `game:state`. Skala: 250 m per tinggi
layar (`ppm = height / 250`), pendaki berada di 60% tinggi layar.

### 5.3 Efek

`public/js/effects.js` memakai partikel maksimum **180** (90 saat mode hemat), dengan tipe
`heart`, `spark`, `snow`, `flame`, `smoke`, `debris`, `fw`. `devicePixelRatio` dibatasi 2.
Jika FPS < 45 selama 1,2 detik, mode hemat aktif dan badge kecil muncul di atas zona aman.
Render berhenti saat `document.hidden`.

### 5.4 Audio

`public/js/audio.js`:

- `unlock()` **harus** dipanggil di handler klik "Mulai & Aktifkan Suara".
- Memutar utterance kosong + `AudioContext.resume()` untuk membuka izin.
- Antrean ucapan dengan prioritas: `3` kemenangan (memotong antrean), `2` sabotase/ronde,
  `1` follow/kata kunci, `0` like.
- SFX memakai oscillator WebAudio (tanpa aset): jetpack, batu, badai, follow, kemenangan.
- Bila `speechSynthesis` tidak tersedia, game tetap berjalan tanpa suara.

---

## 6. Menjalankan di Lokal

```bash
npm install
npm start            # http://localhost:3000
npm run dev          # restart otomatis
npm run check        # syntax check
npm test             # 23 test
```

Untuk menguji di HP dalam satu jaringan:

```bash
PORT=3000 npm start
# buka http://<IP-LAN-komputer>:3000 dari HP
```

Catatan: `tiktok-live-connector` membutuhkan akses internet ke endpoint TikTok/signature.
Tanpa internet, gunakan mode simulasi (username dikosongkan).

---

## 7. Deployment Render.com (Free Tier)

### 7.1 Persiapan

1. Repo sudah di GitHub (default branch `main`).
2. Pastikan `package.json` memiliki `"start": "node server.js"` dan `process.env.PORT`
   dipakai di `server.js` (sudah).
3. Tidak perlu database atau variabel rahasia.

### 7.2 Langkah deploy

1. Buka [render.com](https://render.com) → **New +** → **Web Service**.
2. Hubungkan akun GitHub dan pilih repo ini.
3. Isi:
   - **Name:** `tiktok-naik-gunung`
   - **Region:** Singapore (terdekat dengan Indonesia)
   - **Branch:** `main`
   - **Runtime:** Node
   - **Build Command:** `npm install`
   - **Start Command:** `npm start`
   - **Instance Type:** Free
4. **Environment Variables** (opsional):
   - `NODE_ENV=production`
   - `LOG_GIFTS=1` (hanya saat memetakan gift baru; matikan lagi agar log bersih)
5. Klik **Create Web Service**, tunggu build selesai (2–4 menit).
6. Buka `https://<nama>.onrender.com`, cek `https://<nama>.onrender.com/health`.
7. Di HP, buka URL tersebut → isi username → tekan **Mulai & Aktifkan Suara**.

Repo juga menyertakan `render.yaml`; bila memakai **Blueprint**, Render akan membuat service
dengan konfigurasi yang sama secara otomatis.

### 7.3 Catatan Free Tier

- Service tidur setelah ±15 menit tanpa trafik. Permintaan pertama bisa lambat 30–60 detik.
- Buka halaman game 2–3 menit sebelum **Go Live** agar server “bangun”.
- Free tier berbagi CPU; jika FPS turun, tutup panel simulasi dan tab lain.
- Deploy ulang otomatis setiap push ke `main` (bila auto-deploy aktif).
- WebSocket didukung; tidak perlu konfigurasi tambahan.

---

## 8. Troubleshooting

### 8.1 Tidak ada suara di HP

**Gejala:** teks narator tidak terdengar, efek suara diam.

**Penyebab & solusi:**

1. Audio browser HP diblokir sampai ada gesture user. Pastikan host menekan
   **"Mulai & Aktifkan Suara"** setelah halaman dibuka (bukan hanya me-reload).
2. iPhone dengan tombol silent aktif → matikan silent / naikkan volume media.
3. Suara `id-ID` belum terpasang di Android → Settings → Bahasa & input → Text-to-speech →
   pasang bahasa Indonesia.
4. Tab sempat di-background → browser memanggil `speechSynthesis.cancel()`. Tekan tombol mulai
   lagi atau picu event baru.
5. Jika `speechSynthesis` tidak didukung, gunakan Chrome terbaru; game tetap berjalan tanpa suara.

### 8.2 Status “Host offline” / belum live

- Pastikan akun benar-benar sedang **Go Live** (bukan hanya membuka aplikasi).
- Periksa ejaan username (boleh `@nama` atau URL `tiktok.com/@nama/live`).
- Setelah host mulai live, tekan **Coba lagi** di chip status.
- Server otomatis mencoba ulang 5× dengan jeda bertambah.

### 8.3 Rate limit TikTok / `SignatureRateLimitError`

- Tunggu ±60 detik sebelum menghubungkan ulang.
- Jangan menjalankan dua instance server dengan username yang sama.
- Jangan menekan **Coba lagi** berulang-ulang; server sudah punya cooldown.
- Bila sering terjadi, gunakan server dengan IP stabil dan kurangi siklus restart.
- `tiktok-live-connector` versi 2 memakai layanan signature; batas kuota dapat berubah.
  Periksa log server untuk pesan spesifik dan perbarui dependensi bila perlu.

### 8.4 Server “bangun lambat” di Render

Free tier tidur saat idle. Buka URL game lebih awal, atau gunakan uptime monitor ringan.
Jangan melakukan ping terlalu agresif (melanggar kuota bulanan).

### 8.5 Layar terlihat kosong / hitam

- Buka `/health`; bila `ok:true`, server hidup.
- Pastikan JavaScript tidak diblokir (mode hemat data / ekstensi).
- Cek Console browser; error render akan tampil sebagai toast “Render error”.
- Lakukan hard refresh (cache `styles.css`/`js`).

### 8.6 FPS turun di HP

- Tutup panel simulasi (🧪) saat live.
- Tutup tab/aplikasi lain, matikan mode hemat baterai.
- Mode hemat otomatis aktif saat FPS < 45; badge “mode hemat” muncul.
- Turunkan jumlah partikel di `effects.js` (`cap`) bila perlu.

### 8.7 Gift tidak bereaksi

- Gift dengan `repeatEnd=0` (combo berjalan) sengaja diabaikan; hanya pesan terakhir diproses.
- Gift mungkin punya `giftId`/nama berbeda di region Anda. Jalankan `LOG_GIFTS=1` lalu kirim gift
  untuk melihat nilai sebenarnya, kemudian sesuaikan `GIFT_RULES`.
- Gift tak dikenal tetap memberi +10 m (fallback).

### 8.8 Server crash / restart

- Semua error TikTok ditangkap; bila server tetap restart, periksa log Render.
- `uncaughtException` dicatat; proses dapat dihentikan oleh platform dan akan hidup lagi.
- State permainan hilang setelah restart (tanpa database) — mulai sesi baru.

---

## 9. Keamanan & Batasan

- Tidak ada kredensial TikTok, cookie, atau API key yang dikirim ke browser.
- Semua input socket divalidasi: username (2–24 karakter `[A-Za-z0-9._]`), target (500–9999),
  panjang komentar 90 karakter, teks disanitasi dari karakter kontrol.
- Nama penonton di-escape oleh DOM (`textContent`) sehingga tidak bisa menyuntik HTML.
- `sim:event` dibatasi 20 aksi/detik per socket.
- Satu proses = satu sesi live. Untuk multi-host, jalankan instance terpisah.
- Tidak ada penyimpanan data penonton; state hanya di memori.

---

## 10. Testing

```bash
npm test
```

Cakupan:

| File | Isi |
| --- | --- |
| `test/engine.test.js` | Like/komentar/follow/gift, bonus kata kunci, combo, clamp, gravitasi, zona, menang, MVP, siklus gunung, reset skor ronde |
| `test/giftResolver.test.js` | Prioritas giftId, pencocokan nama, fallback, batas combo, `repeatEnd` |
| `test/liveSession.test.js` | Normalisasi username, terjemahan error, event chat/like/follow/gift, status offline, stop |
| `test/server.test.js` | `/health`, `/api/config`, 404, halaman utama, `session:start`, seluruh aksi simulasi, `game:next`, snapshot |

Test server menyalakan proses `node server.js` pada port acak sehingga menguji jalur HTTP dan
Socket.IO yang sebenarnya.

---

## 11. Checklist Perawatan

- [ ] `npm run check` dan `npm test` lulus.
- [ ] Uji mode simulasi di HP (like, jetpack, batu, badai, menang, ronde berikutnya).
- [ ] Pastikan zona aman 25% tetap kosong setelah perubahan UI.
- [ ] Perbarui tabel event di dokumen ini bila menambah event Socket.IO.
- [ ] Perbarui `docs/PRD.md` bila mengubah mekanik atau angka permainan.
- [ ] Jalankan `LOG_GIFTS=1` sesekali untuk memastikan pemetaan gift masih tepat.
