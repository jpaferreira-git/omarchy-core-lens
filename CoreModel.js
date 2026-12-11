.pragma library

var BAR_STYLES = ["rings", "hairline", "spark", "gauges", "compact"]
var ALL_METRICS = ["cpu", "ram", "gpu", "temp", "net", "disk", "power"]
var DEFAULT_METRICS = ["cpu", "ram"]
var HISTORY_LIMIT = 60
var BAR_SPARK_POINTS = 18
var MAX_TEXT_LEN = 120

// Verified Nerd Font Material Design glyphs from glyphnames.json
var METRIC_GLYPHS = {
  cpu:   "󰻠",
  ram:   "",
  gpu:   "󰢮",
  temp:  "󰔏",
  net:   "󰓢",
  disk:  "󰋊",
  power: "󱐋"
}

function isList(v) {
  return Boolean(v && typeof v === "object" && typeof v.length === "number" && !Array.isArray(v) ? true : Array.isArray(v))
}

function clamp(v, lo, hi) {
  var n = Number(v)
  if (!isFinite(n)) return lo
  return Math.max(lo, Math.min(hi, n))
}

function truncateText(raw, maxLen) {
  var limit = maxLen > 0 ? maxLen : MAX_TEXT_LEN
  var s = String(raw === undefined || raw === null ? "" : raw)
    .replace(/[\x00-\x1f\x7f]+/g, " ")
    .trim()
  if (s.length <= limit) return s
  return s.slice(0, Math.max(1, limit - 1)) + "…"
}

// Neutralize HTML/Qt rich-text markup before passing dynamic text to any
// shared shell sink (WidgetButton tooltip, Button tooltip, notifications).
function neutralizeMarkup(raw, maxLen) {
  var clean = truncateText(raw, maxLen || 160)
  return clean
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;")
}

function sanitizeBarStyle(raw) {
  var s = String(raw || "").trim().toLowerCase()
  for (var i = 0; i < BAR_STYLES.length; i++) {
    if (BAR_STYLES[i] === s) return s
  }
  return "rings"
}

function sanitizeRamDisplay(raw) {
  return String(raw || "").trim().toLowerCase() === "gib" ? "gib" : "percent"
}

function parseBarMetrics(raw) {
  var parts = Array.isArray(raw)
    ? raw
    : String(raw === undefined || raw === null ? "" : raw).split(",")
  var out = []
  var seen = {}
  for (var i = 0; i < parts.length; i++) {
    var id = String(parts[i] || "").trim().toLowerCase()
    if (!id || seen[id]) continue
    if (ALL_METRICS.indexOf(id) === -1) continue
    seen[id] = true
    out.push(id)
  }
  return out.length > 0 ? out : DEFAULT_METRICS.slice()
}

function serializeBarMetrics(list) {
  return parseBarMetrics(list).join(",")
}

function toggleBarMetric(currentList, metricId) {
  var list = parseBarMetrics(currentList)
  var id = String(metricId || "").trim().toLowerCase()
  if (ALL_METRICS.indexOf(id) === -1) return list
  var idx = list.indexOf(id)
  if (idx >= 0) {
    // Always keep at least one metric active on the bar
    if (list.length <= 1) return list
    var next = list.slice()
    next.splice(idx, 1)
    return next
  }
  var added = list.slice()
  added.push(id)
  return added
}

function moveBarMetric(currentList, metricId, delta) {
  var list = parseBarMetrics(currentList)
  var idx = list.indexOf(metricId)
  if (idx < 0) return list
  var target = idx + (delta < 0 ? -1 : 1)
  if (target < 0 || target >= list.length) return list
  var next = list.slice()
  var tmp = next[idx]
  next[idx] = next[target]
  next[target] = tmp
  return next
}

function mergeInlineSettings(current, patch) {
  var out = {}
  if (current && typeof current === "object") {
    var keys = Object.keys(current)
    for (var i = 0; i < keys.length; i++) {
      out[keys[i]] = current[keys[i]]
    }
  }
  if (patch && typeof patch === "object") {
    var pkeys = Object.keys(patch)
    for (var j = 0; j < pkeys.length; j++) {
      out[pkeys[j]] = patch[pkeys[j]]
    }
  }
  return out
}

function formatBytes(bytes, decimals) {
  var b = Number(bytes)
  if (!isFinite(b) || b < 0) return "—"
  var units = ["B", "K", "M", "G", "T"]
  var idx = 0
  while (b >= 1024 && idx < units.length - 1) {
    b /= 1024
    idx++
  }
  var d = decimals !== undefined ? decimals : (idx >= 3 ? 1 : (b >= 100 ? 0 : 1))
  if (idx === 0) d = 0
  return b.toFixed(d) + units[idx]
}

