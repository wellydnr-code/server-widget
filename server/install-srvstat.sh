#!/usr/bin/env bash
# Installer srvstat (all-in-one): agen statistik server untuk widget Scriptable iPhone.
# File ini sudah berisi srvstat.py, jadi cukup file ini saja yang di-upload ke server.
#   bash install-srvstat.sh              -> pasang / update (port default 8899)
#   PORT=9000 bash install-srvstat.sh    -> pakai port lain
#   bash install-srvstat.sh uninstall    -> hapus
set -euo pipefail

APP_DIR=/opt/srvstat
CFG_DIR=/etc/srvstat
CFG=$CFG_DIR/config.json
UNIT=/etc/systemd/system/srvstat.service
PORT="${PORT:-8899}"

if [ "$(id -u)" -ne 0 ]; then
  echo "Jalankan sebagai root: sudo bash install-srvstat.sh"; exit 1
fi

if [ "${1:-}" = "uninstall" ]; then
  systemctl disable --now srvstat 2>/dev/null || true
  rm -f "$UNIT"; systemctl daemon-reload
  rm -rf "$APP_DIR"
  echo "srvstat dihapus. Config masih ada di $CFG (hapus manual kalau mau)."
  exit 0
fi

PY="$(command -v python3 || true)"
if [ -z "$PY" ]; then
  echo "python3 tidak ditemukan. Install dulu: apt install -y python3  (atau dnf install -y python3)"; exit 1
fi

install -d -m 755 "$APP_DIR" "$CFG_DIR"
cat > "$APP_DIR/srvstat.py" <<'SRVSTAT_PY_EOF'
#!/usr/bin/env python3
"""
srvstat - agen kecil yang menyediakan statistik server dalam bentuk JSON
untuk widget Scriptable di iPhone.

Cuma pakai standard library Python 3.6+, tanpa pip install.

  python3 srvstat.py            -> jalankan server HTTP (default port 8899)
  python3 srvstat.py --once     -> kumpulkan data sekali lalu print JSON (buat tes)

Konfigurasi dibaca dari /etc/srvstat/config.json (atau path di env SRVSTAT_CONFIG).
Endpoint:
  GET /stats   -> JSON statistik (butuh token: header "X-Token: <token>" atau ?token=)
  GET /health  -> "ok" (tanpa token)
"""
import glob
import hmac
import json
import os
import platform
import re
import shutil
import socket
import subprocess
import sys
import threading
import time
from http.server import BaseHTTPRequestHandler, HTTPServer
from socketserver import ThreadingMixIn
from urllib.parse import parse_qs, urlparse

VERSION = 1

DEFAULTS = {
    "bind": "0.0.0.0",
    "port": 8899,
    "token": "",
    # Nama yang tampil di widget. Kosong = hostname server.
    "hostname": "",
    "panel_name": "aaPanel",
    # Kosong = deteksi otomatis dari /www/server/panel.
    "panel_version": "",
    # Disk tambahan yang mau ditampilkan di kartu DISK, contoh {"nime": "/mnt/nime"}
    "extra_mounts": {},
    # "auto" = deteksi nginx/mysql/php-fpm/docker/aaPanel/ssh/redis otomatis.
    # Atau list manual: [["nginx", "proc:nginx"], ["mysql", "port:3306"], ...]
    # Jenis cek (boleh digabung pakai "|", cukup salah satu yang lolos):
    #   proc:NAMA      proses dengan nama itu jalan (cocok awalan, mis. php-fpm8.1)
    #   cmd:TEKS       ada proses yang command line-nya mengandung TEKS
    #   port:N         port TCP N di 127.0.0.1 bisa dikoneksi
    #   systemd:UNIT   systemctl is-active UNIT == active
    #   panelport      port panel aaPanel (dibaca dari data/port.pl)
    "services": "auto",
    # [nama, folder, maksimal umur dalam jam supaya dianggap "fresh"]
    "backups": [
        ["Database", "/www/backup/database", 26],
        ["Site", "/www/backup/site", 26],
        ["Panel", "/www/backup/panel", 26],
    ],
    # Kosong = otomatis /dev/nvme0. Butuh smartctl (smartmontools) atau nvme-cli.
    "nvme_device": "",
    "docker_top": 4,
    # Kosong = semua interface kecuali lo/docker/veth/br-/tailscale/wg dll.
    "net_ifaces": [],
    "updates_interval_min": 180,
}

