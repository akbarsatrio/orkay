# Orkay

**Orkay** adalah aplikasi *personal money tracker* (pelacak keuangan pribadi) yang bisa diakses
lewat **web app** maupun **WhatsApp** (via AI). Dibuat untuk kebutuhan sehari-hari: mencatat
pengeluaran/pemasukan, transfer antar rekening, kelola kartu kredit / pay later, cicilan,
tagihan rutin, budget, sampai laporan keuangan — semuanya dalam Bahasa Indonesia dan format Rupiah.

Data disimpan di satu database MySQL, jadi semua perangkat (HP & laptop) membaca/menulis data
yang sama dan langsung sinkron.

---

## ✨ Fitur

- **Dashboard** — ringkasan kekayaan bersih, saldo tiap rekening, tagihan mendatang.
- **Transaksi** — catat pengeluaran, pemasukan, dan transfer antar rekening (dengan biaya admin opsional).
- **Rekening** — rekening cash (bank, e-wallet, tunai), **pay later / kartu kredit** dengan
  limit & siklus tagihan, dan **investasi / portofolio**. Rekening cash & investasi bisa **dikunci**
  (mis. tabungan, dana darurat): saldonya tetap masuk kekayaan bersih, tapi tidak dihitung di proyeksi sampai gajian.
- **Investasi** — pelacakan portofolio berbasis **mark-to-market** (bukan bunga): catat setoran,
  tarikan, dan nilai portfolio tiap periode; hitung untung/rugi otomatis dari selisih nilai pasar.
  - **Setor/tarik** otomatis membuat transfer dari/ke rekening cash → saldo cash tetap akurat.
  - **Tarikan** mendukung **fee & pajak** (nominal atau persen; basis pajak dari gross / setelah fee).
  - Nilai portfolio **auto-estimasi** (nilai lalu ± aliran dana) dan bisa dikoreksi manual bila nilai bursa berbeda.
- **Cicilan** — pembelian dicicil dengan tenor + bunga (nominal Rp atau persen flat). Dua **model billing**:
  - **Statement** — mengikuti siklus kartu kredit (closing day, due day, offset bulan).
  - **Anniversary** — jatuh tempo di tanggal yang sama dengan tanggal transaksi, tiap bulan berikutnya.
- **Pay Later** — perhitungan tagihan (statement) otomatis berdasarkan billing cycle + pembayaran tagihan.
- **Tagihan Rutin (Recurring)** — langganan bulanan (kos, internet, Netflix, dll) dengan konfirmasi per bulan.
- **Budget** — batas pengeluaran per kategori + status pemakaian.
- **Reports** — laporan **bulanan & tahunan**: pengeluaran per kategori, pemasukan per sumber, perbandingan dengan
  periode sebelumnya, rekap per bulan + rata-rata pengeluaran per bulan (mode tahunan), dan **ringkasan investasi**
  (nilai portfolio, setoran/tarikan & untung-rugi periode terpilih, per rekening).
- **Wrapped** — rekap setahun dalam 10 slide beranimasi (GSAP) dengan musik & efek suara orisinal yang disintesis di browser (bisa dimatikan), dua pilihan warna, bisa disimpan sebagai **video** (MP4 1080×1920) atau **PNG per slide**. Semua dibuat di browser, data tidak dikirim ke mana pun. Tiga mode isi: tampilkan nominal, sensor (ikut tombol sembunyikan saldo), atau **aman dishare** (9 slide kebiasaan tanpa uang, nama kategori/catatan bisa disembunyikan). Video butuh HTTPS/localhost dan browser dengan WebCodecs; kalau H.264 tidak didukung hasilnya WebM, dan kalau encoder audionya tidak ada videonya tanpa suara.
- **Settings** — tanggal gajian (payDay) + opsi majukan ke hari kerja sebelumnya kalau jatuh di weekend/libur, tema (ikut sistem/terang/gelap), versi tampilan (baru/lama, disimpan per perangkat), mata uang.
- **Tampilan baru & lama** — tampilan baru jadi default; tampilan lama dibekukan di `client/src/legacy/` selama masa transisi dan bisa dipilih di Settings. Arah desain ada di [`DESIGN.md`](./DESIGN.md).
- **Asisten AI "Tanya Orkay"** — chat di semua halaman (tombol melayang di desktop, ikon di samping tombol sembunyikan saldo di HP) untuk mencatat transaksi, cek saldo, atau tanya soal halaman yang sedang dibuka. Pakai Brain yang sama dengan WhatsApp, percakapannya terpisah. Opsional, butuh `brain/` jalan.
- **Keamanan** — login PIN + lock screen + rate-limit anti brute-force.

