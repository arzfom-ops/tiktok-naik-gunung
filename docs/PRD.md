# PRD — Naik Gunung: Bantu vs Sabotase

**Versi:** 1.0.0
**Status:** Final (MVP siap live)
**Tanggal:** 25 Desember 2026
**Pemilik produk:** Tim TikTok Live "Naik Gunung"

---

## 1. Ringkasan Produk

**Naik Gunung: Bantu vs Sabotase** adalah game interaktif untuk siaran langsung TikTok.
Penonton tidak hanya menonton: setiap *like*, komentar, follow, dan gift mereka langsung
menggerakkan seorang pendaki 2D di layar host.

Dua kubu berebut hasil akhir:

- **Kubu Bantu** menaikkan pendaki menuju puncak gunung.
- **Kubu Sabotase** menjatuhkan batu, meniupkan badai salju, dan menurunkan pendaki.

Satu ronde berakhir ketika pendaki menyentuh target ketinggian. Layar menampilkan kembang api,
dua gelar MVP, lalu gunung berikutnya dimulai otomatis.

### 1.1 Visi

Menjadi format live game paling ringan dan paling mudah dijalankan di TikTok Live Indonesia:
host hanya perlu satu browser HP, satu akun TikTok yang sedang live, dan penonton yang ingin
"ikut mendaki" tanpa memasang aplikasi apa pun.

### 1.2 Nilai unik

1. **Interaksi terasa instan.** Event TikTok diproses di server lalu dikirim ke layar host lewat
   WebSocket, sehingga aksi penonton terlihat kurang dari 1 detik kemudian.
2. **Ringan di HP.** Frontend hanya HTML5 Canvas 2D + Vanilla JS tanpa framework dan tanpa aset
   gambar berat. Target 60fps pada HP kelas menengah.
3. **Aman untuk layar live.** Semua UI penting berada di 75% area atas, sehingga komentar,
   gift, dan tombol TikTok di 25% bawah tidak tertutup.
4. **Bisa diuji tanpa live.** Panel simulasi memberi tombol Test Like/Komen/Jetpack/Batu/Badai.

---

## 2. Target Audiens & Persona

| Persona | Deskripsi | Kebutuhan utama |
| --- | --- | --- |
| **Host Live (utama)** | Kreator TikTok yang live 1–4 jam, memakai 1 HP untuk siaran layar | Setup kurang dari 1 menit, UI tidak menutupi komentar, hemat baterai, tidak crash saat TikTok error |
| **Penonton aktif** | Penonton yang suka ikut mengatur jalannya live | Umpan balik langsung (naik/turun), nama muncul di layar, bisa jadi MVP |
| **Penonton pasif** | Masuk sebentar, hanya melihat | Visual gunung yang jelas, teks besar, mudah paham tanpa penjelasan |
| **Gifter** | Penonton yang mengirim gift | Gift kecil pun terasa berdampak; gift sabotase terasa dramatis |

### 2.1 Kanal & konteks pemakaian

- Perangkat host: browser Chrome/Safari di HP, mode portrait, live screen cast ke TikTok.
- Rasio siaran: **9:16 vertikal**.
- Audio: suara narator Bahasa Indonesia dari Web Speech API (`id-ID`).
- Jaringan: 4G/Wi-Fi rumah; server harus tahan terhadap putus-sambung koneksi TikTok.

---

## 3. Tujuan & Metrik Keberhasilan

| Tujuan | Metrik | Target MVP |
| --- | --- | --- |
| Interaksi terasa instan | Waktu event TikTok ke efek di layar | < 1000 ms (P95) |
| Performa | FPS rata-rata di HP kelas menengah | ≥ 55fps, tidak pernah < 30fps lebih dari 2 detik |
| Retensi penonton | Komentar + like per 10 menit | Naik ≥ 30% dibanding live tanpa game |
| Keandalan | Sesi live yang crash karena error TikTok | 0 |
| Kegunaan | Waktu host bisa mulai live | ≤ 3 langkah dari halaman dibuka |

---

## 4. Alur Pengguna (User Flow)

### 4.1 Host: dari buka halaman sampai Go Live