AAPANEL_DIR = "/www/server/panel"
HISTORY_POINTS = 60          # 60 titik x 30 detik = 30 menit
HISTORY_STEP = 30            # detik
SAMPLE_STEP = 5              # detik


# ----------------------------------------------------------------- utilitas

def log(*a):
    print("[srvstat]", *a, file=sys.stderr, flush=True)


def read_file(path, default=None):
    try:
        with open(path, "r") as f:
            return f.read()
    except Exception:
        return default


def run(cmd, timeout=20):
    """Jalankan perintah, kembalikan (returncode, stdout, stderr). Tidak pernah raise."""
    try:
        p = subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
                           universal_newlines=True, timeout=timeout)
        return p.returncode, p.stdout, p.stderr
    except Exception as e:
        return -1, "", str(e)


def load_config():
    path = os.environ.get("SRVSTAT_CONFIG", "/etc/srvstat/config.json")
    cfg = dict(DEFAULTS)
    if os.path.exists(path):
        try:
            with open(path) as f:
                user = json.load(f)
            cfg.update(user)
        except Exception as e:
            log("Gagal baca config", path, ":", e)
            sys.exit(1)
    if os.environ.get("SRVSTAT_TOKEN"):
        cfg["token"] = os.environ["SRVSTAT_TOKEN"]
    if os.environ.get("SRVSTAT_PORT"):
        cfg["port"] = int(os.environ["SRVSTAT_PORT"])
    return cfg


def round1(x):
    return None if x is None else round(float(x), 1)


# ----------------------------------------------------------------- pembaca /proc

def read_cpu_times():
    line = read_file("/proc/stat", "").split("\n", 1)[0]
    parts = [int(x) for x in line.split()[1:]]
    while len(parts) < 8:
        parts.append(0)
    idle = parts[3] + parts[4]                 # idle + iowait
    total = sum(parts[:8])                     # tanpa guest (sudah termasuk di user)
    return total, idle


def cpu_pct(prev, cur):
    dt = cur[0] - prev[0]
    di = cur[1] - prev[1]
    if dt <= 0:
        return 0.0
    return max(0.0, min(100.0, 100.0 * (1.0 - di / dt)))


SKIP_IFACE = re.compile(r"^(lo|docker|veth|br-|virbr|vnet|tailscale|wg|zt|cni|flannel|kube|tun|tap|dummy)")


def read_net(ifaces):
    rx = tx = 0
    for line in read_file("/proc/net/dev", "").splitlines()[2:]:
        if ":" not in line:
            continue
        name, data = line.split(":", 1)
        name = name.strip()
        if ifaces:
            if name not in ifaces:
                continue
        elif SKIP_IFACE.match(name):
            continue
        f = data.split()
        if len(f) >= 9:
            rx += int(f[0])
            tx += int(f[8])
    return rx, tx


def read_mem():
    info = {}
    for line in read_file("/proc/meminfo", "").splitlines():
        k, _, v = line.partition(":")
        try:
            info[k.strip()] = int(v.split()[0]) * 1024
        except Exception:
            pass
    total = info.get("MemTotal", 0)
    avail = info.get("MemAvailable")
    if avail is None:
        avail = info.get("MemFree", 0) + info.get("Buffers", 0) + info.get("Cached", 0)
    used = max(0, total - avail)
    swap_total = info.get("SwapTotal", 0)
    swap_used = max(0, swap_total - info.get("SwapFree", 0))
    return {
        "total": total, "used": used,
        "pct": round1(100.0 * used / total) if total else None,
        "swap_total": swap_total, "swap_used": swap_used,
    }


