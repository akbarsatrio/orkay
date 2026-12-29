# Orkay MCP Server

MCP (Model Context Protocol) server untuk **Orkay** — jembatan antara AI dan API
keuangan pribadi. Dipakai agar AI (mis. lewat WhatsApp / Claude Desktop) bisa
mencatat transaksi, cek saldo, lihat tagihan, dan laporan lewat bahasa natural.

Server ini **standalone** dan mengonsumsi HTTP API Orkay yang sudah ada
(`server/` di root). Tidak mengubah backend maupun frontend.

```
AI / WhatsApp  →  MCP Client  →[stdio]→  Orkay MCP  →[HTTP+Bearer]→  Orkay API (:3001)  →  MySQL
```

## Setup

```bash
cd mcp
npm install
cp .env.example .env      # sesuaikan PIN & URL kalau perlu
```

`.env`:

| Variable | Default | Keterangan |
|---|---|---|
| `ORKAY_API_URL` | `http://localhost:3001` | URL server Express Orkay |
| `ORKAY_PIN` | `123456` | PIN login (sama dgn `APP_PIN` di `server/.env`) |
| `BOOTSTRAP_TTL_MS` | `30000` | Lama cache snapshot data (ms) |

> Prasyarat: server Orkay + MySQL harus **jalan** (`npm run dev` di root, atau server saja).

## Menjalankan

```bash
npm start           # jalankan MCP server (stdio)
npm run inspect     # buka MCP Inspector (UI test tool interaktif)
npm run test:tools  # smoke test read-only lawan API lokal
```

## Konfigurasi di klien MCP

**Claude Desktop / Claude Code** (`.mcp.json` atau config app):

```json
{
  "mcpServers": {
    "orkay": {
      "command": "node",
      "args": ["/ABSOLUTE/PATH/economic-analytic/mcp/src/index.js"],
      "env": {
        "ORKAY_API_URL": "http://localhost:3001",
        "ORKAY_PIN": "123456"
      }
    }
  }
}
```

Nanti di **Fase 2 (Brain service)**, server ini di-spawn otomatis oleh Brain sebagai
subprocess stdio — konfigurasi env diambil dari Brain.

## Tools (37)

### Transaksi
| Tool | Fungsi |
|---|---|
| `add_expense` | Catat pengeluaran (paham "25rb", "1,2jt"; nama akun & kategori difuzzy) |
| `add_income` | Catat pemasukan (kategori & sumber pemasukan opsional) |
| `add_transfer` | Transfer antar rekening (+ fee opsional) |
| `list_transactions` | Cari transaksi: rentang tanggal, tipe, kategori, rekening, sumber, kata kunci (catatan/tempat), nominal, urutan; selalu dengan jumlah & total semua hasil. Juga buat cari id sebelum edit/hapus |
| `update_transaction` | Koreksi transaksi by id (nominal/kategori/rekening/tanggal/catatan) |
| `delete_transaction` | Hapus transaksi by id |

### Saldo & kekayaan
| Tool | Fungsi |
|---|---|
| `get_balances` | Saldo cash + total, nilai investasi, pemakaian limit pay later; rekening dikunci diberi tanda `(dikunci)`; `asOf` = saldo cash di akhir tanggal tertentu |
| `get_networth` | Kekayaan bersih (cash + investasi − utang); `months` = tren akhir bulan seperti grafik web |
| `get_account` | Detail satu rekening: cash; pay later (tagihan closing, statement berjalan, cicilan); investasi |

### Investasi
| Tool | Fungsi |
|---|---|
| `get_investments` | Ringkasan portfolio: nilai, modal bersih, untung/rugi (mark-to-market), biaya; dengan rentang = aktivitas periode |
| `list_investment_records` | Riwayat catatan periode 1 rekening + untung/rugi tiap periode (cari id) |
| `invest_deposit` | Setor ke investasi dari rekening cash (auto transfer, saldo cash berkurang) |
| `invest_withdraw` | Tarik dari investasi ke cash (kotor − fee − pajak = diterima) |
| `invest_update_value` | Perbarui nilai portfolio (mark-to-market) tanpa setor/tarik |
| `delete_investment_record` | Hapus catatan periode by id (transfer terkait ikut terhapus) |

