# ChatKu — Klon WhatsApp Sederhana (v1)

Aplikasi chat real-time 1-on-1 bergaya WhatsApp. Backend Node.js + Socket.IO,
database SQLite (file lokal, tanpa perlu instalasi server database).

## Fitur v2.2 — Panggilan Suara (Voice Call) 📞
- **Klik ikon 📞 di header chat** (khusus chat perorangan, belum untuk grup) untuk mulai panggilan suara
- Pakai teknologi **WebRTC** — suara mengalir langsung antar browser (peer-to-peer), server cuma bantu "kenalan" awal, jadi tidak butuh biaya layanan pihak ketiga
- Ada notifikasi panggilan masuk dengan tombol Terima/Tolak
- Selama panggilan aktif: ada bar hijau di atas layar dengan nama lawan bicara, durasi panggilan, tombol bisukan mikrofon (🎤), dan tombol akhiri panggilan
- Browser akan minta izin akses mikrofon saat pertama kali dipakai — klik "Allow/Izinkan"

### ⚠️ Yang perlu diperhatikan soal voice call
- Untuk uji coba di jaringan yang sama (seperti selama ini kita lakukan), harusnya langsung jalan lancar
- Kalau nanti dipakai lintas jaringan berbeda dan gagal tersambung, kemungkinan perlu **TURN server** tambahan (server relay untuk menembus firewall/NAT yang ketat) — ini di luar cakupan v1
- Kalau nanti di-deploy ke internet, mikrofon browser **wajib jalan lewat HTTPS** (di localhost sekarang aman tanpa HTTPS)
- Belum ada nada dering (ringtone) suara, cuma notifikasi visual
- Belum mendukung panggilan grup atau video call — baru suara 1-on-1

## Fitur v2.1 — Kelola Grup
- **Klik nama grup di header chat** untuk membuka panel "Info Grup"
- **Admin bisa:** ganti nama grup (klik nama di panel info), tambah anggota baru (pakai ChatKu ID), keluarkan anggota lain
- **Semua anggota bisa:** keluar dari grup kapan saja lewat tombol "Keluar dari Grup"
- Kalau admin terakhir keluar, sistem otomatis mempromosikan anggota paling lama jadi admin baru
- Kalau grup sampai kosong (semua keluar), grup otomatis terhapus
- Semua perubahan (nama, anggota) langsung ter-update real-time di layar semua anggota yang online

## Fitur v2.0 — Chat Grup 🎉
- **Buat grup sendiri** — klik ikon 👥 di sebelah kolom pencarian, kasih nama grup, pilih anggota dari daftar kontak yang sudah ada, lalu klik "Buat Grup"
- Grup langsung muncul di daftar kontak (tercampur dengan chat perorangan, diurutkan berdasarkan yang terbaru — sama seperti WhatsApp)
- Pesan grup **real-time** — teks, gambar, dan file semua didukung, lengkap dengan caption
- Nama pengirim ditampilkan di atas setiap pesan masuk di grup, supaya tahu siapa yang bicara
- Preview di daftar kontak menampilkan "NamaPengirim: pesan" untuk grup
- Badge belum dibaca juga berlaku untuk grup
- **Catatan v1 chat grup**: belum ada read receipt (centang biru) untuk pesan grup, belum ada indikator "sedang mengetik", dan foto grup belum bisa diganti (masih ikon default 👥) — ini bisa jadi pengembangan lanjutan kalau dibutuhkan