def disk_usage(path):
    try:
        st = os.statvfs(path)
    except Exception:
        return None
    total = st.f_blocks * st.f_frsize
    used = (st.f_blocks - st.f_bfree) * st.f_frsize
    avail = st.f_bavail * st.f_frsize
    denom = used + avail
    return {
        "mount": path, "total": total, "used": used, "free": avail,
        "pct": round1(100.0 * used / denom) if denom else None,
    }


def read_uptime():
    try:
        return int(float(read_file("/proc/uptime", "0").split()[0]))
    except Exception:
        return None


CPU_SENSORS = ("coretemp", "k10temp", "zenpower", "cpu_thermal", "cpu-thermal",
               "soc_thermal", "soc-thermal", "x86_pkg_temp", "cpu")
CPU_LABELS = ("Package id 0", "Tctl", "Tdie", "CPU", "Physical id 0")


def _hwmon_temp(hw):
    """Ambil suhu paling representatif dari satu folder hwmon."""
    best = None
    temps = []
    for inp in sorted(glob.glob(os.path.join(hw, "temp*_input"))):
        try:
            v = int(read_file(inp, "").strip()) / 1000.0
        except Exception:
            continue
        if v <= -50 or v > 150:
            continue
        label = (read_file(inp.replace("_input", "_label"), "") or "").strip()
        temps.append(v)
        if label in CPU_LABELS and best is None:
            best = v
        if label == "Composite" and best is None:   # NVMe
            best = v
    if best is None and temps:
        best = temps[0]
    return best


def read_temps():
    cpu = nvme = None
    for hw in sorted(glob.glob("/sys/class/hwmon/hwmon*")):
        name = (read_file(os.path.join(hw, "name"), "") or "").strip()
        if cpu is None and name in CPU_SENSORS:
            cpu = _hwmon_temp(hw)
        elif nvme is None and name == "nvme":
            nvme = _hwmon_temp(hw)
    if cpu is None:
        zones = {}
        for z in glob.glob("/sys/class/thermal/thermal_zone*"):
            t = (read_file(os.path.join(z, "type"), "") or "").strip()
            try:
                zones[t] = int(read_file(os.path.join(z, "temp"), "").strip()) / 1000.0
            except Exception:
                pass
        for t in ("x86_pkg_temp", "cpu-thermal", "cpu_thermal", "soc-thermal", "soc_thermal", "acpitz"):
            if t in zones and -50 < zones[t] < 150:
                cpu = zones[t]
                break
    return round1(cpu), round1(nvme)


def process_names():
    comms, cmds = set(), []
    for pid in os.listdir("/proc"):
        if not pid.isdigit():
            continue
        c = read_file("/proc/%s/comm" % pid)
        if c:
            comms.add(c.strip())
        cl = read_file("/proc/%s/cmdline" % pid)
        if cl:
            cmds.append(cl.replace("\0", " "))
    return comms, cmds


def port_open(port, host="127.0.0.1", timeout=1.0):
    try:
        with socket.create_connection((host, int(port)), timeout=timeout):
            return True
    except Exception:
        return False


def aapanel_port():
    p = (read_file(os.path.join(AAPANEL_DIR, "data/port.pl"), "") or "").strip()
    return int(p) if p.isdigit() else None


def detect_panel_version():
    candidates = [
        os.path.join(AAPANEL_DIR, "class/common.py"),
        os.path.join(AAPANEL_DIR, "BTPanel/__init__.py"),
        os.path.join(AAPANEL_DIR, "class/public.py"),
    ]
    pats = [re.compile(r"g\.version\s*=\s*['\"](\d+(?:\.\d+)+)['\"]"),
            re.compile(r"\bversion\s*=\s*['\"](\d+\.\d+\.\d+)['\"]")]
    for pat in pats:
        for c in candidates:
            txt = read_file(c)
            if txt:
                m = pat.search(txt)
                if m:
                    return m.group(1)
    return ""