function formatBytesLong(bytes) {
  var b = Number(bytes)
  if (!isFinite(b) || b < 0) return "—"
  var units = ["B", "KiB", "MiB", "GiB", "TiB"]
  var idx = 0
  while (b >= 1024 && idx < units.length - 1) {
    b /= 1024
    idx++
  }
  var d = idx >= 3 ? 1 : (idx === 0 ? 0 : (b >= 100 ? 0 : 1))
  return b.toFixed(d) + " " + units[idx]
}

function formatRateCompact(bytesPerSec) {
  var v = Number(bytesPerSec)
  if (!isFinite(v) || v < 0) return "—"
  if (v < 1024) return Math.round(v) + "B"
  var kb = v / 1024
  if (kb < 1024) return (kb >= 100 ? Math.round(kb) : kb.toFixed(kb >= 10 ? 0 : 1)) + "K"
  var mb = kb / 1024
  if (mb < 1024) return (mb >= 100 ? Math.round(mb) : mb.toFixed(1)) + "M"
  return (mb / 1024).toFixed(1) + "G"
}

function formatRateLong(bytesPerSec) {
  var v = Number(bytesPerSec)
  if (!isFinite(v) || v < 0) return "—"
  return formatBytesLong(v) + "/s"
}

function formatClock(mhz) {
  var m = Number(mhz)
  if (!isFinite(m) || m <= 0) return ""
  if (m >= 1000) return (m / 1000).toFixed(2) + " GHz"
  return Math.round(m) + " MHz"
}

function formatUptime(sec) {
  var s = Math.max(0, Math.floor(Number(sec) || 0))
  var mins = Math.floor(s / 60)
  var days = Math.floor(mins / 1440)
  var hrs = Math.floor((mins % 1440) / 60)
  var rem = mins % 60
  if (days > 0) return days + "d " + hrs + "h"
  if (hrs > 0) return hrs + "h " + rem + "m"
  return rem + "m"
}

function logRateFill(bytesPerSec, ceilingBytes) {
  var v = Math.max(0, Number(bytesPerSec) || 0)
  if (v <= 10) return 0
  var cap = ceilingBytes > 0 ? ceilingBytes : (50 * 1024 * 1024)
  return clamp(Math.log(v + 1) / Math.log(cap + 1), 0, 1)
}

function tempBandFill(tempC) {
  var t = Number(tempC)
  if (!isFinite(t) || t < 0) return 0
  return clamp((t - 30) / 70, 0, 1)
}

function severityForPercent(pct, warnPct, critPct) {
  var v = Number(pct)
  if (!isFinite(v) || v < 0) return "normal"
  var w = clamp(warnPct, 40, 95)
  var c = Math.max(w + 1, clamp(critPct, 50, 100))
  if (v >= c) return "crit"
  if (v >= w) return "warn"
  return "normal"
}

function severityForTemp(tempC) {
  var t = Number(tempC)
  if (!isFinite(t) || t < 0) return "normal"
  if (t >= 90) return "crit"
  if (t >= 78) return "warn"
  return "normal"
}