```
Buka URL Render  ──▶  Halaman Setup (9:16)
      │
      ├─ Isi "Username TikTok" (contoh: @namahost)
      ├─ Atur "Target Ketinggian" (default 3000 m, rentang 500–9999 m)
      └─ Tekan "Mulai & Aktifkan Suara"
                 │
                 ├─ Browser membuka izin audio + Web Speech (1 gesture user)
                 ├─ Client kirim `session:start` { username, target }
                 ├─ Server: buat GameEngine baru, hubungkan TikTok Live
                 └─ Server balas `live:status` + snapshot `game:state`
                             │
              ┌──────────────┴──────────────┐
       TikTok Live OK                 TikTok gagal
              │                             │
   Event chat/like/follow/gift      Status: offline / salah username /
   masuk → efek di layar            rate limit → pesan ramah + tombol coba lagi
              │                             │
              └──────────────┬──────────────┘
                             ▼
                 Host membuka TikTok → "Go Live" → Screen Cast
                 (game tetap berjalan; panel simulasi dapat disembunyikan)
```

### 4.2 Penonton: dari menonton sampai memengaruhi game

```
Lihat live ──▶ Paham aturan dari HUD ("Like +2m", "Rose = Jetpack")
     │
     ├─ Like          → +2 m per like, hati beterbangan
     ├─ Komentar      → +5 m, gelembung nama muncul di atas pendaki
     ├─ Follow        → +20 m, aura emas menyala
     ├─ Rose/Mawar    → Jetpack +50 m
     ├─ TikTok/Kopi   → Batu jatuh -80 m + layar bergetar
     └─ Doughnut/Topi → Badai salju -200 m + layar bergetar
                 │
                 ▼
        Target tercapai → kembang api 6 detik
        → MVP "Pahlawan Puncak" & "Tukang Sabotase"
        → Gunung berikutnya otomatis
```

### 4.3 Alur ronde

```
Ronde N: Semeru (target 3000 m)
   │  pendaki naik karena interaksi
   ▼
altitude ≥ target
   │
   ├─ phase = finish (6 detik kembang api + pengumuman MVP)
   ├─ hitung skor ronde: pahlawan = poin bantu tertinggi,
   │  sabotase = poin sabotase terbesar (nilai absolut)
   └─ phase = playing → Ronde N+1: Rinjani → Cartenz → Everest → Semeru (siklus)
```

---

## 5. Kebutuhan Fungsional

### 5.1 Halaman Setup

| Kebutuhan | Detail |
| --- | --- |
| Input username | Teks, boleh diawali `@`, boleh URL `tiktok.com/@user/live`; divalidasi dan dinormalisasi di server |
| Input target | Angka meter, default 3000, min 500, max 9999, langkah 100 |
| Tombol mulai | **"Mulai & Aktifkan Suara"** — satu-satunya pemicu audio (browser HP memblokir audio tanpa gesture) |
| Mode tanpa username | Form tetap bisa dikirim dengan username kosong → mode simulasi penuh |
| Status koneksi | Chip status: `Menghubungkan…`, `Live tersambung`, `Offline`, `Rate limit`, `Error` + tombol "Coba lagi" |

### 5.2 Layar Game (9:16)

| Kebutuhan | Detail |
| --- | --- |
| Rasio | Terkunci 9:16, `fullscreen`, letterbox hitam bila layar tidak 9:16 |
| Zona aman bawah | **25% area bawah** tidak boleh berisi UI penting (HUD, tombol, teks status) |
| Canvas | HTML5 Canvas 2D, `devicePixelRatio` dibatasi 2 |
| HUD atas | Nama gunung, ronde, target, jumlah penonton, status gravitasi |
| HUD kanan | Bar ketinggian + penanda zona (0, 500, 1500, 2200, 3000 m) |
| Umpan aktivitas | 3 entri terakhir (nama + aksi + poin), ditempatkan di area aman |
| Karakter | Pendaki 2D dengan animasi memanjat, melompat, jetpack, terpental |
| Panel simulasi | Tombol kecil di pojok atas untuk show/hide; isi 5 tombol test + reset |

### 5.3 Mekanik Inti

**Ketinggian** `altitude` disimpan server (otoritatif), satuan meter, rentang `0 … target`.

**Gravitasi** — jika tidak ada interaksi selama **3000 ms**, pendaki melorot:

| Waktu tanpa interaksi | Kecepatan turun |
| --- | --- |
| 0–3 s | 0 m/s (menempel) |
| 3–6 s | naik linear 6 → 12 m/s |
| > 6 s | 12 m/s (maksimum) |

Pendaki tidak dapat turun di bawah 0 m (basecamp). Interaksi apa pun me-reset timer.

**Sistem poin** (default, bisa diubah di `config/gameConfig.js`):