def auto_services():
    w = shutil.which
    out = []
    if os.path.isdir(AAPANEL_DIR):
        out.append(["aaPanel", "proc:BT-Panel|cmd:/www/server/panel/BT-Panel|panelport"])
    if os.path.exists("/www/server/nginx/sbin/nginx") or w("nginx"):
        out.append(["nginx", "proc:nginx"])
    if os.path.isdir("/www/server/apache") or w("apache2") or w("httpd"):
        out.append(["apache", "proc:httpd|proc:apache2"])
    if os.path.exists("/www/server/mysql/bin/mysqld") or w("mysqld") or w("mariadbd"):
        out.append(["mysql", "proc:mysqld|proc:mariadbd|port:3306"])
    if glob.glob("/www/server/php/*/sbin/php-fpm") or glob.glob("/usr/sbin/php-fpm*"):
        out.append(["php-fpm", "proc:php-fpm"])
    if w("dockerd") or os.path.exists("/var/run/docker.sock"):
        out.append(["docker", "proc:dockerd"])
    if os.path.isdir("/www/server/redis") or w("redis-server"):
        out.append(["redis", "proc:redis-server|port:6379"])
    if w("sshd") or os.path.exists("/usr/sbin/sshd"):
        out.append(["ssh", "proc:sshd|systemd:ssh.socket|systemd:ssh|systemd:sshd|port:22"])
    return out


def check_service(spec, comms, cmds):
    for alt in str(spec).split("|"):
        kind, _, arg = alt.strip().partition(":")
        kind = kind.strip().lower()
        arg = arg.strip()
        if kind == "proc":
            if any(c == arg or c.startswith(arg) for c in comms):
                return True
        elif kind == "cmd":
            if any(arg in c for c in cmds):
                return True
        elif kind == "port":
            if port_open(arg):
                return True
        elif kind == "systemd":
            rc, out, _ = run(["systemctl", "is-active", arg], timeout=5)
            if out.strip() == "active":
                return True
        elif kind == "panelport":
            p = aapanel_port()
            if p and port_open(p):
                return True
    return False


SIZE_UNITS = {"b": 1, "kb": 1e3, "mb": 1e6, "gb": 1e9, "tb": 1e12,
              "kib": 1024, "mib": 1024 ** 2, "gib": 1024 ** 3, "tib": 1024 ** 4}


def parse_size(s):
    m = re.match(r"\s*([\d.]+)\s*([a-zA-Z]*)", s or "")
    if not m:
        return 0
    return int(float(m.group(1)) * SIZE_UNITS.get(m.group(2).lower(), 1))


def newest_mtime(path, limit=50000):
    newest = None
    n = 0
    if not os.path.isdir(path):
        return None
    for root, dirs, files in os.walk(path):
        for fn in files:
            n += 1
            if n > limit:
                return newest
            try:
                m = os.path.getmtime(os.path.join(root, fn))
            except Exception:
                continue
            if newest is None or m > newest:
                newest = m
    return newest


# ----------------------------------------------------------------- kolektor

