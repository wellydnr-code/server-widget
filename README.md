# Server Widget (Scriptable) untuk iPhone

Widget Home Screen ala panel monitor: CPU, RAM, suhu, disk, Docker, services,
backup aaPanel, kesehatan NVMe, jumlah update, kernel, trafik jaringan, dan heartbeat.

```
server-widget/
├── ServerWidget.js            -> script untuk app Scriptable (iPhone)
├── server/install-srvstat.sh  -> installer server (sudah berisi srvstat.py)
├── server/srvstat.py          -> source agen (buat dibaca/diedit, opsional)
└── preview-large.png          -> gambaran tampilan
```

Cara kerjanya: `srvstat.py` jalan di server sebagai service kecil (Python bawaan,
tanpa pip), terus ngasih data JSON. Widget Scriptable ambil data itu tiap iOS refresh widget.

---

## ⚡ Install cepat

**Server** (aaPanel → Terminal), satu perintah:
```bash
curl -fsSL https://raw.githubusercontent.com/wellydnr-code/server-widget/main/server/install-srvstat.sh -o /root/install-srvstat.sh && bash /root/install-srvstat.sh
```

**iPhone** (Scriptable → **+** → paste baris-baris ini → ▶ sekali):
```js
const src = "https://raw.githubusercontent.com/wellydnr-code/server-widget/main/ServerWidget.js"
let fm = FileManager.local()
try { if (FileManager.iCloud().isFileStoredIniCloud(module.filename)) fm = FileManager.iCloud() } catch (e) {}
fm.writeString(module.filename.replace(/[^\/]+$/, "") + "ServerWidget.js", await new Request(src).loadString())
Script.complete()
```
Setelah itu script `ServerWidget` muncul di Scriptable (kalau belum, tutup lalu buka lagi app-nya).
Buka, isi `url` & `token` di `CONFIG`, lalu pasang widget ukuran **Large**.

> Jalankan ulang script di atas kalau mau update ke versi terbaru
> (URL & token perlu diisi lagi).

![preview](preview-large.png)

---

## 1. Pasang agen di server

1. Upload `server/install-srvstat.sh` ke server, misal lewat **aaPanel → Files** ke `/root/`.
   (Bisa juga: aaPanel → Files → New File → paste isinya → simpan sebagai `install-srvstat.sh`.)
2. Buka **aaPanel → Terminal** (atau SSH), jalankan:
   ```bash
   bash /root/install-srvstat.sh
   ```
3. Di akhir, installer nampilin **URL** dan **TOKEN**. Catat dua-duanya.
4. Opsional, biar kartu **NVME** (wear %) keisi:
   ```bash
   apt install -y smartmontools      # Ubuntu/Debian
   ```

### Biar bisa diakses dari iPhone (pilih salah satu)

- **A. Buka port (paling gampang)**: aaPanel → **Security** → tambah port `8899`.
  Kalau VPS, buka juga di firewall provider-nya. URL: `http://IP_SERVER:8899/stats`
- **B. HTTPS lewat domain (paling rapi)**: aaPanel → Website → Add site
  (mis. `stats.domainmu.com`) → **Reverse Proxy** ke `http://127.0.0.1:8899` → aktifkan SSL.
  Lalu di `/etc/srvstat/config.json` set `"bind": "127.0.0.1"` dan
  `systemctl restart srvstat`. URL: `https://stats.domainmu.com/stats`
- **C. Server di rumah / di belakang NAT**: pasang **Tailscale** di server dan iPhone,
  pakai URL `http://100.x.x.x:8899/stats` (IP Tailscale server).

---

## 2. Pasang widget di iPhone

1. Install **Scriptable** dari App Store (gratis).
2. Buka Scriptable → tombol **+** → paste seluruh isi `ServerWidget.js`.
   Ganti nama script jadi `ServerWidget`.
3. Di bagian `CONFIG` paling atas, isi:
   ```js
   url: "http://IP_SERVER:8899/stats",   // dari installer
   token: "TOKEN_DARI_INSTALLER",
   openUrl: "https://ip:port/xxxx",      // opsional: dibuka saat widget di-tap (URL aaPanel)
   ```
   Selama `url` masih berisi `IP_SERVER`, widget nampilin **data contoh**
   (tulisan `demo` warna oranye di pojok kanan atas).