| Aksi | Efek ketinggian | Efek visual | Suara |
| --- | --- | --- | --- |
| Like | **+2 m** per like | Partikel hati, angka melayang | "Semangat, [nama]!" (sesekali) |
| Komentar (bebas) | **+5 m** | Gelembung nama + teks | Dibacakan bila mengandung kata kunci |
| Komentar (kata kunci) | **+8 m** (5 + bonus 3) | Gelembung emas | "Mantap, [nama]!" |
| Follow | **+20 m** | Aura emas berdenyut | "Terima kasih [nama] sudah follow!" |
| Gift bantu (Rose/Mawar) | **+50 m** per gift | Jetpack menyala, asap & percikan | "Wussh! Jetpack [nama]!" |
| Gift sabotase 1 (TikTok/Kopi) | **−80 m** | Batu besar jatuh, layar bergetar | "Waduh, [nama] lempar batu!" |
| Gift sabotase 2 (Doughnut/Topi) | **−200 m** | Badai salju, layar bergetar | "Badai salju! [nama] bikin panik!" |
| Gift tak dikenal | **+10 m** per gift | Sparkle kecil | "Terima kasih [nama]!" |

Kata kunci komentar default: `semangat`, `gas`, `naik`, `ayo`, `maju`, `bantu`, `puncak`.

**Pemetaan gift**

Gift dicocokkan dengan urutan berikut (pertama menang):

1. `giftId` eksplisit pada aturan.
2. Nama gift dinormalisasi (huruf kecil, tanpa spasi/tanda baca) lalu dicocokkan dengan kata kunci aturan.
3. Fallback: gift bantu kecil (+10 m).

| Aturan | giftId contoh | Kata kunci nama | Efek | Poin | Batas combo |
| --- | --- | --- | --- | --- | --- |
| Jetpack | `5655` (Rose) | `rose`, `mawar`, `bunga`, `love`, `hati` | `jetpack` | +50 | 20× |
| Batu | `6292` (TikTok), `13444` | `tiktok`, `kopi`, `coffee`, `batu`, `rock` | `rock` | −80 | 10× |
| Badai | `5601` (Doughnut), `13199` | `doughnut`, `donut`, `topi`, `hat`, `salju` | `blizzard` | −200 | 5× |

> Gift yang dikirim dengan combo (`repeatCount > 1`) hanya diproses sekali pada `repeatEnd`,
> lalu dikalikan dengan `repeatCount` (dibatasi nilai "Batas combo" agar ronde tidak melompat ekstrem).

### 5.4 Progres Zona Ketinggian

Latar belakang berubah bertahap dan diinterpolasi di antara zona:

| Zona | Ketinggian | Nuansa visual |
| --- | --- | --- |
| **Basecamp** | 0–499 m | Langit pagi biru-hijau, tenda, ilalang |
| **Hutan** | 500–1499 m | Hijau lebat, pohon pinus, kabut tipis |
| **Tebing Batu** | 1500–2199 m | Abu-abu batu, garis tebing tajam, awan rendah |
| **Zona Salju** | 2200–2999 m | Putih-biru, salju turun, angin |
| **Puncak** | ≥ 3000 m | Langit gelap berbintang, bendera puncak, cahaya keemasan |

### 5.5 Ronde, Kemenangan, dan MVP

- **Menang:** `altitude ≥ target`. Fase `finish` berlangsung **6000 ms**: kembang api, teks besar
  "PUNCAK TERCAPAI!", lalu panel MVP.
- **Pahlawan Puncak:** penonton dengan total poin bantu terbesar pada ronde itu.
- **Tukang Sabotase:** penonton dengan total poin sabotase terbesar (nilai absolut).
- **Reset otomatis** ke gunung berikutnya. Urutan gunung:
  `Semeru → Rinjani → Cartenz → Everest → (ulang dari Semeru)`.
- Skor ronde di-reset setiap gunung; total karier sesi tetap disimpan untuk ditampilkan di feed.

### 5.6 Audio (Web Speech API)

- `window.speechSynthesis`, bahasa `id-ID`, kecepatan ~1.05.
- **Antrean** agar suara tidak bertabrakan: maksimum 4 ucapan menunggu, jarak antar ucapan ≥ 1200 ms,
  prioritas tinggi (gift sabotase, kemenangan) boleh memotong antrean.
- Deduplikasi: teks sama dalam 2 detik diabaikan.
- Efek suara ringan (WebAudio oscillator) untuk jetpack, batu, badai, dan kemenangan — tanpa file aset.
- **Unlock**: hanya dari tombol "Mulai & Aktifkan Suara"; ada banner pengingat bila suara belum aktif.

### 5.7 Panel Simulasi