## Fitur v1.8
- **Caption saat kirim gambar/file** — setelah pilih gambar/file lewat tombol 📎, muncul pratinjau dulu dengan kolom untuk menambahkan keterangan sebelum benar-benar dikirim, persis seperti WhatsApp
- **Pesan multi-baris** — tekan **Shift+Enter** untuk pindah baris baru, **Enter** untuk kirim (kolom pesan otomatis membesar mengikuti jumlah baris)
- **Perbaikan bug**: preview pesan & badge belum dibaca sempat "mundur" sendiri akibat race condition antara polling berkala dan notifikasi real-time — sudah diperbaiki
- **Preview pesan terakhir** di setiap kontak — tampil pesan apa & jam berapa, ditandai "Anda: " kalau Bapak yang mengirim duluan, atau ikon 📷/📎 untuk gambar/file
- **Badge jumlah pesan belum dibaca** — muncul otomatis di kontak yang punya chat baru, hilang begitu chat dibuka
- **Kontak diurutkan otomatis** — chat paling baru selalu naik ke atas, seperti WhatsApp asli
- **Titik status online** kini muncul di pojok avatar (bukan teks terpisah lagi)
- **Foto profil** — klik avatar bulat di pojok kiri atas untuk mengunggah/mengganti foto kapan saja. Foto lama otomatis terhapus dari server saat diganti. Muncul juga di daftar kontak & header chat orang lain secara real-time
- **Sistem kontak privat pakai ChatKu ID** — daftar kontak tidak lagi otomatis menampilkan semua pengguna terdaftar. Setiap akun punya **ChatKu ID** unik (7 karakter, mis. `AB3XK9M`) yang ditampilkan di pojok kiri atas (klik untuk salin) dan dibagikan ke teman secara manual
- Untuk mulai chat dengan orang baru: klik tombol **＋** di sebelah kolom pencarian, masukkan ChatKu ID milik teman, lalu klik **Tambah**
- Kalau seseorang menambahkan Bapak & mengirim pesan duluan, kontak itu **otomatis muncul** di daftar Bapak juga (persis seperti menerima chat dari nomor yang belum tersimpan di WhatsApp) — tidak perlu tambah balik supaya bisa membalas
- **Read receipt (centang biru)** — centang abu-abu ganda saat pesan terkirim, berubah biru saat lawan bicara sudah membuka & melihatnya
- **Kirim gambar & file** — tombol 📎 di sebelah kolom pesan, mendukung gambar (tampil sebagai thumbnail) maupun file lain seperti PDF/Word/Excel/ZIP (tampil sebagai kartu unduhan)
- Batas ukuran file: 10MB
- Tipe file berisiko (`.exe`, `.bat`, `.js`, `.html`, dll) diblokir demi keamanan
- **Akun dengan password** — password disimpan ter-enkripsi (hash bcrypt), tidak pernah disimpan polos
- **Sesi login pakai token (JWT)** — server tidak asal percaya siapa pun yang mengaku sebagai user tertentu
- Chat teks real-time 1-on-1
- Status online/offline
- Indikator "sedang mengetik..."
- Riwayat chat tersimpan (SQLite), muncul lagi saat dibuka ulang
- Tampilan responsif: bisa dibuka di PC maupun HP (browser)

### ⚠️ Catatan soal akun lama
Kalau Bapak sudah login sebelumnya (sebelum fitur ChatKu ID ada), sistem otomatis
memberi ChatKu ID baru ke akun lama tersebut saat server pertama kali dijalankan
dengan kode ini. Cukup login seperti biasa, ID akan langsung muncul di sidebar.

### ⚠️ Catatan penting soal akun lama
Jika sebelumnya Bapak sudah pernah login (sebelum ada fitur password), akun lama itu
**tidak punya password** dan tidak bisa dipakai untuk masuk lagi. Silakan **Daftar** ulang
dengan username yang sama atau baru — sistem sudah otomatis menyesuaikan struktur database-nya.

### ⚠️ Sebelum deploy ke internet (production)
Buka `server.js`, cari baris ini:
```js
const JWT_SECRET = process.env.JWT_SECRET || 'ganti-string-rahasia-ini-sebelum-deploy';
```
Ganti nilai default itu dengan string acak yang panjang dan rahasia, atau — lebih aman —
set environment variable `JWT_SECRET` saat menjalankan server, jangan biarkan tertulis di kode.

## Cara Menjalankan

1. Pastikan **Node.js** sudah terinstal (versi 18 ke atas). Cek dengan:
   ```
   node -v
   ```

2. Buka folder proyek ini di terminal, lalu install dependency:
   ```
   npm install
   ```

3. Jalankan server:
   ```
   npm start
   ```

4. Buka browser ke:
   ```
   http://localhost:3000
   ```

5. Untuk mencoba chat 2 arah: buka tab/browser lain (atau HP di jaringan WiFi
   yang sama, ganti `localhost` dengan IP komputer Bapak, misal
   `http://192.168.1.5:3000`), lalu login dengan username berbeda.

## Struktur Proyek
```
whatsapp-clone/
├── server.js        # Server Express + Socket.IO (logika real-time)
├── database.js      # Setup SQLite (tabel users & messages)
├── package.json
├── chat.db           # (otomatis terbuat saat pertama kali dijalankan)
├── uploads/          # (otomatis terbuat) tempat menyimpan gambar & file yang dikirim
└── public/
    ├── index.html     # Struktur halaman (login + chat)
    ├── style.css       # Tampilan bergaya WhatsApp
    └── app.js          # Logika client: login, kirim/terima pesan, dll
```

## Membuka di HP (Android/iOS) sebagai "aplikasi"
Selama server berjalan dan HP terhubung ke jaringan yang sama:
1. Buka `http://<IP-komputer>:3000` di Chrome (Android) atau Safari (iOS).
2. Tap menu browser → **"Add to Home Screen" / "Tambahkan ke Layar Utama"**.
3. Ikon ChatKu akan muncul di HP seperti aplikasi biasa.

## Rencana Pengembangan Lanjutan
Berikut yang bisa kita tambahkan di iterasi berikutnya, urutkan sesuai prioritas Bapak:
- Autentikasi dengan password (bcrypt + JWT)
- Kirim gambar/file, voice note
- Chat grup
- Notifikasi push (saat browser/app di background)
- Read receipt (centang biru)
- Deploy ke server publik (agar bisa diakses dari luar jaringan lokal) — misal ke Railway/Render/VPS
- Wrap jadi aplikasi native Android/iOS (pakai Capacitor atau React Native) dan desktop (Electron)
- End-to-end encryption