function parseTelemetryLine(raw) {
  if (!raw || typeof raw !== "string") return null
  var s = raw.trim()
  if (!s || s.length > 262144) return null
  var data = null
  try {
    data = JSON.parse(s)
  } catch (e) {
    return null
  }
  if (!data || typeof data !== "object" || data.ok !== true || data.type === "terminateResult") return null

  var cpuRaw = data.cpu || {}
  var cores = []
  if (Array.isArray(cpuRaw.cores)) {
    for (var i = 0; i < Math.min(cpuRaw.cores.length, 64); i++) {
      cores.push(clamp(cpuRaw.cores[i], 0, 100))
    }
  }

  var ramRaw = data.ram || {}
  var gpuRaw = data.gpu || {}
  var tempRaw = data.temp || {}
  var sensors = []
  if (Array.isArray(tempRaw.sensors)) {
    for (var si = 0; si < Math.min(tempRaw.sensors.length, 10); si++) {
      var sn = tempRaw.sensors[si]
      if (!sn) continue
      sensors.push({
        label: truncateText(sn.label || "Sensor", 28),
        valueC: clamp(sn.valueC, -20, 140),
        kind: truncateText(sn.kind || "other", 16)
      })
    }
  }

  function normTargets(arr) {
    var out = []
    if (!isList(arr)) return out
    var seen = {}
    for (var ti = 0; ti < Math.min(arr.length, 64); ti++) {
      var t = arr[ti]
      if (!t || typeof t !== "object") continue
      var pid = Math.floor(Number(t.pid) || 0)
      var st = Math.floor(Number(t.startTime))
      if (pid <= 1 || !isFinite(st) || st < 0 || seen[pid]) continue
      seen[pid] = true
      out.push({ pid: pid, startTime: st })
    }
    return out
  }

  function normProcs(arr) {
    var res = []
    if (!isList(arr)) return res
    for (var pi = 0; pi < Math.min(arr.length, 12); pi++) {
      var p = arr[pi]
      if (!p) continue
      var pid = Math.max(0, Math.floor(Number(p.pid) || 0))
      var startTime = Math.max(0, Math.floor(Number(p.startTime) || 0))
      var targets = normTargets(p.targets)
      var killable = Boolean(p.killable) && targets.length > 0
      res.push({
        pid: pid,
        startTime: startTime,
        name: truncateText(p.name || "process", 36),
        cpuPercent: clamp(p.cpuPercent, 0, 100),
        memBytes: Math.max(0, Number(p.memBytes) || 0),
        count: Math.max(1, Math.floor(Number(p.count) || 1)),
        killable: killable,
        protectedReason: killable ? "" : truncateText(p.protectedReason || "protected", 24),
        targets: killable ? targets : []
      })
    }
    return res
  }

  var netRaw = data.net || {}
  var diskRaw = data.disk || {}
  var powerRaw = data.power || {}
  var procRaw = data.processes || {}

  return {
    ok: true,
    ts: Number(data.ts) || 0,
    mode: data.mode === "open" ? "open" : "closed",
    cpu: {
      percent: clamp(cpuRaw.percent, 0, 100),
      cores: cores,
      coreCount: Math.max(1, Math.min(256, Math.floor(Number(cpuRaw.coreCount) || cores.length || 1))),
      freqMhz: Number(cpuRaw.freqMhz) > 0 ? Math.round(Number(cpuRaw.freqMhz)) : -1,
      model: truncateText(cpuRaw.model || "Linux CPU", 48),
      load1: Math.max(0, Number(cpuRaw.load1) || 0),
      load5: Math.max(0, Number(cpuRaw.load5) || 0),
      load15: Math.max(0, Number(cpuRaw.load15) || 0),
      uptimeSec: Math.max(0, Math.floor(Number(cpuRaw.uptimeSec) || 0))
    },
    ram: {
      percent: clamp(ramRaw.percent, 0, 100),
      usedBytes: Math.max(0, Number(ramRaw.usedBytes) || 0),
      totalBytes: Math.max(0, Number(ramRaw.totalBytes) || 0),
      availableBytes: Math.max(0, Number(ramRaw.availableBytes) || 0),
      cachedBytes: Math.max(0, Number(ramRaw.cachedBytes) || 0),
      swapPercent: clamp(ramRaw.swapPercent, 0, 100),
      swapUsedBytes: Math.max(0, Number(ramRaw.swapUsedBytes) || 0),
      swapTotalBytes: Math.max(0, Number(ramRaw.swapTotalBytes) || 0)
    },
    gpu: {
      available: Boolean(gpuRaw.available),
      hasUsage: Boolean(gpuRaw.hasUsage),
      percent: Number(gpuRaw.percent) >= 0 ? clamp(gpuRaw.percent, 0, 100) : -1,
      vramUsedBytes: Number(gpuRaw.vramUsedBytes) >= 0 ? Number(gpuRaw.vramUsedBytes) : -1,
      vramTotalBytes: Number(gpuRaw.vramTotalBytes) >= 0 ? Number(gpuRaw.vramTotalBytes) : -1,
      tempC: Number(gpuRaw.tempC) >= 0 ? clamp(gpuRaw.tempC, 0, 140) : -1,
      clockMhz: Number(gpuRaw.clockMhz) > 0 ? Math.round(Number(gpuRaw.clockMhz)) : -1,
      maxClockMhz: Number(gpuRaw.maxClockMhz) > 0 ? Math.round(Number(gpuRaw.maxClockMhz)) : -1,
      powerW: Number(gpuRaw.powerW) >= 0 ? Number(gpuRaw.powerW) : -1,
      name: truncateText(gpuRaw.name || "GPU", 36),
      driver: truncateText(gpuRaw.driver || "", 24)
    },
    temp: {
      available: Boolean(tempRaw.available),
      primaryC: Number(tempRaw.primaryC) >= 0 ? clamp(tempRaw.primaryC, 0, 140) : -1,
      primaryLabel: truncateText(tempRaw.primaryLabel || "CPU", 28),
      peakC: Number(tempRaw.peakC) >= 0 ? clamp(tempRaw.peakC, 0, 140) : -1,
      peakLabel: truncateText(tempRaw.peakLabel || "", 28),
      sensors: sensors
    },
    net: {
      available: Boolean(netRaw.available),
      iface: truncateText(netRaw.iface || "", 24),
      rxBytesPerSec: Math.max(0, Number(netRaw.rxBytesPerSec) || 0),
      txBytesPerSec: Math.max(0, Number(netRaw.txBytesPerSec) || 0)
    },
    disk: {
      available: Boolean(diskRaw.available),
      device: truncateText(diskRaw.device || "", 24),
      readBytesPerSec: Math.max(0, Number(diskRaw.readBytesPerSec) || 0),
      writeBytesPerSec: Math.max(0, Number(diskRaw.writeBytesPerSec) || 0)
    },
    power: {
      available: Boolean(powerRaw.available),
      watts: Number(powerRaw.watts) >= 0 ? Number(powerRaw.watts) : -1,
      batteryPercent: Number(powerRaw.batteryPercent) >= 0 ? clamp(powerRaw.batteryPercent, 0, 100) : -1,
      status: truncateText(powerRaw.status || "", 24)
    },
    processes: {
      byCpu: normProcs(procRaw.byCpu),
      byMem: normProcs(procRaw.byMem),
      groupedByCpu: normProcs(procRaw.groupedByCpu),
      groupedByMem: normProcs(procRaw.groupedByMem),
      totalCount: Math.max(0, Math.floor(Number(procRaw.totalCount) || 0))
    }
  }
}