class Collector(object):
    def __init__(self, cfg):
        self.cfg = cfg
        self.lock = threading.Lock()
        self.hostname = cfg.get("hostname") or socket.gethostname().split(".")[0]
        self.panel_version = cfg.get("panel_version") or detect_panel_version()
        svc = cfg.get("services")
        self.services_cfg = auto_services() if svc in (None, "auto") else svc
        self.ifaces = cfg.get("net_ifaces") or []

        self.last_tick = 0.0
        self.cpu_now = 0.0
        self.net_rx = 0.0
        self.net_tx = 0.0
        self.temp_cpu = None
        self.temp_nvme = None
        self.cpu_hist = []
        self.temp_hist = []

        self.docker = None
        self.services = None
        self.backups = None
        self.nvme = None
        self.updates = None

        self._prev_cpu = read_cpu_times()
        self._hist_cpu = self._prev_cpu
        self._prev_net = (time.time(), read_net(self.ifaces))
        self._hist_at = time.time()

    # --- sampel cepat (tiap 5 detik)
    def sample(self):
        now = time.time()
        cur = read_cpu_times()
        net = read_net(self.ifaces)
        t_cpu, t_nvme = read_temps()
        with self.lock:
            self.cpu_now = cpu_pct(self._prev_cpu, cur)
            pt, pn = self._prev_net
            dt = max(0.001, now - pt)
            self.net_rx = max(0.0, (net[0] - pn[0]) / dt)
            self.net_tx = max(0.0, (net[1] - pn[1]) / dt)
            self.temp_cpu, self.temp_nvme = t_cpu, t_nvme
            if now - self._hist_at >= HISTORY_STEP or not self.cpu_hist:
                self.cpu_hist.append(round1(cpu_pct(self._hist_cpu, cur)) if self.cpu_hist else round1(self.cpu_now))
                self.cpu_hist = self.cpu_hist[-HISTORY_POINTS:]
                t = t_cpu if t_cpu is not None else t_nvme
                if t is not None:
                    self.temp_hist.append(t)
                    self.temp_hist = self.temp_hist[-HISTORY_POINTS:]
                self._hist_cpu = cur
                self._hist_at = now
            self._prev_cpu = cur
            self._prev_net = (now, net)
            self.last_tick = now

    # --- docker (tiap 30 detik)
    def collect_docker(self):
        if not shutil.which("docker"):
            return {"available": False}
        rc, out, err = run(["docker", "ps", "-a", "--format", "{{.Names}}\t{{.Status}}"], timeout=15)
        if rc != 0:
            return {"available": False, "error": (err or "docker ps gagal").strip()[:120]}
        total = running = 0
        for line in out.splitlines():
            if not line.strip():
                continue
            total += 1
            parts = line.split("\t")
            if len(parts) > 1 and parts[1].startswith("Up"):
                running += 1
        top = []
        if running:
            rc, out, err = run(["docker", "stats", "--no-stream", "--format",
                                "{{.Name}}\t{{.CPUPerc}}\t{{.MemUsage}}\t{{.MemPerc}}"], timeout=40)
            if rc == 0:
                for line in out.splitlines():
                    p = line.split("\t")
                    if len(p) < 4:
                        continue
                    try:
                        cpu = float(p[1].strip().rstrip("%") or 0)
                    except ValueError:
                        cpu = 0.0
                    try:
                        mem_pct = float(p[3].strip().rstrip("%") or 0)
                    except ValueError:
                        mem_pct = 0.0
                    top.append({"name": p[0].strip(), "cpu": round(cpu, 1),
                                "mem": parse_size(p[2].split("/")[0]), "mem_pct": round(mem_pct, 1)})
                top.sort(key=lambda c: c["mem"], reverse=True)
        return {"available": True, "running": running, "total": total,
                "top": top[:int(self.cfg.get("docker_top", 4))]}

    # --- services (tiap 30 detik)
    def collect_services(self):
        comms, cmds = process_names()
        items = []
        for entry in self.services_cfg:
            try:
                name, spec = entry[0], entry[1]
            except Exception:
                continue
            items.append({"name": name, "up": check_service(spec, comms, cmds)})
        up = sum(1 for i in items if i["up"])
        return {"up": up, "total": len(items),
                "down": [i["name"] for i in items if not i["up"]], "items": items}

    # --- backup (tiap 5 menit)
    def collect_backups(self):
        out = []
        now = time.time()
        for entry in self.cfg.get("backups") or []:
            try:
                name, path = entry[0], entry[1]
                max_h = float(entry[2]) if len(entry) > 2 else 26.0
            except Exception:
                continue
            last = newest_mtime(path)
            age = int(now - last) if last else None
            out.append({"name": name, "last": int(last) if last else None, "age": age,
                        "fresh": bool(age is not None and age <= max_h * 3600), "max_age_h": max_h})
        return out

    # --- kesehatan NVMe (tiap 10 menit)
    def collect_nvme(self):
        dev = self.cfg.get("nvme_device")
        if not dev:
            for d in ("/dev/nvme0", "/dev/nvme0n1"):
                if os.path.exists(d):
                    dev = d
                    break
        if not dev:
            return None
        res = {"device": dev, "wear": None, "temp": None, "spare": None, "written_tb": None}
        if shutil.which("smartctl"):
            rc, out, err = run(["smartctl", "-j", "-A", dev], timeout=20)
            try:
                j = json.loads(out)
                lg = j.get("nvme_smart_health_information_log") or {}
                res["wear"] = lg.get("percentage_used")
                res["spare"] = lg.get("available_spare")
                t = (j.get("temperature") or {}).get("current", lg.get("temperature"))
                res["temp"] = t
                if lg.get("data_units_written") is not None:
                    res["written_tb"] = round(lg["data_units_written"] * 512000 / 1e12, 2)
            except Exception:
                pass
        if res["wear"] is None and shutil.which("nvme"):
            rc, out, err = run(["nvme", "smart-log", dev, "-o", "json"], timeout=20)
            try:
                j = json.loads(out)
                res["wear"] = j.get("percent_used", j.get("percentage_used"))
                res["spare"] = j.get("avail_spare", j.get("available_spare"))
                t = j.get("temperature")
                if isinstance(t, (int, float)):
                    res["temp"] = round(t - 273.15) if t > 200 else t
                duw = j.get("data_units_written")
                if isinstance(duw, (int, float)):
                    res["written_tb"] = round(duw * 512000 / 1e12, 2)
            except Exception:
                pass
        if res["wear"] is None and res["temp"] is None:
            res["error"] = "pasang smartmontools atau nvme-cli"
        return res

    # --- jumlah update paket (default tiap 3 jam)
    def collect_updates(self):
        if os.path.exists("/usr/lib/update-notifier/apt-check"):
            rc, out, err = run(["/usr/lib/update-notifier/apt-check"], timeout=120)
            m = re.match(r"\s*(\d+);(\d+)", err or out or "")
            if m:
                return int(m.group(1))
        if shutil.which("apt-get"):
            rc, out, err = run(["apt-get", "-s", "-o", "Debug::NoLocking=true", "upgrade"], timeout=120)
            if rc == 0:
                return sum(1 for l in out.splitlines() if l.startswith("Inst "))
        for mgr in ("dnf", "yum"):
            if shutil.which(mgr):
                rc, out, err = run([mgr, "-q", "check-update"], timeout=180)
                if rc in (0, 100):
                    n = 0
                    for l in out.splitlines():
                        if l.startswith("Obsoleting"):
                            break
                        if re.match(r"^\S+\.\S+\s+\S+\s+\S+\s*$", l):
                            n += 1
                    return n
        if shutil.which("apk"):
            rc, out, err = run(["apk", "-u", "list"], timeout=60)
            if rc == 0:
                return sum(1 for l in out.splitlines() if l.strip())
        return None

    def refresh_slow(self, what):
        fn = getattr(self, "collect_" + what)
        try:
            val = fn()
        except Exception as e:
            log("collect_%s error: %s" % (what, e))
            return
        with self.lock:
            setattr(self, what, val)

    def snapshot(self):
        now = time.time()
        with self.lock:
            cpu_hist = list(self.cpu_hist)
            temp_hist = list(self.temp_hist)
            d = {
                "cpu_now": self.cpu_now, "rx": self.net_rx, "tx": self.net_tx,
                "t_cpu": self.temp_cpu, "t_nvme": self.temp_nvme, "tick": self.last_tick,
                "docker": self.docker, "services": self.services, "backups": self.backups,
                "nvme": self.nvme, "updates": self.updates,
            }
        extra = []
        for label, path in (self.cfg.get("extra_mounts") or {}).items():
            u = disk_usage(path) if os.path.isdir(path) else None
            if u:
                u["label"] = label
                extra.append(u)
        nvme = d["nvme"]
        if nvme is not None and d["t_nvme"] is not None:
            nvme = dict(nvme)
            nvme["temp"] = d["t_nvme"]
        try:
            load = [round(x, 2) for x in os.getloadavg()]
        except Exception:
            load = None
        rel = platform.release()
        # backup: hitung ulang umur supaya akurat walau data dikumpulkan beberapa menit lalu
        backups = []
        for b in d["backups"] or []:
            b = dict(b)
            if b.get("last"):
                b["age"] = int(now - b["last"])
                b["fresh"] = b["age"] <= b.get("max_age_h", 26) * 3600
            backups.append(b)
        return {
            "v": VERSION,
            "host": self.hostname,
            "panel": {"name": self.cfg.get("panel_name") or "", "version": self.panel_version},
            "time": int(now),
            "uptime": read_uptime(),
            "heartbeat": round(now - d["tick"], 1) if d["tick"] else None,
            "cpu": {"pct": round1(d["cpu_now"]), "cores": os.cpu_count(), "load": load,
                    "history": cpu_hist, "history_step": HISTORY_STEP},
            "mem": read_mem(),
            "temp": {"cpu": d["t_cpu"], "nvme": d["t_nvme"], "history": temp_hist},
            "disk": {"root": disk_usage("/"), "extra": extra},
            "docker": d["docker"],
            "services": d["services"],
            "backups": backups,
            "nvme": nvme,
            "updates": d["updates"],
            "kernel": rel.split("-")[0],
            "kernel_full": rel,
            "net": {"rx": round(d["rx"], 1), "tx": round(d["tx"], 1)},
        }

    def collect_all_once(self):
        """Dipakai mode --once: isi semua data secara sinkron."""
        time.sleep(1)
        self.sample()
        for w in ("docker", "services", "backups", "nvme", "updates"):
            self.refresh_slow(w)

    def start(self):
        def fast_loop():
            while True:
                try:
                    self.sample()
                except Exception as e:
                    log("sample error:", e)
                time.sleep(SAMPLE_STEP)

        def slow_loop(what, every):
            while True:
                self.refresh_slow(what)
                time.sleep(every)

        upd = max(10, int(self.cfg.get("updates_interval_min", 180))) * 60
        jobs = [("docker", 30), ("services", 30), ("backups", 300), ("nvme", 600), ("updates", upd)]
        threading.Thread(target=fast_loop, daemon=True).start()
        for what, every in jobs:
            threading.Thread(target=slow_loop, args=(what, every), daemon=True).start()