### Tagihan & cicilan
| Tool | Fungsi |
|---|---|
| `list_bills` | Tagihan pay later belum lunas (sudah closing) |
| `list_upcoming_bills` | Semua kewajiban N hari ke depan + yang lewat jatuh tempo: langganan, pay later (closing & berjalan), tiap termin cicilan |
| `list_installments` | Cicilan aktif: termin berikutnya, sisa termin & sisa bayar, perkiraan lunas |
| `add_installment` | Buat cicilan baru (tenor + bunga Rp/%) |
| `pay_bill` | Bayar tagihan statement pay later |
| `pay_installment` | Bayar 1 termin cicilan |

### Tagihan rutin / langganan
| Tool | Fungsi |
|---|---|
| `list_recurring` | Daftar langganan + status bulan ini |
| `add_recurring` | Buat tagihan rutin (nama, nominal, tgl jatuh tempo) |
| `confirm_recurring` | Konfirmasi/bayar langganan bulan ini |
| `update_recurring` | Ubah nominal/tanggal/aktif |
| `delete_recurring` | Hapus langganan |

### Laporan, analisis & proyeksi
| Tool | Fungsi |
|---|---|
| `get_summary` | Ringkasan rentang: masuk/keluar/selisih, rasio tabungan, rata-rata, top kategori, per sumber, terbesar, perbandingan periode sebelumnya (dan sampai hari yang sama untuk periode berjalan); setahun + per bulan |
| `get_breakdown` | Rincian per kategori / sumber / rekening / tempat / hari, opsional dibanding periode sebelumnya |
| `get_trend` | Tren per hari / minggu / bulan + rata-rata, tertinggi, terendah; opsional per kategori |
| `get_cashflow_forecast` | Proyeksi sampai gajian (sama dengan Dashboard): gajian efektif, saldo tanpa rekening dikunci, tagihan, perkiraan belanja, status, batas belanja per hari |
| `get_budget_status` | Status anggaran per kategori (sama dengan halaman Anggaran) + sisa per hari |
| `set_budget` | Set/ubah budget kategori |
| `delete_budget` | Hapus budget kategori |

Tool analisis (`get_summary`, `get_breakdown`, `get_trend`, `get_budget_status`, `list_transactions`, `get_investments`)
menerima satu parameter `period`: preset relatif (today, yesterday, this_week, last_week, this_month, last_month,
this_year, last_year, last_7_days, last_30_days, last_90_days), `YYYY-MM`, `YYYY`, `YYYY-MM-DD`, atau
`YYYY-MM-DD..YYYY-MM-DD`. Satu parameter, bukan range/from/to terpisah, karena model function-calling cenderung
mengisi semua parameter sekaligus. Rentang dihitung di `src/range.js` (minggu mulai Senin), bukan oleh model;
rentang tanggal yang pas satu bulan/tahun/minggu (atau awalnya s/d hari ini) diperlakukan sebagai unit itu.
Parameter opsional berisi `""`/`null` dianggap tidak diisi (`src/index.js`).

### Master data
| Tool | Fungsi |
|---|---|
| `list_categories` | Daftar kategori (filter expense/income) |
| `list_income_sources` | Daftar sumber pemasukan |
| `list_accounts` | Daftar rekening + jenis (cash / investasi / pay later), rekening dikunci diberi tanda `(dikunci)` |
| `add_category` | Buat kategori baru |

## Catatan desain

- **Nama, bukan ID.** Semua tool menerima nama ("gopay", "makan") lalu di-resolve
  ke ID secara fuzzy (`src/resolve.js`). Kalau ambigu / tak ketemu, balikan pesan
  ramah berisi pilihan yang ada.