function parseTerminateResult(raw) {
  if (!raw || typeof raw !== "string") return null
  var s = raw.trim()
  if (!s || s.length > 32768) return null
  var data = null
  try {
    data = JSON.parse(s)
  } catch (e) {
    return null
  }
  if (!data || typeof data !== "object" || data.type !== "terminateResult") return null
  return {
    ok: Boolean(data.ok),
    type: "terminateResult",
    name: truncateText(data.name || "process", 48),
    force: Boolean(data.force),
    signaled: Math.max(0, Math.floor(Number(data.signaled) || 0)),
    alreadyExited: Math.max(0, Math.floor(Number(data.alreadyExited) || 0)),
    blocked: Math.max(0, Math.floor(Number(data.blocked) || 0)),
    mismatch: Math.max(0, Math.floor(Number(data.mismatch) || 0))
  }
}

function sanitizeKillTargets(list) {
  var out = []
  if (!isList(list)) return out
  var seen = {}
  for (var i = 0; i < Math.min(list.length, 64); i++) {
    var t = list[i]
    if (!t || typeof t !== "object") continue
    var pid = Math.floor(Number(t.pid) || 0)
    var st = Math.floor(Number(t.startTime))
    if (pid <= 1 || !isFinite(st) || st < 0 || seen[pid]) continue
    seen[pid] = true
    out.push({ pid: pid, startTime: st })
  }
  return out
}

function emptyHistory() {
  return { cpu: [], ram: [], gpu: [], temp: [], net: [], disk: [], power: [] }
}

function pushBounded(arr, val, limit) {
  var next = Array.isArray(arr) ? arr.slice() : []
  next.push(clamp(val, 0, 100))
  if (next.length > limit) next = next.slice(next.length - limit)
  return next
}

function appendHistory(hist, snap) {
  var h = hist || emptyHistory()
  if (!snap) return h
  var gpuVal = snap.gpu.hasUsage
    ? snap.gpu.percent
    : (snap.gpu.clockMhz > 0 && snap.gpu.maxClockMhz > 0
      ? clamp(snap.gpu.clockMhz * 100 / snap.gpu.maxClockMhz, 0, 100)
      : (snap.gpu.tempC >= 0 ? tempBandFill(snap.gpu.tempC) * 100 : 0))
  var netVal = logRateFill(snap.net.rxBytesPerSec + snap.net.txBytesPerSec, 50 * 1024 * 1024) * 100
  var diskVal = logRateFill(snap.disk.readBytesPerSec + snap.disk.writeBytesPerSec, 200 * 1024 * 1024) * 100
  var tempVal = snap.temp.available ? tempBandFill(snap.temp.primaryC) * 100 : 0
  var powerVal = snap.power.available && snap.power.watts >= 0 ? clamp(snap.power.watts * 100 / 45, 0, 100) : 0
  return {
    cpu:   pushBounded(h.cpu, snap.cpu.percent, HISTORY_LIMIT),
    ram:   pushBounded(h.ram, snap.ram.percent, HISTORY_LIMIT),
    gpu:   pushBounded(h.gpu, gpuVal, HISTORY_LIMIT),
    temp:  pushBounded(h.temp, tempVal, HISTORY_LIMIT),
    net:   pushBounded(h.net, netVal, HISTORY_LIMIT),
    disk:  pushBounded(h.disk, diskVal, HISTORY_LIMIT),
    power: pushBounded(h.power, powerVal, HISTORY_LIMIT)
  }
}