# ----------------------------------------------------------------- HTTP

class ThreadingHTTPServer(ThreadingMixIn, HTTPServer):
    daemon_threads = True
    allow_reuse_address = True


def make_handler(collector, token):
    class Handler(BaseHTTPRequestHandler):
        server_version = "srvstat/%d" % VERSION

        def log_message(self, fmt, *args):
            pass

        def _send(self, code, body, ctype="application/json"):
            data = body if isinstance(body, bytes) else body.encode("utf-8")
            self.send_response(code)
            self.send_header("Content-Type", ctype + "; charset=utf-8")
            self.send_header("Cache-Control", "no-store")
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)

        def do_GET(self):
            u = urlparse(self.path)
            if u.path == "/health":
                return self._send(200, "ok", "text/plain")
            if u.path not in ("/", "/stats"):
                return self._send(404, json.dumps({"error": "not found"}))
            given = self.headers.get("X-Token", "")
            auth = self.headers.get("Authorization", "")
            if not given and auth.lower().startswith("bearer "):
                given = auth[7:].strip()
            if not given:
                given = (parse_qs(u.query).get("token") or [""])[0]
            if not hmac.compare_digest(given.encode(), token.encode()):
                return self._send(401, json.dumps({"error": "token salah"}))
            self._send(200, json.dumps(collector.snapshot(), separators=(",", ":")))

    return Handler


