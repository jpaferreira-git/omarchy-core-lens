import QtQuick
import Quickshell
import Quickshell.Io
import qs.Commons
import qs.Commons as Commons
import qs.Ui
import "CoreModel.js" as Model

// CoreLens: customizable multi-source system monitor for the Omarchy bar.
// Uses a single low-overhead read-only Python stdlib streaming worker that slows
// down when closed and wakes instantly via stdin commands when opened.
BarWidget {
  id: root
  moduleName: "io.github.yanntalhouarne.core-lens"

  // Public / previewable properties (`omarchy agent look plugin --set ...`)
  property bool popupOpen: false
  property string activeTab: "overview" // "overview" | "processes" | "bar"
  property bool demoMode: false
  property string previewStyleOverride: ""
  property string previewMetricsOverride: ""

  // Live settings from ~/.config/omarchy/shell.json (with immediate local mirror)
  readonly property string configuredBarStyle: Model.sanitizeBarStyle(setting("barStyle", "rings"))
  readonly property var configuredBarMetrics: Model.parseBarMetrics(setting("barMetrics", "cpu,ram"))
  readonly property string configuredRamDisplay: Model.sanitizeRamDisplay(setting("ramDisplay", "percent"))
  readonly property bool configuredQuietMode: Boolean(setting("quietMode", false))
  readonly property int configuredWarnPercent: Math.max(50, Math.min(95, Math.round(Number(setting("warnPercent", 75)) || 75)))
  readonly property int configuredCritPercent: Math.max(configuredWarnPercent + 1, Math.min(100, Math.round(Number(setting("critPercent", 90)) || 90)))
  readonly property int closedRefreshSec: Math.max(1, Math.min(30, Math.round(Number(setting("closedRefreshSec", 3)) || 3)))
  readonly property int openRefreshSec: Math.max(1, Math.min(10, Math.round(Number(setting("openRefreshSec", 2)) || 2)))
  readonly property string networkInterface: String(setting("networkInterface", "") || "")

  // Optimistic local state so clicking inside the Bar tab updates on the very first frame
  property string localBarStyle: ""
  property var localBarMetrics: null
  property string localRamDisplay: ""
  property int localQuietMode: -1
  property int localWarnPercent: -1
  property int localCritPercent: -1

  readonly property string activeBarStyle: previewStyleOverride
    ? Model.sanitizeBarStyle(previewStyleOverride)
    : (localBarStyle ? Model.sanitizeBarStyle(localBarStyle) : configuredBarStyle)
  readonly property var activeBarMetrics: previewMetricsOverride
    ? Model.parseBarMetrics(previewMetricsOverride)
    : (localBarMetrics !== null ? localBarMetrics : configuredBarMetrics)
  readonly property string activeRamDisplay: localRamDisplay ? Model.sanitizeRamDisplay(localRamDisplay) : configuredRamDisplay
  readonly property bool activeQuietMode: localQuietMode >= 0 ? (localQuietMode === 1) : configuredQuietMode
  readonly property int activeWarnPercent: localWarnPercent >= 0 ? localWarnPercent : configuredWarnPercent
  readonly property int activeCritPercent: Math.max(activeWarnPercent + 1, localCritPercent >= 0 ? localCritPercent : configuredCritPercent)

  onConfiguredBarStyleChanged: localBarStyle = ""
  onConfiguredBarMetricsChanged: localBarMetrics = null
  onConfiguredRamDisplayChanged: localRamDisplay = ""
  onConfiguredQuietModeChanged: localQuietMode = -1
  onConfiguredWarnPercentChanged: localWarnPercent = -1
  onConfiguredCritPercentChanged: localCritPercent = -1

  // Telemetry state
  property var snapshot: null
  property var history: Model.emptyHistory()
  property string toastText: ""
  property bool toastIsError: false

  readonly property var _demoBundle: demoMode ? Model.buildDemoState() : null
  readonly property var activeSnapshot: (demoMode && _demoBundle) ? _demoBundle.snap : snapshot
  readonly property var activeHistory: (demoMode && _demoBundle) ? _demoBundle.history : history

  readonly property var barItems: Model.buildBarItems(activeBarMetrics, activeSnapshot, {
    warnPercent: activeWarnPercent,
    critPercent: activeCritPercent,
    ramDisplay: activeRamDisplay
  })

  readonly property string pluginDir: {
    var u = String(Qt.resolvedUrl("."))
    if (u.indexOf("file://") === 0) u = u.slice(7)
    return u.replace(/\/+$/, "")
  }
  readonly property string helperPath: pluginDir + "/helpers/core_monitor.py"

  implicitWidth: button.implicitWidth
  implicitHeight: button.implicitHeight

  Commons.Translations {
    id: strings
    directory: Qt.resolvedUrl("i18n")
  }

  function close() {
    popupOpen = false
  }

  function _showToast(msg, isErr) {
    toastText = Model.truncateText(msg, 120)
    toastIsError = Boolean(isErr)
    toastTimer.restart()
  }

  function _persistSetting(key, value) {
    if (key === "barStyle") localBarStyle = String(value)
    else if (key === "barMetrics") localBarMetrics = Model.parseBarMetrics(value)
    else if (key === "ramDisplay") localRamDisplay = String(value)
    else if (key === "quietMode") localQuietMode = value ? 1 : 0
    else if (key === "warnPercent") localWarnPercent = Number(value)
    else if (key === "critPercent") localCritPercent = Number(value)

    if (root.bar && root.bar.shell && typeof root.bar.shell.updateEntryInline === "function") {
      var patch = ({})
      patch[key] = value
      var next = Model.mergeInlineSettings(root.settings, patch)
      root.bar.shell.updateEntryInline(root.moduleName, next)
    }
    _pushWorkerConfig()
  }

  function _pushWorkerConfig() {
    if (demoMode || !monitorProc.running) return
    var msg = JSON.stringify({
      cmd: "config",
      mode: root.popupOpen ? "open" : "closed",
      interval: root.popupOpen ? root.openRefreshSec : root.closedRefreshSec,
      metrics: root.activeBarMetrics,
      netIface: root.networkInterface
    })
    monitorProc.write(msg + "\n")
  }

  function requestRefresh() {
    if (demoMode) return
    if (monitorProc.running) {
      monitorProc.write('{"cmd":"refresh"}\n')
    } else {
      monitorProc.running = true
    }
  }

  function launchBtop() {
    if (demoMode) return
    Quickshell.execDetached(["omarchy-launch-or-focus-tui", "btop"])
  }

  function copyPid(pid) {
    var cleanPid = String(Math.max(0, Math.floor(Number(pid) || 0)))
    if (cleanPid === "0" || demoMode) return
    if (copyProc.running) copyProc.running = false
    copyProc.payload = cleanPid
    copyProc.stdinEnabled = true
    copyProc.command = ["wl-copy", "--type", "text/plain;charset=utf-8"]
    copyProc.running = true
  }

  function terminateProcess(name, targets, force) {
    var cleanTargets = Model.sanitizeKillTargets(targets)
    var cleanName = Model.truncateText(name || "process", 48)
    if (cleanTargets.length === 0) return
    if (demoMode) {
      if (force) {
        _showToast(cleanTargets.length > 1
          ? strings.t("toast.processForcedMany").arg(cleanName).arg(cleanTargets.length)
          : strings.t("toast.processForced").arg(cleanName), false)
      } else {
        _showToast(cleanTargets.length > 1
          ? strings.t("toast.processEndedMany").arg(cleanName).arg(cleanTargets.length)
          : strings.t("toast.processEnded").arg(cleanName), false)
      }
      return
    }
    if (!monitorProc.running) return
    monitorProc.write(JSON.stringify({
      cmd: "terminate",
      name: cleanName,
      targets: cleanTargets,
      force: Boolean(force)
    }) + "\n")
  }

  function _handleTerminateResult(res) {
    if (!res) return
    var nm = res.name || "process"
    if (res.signaled > 0) {
      if (res.force) {
        _showToast(res.signaled > 1
          ? strings.t("toast.processForcedMany").arg(nm).arg(res.signaled)
          : strings.t("toast.processForced").arg(nm), false)
      } else {
        _showToast(res.signaled > 1
          ? strings.t("toast.processEndedMany").arg(nm).arg(res.signaled)
          : strings.t("toast.processEnded").arg(nm), false)
      }
    } else if (res.blocked > 0) {
      _showToast(strings.t("toast.processProtected").arg(nm), true)
    } else {
      _showToast(strings.t("toast.processExited").arg(nm), false)
    }
  }

  onUnderFullscreenChanged: {
    if (underFullscreen && popupOpen) close()
  }

  onPopupOpenChanged: _pushWorkerConfig()
  onClosedRefreshSecChanged: _pushWorkerConfig()
  onOpenRefreshSecChanged: _pushWorkerConfig()
  onNetworkInterfaceChanged: _pushWorkerConfig()
  onDemoModeChanged: {
    if (demoMode && monitorProc.running) {
      monitorProc.write('{"cmd":"quit"}\n')
      monitorProc.running = false
    } else if (!demoMode && !monitorProc.running) {
      monitorProc.running = true
    }
  }

  Component.onCompleted: {
    if (!demoMode) monitorProc.running = true
  }

  Component.onDestruction: {
    if (monitorProc.running) {
      monitorProc.write('{"cmd":"quit"}\n')
      monitorProc.stdinEnabled = false
      monitorProc.running = false
    }
    if (copyProc.running) {
      copyProc.payload = ""
      copyProc.stdinEnabled = false
      copyProc.running = false
    }
  }

  Timer {
    id: toastTimer
    interval: 3400
    onTriggered: {
      root.toastText = ""
      root.toastIsError = false
    }
  }

  Timer {
    id: restartTimer
    interval: 4000
    onTriggered: {
      if (!root.demoMode && !monitorProc.running) monitorProc.running = true
    }
  }

  // Single long-lived, stdin-controlled telemetry worker (zero fork storms!)
  Process {
    id: monitorProc
    command: ["python3", root.helperPath, "--stream"]
    stdinEnabled: true
    onStarted: root._pushWorkerConfig()
    stdout: SplitParser {
      onRead: function(line) {
        var termRes = Model.parseTerminateResult(line)
        if (termRes) {
          root._handleTerminateResult(termRes)
          return
        }
        var parsed = Model.parseTelemetryLine(line)
        if (!parsed) return
        root.snapshot = parsed
        root.history = Model.appendHistory(root.history, parsed)
      }
    }
    onExited: function() {
      if (!root.demoMode) restartTimer.restart()
    }
  }

  // Safe stdin-only clipboard copy for PIDs (never places values in argv)
  Process {
    id: copyProc
    property string payload: ""
    onStarted: {
      if (stdinEnabled) {
        write(payload)
        payload = ""
        stdinEnabled = false
      }
    }
    onExited: function(code) {
      payload = ""
      stdinEnabled = false
      if (code === 0) root._showToast(strings.t("toast.pidCopied"))
    }
  }

  // ==================== BAR WIDGET BUTTON ====================
  WidgetButton {
    id: button
    bar: root.bar
    text: ""
    labelVisible: false
    hasVisualContent: true
    fixedWidth: root.vertical ? -1 : Math.ceil(barMetricsView.implicitWidth + Style.spaceReal(12))
    fixedHeight: root.vertical ? Math.ceil(barMetricsView.implicitHeight + Style.spaceReal(10)) : -1
    tooltipText: Model.buildBarTooltip(root.activeSnapshot, {
      title: strings.t("plugin.name"),
      loading: strings.t("tooltip.loading"),
      hint: strings.t("tooltip.hint")
    })

    onPressed: function(mouseButton) {
      if (mouseButton === Qt.MiddleButton) {
        root.launchBtop()
      } else if (mouseButton === Qt.RightButton) {
        if (root.popupOpen && root.activeTab === "bar") {
          root.close()
        } else {
          root.activeTab = "bar"
          root.popupOpen = true
        }
      } else {
        if (root.popupOpen) {
          root.close()
        } else {
          root.popupOpen = true
        }
      }
    }

    BarMetricsView {
      id: barMetricsView
      anchors.centerIn: parent
      barStyle: root.activeBarStyle
      items: root.barItems
      history: root.activeHistory
      vertical: root.vertical
      quietMode: root.activeQuietMode
      hovered: button.tooltipHovered || root.popupOpen
      foregroundColor: root.bar ? root.bar.barForeground : Commons.Color.foreground
      accentColor: Commons.Color.accent
      warningColor: Commons.Color.warning
      urgentColor: root.bar ? root.bar.urgent : Commons.Color.urgent
      fontFamily: root.bar ? root.bar.fontFamily : Style.font.family
    }
  }

  // ==================== 3-TAB DASHBOARD POPUP ====================
  PopupCard {
    id: popup
    anchorItem: root
    bar: root.bar
    owner: root
    open: root.popupOpen
    contentWidth: popup.fittedContentWidth(Style.space(524))
    contentHeight: popup.fittedContentHeight(panel.implicitHeight)

    CorePanelContent {
      id: panel
      width: parent.width
      open: root.popupOpen
      strings: strings
      activeTab: root.activeTab
      snapshot: root.activeSnapshot
      history: root.activeHistory
      barStyle: root.activeBarStyle
      barMetrics: root.activeBarMetrics
      ramDisplay: root.activeRamDisplay
      quietMode: root.activeQuietMode
      warnPercent: root.activeWarnPercent
      critPercent: root.activeCritPercent
      toastText: root.toastText
      toastIsError: root.toastIsError

      onTabSelected: function(tab) { root.activeTab = tab }
      onCloseRequested: root.close()
      onRefreshRequested: root.requestRefresh()
      onOpenBtopRequested: {
        root.close()
        root.launchBtop()
      }
      onCopyPidRequested: function(pid) { root.copyPid(pid) }
      onTerminateProcessRequested: function(name, targets, force) { root.terminateProcess(name, targets, force) }
      onBarStyleSelected: function(style) { root._persistSetting("barStyle", Model.sanitizeBarStyle(style)) }
      onMetricToggled: function(metricId) {
        var next = Model.toggleBarMetric(root.activeBarMetrics, metricId)
        root._persistSetting("barMetrics", Model.serializeBarMetrics(next))
      }
      onMetricMoved: function(metricId, delta) {
        var next = Model.moveBarMetric(root.activeBarMetrics, metricId, delta)
        root._persistSetting("barMetrics", Model.serializeBarMetrics(next))
      }
      onRamDisplaySelected: function(mode) { root._persistSetting("ramDisplay", Model.sanitizeRamDisplay(mode)) }
      onQuietModeToggled: function(val) { root._persistSetting("quietMode", Boolean(val)) }
      onWarnPercentChangedReq: function(val) {
        var clamped = Math.max(50, Math.min(95, Math.round(val)))
        root._persistSetting("warnPercent", clamped)
      }
      onCritPercentChangedReq: function(val) {
        var clamped = Math.max(root.activeWarnPercent + 5, Math.min(100, Math.round(val)))
        root._persistSetting("critPercent", clamped)
      }
    }
  }
}