// Compute compact bar slot descriptor for one metric id.
function describeBarMetric(metricId, snap, opts) {
  var o = opts || {}
  var warnPct = o.warnPercent !== undefined ? o.warnPercent : 75
  var critPct = o.critPercent !== undefined ? o.critPercent : 90
  var ramDisp = sanitizeRamDisplay(o.ramDisplay)
  var glyph = METRIC_GLYPHS[metricId] || "󰻠"

  if (!snap) {
    return {
      id: metricId,
      glyph: glyph,
      shortText: "—",
      compactText: "—",
      fill: 0,
      severity: "normal",
      available: true
    }
  }

  if (metricId === "cpu") {
    var pct = Math.round(snap.cpu.percent)
    return {
      id: "cpu",
      glyph: glyph,
      shortText: pct + "%",
      compactText: pct + "%",
      fill: clamp(snap.cpu.percent / 100, 0, 1),
      severity: severityForPercent(snap.cpu.percent, warnPct, critPct),
      available: true
    }
  }

  if (metricId === "ram") {
    var rPct = Math.round(snap.ram.percent)
    var text = ramDisp === "gib" && snap.ram.totalBytes > 0
      ? formatBytes(snap.ram.usedBytes, 1)
      : (rPct + "%")
    return {
      id: "ram",
      glyph: glyph,
      shortText: text,
      compactText: rPct + "%",
      fill: clamp(snap.ram.percent / 100, 0, 1),
      severity: severityForPercent(snap.ram.percent, warnPct, critPct),
      available: true
    }
  }

  if (metricId === "gpu") {
    if (!snap.gpu.available) {
      return { id: "gpu", glyph: glyph, shortText: "—", compactText: "—", fill: 0, severity: "normal", available: false }
    }
    if (snap.gpu.hasUsage && snap.gpu.percent >= 0) {
      var gp = Math.round(snap.gpu.percent)
      return {
        id: "gpu",
        glyph: glyph,
        shortText: gp + "%",
        compactText: gp + "%",
        fill: clamp(snap.gpu.percent / 100, 0, 1),
        severity: severityForPercent(snap.gpu.percent, warnPct, critPct),
        available: true
      }
    }
    if (snap.gpu.clockMhz > 0) {
      var ratio = snap.gpu.maxClockMhz > 0 ? clamp(snap.gpu.clockMhz / snap.gpu.maxClockMhz, 0, 1) : 0.35
      var cTxt = snap.gpu.clockMhz >= 1000 ? (snap.gpu.clockMhz / 1000).toFixed(1) + "G" : (snap.gpu.clockMhz + "M")
      return {
        id: "gpu",
        glyph: glyph,
        shortText: cTxt,
        compactText: cTxt,
        fill: ratio,
        severity: severityForTemp(snap.gpu.tempC),
        available: true
      }
    }
    var gt = snap.gpu.tempC >= 0 ? (Math.round(snap.gpu.tempC) + "°") : "—"
    return {
      id: "gpu",
      glyph: glyph,
      shortText: gt,
      compactText: gt,
      fill: tempBandFill(snap.gpu.tempC),
      severity: severityForTemp(snap.gpu.tempC),
      available: true
    }
  }

  if (metricId === "temp") {
    if (!snap.temp.available || snap.temp.primaryC < 0) {
      return { id: "temp", glyph: glyph, shortText: "—", compactText: "—", fill: 0, severity: "normal", available: false }
    }
    var tc = Math.round(snap.temp.primaryC) + "°"
    return {
      id: "temp",
      glyph: glyph,
      shortText: tc,
      compactText: tc,
      fill: tempBandFill(snap.temp.primaryC),
      severity: severityForTemp(snap.temp.primaryC),
      available: true
    }
  }

  if (metricId === "net") {
    if (!snap.net.available) {
      return { id: "net", glyph: glyph, shortText: "—", compactText: "—", fill: 0, severity: "normal", available: false }
    }
    var totalNet = snap.net.rxBytesPerSec + snap.net.txBytesPerSec
    var nTxt = formatRateCompact(totalNet)
    return {
      id: "net",
      glyph: glyph,
      shortText: nTxt,
      compactText: nTxt,
      fill: logRateFill(totalNet, 50 * 1024 * 1024),
      severity: "normal",
      available: true
    }
  }

  if (metricId === "disk") {
    if (!snap.disk.available) {
      return { id: "disk", glyph: glyph, shortText: "—", compactText: "—", fill: 0, severity: "normal", available: false }
    }
    var totalDisk = snap.disk.readBytesPerSec + snap.disk.writeBytesPerSec
    var dTxt = formatRateCompact(totalDisk)
    return {
      id: "disk",
      glyph: glyph,
      shortText: dTxt,
      compactText: dTxt,
      fill: logRateFill(totalDisk, 200 * 1024 * 1024),
      severity: "normal",
      available: true
    }
  }

  if (metricId === "power") {
    if (!snap.power.available || snap.power.watts < 0) {
      return { id: "power", glyph: glyph, shortText: "—", compactText: "—", fill: 0, severity: "normal", available: false }
    }
    var wTxt = snap.power.watts.toFixed(1) + "W"
    var pSev = snap.power.watts >= 35 ? "crit" : (snap.power.watts >= 24 ? "warn" : "normal")
    return {
      id: "power",
      glyph: glyph,
      shortText: wTxt,
      compactText: wTxt,
      fill: clamp(snap.power.watts / 45, 0, 1),
      severity: pSev,
      available: true
    }
  }

  return { id: metricId, glyph: glyph, shortText: "—", compactText: "—", fill: 0, severity: "normal", available: false }
}