def main():
    cfg = load_config()
    col = Collector(cfg)
    if "--once" in sys.argv:
        col.collect_all_once()
        print(json.dumps(col.snapshot(), indent=2))
        return
    token = str(cfg.get("token") or "")
    if len(token) < 8:
        log("Token belum di-set (minimal 8 karakter). Isi \"token\" di /etc/srvstat/config.json")
        sys.exit(2)
    col.start()
    srv = ThreadingHTTPServer((cfg["bind"], int(cfg["port"])), make_handler(col, token))
    log("listening on %s:%s  host=%s  panel=%s %s  services=%s" % (
        cfg["bind"], cfg["port"], col.hostname, cfg.get("panel_name"), col.panel_version,
        ",".join(s[0] for s in col.services_cfg)))
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main()
SRVSTAT_PY_EOF
chmod 755 "$APP_DIR/srvstat.py"

if [ ! -f "$CFG" ]; then
  TOKEN="$("$PY" -c 'import secrets; print(secrets.token_hex(16))')"
  cat > "$CFG" <<EOF
{
  "port": $PORT,
  "token": "$TOKEN",
  "hostname": "",
  "panel_name": "aaPanel",
  "extra_mounts": {},
  "services": "auto",
  "backups": [
    ["Database", "/www/backup/database", 26],
    ["Site", "/www/backup/site", 26],
    ["Panel", "/www/backup/panel", 26]
  ]
}
EOF
  chmod 600 "$CFG"
  echo "Config baru dibuat: $CFG"
