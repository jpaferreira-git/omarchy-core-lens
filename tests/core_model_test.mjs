import test from "node:test"
import assert from "node:assert/strict"
import fs from "node:fs"
import path from "node:path"
import vm from "node:vm"
import { fileURLToPath } from "node:url"

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const repoRoot = path.resolve(__dirname, "..")

function loadModel() {
  const src = fs.readFileSync(path.join(repoRoot, "CoreModel.js"), "utf8").replace(/^\.pragma library\s*\n/, "")
  const sandbox = { Math, Number, String, Boolean, Array, Object, JSON, isFinite }
  vm.createContext(sandbox)
  vm.runInContext(src, sandbox, { filename: "CoreModel.js" })
  return sandbox
}

const M = loadModel()

test("neutralizeMarkup escapes HTML/tracker payloads and strips control chars", () => {
  const evil = '<img src="https://evil.invalid/x">\n\tCPU & <b>"100%"</b>'
  const out = M.neutralizeMarkup(evil, 120)
  assert.equal(out.includes("<"), false)
  assert.equal(out.includes(">"), false)
  assert.equal(out.includes("&lt;img"), true)
  assert.equal(out.includes("\n"), false)
  assert.equal(M.neutralizeMarkup("a".repeat(200), 20).length, 20)
})

test("bar style and multi-source metric helpers validate, toggle, and reorder safely", () => {
  assert.equal(M.sanitizeBarStyle("SPARK"), "spark")
  assert.equal(M.sanitizeBarStyle("unknown"), "rings")

  assert.deepEqual([...M.parseBarMetrics("cpu, ram, temp, cpu, bogus")], ["cpu", "ram", "temp"])
  assert.deepEqual([...M.parseBarMetrics("")], ["cpu", "ram"])

  // Cannot remove the last remaining metric
  assert.deepEqual([...M.toggleBarMetric(["cpu"], "cpu")], ["cpu"])
  assert.deepEqual([...M.toggleBarMetric(["cpu", "ram"], "temp")], ["cpu", "ram", "temp"])
  assert.deepEqual([...M.toggleBarMetric(["cpu", "ram", "temp"], "ram")], ["cpu", "temp"])

  // Reordering respects bounds
  assert.deepEqual([...M.moveBarMetric(["cpu", "ram", "temp"], "temp", -1)], ["cpu", "temp", "ram"])
  assert.deepEqual([...M.moveBarMetric(["cpu", "ram", "temp"], "cpu", -1)], ["cpu", "ram", "temp"])
  assert.deepEqual([...M.moveBarMetric(["cpu", "ram", "temp"], "cpu", 1)], ["ram", "cpu", "temp"])
})

test("parseTelemetryLine normalizes valid snapshots and rejects malformed input", () => {
  assert.equal(M.parseTelemetryLine(""), null)
  assert.equal(M.parseTelemetryLine("{bad json"), null)
  assert.equal(M.parseTelemetryLine(JSON.stringify({ ok: false })), null)

  const snap = M.parseTelemetryLine(JSON.stringify({
    ok: true,
    mode: "open",
    cpu: { percent: 142, cores: [12, -5, 110], coreCount: 3, freqMhz: 2400, model: "<b>CPU</b>" },
    ram: { percent: 55.2, usedBytes: 8e9, totalBytes: 16e9 },
    gpu: { available: true, hasUsage: true, percent: 33, tempC: 54 },
    temp: { available: true, primaryC: 62, sensors: [{ label: "CPU", valueC: 62, kind: "cpu" }] },
    net: { available: true, iface: "wlan0", rxBytesPerSec: 1024000, txBytesPerSec: 2048 },
    disk: { available: true, device: "nvme0n1", readBytesPerSec: 4096, writeBytesPerSec: 8192 },
    power: { available: true, watts: 9.2, batteryPercent: 80, status: "Discharging" },
    processes: {
      byCpu: [
        { pid: 42, startTime: 9001, name: "<evil>", cpuPercent: 18, memBytes: 1e8, count: 1, killable: true, targets: [{ pid: 42, startTime: 9001 }] },
        { pid: 1, startTime: 1, name: "systemd", cpuPercent: 1, memBytes: 1e7, count: 1, killable: true, targets: [{ pid: 1, startTime: 1 }] }
      ],
      totalCount: 99
    }
  }))
  assert.ok(snap)
  assert.equal(snap.cpu.percent, 100)
  assert.deepEqual([...snap.cpu.cores], [12, 0, 100])
  assert.equal(snap.processes.byCpu[0].pid, 42)
  assert.equal(snap.processes.byCpu[0].killable, true)
  assert.equal(snap.processes.byCpu[0].targets.length, 1)
  // PID 1 target must always be stripped by sanitizeKillTargets / normTargets
  assert.equal(snap.processes.byCpu[1].killable, false)
  assert.equal(snap.processes.byCpu[1].targets.length, 0)

  // Terminate result lines must not be parsed as telemetry snapshots
  const termLine = JSON.stringify({ ok: true, type: "terminateResult", name: "Slack", force: false, signaled: 4, alreadyExited: 0, blocked: 0, mismatch: 0 })
  assert.equal(M.parseTelemetryLine(termLine), null)
  const tr = M.parseTerminateResult(termLine)
  assert.ok(tr)
  assert.equal(tr.name, "Slack")
  assert.equal(tr.signaled, 4)
  assert.equal(tr.force, false)
})

