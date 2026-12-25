# AGENTS.md — Panduan AI Agent

Dokumen ini adalah titik masuk wajib untuk agent (manusia atau AI) yang akan mengubah repo ini.
Baca bagian ini dulu, lalu `docs/PRD.md` dan `docs/DOCUMENTATION.md`.

---

## 1. Ringkasan Proyek

**Naik Gunung: Bantu vs Sabotase** — game interaktif untuk TikTok Live. Penonton mengirim
like, komentar, follow, dan gift; seorang pendaki 2D di layar host naik atau terpental.
Server menjadi **otoritas tunggal** untuk ketinggian, skor, zona, dan ronde.

| Lapisan | Teknologi |
| --- | --- |
| Runtime | Node.js ≥ 20 (ESM, `"type": "module"`) |
| Backend | Express 5, Socket.IO 4, `tiktok-live-connector` 2.x |
| Frontend | HTML + CSS + **Vanilla JS ES modules**, HTML5 **Canvas 2D** |
| Audio | `window.speechSynthesis` (`id-ID`) + WebAudio oscillator (tanpa file aset) |
| Test | `node:test` + `socket.io-client` (dev) |
| Deploy | Render.com Free Tier, satu web service |

**Tidak ada** React/Vue/Next, bundler, TypeScript, database, atau CDN library. Jangan menambahkan
dependensi baru tanpa alasan kuat — target perangkat adalah HP kelas menengah dengan koneksi 4G.

---

## 2. Peta File & Tanggung Jawab

```
server.js                  Bootstrap Express + Socket.IO, validasi event, broadcast state 5 Hz
config/gameConfig.js       SEMUA angka permainan: poin, zona, gunung, aturan gift, audio, teks
src/gameEngine.js          Mesin otoritatif: altitude, gravitasi, skor user, zona, ronde, MVP
src/giftResolver.js        Pemetaan giftId/nama gift → efek (jetpack | rock | blizzard | small)
src/liveSession.js         Pembungkus tiktok-live-connector: connect, retry, status, error ramah
src/httpApp.js             Membuat Express app + HTTP route (/health, /api/config) — mudah dites
src/simulation.js          Membuat aksi palsu (user demo) untuk panel simulasi

public/index.html          Struktur 9:16, HUD, setup overlay, panel simulasi, overlay MVP
public/styles.css          Layout stage 9:16, zona aman 25% bawah, gaya HUD
public/js/app.js           Orkestrasi: socket, state, loop render, event → efek
public/js/net.js           Socket.IO client tipis + state cache + reconnect
public/js/scene.js         Renderer Canvas: langit per zona, gunung, pendaki, partikel, cuaca
public/js/effects.js       Partikel, screen shake, kembang api, batu jatuh, salju
public/js/audio.js         Antrean narator id-ID + SFX WebAudio + unlock audio
public/js/ui.js            DOM: setup form, HUD, feed, panel simulasi, overlay MVP, toast
public/js/format.js        Helper murni (format angka, zona, escape teks)

test/engine.test.js        Mekanik: like/komen/follow/gift, gravitasi, menang, MVP, siklus gunung
test/giftResolver.test.js  Pemetaan gift berdasarkan id, nama, dan fallback
test/server.test.js        Smoke test HTTP + alur Socket.IO lewat event simulasi
scripts/check.js           Syntax check semua file JS (npm run check)
render.yaml                Blueprint opsional Render.com Free Tier
docs/PRD.md                Spesifikasi produk (sumber kebenaran perilaku)
docs/DOCUMENTATION.md      Dokumentasi teknis, event Socket.IO, deployment, troubleshooting
```

### Alur event (jangan diubah tanpa memperbarui dokumentasi)

```
tiktok-live-connector ─▶ LiveSession ─▶ server.js ─▶ GameEngine.applyAction()
                                                    │
                                            game:state (5 Hz) + game:event
                                                    ▼
                                      public/js/app.js ─▶ scene/effects/audio/ui
```

Panel simulasi **wajib** memakai jalur yang sama: socket `sim:event` → `GameEngine.applyAction()`.
Jangan membuat logika efek khusus simulasi di client; itu akan menyimpang dari event TikTok asli.

---

## 3. Aturan Wajib (Hard Constraints)

1. **Rasio 9:16 tidak boleh rusak.** Stage memakai `aspect-ratio: 9 / 16`, `max-height: 100dvh`,
   `max-width: calc(100dvh * 9 / 16)`. Jangan menggantinya dengan `height: 100vh; width: 100vw`
   atau mengubah canvas menjadi persegi/landscape.
2. **Zona aman 25% bawah tetap kosong.** Tidak ada teks HUD, tombol, atau info penting di bawah
   `100% - var(--safe-bottom)` (default 25%). Elemen interaktif boleh berada di sana **hanya**
   jika memang tidak terlihat saat live. Uji dengan tombol "Zona aman" di panel simulasi.