else
  echo "Config lama dipakai: $CFG"
fi

cat > "$UNIT" <<EOF
[Unit]
Description=srvstat - statistik server untuk widget iPhone
After=network-online.target docker.service
Wants=network-online.target

[Service]
ExecStart=$PY $APP_DIR/srvstat.py
Restart=always
RestartSec=5
Nice=10

[Install]
WantedBy=multi-user.target
EOF

systemctl daemon-reload
systemctl enable srvstat >/dev/null 2>&1
systemctl restart srvstat
sleep 3

# Alat opsional untuk data NVMe (wear & suhu)
if ! command -v smartctl >/dev/null 2>&1 && ! command -v nvme >/dev/null 2>&1; then
  echo
  echo "Info: untuk kartu NVME (wear %), pasang smartmontools:"
  echo "      apt install -y smartmontools    # Debian/Ubuntu"
  echo "      dnf install -y smartmontools    # Alma/Rocky/CentOS"
fi

TOKEN="$("$PY" -c "import json; print(json.load(open('$CFG'))['token'])")"
PORT_NOW="$("$PY" -c "import json; print(json.load(open('$CFG')).get('port', 8899))")"
IP="$(hostname -I 2>/dev/null | awk '{print $1}')"

echo
if systemctl is-active --quiet srvstat; then
  echo "srvstat AKTIF"
else
  echo "srvstat GAGAL jalan, cek: journalctl -u srvstat -n 50 --no-pager"; exit 1
fi
echo "-------------------------------------------------------------"
echo " URL   : http://${IP:-IP_SERVER}:${PORT_NOW}/stats"
echo " TOKEN : $TOKEN"
echo "-------------------------------------------------------------"
echo "Masukkan URL & TOKEN di bagian CONFIG script Scriptable."
echo "Jangan lupa buka port ${PORT_NOW} di Security/Firewall aaPanel"
echo "(atau pakai reverse proxy HTTPS / Tailscale, lihat README)."
echo
echo "Tes lokal:"
if command -v curl >/dev/null 2>&1; then
  curl -s -H "X-Token: $TOKEN" "http://127.0.0.1:${PORT_NOW}/stats" | head -c 300; echo " ..."
fi