- **Money model dijaga persis** seperti web app: charge pay later dihitung saat
  belanja, pembayaran statement = transfer (tidak dobel), pembelian cicilan tidak
  masuk pengeluaran, bayar termin = pengeluaran dari cash.
- **Definisi angka sama dengan web** (`src/analytics.js`): total pengeluaran tidak termasuk biaya admin
  transfer (seperti Total Pengeluaran & Arus Kas), tapi rincian kategori & anggaran memasukkan biaya admin
  yang berkategori (seperti Rincian Pengeluaran & halaman Anggaran). Output tool menyebut selisihnya.
- **Semua angka turunan dihitung di tool** (selisih, persen, rata-rata, total hasil pencarian) supaya model
  tidak berhitung sendiri. Periode berjalan ditandai di label dan dibandingkan juga sampai hari yang sama.
- **Logika billing, investasi, gajian, dan proyeksi di-copy** dari `client/src/lib/` (`paylater.js`,
  `installments.js`, `investment.js`, `recurring.js`, `payday.js`, sebagian `selectors.js`) ke `src/`, karena MCP
  tak bisa meng-`import` file client. Kalau aturan aslinya berubah, **sinkronkan file ini secara manual**.
- **Hari libur** untuk aturan gajian diambil dari API yang sama dengan web (`src/holidays.js`, cache di memori);
  kalau gagal, `get_cashflow_forecast` menyebutnya dan gajian hanya dimajukan dari weekend.
- **Investasi = mark-to-market**, bukan bunga. Untung/rugi = selisih nilai pasar setelah
  dikoreksi aliran dana (setor/tarik). Setor/tarik otomatis membuat transfer cash agar saldo akurat.
- **Saldo & laporan dihitung di sisi MCP** dari `/api/bootstrap` (backend tidak diubah).
- Balasan tool sudah berformat teks Bahasa Indonesia + Rupiah, siap diteruskan ke chat.

## Struktur

```
src/
├── index.js          entry: McpServer + register tools + stdio
├── client.js         OrkayClient (login, token cache, retry 401, bootstrap cache)
├── resolve.js        fuzzy nama → ID
├── util.js           parseAmount ("25rb"/"1,2jt"), resolveDate, safeTool
├── format.js         Rupiah, selisih/persen & tanggal (Bahasa Indonesia)
├── range.js          rentang tanggal (preset, period, from/to) + periode pembanding
├── analytics.js      definisi angka, total, rincian, ember waktu
├── balances.js       kalkulasi saldo (juga per tanggal) & kekayaan + nilai investasi (port dari DataContext)
├── selectors.js      COPY tren kekayaan bersih & proyeksi gajian (dari client selectors)
├── payday.js         COPY tanggal gajian efektif (A1)
├── holidays.js       hari libur nasional (API yang sama dengan web)
├── investment.js     COPY kalkulasi investasi mark-to-market (dari server/lib)
├── paylater.js       COPY billing cycle (A1)
├── installments.js   COPY jadwal cicilan (A1)
├── recurring.js      COPY logic recurring (A1)
└── tools/            transactions, accounts, bills, reports, planning, master, recurring, investments
test/
├── range.test.js     rentang tanggal & periode pembanding (node --test, tanpa server)
├── smoke.js          list + panggil tool read-only
├── write.js          test add_expense/add_transfer + error handling
└── batch2.js         test cicilan/recurring/budget tools
```

## Backlog (belum di-expose ke MCP)

Fungsi ini didukung backend tapi belum ada tool-nya — jarang dilakukan via chat,
biasanya diatur di web app. Tambahkan bila perlu:

- **Akun**: `add_account`, `update_account`, `delete_account` (`POST/PUT/DELETE /accounts`)
- **Income source**: `add/delete_income_source` (`/income-sources`)
- **Kategori**: `update_category`, `delete_category` (`PUT/DELETE /categories`)
- **Settings**: `update_settings` — payDay/theme/currency (`/settings`); payDay sudah dipakai `get_cashflow_forecast`
- **Cicilan**: `update_installment`, `delete_installment` (`PUT/DELETE /installments/:id`)