---

## 🤖 Integrasi AI + WhatsApp

Orkay bisa dikendalikan lewat **chat WhatsApp** maupun **panel "Tanya Orkay" di web app** pakai bahasa natural
("jajan 25rb pakai gopay", "saldo gua berapa?", "tagihan bulan ini?"). Alur WhatsApp:

```
User WA ─► OpenWA (gateway) ─webhook─► Orchestrator ─► LLM (9Router) ─► MCP Orkay ─► Orkay API ─► MySQL
   ▲                                        │  (agent loop: LLM pilih tool, Orchestrator eksekusi)
   └────────────── balasan WhatsApp ────────┘
```

Chat web lewat jalur yang sama tanpa OpenWA: browser → `POST /api/assistant/chat` (Express, wajib login PIN) →
Brain `POST /chat` (rahasia bersama `BRAIN_INTERNAL_SECRET`) → agent loop yang sama. Halaman yang sedang dibuka ikut
dikirim sebagai konteks, dan setelah asisten mengubah data, web app memuat ulang datanya tanpa menutup panel.

Tiga komponen tambahan (masing-masing punya README sendiri):

| Komponen | Folder | Fungsi |
|---|---|---|
| **MCP Orkay** | [`mcp/`](./mcp/README.md) | Server MCP dengan 37 tools (catat transaksi, cek saldo, investasi, tagihan, cicilan, recurring, budget, laporan & analisis per rentang, proyeksi sampai gajian) yang dikonsumsi AI. |
| **Orchestrator / Brain** | [`brain/`](./brain/README.md) | Jembatan: terima webhook WhatsApp & chat web → panggil LLM (via 9Router) → eksekusi tool MCP → balas. Punya memory percakapan per nomor WA / per percakapan web. |
| **OpenWA** | eksternal | WhatsApp API gateway ([rmyndharis/OpenWA](https://github.com/rmyndharis/OpenWA)). Menerima pesan WA & mengirim balasan. |

> Untuk setup AI + WhatsApp, lihat [`mcp/README.md`](./mcp/README.md) dan [`brain/README.md`](./brain/README.md).
> Bagian ini **opsional** — web app berjalan penuh tanpa komponen AI.

---

## 🏗️ Arsitektur & Tech Stack

```
┌─────────────┐     ┌──────────────────────┐     ┌───────────┐
│   Browser   │ ──► │  Express (Node.js)    │ ──► │   MySQL   │
│  React SPA  │ ◄── │  - REST API (/api)    │ ◄── │           │
└─────────────┘     │  - serve React build  │     └───────────┘
                    │    (mode production)  │
                    └──────────────────────┘
     (opsional AI)          ▲
   WhatsApp ─► OpenWA ─► Orchestrator ─► MCP Orkay ──┘ (lewat REST API yang sama)
```

| Layer | Teknologi |
|---|---|
| **Client** | React 18, Vite 5, Tailwind CSS 3, React Router, Recharts, lucide-react, react-markdown + remark-gfm (balasan asisten AI), GSAP + mediabunny (Wrapped) |
| **Server** | Node.js, Express, MySQL (`mysql2/promise`) |
| **AI layer** | `@modelcontextprotocol/sdk` (MCP), `openai` SDK → 9Router (OpenAI-compatible) |
| **Auth** | PIN + token HMAC (sesi personal single-user) |

---

## 📁 Struktur Folder

```
economic-analytic/
├── client/          React + Vite (web app)
│   └── src/
│       ├── pages/           Dashboard, Transactions, Accounts, Investments, Recurring, Budgets, Reports, Wrapped, Settings (tampilan baru)
│       ├── components/      UI + form + modal (tampilan baru)
│       ├── legacy/          tampilan lama yang dibekukan (hapus folder ini saat transisi selesai)
│       ├── context/         DataContext (state global)
│       └── lib/             format, paylater, installments, recurring, investment, wrapped (logic bisnis)
├── server/          Express + MySQL (backend + REST API)
│   ├── routes/              categories, accounts, transactions, recurring, budgets, installments, paylater, investments, ...
│   ├── lib/                 investment (kalkulasi mark-to-market)
│   ├── db.js                pool MySQL + init schema + migrasi
│   ├── schema.sql           DDL tabel
│   └── .env.example         template konfigurasi
├── mcp/             MCP server (37 tools) untuk AI  → lihat mcp/README.md
├── brain/           Orchestrator WhatsApp ↔ LLM ↔ MCP → lihat brain/README.md
├── ecosystem.config.cjs     konfigurasi PM2 (deploy)
└── package.json             script workspace (dev, build, deploy)
```

---

## ✅ Prasyarat

- **Node.js 18+**
- **MySQL 8+**

---

## 🚀 Instalasi & Menjalankan (Development)

### 1. Ambil kode & install dependency

```bash
git clone <URL_REPO_KAMU> orkay
cd orkay

# install semua dependency (root + server + client)
npm run install:all
```

### 2. Siapkan database MySQL

Masuk ke MySQL (`mysql -u root -p` atau `sudo mysql`), lalu:

```sql
CREATE DATABASE economic_analytic CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER 'orkay'@'localhost' IDENTIFIED BY 'GANTI_PASSWORD_KUAT';
GRANT ALL PRIVILEGES ON economic_analytic.* TO 'orkay'@'localhost';
FLUSH PRIVILEGES;
EXIT;
```

> Aplikasi otomatis membuat semua tabel & menjalankan migrasi saat pertama kali start
> (tabel akan dibuat jika belum ada). Tidak perlu import schema manual.

### 3. Konfigurasi environment server

```bash
cd server
cp .env.example .env
# lalu edit .env (lihat tabel di bawah)
```

Isi minimal `server/.env`:

```env
NODE_ENV=development
PORT=3001
APP_PIN=123456                 # ganti dengan PIN rahasia kamu
AUTH_SECRET=<string-acak>       # generate: node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
DB_HOST=localhost
DB_PORT=3306
DB_USER=orkay
DB_PASSWORD=GANTI_PASSWORD_KUAT
DB_NAME=economic_analytic
```

### 4. Jalankan

```bash
cd ..            # kembali ke root repo
npm run dev
```

- Server API: `http://localhost:3001`
- Web app (Vite dev): `http://localhost:5173` (Vite mem-proxy `/api` ke server)

Buka `http://localhost:5173` → muncul layar PIN → masukkan `APP_PIN`.

---

## ⚙️ Konfigurasi Environment (`server/.env`)

| Variable | Default | Keterangan |
|---|---|---|
| `PORT` | `3001` | Port Express |
| `NODE_ENV` | `production` | `development` (dev) / `production` (serve React build + SPA fallback) |
| `APP_PIN` | `123456` | **WAJIB ganti.** PIN untuk masuk aplikasi |
| `AUTH_SECRET` | — | String acak untuk menandatangani token sesi |
| `DB_HOST` | `localhost` | Host MySQL |
| `DB_PORT` | `3306` | Port MySQL |
| `DB_USER` | `root` | User MySQL |
| `DB_PASSWORD` | — | Password MySQL |
| `DB_NAME` | `economic_analytic` | Nama database |
| `CLIENT_DIST` | `../client/dist` | Folder hasil build React yang diserve saat production |
| `MAPBOX_TOKEN` | — | Token publik Mapbox (`pk.…`) untuk menu **Peta Transaksi**. Dikirim ke app hanya setelah login PIN. Batasi URL token ke domain app di akun Mapbox. Tanpa token, menu Peta menampilkan pesan "Token Mapbox belum diatur". |
| `BRAIN_URL` | — | URL Brain dari sisi server (mis. `http://localhost:4000`) untuk **asisten AI di web**. Kosong = tombol asisten tidak tampil. |
| `BRAIN_INTERNAL_SECRET` | — | Rahasia bersama dengan Brain (nilainya sama dengan `BRAIN_INTERNAL_SECRET` di `brain/.env`). Asisten aktif hanya kalau ini dan `BRAIN_URL` diisi. |

Generate `AUTH_SECRET`:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

---

## 📦 Build Production

```bash
npm run deploy:build     # install semua dependency + build React ke client/dist
```

Saat `NODE_ENV=production`, Express **otomatis melayani** `client/dist` (SPA fallback), jadi
web app & API jalan dari satu proses di port `3001`.

Jalankan production secara lokal:

```bash
npm run start            # NODE_ENV=production, serve dari client/dist
```

---

## 🖥️ Deploy ke VPS (Native)

Panduan deploy langsung di VPS (Ubuntu/Debian) tanpa layanan pihak ketiga:
**Node + MySQL + Nginx + PM2 + HTTPS via Let's Encrypt**.

```
Browser ──HTTPS──► Nginx (:443) ──► Express (:3001) ──► MySQL (:3306)
                     │                    └─ REST API (/api)
                     └─ React build (static)
```

### 0. Install dependency di VPS

```bash
# Node (contoh via nvm)
curl -o- https://raw.githubusercontent.com/nvm-sh/nvm/v0.40.1/install.sh | bash
source ~/.bashrc
nvm install 20

# Nginx, git, MySQL, Certbot
sudo apt update
sudo apt install -y git nginx mysql-server certbot python3-certbot-nginx
sudo systemctl enable --now mysql
```

### 1. Setup database MySQL

```bash
sudo mysql
```

```sql
CREATE DATABASE economic_analytic CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER 'orkay'@'localhost' IDENTIFIED BY 'GANTI_PASSWORD_KUAT';
GRANT ALL PRIVILEGES ON economic_analytic.* TO 'orkay'@'localhost';
FLUSH PRIVILEGES;
EXIT;
```

### 2. Ambil kode & build

```bash
git clone <URL_REPO_KAMU> orkay
cd orkay
npm run deploy:build       # install + build React -> client/dist
```

### 3. Konfigurasi environment

```bash
cd server
cp .env.example .env
nano .env
```

Isi (mode production):

```env
NODE_ENV=production
PORT=3001
APP_PIN=<PIN_RAHASIA_KAMU>
AUTH_SECRET=<STRING_ACAK_PANJANG>
DB_HOST=localhost
DB_PORT=3306
DB_USER=orkay
DB_PASSWORD=GANTI_PASSWORD_KUAT
DB_NAME=economic_analytic
```

### 4. (Opsional) Konfigurasi asisten AI

Lewati langkah ini kalau tidak memakai asisten AI (WhatsApp / "Tanya Orkay" di web).

```bash
cd ~/orkay/brain
cp .env.example .env
nano .env
```

Isi minimal `brain/.env`:

```env
LLM_BASE_URL=<URL OpenAI-compatible, mis. 9Router>
LLM_API_KEY=<API key>
LLM_MODEL=<nama model>
ORKAY_API_URL=http://localhost:3001
ORKAY_PIN=<sama dengan APP_PIN>
BRAIN_INTERNAL_SECRET=<string acak panjang>
```

Lalu tambahkan ke `server/.env` supaya tombol asisten muncul di web:

```env
BRAIN_URL=http://localhost:4000
BRAIN_INTERNAL_SECRET=<nilai yang sama dengan brain/.env>
```

Port Brain (4000) cukup diakses dari server sendiri; jangan dibuka ke internet.

### 5. Jalankan dengan PM2

`ecosystem.config.cjs` berisi dua app: `orkay` (server + web) dan `orkay-brain` (asisten AI).

```bash
npm install -g pm2
cd ~/orkay
pm2 start ecosystem.config.cjs              # server + asisten AI
# tanpa asisten AI: pm2 start ecosystem.config.cjs --only orkay
pm2 save
pm2 startup        # ikuti instruksi agar auto-start saat reboot
```

Cek:

```bash
curl http://localhost:3001/api/health   # -> {"ok":true}
curl http://localhost:4000/health       # -> {"ok":true,"service":"orkay-brain",...} (kalau pakai asisten AI)
pm2 logs orkay
pm2 logs orkay-brain
```

> Express di mode production sudah melayani React build sendiri, jadi Nginx cukup jadi
> reverse proxy + TLS di depannya.

### 6. Nginx (reverse proxy)

Buat file `/etc/nginx/sites-available/orkay`:

```nginx
server {
    listen 80;
    server_name orkay.domainkamu.com;   # ganti dengan domain kamu

    client_max_body_size 5m;

    # Semua request diteruskan ke Express (yang juga serve React build)
    location / {
        proxy_pass http://127.0.0.1:3001;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        # Asisten AI (/api/assistant/chat) bisa jalan sampai 90 detik; default Nginx 60 detik.
        proxy_read_timeout 120s;
    }
}
```

Aktifkan & reload:

```bash
sudo ln -s /etc/nginx/sites-available/orkay /etc/nginx/sites-enabled/orkay
sudo rm -f /etc/nginx/sites-enabled/default   # opsional
sudo nginx -t && sudo systemctl reload nginx
```

Cek: `curl http://localhost/api/health` → `{"ok":true}`.

> **Alternatif (serve static via Nginx):** kalau mau Nginx yang melayani file statis langsung
> (lebih ringan), salin build ke `/var/www/orkay` dan arahkan `root` ke sana, lalu proxy hanya
> `location /api/` ke Express. Untuk kesederhanaan, panduan di atas cukup menyerahkan semuanya
> ke Express.

### 7. HTTPS dengan Let's Encrypt (Certbot)

Pastikan domain sudah mengarah ke IP VPS (DNS A record). Lalu:

```bash
sudo certbot --nginx -d orkay.domainkamu.com
```

Certbot otomatis memasang sertifikat, mengonfigurasi Nginx untuk HTTPS (:443), dan menyiapkan
auto-renew. Cek renew:

```bash
sudo certbot renew --dry-run
```

Buka `https://orkay.domainkamu.com` → layar PIN → masuk.

---

## 🔄 Update Aplikasi (setelah ada perubahan kode)

```bash
cd ~/orkay
git pull
npm run deploy:build
pm2 restart orkay orkay-brain   # tanpa asisten AI: pm2 restart orkay
```

> Migrasi schema database berjalan otomatis (idempotent) saat server restart.

---

## 💾 Backup Database (MySQL)

Backup manual:

```bash
mysqldump -u orkay -p economic_analytic > ~/backup-orkay-$(date +%F).sql
```

Restore:

```bash
mysql -u orkay -p economic_analytic < ~/backup-orkay-2026-08-01.sql
```

Backup harian otomatis (crontab `crontab -e`) — simpan kredensial di `~/.my.cnf` (chmod 600):

```cron
0 2 * * * mysqldump --defaults-extra-file=/root/.my.cnf economic_analytic > /root/backups/orkay-$(date +\%F).sql
```

Inspeksi data: **DBeaver** / **MySQL Workbench** (GUI) atau `mysql -u orkay -p economic_analytic`.

---

## 🔒 Catatan Keamanan

- **PIN** adalah proteksi ringan yang cukup untuk pemakaian pribadi. Ada **rate-limit**
  (maks 10 percobaan / 5 menit per IP) untuk mencegah brute-force.
- Jangan pakai `APP_PIN` default (`123456`). Server memberi peringatan di log jika masih default.
- Simpan `.env` dengan aman dan **jangan commit ke git** (sudah masuk `.gitignore`).
- Untuk integrasi WhatsApp, endpoint webhook dilindungi **HMAC signature** + **whitelist nomor**
  (lihat [`brain/README.md`](./brain/README.md)).

---

## 📜 Script yang Tersedia (root)

| Script | Fungsi |
|---|---|
| `npm run dev` | Jalankan server + client (dev, hot reload) |
| `npm run dev:ai` | Sama dengan `dev` + Brain (asisten AI web & WhatsApp); butuh `brain/.env` terisi |
| `npm run build` | Build React ke `client/dist` |
| `npm run start` | Jalankan server mode production (serve build) |
| `npm run install:all` | Install dependency root + server + client + mcp + brain |
| `npm run deploy:build` | Install semua + build (untuk deploy) |

---

## Lisensi

Proyek pribadi. Gunakan sesuai kebutuhan.