test("describeBarMetric and buildBarTooltip format values and neutralize markup sinks", () => {
  const demo = M.buildDemoState()
  const items = [...M.buildBarItems(["cpu", "ram", "temp", "power"], demo.snap, { ramDisplay: "gib", warnPercent: 75, critPercent: 90 })]
  assert.equal(items.length, 4)
  assert.equal(items[0].shortText, "28%")
  assert.equal(items[1].shortText, "8.1G")
  assert.equal(items[2].shortText, "52°")
  assert.equal(items[3].shortText, "8.4W")

  const evilSnap = JSON.parse(JSON.stringify(demo.snap))
  evilSnap.net.iface = '<img src="x">'
  const tip = M.buildBarTooltip(evilSnap, { title: "CoreLens", hint: "<b>Hint</b>" })
  assert.equal(tip.includes("<img"), false)
  assert.equal(tip.includes("&lt;img"), true)
  assert.equal(tip.includes("<b>"), false)
})

test("appendHistory bounds rolling samples to HISTORY_LIMIT", () => {
  const demo = M.buildDemoState()
  let h = M.emptyHistory()
  for (let i = 0; i < 80; i++) {
    h = M.appendHistory(h, demo.snap)
  }
  assert.equal(h.cpu.length, M.HISTORY_LIMIT)
  assert.equal(h.ram.length, M.HISTORY_LIMIT)
  assert.equal(h.net.length, M.HISTORY_LIMIT)
})

test("UI safety audit: QML files use PlainText, neutralize tooltips, and never pass secrets in wl-copy argv", () => {
  const qmlFiles = ["BarWidget.qml", "BarMetricsView.qml", "CorePanelContent.qml", "RingGauge.qml", "SparkCanvas.qml", "PlainText.qml"]
  for (const file of qmlFiles) {
    const content = fs.readFileSync(path.join(repoRoot, file), "utf8")
    if (file !== "PlainText.qml") {
      assert.equal(/\bText\s*\{/.test(content), false, `${file} must use PlainText instead of raw Text`)
    } else {
      assert.equal(content.includes("textFormat: Text.PlainText"), true)
    }
    for (const match of content.matchAll(/tooltipText\s*:\s*([^\n]+)/g)) {
      const expr = match[1]
      assert.equal(
        expr.includes("Model.neutralizeMarkup(") || expr.includes("Model.buildBarTooltip("),
        true,
        `${file} tooltipText must neutralize markup: ${expr}`
      )
    }
    assert.equal(/wl-copy["']\s*,\s*["']--["']\s*,/.test(content), false, `${file} must pass wl-copy data via stdin`)
  }
})

test("i18n audit: every strings.t key exists in en.json and all 7 locale catalogs match keys", () => {
  const i18nDir = path.join(repoRoot, "i18n")
  const en = JSON.parse(fs.readFileSync(path.join(i18nDir, "en.json"), "utf8"))
  const enKeys = Object.keys(en).sort()

  for (const file of ["BarWidget.qml", "BarMetricsView.qml", "CorePanelContent.qml"]) {
    const content = fs.readFileSync(path.join(repoRoot, file), "utf8")
    for (const match of content.matchAll(/strings\.t\(\s*"([^"]+)"\s*\)/g)) {
      assert.equal(Object.prototype.hasOwnProperty.call(en, match[1]), true, `Missing key '${match[1]}' in en.json (${file})`)
    }
  }
  for (const mid of M.ALL_METRICS) {
    assert.equal(Object.prototype.hasOwnProperty.call(en, `metric.${mid}`), true, `Missing metric.${mid} in en.json`)
  }

  const localeFiles = fs.readdirSync(i18nDir).filter((f) => f.endsWith(".json"))
  assert.ok(localeFiles.length >= 7, "should ship at least 7 locale catalogs")
  for (const lf of localeFiles) {
    const cat = JSON.parse(fs.readFileSync(path.join(i18nDir, lf), "utf8"))
    assert.deepEqual(Object.keys(cat).sort(), enKeys, `${lf} keys must match en.json`)
  }
})