function buildBarItems(metricIds, snap, opts) {
  var ids = parseBarMetrics(metricIds)
  var out = []
  for (var i = 0; i < ids.length; i++) {
    var d = describeBarMetric(ids[i], snap, opts)
    // Skip unavailable optional metrics (e.g. power on desktop) unless it's the only one
    if (!d.available && ids.length > 1 && snap) continue
    out.push(d)
  }
  if (out.length === 0) {
    out.push(describeBarMetric("cpu", snap, opts))
  }
  return out
}

function buildBarTooltip(snap, labels) {
  var l = labels || {}
  var title = neutralizeMarkup(l.title || "CoreLens", 48)
  if (!snap) {
    return title + "\n" + neutralizeMarkup(l.loading || "Reading system telemetry...", 100)
  }
  var lines = [title]
  var cpuPart = "CPU " + Math.round(snap.cpu.percent) + "%"
  if (snap.cpu.freqMhz > 0) cpuPart += " (" + formatClock(snap.cpu.freqMhz) + ")"
  var ramPart = "RAM " + Math.round(snap.ram.percent) + "% (" + formatBytes(snap.ram.usedBytes, 1) + "/" + formatBytes(snap.ram.totalBytes, 1) + ")"
  lines.push(neutralizeMarkup(cpuPart + " · " + ramPart, 140))

  var extra = []
  if (snap.temp.available && snap.temp.primaryC >= 0) {
    extra.push("Temp " + Math.round(snap.temp.primaryC) + "°C")
  }
  if (snap.gpu.available) {
    if (snap.gpu.hasUsage && snap.gpu.percent >= 0) extra.push("GPU " + Math.round(snap.gpu.percent) + "%")
    else if (snap.gpu.clockMhz > 0) extra.push("GPU " + snap.gpu.clockMhz + " MHz")
  }
  if (snap.power.available && snap.power.watts >= 0) {
    extra.push(snap.power.watts.toFixed(1) + " W")
  }
  if (extra.length > 0) lines.push(neutralizeMarkup(extra.join(" · "), 140))

  if (snap.net.available && (snap.net.rxBytesPerSec > 0 || snap.net.txBytesPerSec > 0)) {
    lines.push(neutralizeMarkup(
      "Net (" + snap.net.iface + "): ↓ " + formatRateLong(snap.net.rxBytesPerSec) + " · ↑ " + formatRateLong(snap.net.txBytesPerSec),
      140
    ))
  }
  if (l.hint) lines.push(neutralizeMarkup(l.hint, 140))
  return lines.join("\n")
}