4. Tekan ▶ buat preview.
5. Home Screen → tahan layar → **+** (Edit → Add Widget) → cari **Scriptable** → pilih ukuran
   **Large** → Add Widget.
6. Tahan widget-nya → **Edit Widget** → Script: `ServerWidget`.
   When Interacting: `Open URL` atau `Run Script`.

Ukuran **Medium** (CPU/RAM/Disk + footer) dan **Small** (ringkasan) juga bisa.

**Banyak server?** Duplikat widget, lalu isi **Parameter** di Edit Widget:
`https://url-server-2/stats|TOKEN2` atau JSON `{"url":"...","token":"...","name":"emilia"}`.

---

## 3. Atur isi widget (`/etc/srvstat/config.json`)

Setelah mengedit, jalankan `systemctl restart srvstat`.

| Kunci | Fungsi | Contoh |
|---|---|---|
| `hostname` | Nama yang tampil (kosong = hostname server) | `"emilia"` |
| `extra_mounts` | Disk tambahan di bawah ring DISK (yang paling penuh yang tampil) | `{"nime": "/mnt/nime"}` |
| `services` | `"auto"` atau list manual | lihat di bawah |
| `backups` | `[nama, folder, maks umur jam]` buat status "fresh" | `["Database", "/www/backup/database", 26]` |
| `nvme_device` | Device NVMe (kosong = `/dev/nvme0`) | `"/dev/nvme1"` |
| `net_ifaces` | Interface yang dihitung trafiknya (kosong = otomatis) | `["eth0"]` |
| `port` / `bind` | Port dan alamat listen | `8899` / `"127.0.0.1"` |

Contoh `services` manual (cukup salah satu cek lolos, dipisah `|`):
```json
"services": [
  ["nginx",   "proc:nginx"],
  ["mysql",   "proc:mysqld|proc:mariadbd|port:3306"],
  ["php-fpm", "proc:php-fpm"],
  ["docker",  "proc:dockerd"],
  ["aaPanel", "proc:BT-Panel|panelport"],
  ["ssh",     "port:22"]
]
```
Jenis cek: `proc:NAMA`, `cmd:TEKS`, `port:N`, `systemd:UNIT`, `panelport`.

---

## Arti tampilan

- **Titik di samping nama**: hijau = aman, oranye = ada yang perlu dicek (disk ≥ 90%,
  RAM ≥ 90%, suhu ≥ 80°C, service mati, backup basi), merah = server nggak bisa dihubungi.
- **Header**: ping (ms), uptime, jam terakhir data berhasil diambil.
- **CPU**: grafik 30 menit terakhir. **TEMP**: titik-titik = riwayat suhu.
- **DOCKER**: 4 container dengan RAM terbesar (CPU %, bar RAM, ukuran RAM).
- **BACKUPS**: backup terbaru di tiap folder aaPanel; "fresh" kalau lebih baru dari batas jam.
- **Footer**: jumlah update paket, versi kernel, trafik ↓/↑, heartbeat (umur data agen).

Kalau server nggak bisa dihubungi, widget nampilin data terakhir yang tersimpan,
dengan tanda **offline** merah.

> Catatan: iOS yang ngatur kapan widget refresh (biasanya tiap 5–15 menit), jadi datanya
> nggak real-time per detik. Jam ↻ di header nunjukin kapan terakhir di-refresh.

---

## Troubleshooting

```bash
systemctl status srvstat                       # status service
journalctl -u srvstat -n 50 --no-pager         # log
python3 /opt/srvstat/srvstat.py --once         # lihat semua data sekali (JSON)
curl -H "X-Token: TOKEN" http://127.0.0.1:8899/stats   # tes endpoint
bash install-srvstat.sh uninstall              # hapus
```

- Widget bilang **Token salah (401)**: cek token di CONFIG sama dengan di `/etc/srvstat/config.json`.
- **The request timed out**: port belum dibuka / IP salah / server di belakang NAT (pakai opsi C).
- **TEMP "–"**: VPS biasanya nggak punya sensor suhu, itu normal.
- **NVME n/a**: install `smartmontools`, atau server-nya memang nggak pakai NVMe.
- **Docker error**: pastikan `docker ps` jalan sebagai root.
