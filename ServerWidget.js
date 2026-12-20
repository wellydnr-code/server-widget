// Variables used by Scriptable.
// These must be at the very top of the file. Do not edit.
// icon-color: deep-gray; icon-glyph: server;

// =====================================================================
//  Server Widget untuk Scriptable (iPhone)
//  Data diambil dari agen srvstat.py yang jalan di server (lihat README).
//  Ukuran: Large (utama), Medium dan Small juga didukung.
// =====================================================================

const CONFIG = {
  // URL endpoint srvstat + token (dua-duanya muncul setelah install.sh selesai)
  url: "http://IP_SERVER:8899/stats",
  token: "ISI_TOKEN_DARI_INSTALLER",

  name: "",            // kosong = pakai hostname dari server
  openUrl: "",         // dibuka saat widget di-tap, mis. URL login aaPanel (opsional)
  refreshMinutes: 5,   // permintaan refresh ke iOS (iOS yang menentukan aslinya)
  timeoutSeconds: 10,
  previewSize: "large" // ukuran preview saat script dijalankan di app: small | medium | large
}

// Selama url masih "IP_SERVER", widget menampilkan data contoh (DEMO).
// Bisa juga diisi lewat Widget Parameter: "https://url/stats|TOKEN"
// atau JSON: {"url":"...","token":"...","name":"emilia"}

// ---------------------------------------------------------------- warna
const C = {
  bg: new Color("#1c1c1e"),
  card: new Color("#2c2c2e"),
  text: new Color("#ffffff"),
  sub: new Color("#98989f"),
  dim: new Color("#636366"),
  track: new Color("#3a3a3c"),
  border: new Color("#48484a"),
  blue: new Color("#0a84ff"),
  green: new Color("#30d158"),
  orange: new Color("#ff9f0a"),
  red: new Color("#ff453a"),
  purple: new Color("#bf5af2"),
  teal: new Color("#64d2ff")
}

// ---------------------------------------------------------------- util
const isNum = (x) => typeof x === "number" && isFinite(x)
const clamp = (x, a, b) => Math.max(a, Math.min(b, x))
const pad2 = (n) => String(n).padStart(2, "0")
const fmt0 = (x) => (isNum(x) ? String(Math.round(x)) : "–")
const gb = (b) => (isNum(b) ? (b / 1073741824).toFixed(1) : "–")
const level = (v, warn, crit) => (!isNum(v) ? C.dim : v >= crit ? C.red : v >= warn ? C.orange : C.green)

function fmtMem(b) {
  if (!isNum(b)) return "–"
  const m = b / 1048576
  if (m >= 1024) {
    const g = m / 1024
    return (g >= 10 ? g.toFixed(0) : g.toFixed(1)) + "G"
  }
  return (m >= 100 ? m.toFixed(0) : m.toFixed(1)) + "M"
}

function fmtUptime(s) {
  if (!isNum(s)) return "–"
  const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60)
  return d ? `${d}d ${h}h` : h ? `${h}h ${m}m` : `${m}m`
}

function fmtAgo(s) {
  if (!isNum(s)) return "–"
  if (s < 60) return "baru saja"
  if (s < 3600) return `${Math.floor(s / 60)}m lalu`
  if (s < 86400) return `${Math.floor(s / 3600)}h lalu`
  return `${Math.floor(s / 86400)}d lalu`
}