// Rich realistic demo dataset for `omarchy agent look plugin --set demoMode=true` & preview.png
function buildDemoState() {
  var snap = {
    ok: true,
    ts: 1796850000,
    mode: "open",
    cpu: {
      percent: 28.4,
      cores: [42, 31, 18, 54, 22, 16, 29, 15],
      coreCount: 8,
      freqMhz: 2940,
      model: "Snapdragon X Oryon",
      load1: 1.42,
      load5: 1.18,
      load15: 0.94,
      uptimeSec: 184260
    },
    ram: {
      percent: 54.2,
      usedBytes: 8740000000,
      totalBytes: 16128000000,
      availableBytes: 7388000000,
      cachedBytes: 4210000000,
      swapPercent: 6.5,
      swapUsedBytes: 524000000,
      swapTotalBytes: 8064000000
    },
    gpu: {
      available: true,
      hasUsage: true,
      percent: 19.0,
      vramUsedBytes: 1610612736,
      vramTotalBytes: 8589934592,
      tempC: 46.0,
      clockMhz: 825,
      maxClockMhz: 1107,
      powerW: 11.4,
      name: "Radeon / Adreno GPU",
      driver: "amdgpu"
    },
    temp: {
      available: true,
      primaryC: 52.0,
      primaryLabel: "CPU Package",
      peakC: 56.0,
      peakLabel: "CPU Cluster",
      sensors: [
        { label: "CPU Package", valueC: 52.0, kind: "cpu" },
        { label: "GPU",         valueC: 46.0, kind: "gpu" },
        { label: "NVMe SSD",    valueC: 39.0, kind: "disk" },
        { label: "Battery",     valueC: 31.2, kind: "battery" }
      ]
    },
    net: {
      available: true,
      iface: "wlP4p1s0",
      rxBytesPerSec: 2480000,
      txBytesPerSec: 342000
    },
    disk: {
      available: true,
      device: "nvme0n1",
      readBytesPerSec: 18400000,
      writeBytesPerSec: 4250000
    },
    power: {
      available: true,
      watts: 8.4,
      batteryPercent: 76,
      status: "Discharging"
    },
    processes: {
      byCpu: [
        { pid: 4102, startTime: 1001, name: "quickshell",  cpuPercent: 7.8, memBytes: 342000000, count: 1, killable: false, protectedReason: "shell", targets: [] },
        { pid: 5218, startTime: 2001, name: "chromium",    cpuPercent: 6.4, memBytes: 910000000, count: 1, killable: true,  protectedReason: "",      targets: [{ pid: 5218, startTime: 2001 }] },
        { pid: 6041, startTime: 3001, name: "rustc",       cpuPercent: 5.9, memBytes: 645000000, count: 1, killable: true,  protectedReason: "",      targets: [{ pid: 6041, startTime: 3001 }] },
        { pid: 2980, startTime: 4001, name: "node",        cpuPercent: 3.1, memBytes: 428000000, count: 1, killable: true,  protectedReason: "",      targets: [{ pid: 2980, startTime: 4001 }] },
        { pid: 1812, startTime: 5001, name: "Hyprland",    cpuPercent: 2.2, memBytes: 218000000, count: 1, killable: false, protectedReason: "critical", targets: [] },
        { pid: 7310, startTime: 6001, name: "foot",        cpuPercent: 1.4, memBytes: 86000000,  count: 1, killable: true,  protectedReason: "",      targets: [{ pid: 7310, startTime: 6001 }] }
      ],
      byMem: [
        { pid: 5218, startTime: 2001, name: "chromium",    cpuPercent: 6.4, memBytes: 910000000, count: 1, killable: true,  protectedReason: "",      targets: [{ pid: 5218, startTime: 2001 }] },
        { pid: 6041, startTime: 3001, name: "rustc",       cpuPercent: 5.9, memBytes: 645000000, count: 1, killable: true,  protectedReason: "",      targets: [{ pid: 6041, startTime: 3001 }] },
        { pid: 2980, startTime: 4001, name: "node",        cpuPercent: 3.1, memBytes: 428000000, count: 1, killable: true,  protectedReason: "",      targets: [{ pid: 2980, startTime: 4001 }] },
        { pid: 4102, startTime: 1001, name: "quickshell",  cpuPercent: 7.8, memBytes: 342000000, count: 1, killable: false, protectedReason: "shell", targets: [] },
        { pid: 1812, startTime: 5001, name: "Hyprland",    cpuPercent: 2.2, memBytes: 218000000, count: 1, killable: false, protectedReason: "critical", targets: [] },
        { pid: 7310, startTime: 6001, name: "foot",        cpuPercent: 1.4, memBytes: 86000000,  count: 1, killable: true,  protectedReason: "",      targets: [{ pid: 7310, startTime: 6001 }] }
      ],
      groupedByCpu: [
        { pid: 5218, startTime: 2001, name: "Chromium",      cpuPercent: 11.6, memBytes: 2480000000, count: 8, killable: true,  protectedReason: "",         targets: [{ pid: 5218, startTime: 2001 }] },
        { pid: 6041, startTime: 3001, name: "rustc",         cpuPercent: 7.4,  memBytes: 980000000,  count: 2, killable: true,  protectedReason: "",         targets: [{ pid: 6041, startTime: 3001 }] },
        { pid: 4102, startTime: 1001, name: "Omarchy Shell", cpuPercent: 5.2,  memBytes: 342000000,  count: 1, killable: false, protectedReason: "shell",    targets: [] },
        { pid: 2980, startTime: 4001, name: "Node.js",       cpuPercent: 3.6,  memBytes: 760000000,  count: 4, killable: true,  protectedReason: "",         targets: [{ pid: 2980, startTime: 4001 }] },
        { pid: 1812, startTime: 5001, name: "Hyprland",      cpuPercent: 2.2,  memBytes: 218000000,  count: 1, killable: false, protectedReason: "critical", targets: [] },
        { pid: 7310, startTime: 6001, name: "Foot",          cpuPercent: 1.4,  memBytes: 142000000,  count: 3, killable: true,  protectedReason: "",         targets: [{ pid: 7310, startTime: 6001 }] }
      ],
      groupedByMem: [
        { pid: 5218, startTime: 2001, name: "Chromium",      cpuPercent: 11.6, memBytes: 2480000000, count: 8, killable: true,  protectedReason: "",         targets: [{ pid: 5218, startTime: 2001 }] },
        { pid: 6041, startTime: 3001, name: "rustc",         cpuPercent: 7.4,  memBytes: 980000000,  count: 2, killable: true,  protectedReason: "",         targets: [{ pid: 6041, startTime: 3001 }] },
        { pid: 2980, startTime: 4001, name: "Node.js",       cpuPercent: 3.6,  memBytes: 760000000,  count: 4, killable: true,  protectedReason: "",         targets: [{ pid: 2980, startTime: 4001 }] },
        { pid: 4102, startTime: 1001, name: "Omarchy Shell", cpuPercent: 5.2,  memBytes: 342000000,  count: 1, killable: false, protectedReason: "shell",    targets: [] },
        { pid: 1812, startTime: 5001, name: "Hyprland",      cpuPercent: 2.2,  memBytes: 218000000,  count: 1, killable: false, protectedReason: "critical", targets: [] },
        { pid: 7310, startTime: 6001, name: "Foot",          cpuPercent: 1.4,  memBytes: 142000000,  count: 3, killable: true,  protectedReason: "",         targets: [{ pid: 7310, startTime: 6001 }] }
      ],
      totalCount: 236
    }
  }

  var hist = emptyHistory()
  for (var i = 0; i < HISTORY_LIMIT; i++) {
    var t = i / (HISTORY_LIMIT - 1)
    var cpuV = 18 + Math.sin(t * 11.5) * 11 + Math.cos(t * 23.0) * 6 + (i > 34 && i < 48 ? 22 : 0)
    var ramV = 48 + t * 6.5 + Math.sin(t * 4.2) * 1.4
    var gpuV = 14 + Math.sin(t * 7.8 + 1.2) * 8 + (i > 38 && i < 50 ? 14 : 0)
    var tmpV = 28 + Math.sin(t * 5.0) * 4 + (i > 36 ? 6 : 0)
    var netV = 22 + Math.abs(Math.sin(t * 14.0)) * 36
    var dskV = 15 + Math.abs(Math.cos(t * 17.0)) * 28
    var pwrV = 18 + Math.sin(t * 6.0) * 5
    hist.cpu.push(clamp(cpuV, 4, 96))
    hist.ram.push(clamp(ramV, 20, 92))
    hist.gpu.push(clamp(gpuV, 3, 95))
    hist.temp.push(clamp(tmpV, 10, 90))
    hist.net.push(clamp(netV, 2, 95))
    hist.disk.push(clamp(dskV, 2, 95))
    hist.power.push(clamp(pwrV, 8, 85))
  }
  // Anchor final history sample to exact current hero gauge readings
  hist.cpu[HISTORY_LIMIT - 1] = snap.cpu.percent
  hist.ram[HISTORY_LIMIT - 1] = snap.ram.percent
  hist.gpu[HISTORY_LIMIT - 1] = snap.gpu.percent
  return { snap: snap, history: hist }
}