Tombol: **Test Like**, **Test Komen**, **Test Follow**, **Test Jetpack**, **Test Batu**, **Test Badai**,
**Gunung Berikutnya**. Panel dapat disembunyikan dengan satu tombol kecil (ikon 🧪) di pojok kanan atas.
Semua tombol memakai jalur event server yang sama dengan event TikTok (`sim:event`), sehingga
hasil uji identik dengan live.

### 5.8 Mode Tanpa Live

- Server tetap menerima `session:start` tanpa username dan mengirim `live:status = simulation`.
- Semua mekanik, audio, dan visual berjalan; hanya sumber event yang berbeda.

---

## 6. Kebutuhan Non-Fungsional

| Kategori | Kebutuhan |
| --- | --- |
| **Performa** | 60fps target, ≥ 30fps minimum di HP kelas menengah (4 core, 3 GB RAM). Waktu render per frame ≤ 12 ms. |
| **Rasio layar** | 9:16 terkunci; aman untuk layar 20:9, 19.5:9, dan tablet (letterbox). |
| **Zona aman** | 25% bawah bebas UI penting; minimum tinggi aman 25% dari tinggi stage. |
| **Baterai/CPU** | Tanpa library animasi berat; partikel dibatasi (maks. 180 aktif); render berhenti saat tab `hidden`; `devicePixelRatio` ≤ 2; efek berkurang otomatis saat FPS < 45. |
| **Jaringan** | Server mengirim snapshot state 5×/detik; payload < 2 KB; auto-reconnect Socket.IO. |
| **Ketahanan** | Error TikTok (offline, username salah, rate limit) tidak boleh mematikan server; status ditampilkan ke host. |
| **Keamanan** | Input username disanitasi; payload socket divalidasi; tidak ada kredensial TikTok di client. |
| **Aksesibilitas** | Teks HUD minimal 12 px (skala layar), kontras tinggi, tombol ≥ 44 px. |
| **Kompatibilitas** | Chrome Android 100+, Safari iOS 15+, Edge desktop (untuk uji). |

---

## 7. Batasan (Out of Scope MVP)

- Tidak menyimpan riwayat sesi ke database (state hanya di memori; hilang saat server restart).
- Tidak mengirim chat balasan otomatis ke TikTok.
- Tidak mendukung lebih dari satu host/live bersamaan pada satu instance (state global).
- Tidak ada login/otorisasi host; URL bersifat privat untuk host.
- Tidak ada aset gambar/audio eksternal; semua visual digambar di canvas.
- Tidak ada mode replay/streaming langsung ke RTMP.

---

## 8. Arsitektur Singkat

```
TikTok Live ─▶ tiktok-live-connector ─▶ Express + Socket.IO ─▶ Browser HP (Canvas 2D)
   (chat/like/follow/gift)                  (otoritatif)                │
                                                                         ▼
                                                              Screen Cast ke TikTok
```

Detail teknis ada di [`docs/DOCUMENTATION.md`](./DOCUMENTATION.md). Panduan agent ada di
[`AGENTS.md`](../AGENTS.md).

---

## 9. Kriteria Penerimaan (Definition of Done)

- [x] Halaman setup menerima username + target dan memulai sesi.
- [x] Layar terkunci 9:16 dan 25% area bawah bebas UI penting.
- [x] Lima zona ketinggian tampil dengan transisi warna.
- [x] Like +2 m, komentar +5 m (+3 bonus kata kunci), follow +20 m.
- [x] Rose → jetpack +50 m; TikTok/Kopi → batu −80 m; Doughnut/Topi → badai −200 m.
- [x] Gravitasi melorot setelah 3 detik tanpa interaksi.
- [x] Menang di target → kembang api 6 detik → 2 gelar MVP → gunung berikutnya.
- [x] Narator `id-ID` dengan antrean, bisa di-unlock dari tombol mulai.
- [x] Panel simulasi bisa di-hide/show dan menguji 5 efek + reset.
- [x] Error TikTok (offline/salah username/rate limit) tidak mematikan server.
- [x] `npm start` berjalan dengan `process.env.PORT || 3000`.
- [x] `npm test` lulus (mesin permainan, pemetaan gift, dan smoke test HTTP + Socket.IO).

---

## 10. Roadmap Setelah MVP

1. Simpan skor ke database (Supabase) untuk leaderboard mingguan.
2. Tema gunung khusus (mis. Gunung Bromo) yang dapat dipilih host.
3. Mode tim (Bantu vs Sabotase dengan skor terpisah di HUD).
4. Voice pack narator (rekaman) pengganti TTS.
5. Overlay OBS untuk live dari PC.