3. **Tombol pemicu audio HP dipertahankan.** Tombol **"Mulai & Aktifkan Suara"** harus memanggil
   `AudioEngine.unlock()` di dalam handler klik (bukan async setelah `await`) dan harus memutar
   utterance kosong + `AudioContext.resume()`. Tanpa ini audio diblokir di Chrome/Safari HP.
   Jangan menghapus/merename tombol ini atau memindahkan unlock ke `DOMContentLoaded`.
4. **Tanpa library berat di Canvas.** Dilarang menambahkan Three.js, PixiJS, Konva, GSAP,
   Matter.js, atau aset gambar/video besar. Semua gambar digambar dengan Canvas 2D.
5. **Server tetap hidup saat TikTok error.** Semua panggilan `tiktok-live-connector` harus berada
   dalam `try/catch`/`.catch()`; error hanya menghasilkan `live:status`, bukan `process.exit`.
6. **Jangan pernah mengirim kredensial TikTok** (cookie, session id, API key) ke browser.
7. **Semua teks UI dan dokumen dalam Bahasa Indonesia.** Identifier kode tetap Bahasa Inggris.
8. **Perubahan angka permainan hanya di `config/gameConfig.js`.** Jangan hardcode poin/gift di
   mesin, renderer, atau server. Client menerima konfigurasi lewat event `game:config`.
9. **State permainan hanya di server.** Client tidak boleh menaikkan `altitude` sendiri; client
   hanya menginterpolasi nilai dari `game:state` untuk animasi.
10. **Batasi efek:** maksimal 180 partikel aktif, `devicePixelRatio` ≤ 2, render berhenti saat tab
    `hidden`. Setiap penambahan efek harus tetap menjaga target 60fps.
11. **Jangan commit** `node_modules/`, `.env`, log, atau file screenshot lokal.
12. **`npm test` wajib lulus** sebelum commit. Jangan menonaktifkan/menghapus test yang gagal.

---

## 4. Perintah Standar

```bash
# 1. Instalasi
npm install

# 2. Jalankan server lokal (default http://localhost:3000)
npm start

# 3. Mode pengembangan (restart otomatis saat file server berubah)
npm run dev

# 4. Periksa sintaks semua file JS tanpa menjalankan server
npm run check

# 5. Test (mesin + gift + HTTP/Socket.IO)
npm test

# 6. Uji cepat kesehatan server setelah dijalankan
curl -s http://localhost:3000/health
```

### Checklist sebelum commit / PR

- [ ] `npm run check` bersih (tidak ada syntax error).
- [ ] `npm test` lulus semua.
- [ ] Server start tanpa error dengan `PORT=3000 npm start`.
- [ ] Buka `http://localhost:3000`, tekan **Mulai & Aktifkan Suara**, lalu uji 5 tombol simulasi.
- [ ] Periksa 9:16 dan zona aman 25% dengan tombol "Zona aman".
- [ ] Jika menambah event Socket.IO atau mengubah konfigurasi, perbarui
      `docs/DOCUMENTATION.md` (tabel payload) dan `docs/PRD.md` bila perilaku berubah.
- [ ] Jaga `README.md` tetap akurat untuk langkah deploy.

---

## 5. Konvensi Kode

- ESM di semua file JS. Tidak ada `require()`.
- 2 spasi indentasi, titik koma, string `'single quote'`.
- Nama file `camelCase.js` untuk modul, `kebab-case` hanya untuk dokumen markdown.
- Fungsi murni dipisah dari efek samping agar mudah dites (contoh: `resolveGift`, `zoneFor`).
- Komentar hanya untuk keputusan tidak jelas (invariant, workaround, batasan platform).
- Jangan menambahkan komentar yang mengulang kode atau menceritakan riwayat perubahan.
- Node `>=20`; hindari API eksperimental. Gunakan `node:test` untuk test, bukan framework tambahan.

---

## 6. Jebakan yang Sudah Diketahui

| Gejala | Penyebab | Solusi |
| --- | --- | --- |
| Tidak ada suara di HP | `speechSynthesis` dipanggil tanpa gesture user | Panggil dari tombol mulai, `cancel()` + `speak(' ')` + `speechSynthesis.resume()` |
| `UserOfflineError` / status offline | Host belum Go Live atau username salah | Tampilkan status, host mulai live lalu tekan "Coba lagi" |
| `SignatureRateLimitError` | Batas tanda tangan WebSocket TikTok | Jeda 60 detik, jangan reconnect agresif; lihat `docs/DOCUMENTATION.md` |
| Reconnect berulang saat sudah live | `disconnected` dipicu oleh `stop()` | `LiveSession` memakai flag `stopping` — hormati flag itu |
| Canvas pecah/blur | Ukuran buffer tidak mengikuti ukuran CSS | Panggil `resize()` pada `ResizeObserver` dan `orientationchange` |
| Altitude melompat liar | Combo gift dihitung per event parsial | Proses hanya saat `repeatEnd=1`, kalikan `repeatCount` sekali |
| Layar terlihat kosong | Render loop berhenti setelah tab hidden | Loop memakai `requestAnimationFrame` yang otomatis lanjut; jangan `cancelAnimationFrame` permanen |
