import QtQuick
import qs.Commons
import qs.Commons as Commons

// Reusable crisp Canvas sparkline / multi-series area chart.
// Used both as a 28x14 micro-sparkline in the top bar and as the 2-minute
// interactive telemetry chart in the Overview dashboard.
Item {
  id: root

  property var series: []             // Array of { values: [0..100], color: color, fill: bool, dashed: bool, lineWidth: real }
  property bool showGrid: false
  property color gridColor: Qt.rgba(Commons.Color.popups.text.r, Commons.Color.popups.text.g, Commons.Color.popups.text.b, 0.12)
  property bool interactive: false
  property int hoverIndex: -1         // -1 when not scrubbing

  onSeriesChanged: canvas.requestPaint()
  onGridColorChanged: canvas.requestPaint()
  onHoverIndexChanged: canvas.requestPaint()
  onWidthChanged: canvas.requestPaint()
  onHeightChanged: canvas.requestPaint()

  Canvas {
    id: canvas
    anchors.fill: parent
    antialiasing: true
    renderStrategy: Canvas.Cooperative

    onPaint: {
      var ctx = getContext("2d")
      var w = width
      var h = height
      if (w <= 4 || h <= 4) return
      ctx.clearRect(0, 0, w, h)

      var padTop = root.showGrid ? 4 : 1.5
      var padBot = root.showGrid ? 4 : 1.5
      var padX = root.showGrid ? 2 : 1
      var plotW = Math.max(1, w - padX * 2)
      var plotH = Math.max(1, h - padTop - padBot)

      // Optional subtle horizontal gridlines (25%, 50%, 75%, 100%)
      if (root.showGrid) {
        ctx.save()
        ctx.strokeStyle = root.gridColor.toString()
        ctx.lineWidth = 1
        var levels = [0.0, 0.25, 0.5, 0.75, 1.0]
        for (var g = 0; g < levels.length; g++) {
          var gy = Math.round(padTop + plotH * levels[g]) + 0.5
          ctx.beginPath()
          ctx.moveTo(padX, gy)
          ctx.lineTo(w - padX, gy)
          ctx.stroke()
        }
        ctx.restore()
      }

      var list = Array.isArray(root.series) ? root.series : []
      var maxCount = 0
      for (var s = 0; s < list.length; s++) {
        var vals = list[s] && Array.isArray(list[s].values) ? list[s].values : []
        if (vals.length > maxCount) maxCount = vals.length
      }
      if (maxCount < 2) return

      for (var i = list.length - 1; i >= 0; i--) {
        var cfg = list[i]
        if (!cfg || !Array.isArray(cfg.values) || cfg.values.length < 2) continue
        var pts = cfg.values
        var n = pts.length
        var col = Qt.color(cfg.color || Commons.Color.accent)
        var lw = cfg.lineWidth > 0 ? cfg.lineWidth : (root.showGrid ? 1.8 : 1.35)

        // Build coordinates aligned to right edge
        var xs = []
        var ys = []
        var xStep = plotW / Math.max(1, maxCount - 1)
        var xOffset = padX + (maxCount - n) * xStep
        for (var k = 0; k < n; k++) {
          var v = Math.max(0, Math.min(100, Number(pts[k]) || 0))
          xs.push(xOffset + k * xStep)
          ys.push(padTop + plotH * (1 - v / 100))
        }

        // Optional soft vertical gradient fill under line
        if (cfg.fill) {
          ctx.save()
          var grad = ctx.createLinearGradient(0, padTop, 0, padTop + plotH)
          grad.addColorStop(0.0, Qt.rgba(col.r, col.g, col.b, root.showGrid ? 0.30 : 0.28).toString())
          grad.addColorStop(1.0, Qt.rgba(col.r, col.g, col.b, 0.02).toString())
          ctx.fillStyle = grad
          ctx.beginPath()
          ctx.moveTo(xs[0], padTop + plotH)
          ctx.lineTo(xs[0], ys[0])
          for (var f = 1; f < n - 1; f++) {
            var mx = (xs[f] + xs[f + 1]) / 2
            var my = (ys[f] + ys[f + 1]) / 2
            ctx.quadraticCurveTo(xs[f], ys[f], mx, my)
          }
          ctx.lineTo(xs[n - 1], ys[n - 1])
          ctx.lineTo(xs[n - 1], padTop + plotH)
          ctx.closePath()
          ctx.fill()
          ctx.restore()
        }

        // Crisp stroke
        ctx.save()
        ctx.strokeStyle = col.toString()
        ctx.lineWidth = lw
        ctx.lineCap = "round"
        ctx.lineJoin = "round"
        if (cfg.dashed && typeof ctx.setLineDash === "function") {
          ctx.setLineDash([4, 3])
        }
        ctx.beginPath()
        ctx.moveTo(xs[0], ys[0])
        for (var p = 1; p < n - 1; p++) {
          var cx = (xs[p] + xs[p + 1]) / 2
          var cy = (ys[p] + ys[p + 1]) / 2
          ctx.quadraticCurveTo(xs[p], ys[p], cx, cy)
        }
        ctx.lineTo(xs[n - 1], ys[n - 1])
        ctx.stroke()

        // Active live endpoint dot on primary series
        if (root.showGrid && i === 0 && root.hoverIndex < 0) {
          ctx.fillStyle = col.toString()
          ctx.beginPath()
          ctx.arc(xs[n - 1], ys[n - 1], 2.6, 0, Math.PI * 2, false)
          ctx.fill()
        }
        ctx.restore()
      }

      // Hover scrub hairline + marker dots
      if (root.interactive && root.hoverIndex >= 0 && root.hoverIndex < maxCount) {
        var hxStep = plotW / Math.max(1, maxCount - 1)
        var hx = Math.round(padX + root.hoverIndex * hxStep) + 0.5
        ctx.save()
        ctx.strokeStyle = Qt.rgba(Commons.Color.popups.text.r, Commons.Color.popups.text.g, Commons.Color.popups.text.b, 0.35).toString()
        ctx.lineWidth = 1
        ctx.beginPath()
        ctx.moveTo(hx, padTop)
        ctx.lineTo(hx, padTop + plotH)
        ctx.stroke()

        for (var d = 0; d < list.length; d++) {
          var dCfg = list[d]
          if (!dCfg || !Array.isArray(dCfg.values) || dCfg.values.length < 2) continue
          var offset = maxCount - dCfg.values.length
          var localIdx = root.hoverIndex - offset
          if (localIdx < 0 || localIdx >= dCfg.values.length) continue
          var dv = Math.max(0, Math.min(100, Number(dCfg.values[localIdx]) || 0))
          var dy = padTop + plotH * (1 - dv / 100)
          var dCol = Qt.color(dCfg.color || Commons.Color.accent)
          ctx.fillStyle = dCol.toString()
          ctx.beginPath()
          ctx.arc(hx, dy, 3.0, 0, Math.PI * 2, false)
          ctx.fill()
        }
        ctx.restore()
      }
    }
  }

  HoverHandler {
    id: chartHover
    enabled: root.interactive
    acceptedDevices: PointerDevice.Mouse | PointerDevice.TouchPad | PointerDevice.Stylus
    onPointChanged: {
      if (!hovered) {
        root.hoverIndex = -1
        return
      }
      var list = Array.isArray(root.series) ? root.series : []
      var maxCount = 0
      for (var s = 0; s < list.length; s++) {
        var vals = list[s] && Array.isArray(list[s].values) ? list[s].values : []
        if (vals.length > maxCount) maxCount = vals.length
      }
      if (maxCount < 2 || width <= 4) {
        root.hoverIndex = -1
        return
      }
      var frac = Math.max(0, Math.min(1, (point.position.x - 2) / Math.max(1, width - 4)))
      root.hoverIndex = Math.round(frac * (maxCount - 1))
    }
    onHoveredChanged: {
      if (!hovered) root.hoverIndex = -1
    }
  }
}