function hhmm(ms) {
  const d = new Date(ms)
  return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`
}

function backupTime(epoch) {
  const d = new Date(epoch * 1000)
  if (Date.now() - d.getTime() < 86400000) return hhmm(d.getTime())
  return `${pad2(d.getDate())}/${pad2(d.getMonth() + 1)}`
}

function fmtRate(rx, tx) {
  if (!isNum(rx) || !isNum(tx)) return "–"
  const f = (v) => (v >= 100 ? v.toFixed(0) : v.toFixed(1))
  if (Math.max(rx, tx) >= 1048576) return `${f(rx / 1048576)}/${f(tx / 1048576)} MB/s`
  return `${f(rx / 1024)}/${f(tx / 1024)} KB/s`
}

// ---------------------------------------------------------------- data contoh (DEMO)
function demoData() {
  const now = Math.floor(Date.now() / 1000)
  const GiB = 1073741824, MiB = 1048576
  const cpuHist = [], tempHist = []
  for (let i = 0; i < 60; i++) {
    const spike = i > 44 ? Math.random() * 9 : Math.random() * 1.5
    cpuHist.push(Math.round((1 + spike) * 10) / 10)
    tempHist.push(41 + Math.round(Math.random() * 2))
  }
  return {
    v: 1, host: "emilia", panel: { name: "aaPanel", version: "8.0.8" }, time: now,
    uptime: 151200, heartbeat: 4,
    cpu: { pct: 2, cores: 4, load: [0.19, 0.22, 0.18], history: cpuHist, history_step: 30 },
    mem: { total: 3.2 * GiB, used: 1.96 * GiB, pct: 61 },
    temp: { cpu: 42, nvme: 49, history: tempHist },
    disk: {
      root: { mount: "/", total: 238 * GiB, used: 147 * GiB, free: 91 * GiB, pct: 62 },
      extra: [{ label: "nime", mount: "/mnt/nime", total: 931 * GiB, used: 903 * GiB, free: 28 * GiB, pct: 97 }]
    },
    docker: {
      available: true, running: 11, total: 16,
      top: [
        { name: "q18qepkkvgvab7", cpu: 1.4, mem: 304 * MiB },
        { name: "adguardhome", cpu: 0.0, mem: 286 * MiB },
        { name: "firefox-firefox-1", cpu: 0.0, mem: 267 * MiB },
        { name: "n8n-N8N-1", cpu: 0.1, mem: 57.7 * MiB }
      ]
    },
    services: { up: 6, total: 6, down: [] },
    backups: [
      { name: "Database", last: null, age: null, fresh: false },
      { name: "Site", last: null, age: null, fresh: false },
      { name: "Panel", last: now - 8 * 3600 - 240, age: 8 * 3600 + 240, fresh: true }
    ],
    nvme: { wear: 55, temp: 49 },
    updates: 34, kernel: "7.0.0", net: { rx: 614, tx: 600 }
  }
}

// ---------------------------------------------------------------- ambil data
function applyParam() {
  const p = ((typeof args !== "undefined" && args.widgetParameter) || "").trim()
  if (!p) return
  try {
    Object.assign(CONFIG, JSON.parse(p))
    return
  } catch (e) {}
  const [u, t] = p.split("|").map((s) => s.trim())
  if (u) CONFIG.url = u
  if (t) CONFIG.token = t
}

async function fetchStats() {
  const req = new Request(CONFIG.url)
  req.headers = { "X-Token": CONFIG.token, Accept: "application/json" }
  req.timeoutInterval = CONFIG.timeoutSeconds
  const t0 = Date.now()
  const json = await req.loadJSON()
  const ping = Date.now() - t0
  const code = req.response ? req.response.statusCode : 200
  if (code === 401) throw new Error("Token salah (401)")
  if (code !== 200) throw new Error(`HTTP ${code}` + (json && json.error ? `: ${json.error}` : ""))
  if (!json || !json.cpu) throw new Error("Respon server bukan data srvstat")
  return { data: json, ping, fetchedAt: Date.now() }
}

// ---------------------------------------------------------------- gambar (DrawContext)
function ctx(w, h) {
  const c = new DrawContext()
  c.size = new Size(w, h)
  c.opaque = false
  c.respectScreenScale = true
  return c
}

function dotImage(color, d) {
  const c = ctx(d, d)
  c.setFillColor(color)
  c.fillEllipse(new Rect(0, 0, d, d))
  return c.getImage()
}

function ringImage(pct, D, lw, color, label, fontSize) {
  const c = ctx(D, D)
  const r = (D - lw) / 2, cx = D / 2, cy = D / 2
  c.setStrokeColor(C.track)
  c.setLineWidth(lw)
  c.strokeEllipse(new Rect(lw / 2, lw / 2, D - lw, D - lw))
  const p = clamp(isNum(pct) ? pct / 100 : 0, 0, 1)
  if (p > 0.002) {
    const a0 = -Math.PI / 2, a1 = a0 + p * 2 * Math.PI
    const steps = Math.max(4, Math.ceil(p * 180))
    const path = new Path()
    for (let i = 0; i <= steps; i++) {
      const a = a0 + ((a1 - a0) * i) / steps
      const pt = new Point(cx + r * Math.cos(a), cy + r * Math.sin(a))
      if (i === 0) path.move(pt)
      else path.addLine(pt)
    }
    c.addPath(path)
    c.setStrokeColor(color)
    c.setLineWidth(lw)
    c.strokePath()
    c.setFillColor(color)
    for (const a of [a0, a1]) {
      c.fillEllipse(new Rect(cx + r * Math.cos(a) - lw / 2, cy + r * Math.sin(a) - lw / 2, lw, lw))
    }
  }
  if (label != null) {
    const fs = String(label).length > 3 ? fontSize * 0.86 : fontSize
    c.setFont(Font.boldSystemFont(fs))
    c.setTextColor(C.text)
    c.setTextAlignedCenter()
    const lh = fs * 1.3
    c.drawTextInRect(String(label), new Rect(0, (D - lh) / 2, D, lh))
  }
  return c.getImage()
}

function sparkImage(vals, w, h, color, slots) {
  const c = ctx(w, h)
  const v = (vals || []).filter(isNum).slice(-slots)
  const lw = 1.2
  const step = w / (slots - 1)
  const base = new Path()
  base.move(new Point(0, h - lw / 2))
  base.addLine(new Point(w, h - lw / 2))
  c.addPath(base)
  c.setStrokeColor(C.track)
  c.setLineWidth(0.8)
  c.strokePath()
  if (v.length >= 2) {
    const max = Math.max(5, ...v) * 1.1
    const path = new Path()
    v.forEach((x, i) => {
      const pt = new Point(w - (v.length - 1 - i) * step, h - lw / 2 - (x / max) * (h - lw))
      if (i === 0) path.move(pt)
      else path.addLine(pt)
    })
    c.addPath(path)
    c.setStrokeColor(color)
    c.setLineWidth(lw)
    c.strokePath()
  }
  return c.getImage()
}

function segBar(pct, w, h, n, color) {
  const c = ctx(w, h)
  const gap = 2
  const sw = (w - gap * (n - 1)) / n
  const filled = Math.round((clamp(isNum(pct) ? pct : 0, 0, 100) / 100) * n)
  for (let i = 0; i < n; i++) {
    const p = new Path()
    const rad = Math.min(2, sw / 2)
    p.addRoundedRect(new Rect(i * (sw + gap), 0, sw, h), rad, rad)
    c.addPath(p)
    c.setFillColor(i < filled ? color : C.track)
    c.fillPath()
  }
  return c.getImage()
}

function dotsImage(vals, w, h, n) {
  const c = ctx(w, h)
  const v = (vals || []).filter(isNum)
  const pick = []
  if (v.length >= n) {
    for (let j = 0; j < n; j++) pick.push(v[Math.round((j * (v.length - 1)) / (n - 1))])
  } else {
    for (let j = 0; j < n - v.length; j++) pick.push(null)
    pick.push(...v)
  }
  const ds = 3
  const step = (w - ds) / (n - 1)
  const known = pick.filter(isNum)
  const lo = known.length ? Math.min(...known) : 0
  const hi = known.length ? Math.max(...known) : 0
  const range = Math.max(6, hi - lo)
  const mid = (hi + lo) / 2
  pick.forEach((t, i) => {
    let y = (h - ds) / 2
    if (isNum(t)) y -= ((t - mid) / range) * (h - ds)
    c.setFillColor(isNum(t) ? (t >= 80 ? C.red : t >= 65 ? C.orange : new Color("#d6892c")) : C.track)
    c.fillEllipse(new Rect(i * step, clamp(y, 0, h - ds), ds, ds))
  })
  return c.getImage()
}

function miniBar(frac, w, h, color) {
  const c = ctx(w, h)
  const tr = new Path()
  tr.addRoundedRect(new Rect(0, 0, w, h), h / 2, h / 2)
  c.addPath(tr)
  c.setFillColor(C.track)
  c.fillPath()
  const fw = clamp(frac * w, h, w)
  const fp = new Path()
  fp.addRoundedRect(new Rect(0, 0, fw, h), h / 2, h / 2)
  c.addPath(fp)
  c.setFillColor(color)
  c.fillPath()
  return c.getImage()
}

// ---------------------------------------------------------------- helper layout
function txt(stack, s, font, color, o = {}) {
  const t = stack.addText(String(s))
  t.font = font
  t.textColor = color
  t.lineLimit = o.lines || 1
  if (o.scale) t.minimumScaleFactor = o.scale
  if (o.align === "right") t.rightAlignText()
  else if (o.align === "center") t.centerAlignText()
  return t
}

function img(stack, image, w, h) {
  const i = stack.addImage(image)
  i.imageSize = new Size(w, h)
  return i
}

function symbol(stack, name, size, color, fallback) {
  let s = SFSymbol.named(name)
  if ((!s || !s.image) && fallback) s = SFSymbol.named(fallback)
  if (!s || !s.image) return null
  s.applyFont(Font.semiboldSystemFont(size))
  const im = s.image
  const ar = im.size && im.size.height ? im.size.width / im.size.height : 1
  const i = stack.addImage(im)
  i.imageSize = new Size(size * ar, size)
  i.tintColor = color
  return i
}

function hrow(parent, align) {
  const r = parent.addStack()
  r.layoutHorizontally()
  r.spacing = 0
  if (align === "bottom") r.bottomAlignContent()
  else if (align === "top") r.topAlignContent()
  else r.centerAlignContent()
  return r
}

function centered(parent, image, w, h) {
  const r = hrow(parent)
  r.addSpacer()
  img(r, image, w, h)
  r.addSpacer()
  return r
}

function card(parent, w, h) {
  const c = parent.addStack()
  c.layoutVertically()
  c.spacing = 0
  c.size = new Size(w, h)
  c.backgroundColor = C.card
  c.cornerRadius = 14
  c.setPadding(8, 9, 8, 9)
  return c
}

function title(parent, sym, label, color, right, rightColor, fallback) {
  const r = hrow(parent)
  symbol(r, sym, 10.5, color, fallback)
  r.addSpacer(4)
  txt(r, label, Font.semiboldSystemFont(11.5), color, { scale: 0.6 })
  r.addSpacer()
  if (right != null) {
    r.addSpacer(3)
    txt(r, right, Font.mediumSystemFont(10.5), rightColor || C.sub, { scale: 0.65 })
  }
  return r
}

function bigValue(row, value, unit, size, color) {
  txt(row, value, Font.boldSystemFont(size), color || C.text, { scale: 0.6 })
  row.addSpacer(2)
  const us = size * 0.46
  const u = row.addStack()
  u.setPadding(0, 0, Math.round(0.2 * (size - us)), 0)
  txt(u, unit, Font.semiboldSystemFont(us), C.sub)
  row.addSpacer()
}

function cell(row, w, h, s, font, color, align) {
  const c = row.addStack()
  c.layoutHorizontally()
  c.centerAlignContent()
  c.size = new Size(w, h)
  if (align === "right") c.addSpacer()
  txt(c, s, font, color, { scale: 0.7 })
  if (align !== "right") c.addSpacer()
  return c
}

function pill(parent, w, h, sym, value, label, border, iconColor, valueColor) {
  const s = parent.addStack()
  s.layoutHorizontally()
  s.centerAlignContent()
  s.size = new Size(w, h)
  s.cornerRadius = 7
  s.borderWidth = 1
  s.borderColor = border
  s.setPadding(0, 4, 0, 4)
  s.addSpacer()
  symbol(s, sym, 9, iconColor)
  s.addSpacer(3)
  txt(s, value, Font.semiboldSystemFont(label ? 11 : 10), valueColor || C.text, { scale: 0.55 })
  if (label) {
    s.addSpacer(2)
    txt(s, label, Font.systemFont(9), C.sub, { scale: 0.55 })
  }
  s.addSpacer()
  return s
}

// ---------------------------------------------------------------- status keseluruhan
function overallStatus(d, meta) {
  if (meta.offline) return C.red
  const hot = []
  const disks = [d.disk && d.disk.root].concat((d.disk && d.disk.extra) || []).filter(Boolean)
  if (disks.some((x) => isNum(x.pct) && x.pct >= 90)) hot.push("disk")
  if (d.mem && d.mem.pct >= 90) hot.push("ram")
  if (d.temp && d.temp.cpu >= 80) hot.push("temp")
  if (d.services && d.services.down && d.services.down.length) hot.push("svc")
  if ((d.backups || []).some((b) => !b.fresh)) hot.push("backup")
  if (isNum(d.heartbeat) && d.heartbeat > 60) hot.push("agent")
  return hot.length ? C.orange : C.green
}

// ---------------------------------------------------------------- bagian-bagian widget
function header(parent, d, meta, w, h) {
  const r = hrow(parent)
  r.size = new Size(w, h)
  img(r, dotImage(meta.status, 9), 9, 9)
  r.addSpacer(6)
  txt(r, CONFIG.name || d.host || "server", Font.boldSystemFont(15), C.text, { scale: 0.7 })
  const panel = [d.panel && d.panel.name, d.panel && d.panel.version].filter(Boolean).join(" ")
  if (panel && meta.family !== "small") {
    r.addSpacer(4)
    txt(r, "· " + panel, Font.systemFont(12), C.sub, { scale: 0.65 })
  }
  r.addSpacer()
  if (meta.family === "small") return
  const f = Font.mediumSystemFont(11)
  const item = (sym, text, color) => {
    symbol(r, sym, 9.5, color)
    r.addSpacer(2)
    txt(r, text, f, color, { scale: 0.8 })
  }
  if (meta.offline) item("wifi.slash", "offline", C.red)
  else item("wifi", meta.demo ? "demo" : isNum(meta.ping) ? `${meta.ping}ms` : "–", meta.demo ? C.orange : C.sub)
  r.addSpacer(7)
  item("power", fmtUptime(d.uptime), C.sub)
  r.addSpacer(7)
  item("arrow.clockwise", hhmm(meta.fetchedAt), meta.offline ? C.red : C.sub)
}

function cpuCard(p, d, w, h) {
  const c = card(p, w, h)
  const cpu = d.cpu || {}
  const load = cpu.load && isNum(cpu.load[0]) ? cpu.load[0].toFixed(2) : "–"
  title(c, "cpu", "CPU", C.blue, `load ${load}`, C.sub)
  c.addSpacer()
  bigValue(hrow(c, "bottom"), fmt0(cpu.pct), "%", 30, cpu.pct >= 90 ? C.red : C.text)
  c.addSpacer(2)
  const b = hrow(c)
  const slots = 60
  const mins = Math.round((slots * (cpu.history_step || 30)) / 60)
  txt(b, `${cpu.cores || "?"} core · ${mins} min`, Font.systemFont(9), C.sub, { scale: 0.7 })
  b.addSpacer()
  const sw = Math.max(30, Math.round((w - 18) * 0.46))
  img(b, sparkImage(cpu.history, sw, 12, C.blue, slots), sw, 12)
}

function ramCard(p, d, w, h) {
  const c = card(p, w, h)
  const m = d.mem || {}
  title(c, "memorychip", "RAM", C.green)
  c.addSpacer()
  bigValue(hrow(c, "bottom"), fmt0(m.pct), "%", 26)
  c.addSpacer(4)
  const iw = w - 18
  img(hrow(c), segBar(m.pct, iw, 9, 10, level(m.pct, 80, 90)), iw, 9)
  c.addSpacer(4)
  const r = hrow(c)
  txt(r, `${gb(m.used)} / ${gb(m.total)} GB`, Font.systemFont(9.5), C.sub, { scale: 0.7 })
  r.addSpacer()
}

function tempCard(p, d, w, h) {
  const c = card(p, w, h)
  const t = d.temp || {}
  const main = isNum(t.cpu) ? t.cpu : t.nvme
  title(c, "thermometer.medium", "TEMP", C.red, null, null, "thermometer")
  c.addSpacer()
  bigValue(hrow(c, "bottom"), fmt0(main), "°C", 26, level(main, 65, 80) === C.red ? C.red : C.text)
  c.addSpacer(4)
  const iw = w - 18
  img(hrow(c), dotsImage(t.history, iw, 9, 10), iw, 9)
  c.addSpacer(4)
  const r = hrow(c)
  let note = "no sensor"
  if (isNum(t.cpu) && isNum(t.nvme)) note = `NVMe ${fmt0(t.nvme)}°`
  else if (isNum(main)) {
    const hist = (t.history || []).filter(isNum)
    note = hist.length ? `maks ${fmt0(Math.max(...hist))}°` : isNum(t.nvme) ? "sensor NVMe" : "CPU"
  }
  txt(r, note, Font.systemFont(9.5), C.sub, { scale: 0.7 })
  r.addSpacer()
}

function diskCard(p, d, w, h) {
  const c = card(p, w, h)
  const disk = d.disk || {}
  const root = disk.root || {}
  title(c, "cylinder.split.1x2", "DISK", C.purple)
  c.addSpacer()
  const D = Math.max(30, Math.min(w - 18, h - 16 - 14 - 13 - 6))
  centered(c, ringImage(root.pct, D, Math.max(4, D * 0.12), level(root.pct, 80, 90), `${fmt0(root.pct)}%`, D * 0.28), D, D)
  c.addSpacer()
  const r = hrow(c)
  r.addSpacer()
  const extra = (disk.extra || []).filter((x) => isNum(x.pct)).sort((a, b) => b.pct - a.pct)[0]
  if (extra) {
    txt(r, extra.label, Font.systemFont(10), C.sub, { scale: 0.7 })
    r.addSpacer(3)
    txt(r, `${fmt0(extra.pct)}%`, Font.semiboldSystemFont(10), extra.pct >= 90 ? C.red : extra.pct >= 80 ? C.orange : C.sub)
  } else {
    txt(r, `${gb(root.free)} GB free`, Font.systemFont(9.5), C.sub, { scale: 0.7 })
  }
  r.addSpacer()
}

function dockerCard(p, d, w, h) {
  const c = card(p, w, h)
  const dk = d.docker
  const memTotal = (d.mem && d.mem.total) || 1
  if (!dk || !dk.available) {
    title(c, "shippingbox", "DOCKER", C.sub)
    c.addSpacer()
    const r = hrow(c)
    r.addSpacer()
    txt(r, dk && dk.error ? "Docker error" : "Docker tidak tersedia", Font.mediumSystemFont(11), C.dim)
    r.addSpacer()
    c.addSpacer()
    return
  }
  title(c, "shippingbox", "DOCKER", C.sub, `${dk.running} / ${dk.total} running`, dk.running ? C.green : C.orange)
  c.addSpacer()
  const rows = (dk.top || []).slice(0, 4)
  const iw = w - 18
  const rowH = Math.max(12, Math.floor((h - 16 - 16 - 3 * 3) / 4))
  const dotW = 6, cpuW = 30, barW = 42, memW = 30, gap = 6
  const nameW = iw - dotW - cpuW - barW - memW - gap * 3
  if (!rows.length) {
    const r = hrow(c)
    r.addSpacer()
    txt(r, "tidak ada container jalan", Font.mediumSystemFont(11), C.dim)
    r.addSpacer()
  }
  rows.forEach((ct, i) => {
    if (i) c.addSpacer(3)
    const r = hrow(c)
    r.size = new Size(iw, rowH)
    img(r, dotImage(C.green, dotW), dotW, dotW)
    r.addSpacer(gap)
    cell(r, nameW, rowH, ct.name, Font.semiboldSystemFont(11.5), C.text, "left")
    cell(r, cpuW, rowH, `${isNum(ct.cpu) ? ct.cpu.toFixed(1) : "–"}%`, Font.systemFont(10.5), C.sub, "right")
    r.addSpacer(gap)
    img(r, miniBar(Math.sqrt(clamp((ct.mem || 0) / memTotal, 0, 1)), barW, 5, C.green), barW, 5)
    r.addSpacer(gap)
    cell(r, memW, rowH, fmtMem(ct.mem), Font.systemFont(10), C.sub, "right")
  })
  c.addSpacer()
}

function servicesCard(p, d, w, h) {
  const c = card(p, w, h)
  const s = d.services || { up: 0, total: 0, down: [] }
  const down = s.down || []
  const col = !s.total ? C.dim : down.length === 0 ? C.green : s.up === 0 ? C.red : C.orange
  title(c, "gearshape.2", "SERVICES", down.length ? C.orange : C.green, null, null, "gearshape")
  c.addSpacer()
  const D = Math.max(24, Math.min(w - 18, h - 16 - 14 - 11 - 6))
  const pct = s.total ? (100 * s.up) / s.total : 0
  centered(c, ringImage(pct, D, Math.max(3, D * 0.1), col, `${s.up}/${s.total}`, D * 0.31), D, D)
  c.addSpacer()
  const r = hrow(c)
  r.addSpacer()
  txt(r, down.length ? `${down.join(", ")} down` : s.total ? "all up" : "–", Font.systemFont(8.5), down.length ? C.red : C.sub, { scale: 0.6 })
  r.addSpacer()
}

function backupsCard(p, d, w, h) {
  const c = card(p, w, h)
  const bs = (d.backups || []).slice(0, 3)
  const fresh = bs.filter((b) => b.fresh).length
  const allOk = bs.length > 0 && fresh === bs.length
  const sumCol = allOk ? C.green : fresh === 0 ? C.red : C.orange
  title(c, "archivebox", "BACKUPS", allOk ? C.green : C.red, `${fresh}/${bs.length} fresh`, sumCol)
  c.addSpacer()
  const iw = w - 18
  const n = Math.max(1, bs.length), cg = 4
  const cw = Math.floor((iw - cg * (n - 1)) / n)
  const r = hrow(c, "top")
  bs.forEach((b, i) => {
    if (i) r.addSpacer(cg)
    const col = r.addStack()
    col.layoutVertically()
    col.spacing = 0
    col.size = new Size(cw, 0)
    const none = !b.last
    const color = none ? C.red : b.fresh ? C.green : C.orange
    const head = hrow(col)
    symbol(head, none ? "xmark.circle.fill" : b.fresh ? "checkmark.circle.fill" : "exclamationmark.circle.fill", 8.5, color)
    head.addSpacer(3)
    txt(head, b.name, Font.systemFont(9), C.sub, { scale: 0.6 })
    head.addSpacer()
    col.addSpacer(3)
    const tr = hrow(col)
    txt(tr, none ? "--:--" : backupTime(b.last), Font.semiboldSystemFont(12.5), none ? C.red : b.fresh ? C.text : C.orange, { scale: 0.7 })
    tr.addSpacer()
    col.addSpacer(1)
    const ar = hrow(col)
    txt(ar, none ? "tidak ada" : fmtAgo(b.age), Font.systemFont(9), none ? C.red : b.fresh ? C.sub : C.orange, { scale: 0.6 })
    ar.addSpacer()
  })
  if (!bs.length) {
    r.addSpacer()
    txt(r, "belum diatur", Font.systemFont(10), C.dim)
    r.addSpacer()
  }
  c.addSpacer()
}

function nvmeCard(p, d, w, h) {
  const c = card(p, w, h)
  const n = d.nvme || {}
  const wear = n.wear
  title(c, "internaldrive", "NVME", C.green)
  c.addSpacer()
  const D = Math.max(24, Math.min(w - 18, h - 16 - 14 - 11 - 6))
  centered(c, ringImage(wear, D, Math.max(3, D * 0.1), level(wear, 70, 90), isNum(wear) ? `${wear}%` : "–", D * 0.3), D, D)
  c.addSpacer()
  const r = hrow(c)
  r.addSpacer()
  const t = isNum(n.temp) ? ` · ${fmt0(n.temp)}°` : ""
  txt(r, d.nvme ? `wear${isNum(wear) ? "" : " n/a"}${t}` : "n/a", Font.systemFont(8.5), C.sub, { scale: 0.6 })
  r.addSpacer()
}

function footer(parent, d, meta, w, h, G) {
  const r = hrow(parent)
  r.spacing = G
  const pw = Math.floor((w - 3 * G) / 4)
  const upd = d.updates
  const hasUpd = isNum(upd) && upd > 0
  pill(r, pw, h, "shippingbox", isNum(upd) ? upd : "–", "updates", hasUpd ? C.orange : C.border, hasUpd ? C.orange : C.sub)
  pill(r, pw, h, "checkmark.seal", d.kernel || "?", "kernel", C.border, C.sub)
  const net = d.net || {}
  pill(r, pw, h, "arrow.up.arrow.down", fmtRate(net.rx, net.tx), null, C.blue, C.blue)
  if (meta.offline) {
    pill(r, pw, h, "heart.slash", "offline", null, C.red, C.red, C.red)
  } else {
    const hb = d.heartbeat
    const late = isNum(hb) && hb > 30
    pill(r, pw, h, "heart", isNum(hb) ? `${Math.round(hb)}s` : "–", null, late ? C.orange : C.border, late ? C.orange : C.sub)
  }
}

function row(parent, G) {
  const r = hrow(parent, "top")
  r.spacing = G
  return r
}

// ---------------------------------------------------------------- ukuran widget per iPhone
function widgetSize(family) {
  const s = Device.screenSize()
  const sw = Math.round(Math.min(s.width, s.height)), sh = Math.round(Math.max(s.width, s.height))
  const table = {
    "440x956": [170, 364, 382], // 16 Pro Max
    "430x932": [170, 364, 382], // 14/15 Pro Max, 15 Plus
    "428x926": [170, 364, 382], // 12/13 Pro Max, 14 Plus
    "414x896": [169, 360, 379], // XR, 11, 11 Pro Max
    "393x852": [158, 338, 354], // 14 Pro, 15, 15 Pro, 16
    "390x844": [158, 338, 354], // 12, 13, 14
    "375x812": [155, 329, 345], // X, XS, 11 Pro, mini
    "414x736": [159, 348, 357], // 6/7/8 Plus
    "375x667": [148, 321, 324]  // 6/7/8, SE
  }
  let t = table[`${sw}x${sh}`]
  if (!t) t = [Math.round(sw * 0.402), Math.round(sw * 0.86), Math.round(sw * 0.9)]
  const [small, wide, tall] = t
  if (family === "small") return { w: small, h: small }
  if (family === "medium") return { w: wide, h: small }
  return { w: wide, h: tall }
}

// ---------------------------------------------------------------- susunan per ukuran
function buildLarge(wd, d, meta, W, H) {
  const padV = 10, padH = 11, G = 7
  const inner = W - padH * 2
  const s = Math.round((inner - 2 * G) * 0.27)
  const wide = inner - 2 * G - 2 * s
  const headerH = 20, footerH = 19
  const avail = H - padV * 2 - headerH - footerH - 4 * G - 2
  const r1 = Math.floor((avail * 89) / 266), r2 = Math.floor((avail * 100) / 266), r3 = avail - r1 - r2
  wd.setPadding(padV, padH, padV, padH)
  wd.spacing = G

  header(wd, d, meta, inner, headerH)

  const a = row(wd, G)
  cpuCard(a, d, wide, r1)
  ramCard(a, d, s, r1)
  tempCard(a, d, s, r1)

  const b = row(wd, G)
  diskCard(b, d, s, r2)
  dockerCard(b, d, inner - s - G, r2)

  const c = row(wd, G)
  servicesCard(c, d, s, r3)
  backupsCard(c, d, wide, r3)
  nvmeCard(c, d, s, r3)

  footer(wd, d, meta, inner, footerH, G)
}

function buildMedium(wd, d, meta, W, H) {
  const padV = 9, padH = 11, G = 6
  const inner = W - padH * 2
  const s = Math.round((inner - 2 * G) * 0.27)
  const wide = inner - 2 * G - 2 * s
  const headerH = 18, footerH = 18
  const r1 = H - padV * 2 - headerH - footerH - 2 * G - 2
  wd.setPadding(padV, padH, padV, padH)
  wd.spacing = G
  header(wd, d, meta, inner, headerH)
  const a = row(wd, G)
  cpuCard(a, d, wide, r1)
  ramCard(a, d, s, r1)
  diskCard(a, d, s, r1)
  footer(wd, d, meta, inner, footerH, G)
}

function buildSmall(wd, d, meta, W, H) {
  const pad = 13
  const inner = W - pad * 2
  wd.setPadding(pad, pad, pad, pad)
  wd.spacing = 0
  header(wd, d, meta, inner, 18)
  wd.addSpacer()
  const t = d.temp || {}
  const items = [
    ["CPU", C.blue, d.cpu && d.cpu.pct, `${fmt0(d.cpu && d.cpu.pct)}%`, 70, 90],
    ["RAM", C.green, d.mem && d.mem.pct, `${fmt0(d.mem && d.mem.pct)}%`, 80, 90],
    ["DISK", C.purple, d.disk && d.disk.root && d.disk.root.pct, `${fmt0(d.disk && d.disk.root && d.disk.root.pct)}%`, 80, 90],
    ["TEMP", C.red, isNum(t.cpu) ? t.cpu : t.nvme, `${fmt0(isNum(t.cpu) ? t.cpu : t.nvme)}°`, 65, 80]
  ]
  items.forEach(([label, color, v, shown, warn, crit], i) => {
    if (i) wd.addSpacer(5)
    const r = hrow(wd)
    r.size = new Size(inner, 14)
    txt(r, label, Font.semiboldSystemFont(10.5), color)
    r.addSpacer()
    txt(r, shown, Font.boldSystemFont(12), C.text)
    wd.addSpacer(2)
    img(wd, miniBar(clamp((v || 0) / 100, 0, 1), inner, 4, level(v, warn, crit)), inner, 4)
  })
  wd.addSpacer()
  const f = hrow(wd)
  f.size = new Size(inner, 12)
  const sv = d.services || {}
  txt(f, `svc ${sv.up ?? "–"}/${sv.total ?? "–"}`, Font.mediumSystemFont(9.5), (sv.down || []).length ? C.red : C.sub)
  f.addSpacer()
  txt(f, meta.offline ? "offline" : fmtUptime(d.uptime), Font.mediumSystemFont(9.5), meta.offline ? C.red : C.sub)
}

function buildWidget(d, meta, family) {
  const wd = new ListWidget()
  wd.backgroundColor = C.bg
  meta.family = family
  meta.status = overallStatus(d, meta)
  const { w, h } = widgetSize(family)
  if (family === "small") buildSmall(wd, d, meta, w, h)
  else if (family === "medium") buildMedium(wd, d, meta, w, h)
  else buildLarge(wd, d, meta, w, h)
  return wd
}

function messageWidget(titleText, msg, hint) {
  const wd = new ListWidget()
  wd.backgroundColor = C.bg
  wd.setPadding(16, 16, 16, 16)
  const r = hrow(wd)
  symbol(r, "exclamationmark.triangle.fill", 13, C.orange)
  r.addSpacer(6)
  txt(r, titleText, Font.boldSystemFont(14), C.text, { scale: 0.6 })
  r.addSpacer()
  wd.addSpacer(8)
  txt(wd, msg, Font.systemFont(12), C.red, { lines: 3 })
  if (hint) {
    wd.addSpacer(6)
    txt(wd, hint, Font.systemFont(11), C.sub, { lines: 4 })
  }
  wd.addSpacer()
  return wd
}

// ---------------------------------------------------------------- main
async function main() {
  applyParam()
  const fm = FileManager.local()
  const cacheFile = fm.joinPath(fm.documentsDirectory(), `server-widget-${CONFIG.url.replace(/[^a-z0-9]/gi, "").slice(-48)}.json`)
  const meta = { offline: false, demo: false, ping: null, fetchedAt: Date.now(), error: null }
  let d = null

  if (/IP_SERVER/.test(CONFIG.url)) {
    d = demoData()
    meta.demo = true
    meta.ping = 26
  } else {
    try {
      const r = await fetchStats()
      d = r.data
      meta.ping = r.ping
      meta.fetchedAt = r.fetchedAt
      fm.writeString(cacheFile, JSON.stringify({ d, fetchedAt: r.fetchedAt }))
    } catch (e) {
      meta.offline = true
      meta.error = String((e && e.message) || e)
      if (fm.fileExists(cacheFile)) {
        try {
          const cached = JSON.parse(fm.readString(cacheFile))
          d = cached.d
          meta.fetchedAt = cached.fetchedAt
        } catch (_) {}
      }
    }
  }

  const family = config.runsInWidget ? config.widgetFamily : CONFIG.previewSize
  let widget
  if (d) widget = buildWidget(d, meta, family)
  else widget = messageWidget("Server tidak bisa dihubungi", meta.error || "Tidak ada data", "Cek URL & token di CONFIG, port firewall aaPanel, dan status: systemctl status srvstat")

  widget.refreshAfterDate = new Date(Date.now() + CONFIG.refreshMinutes * 60 * 1000)
  if (CONFIG.openUrl) widget.url = CONFIG.openUrl

  if (config.runsInWidget) {
    Script.setWidget(widget)
  } else {
    if (meta.error) console.log("Error: " + meta.error)
    if (family === "small") await widget.presentSmall()
    else if (family === "medium") await widget.presentMedium()
    else await widget.presentLarge()
  }
  Script.complete()
}

await main()
