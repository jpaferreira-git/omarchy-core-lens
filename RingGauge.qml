import QtQuick
import qs.Commons
import qs.Commons as Commons

// Reusable crisp Canvas radial arc gauge: works both at 15px in the top bar
// and at 82px for hero dashboard cards.
Item {
  id: root

  property real value: 0              // 0.0 .. 1.0
  property real strokeWidth: 2.4
  property color fillColor: Commons.Color.accent
  property color trackColor: Qt.rgba(Commons.Color.foreground.r, Commons.Color.foreground.g, Commons.Color.foreground.b, 0.18)
  property real startDeg: 135         // 270-degree instrument sweep with clean open bottom
  property real sweepDeg: 270
  property bool showCenterDot: false
  property string centerGlyph: ""
  property color glyphColor: fillColor
  property real glyphSize: 8

  property real _animValue: Math.max(0, Math.min(1, Number(value) || 0))
  onValueChanged: _animValue = Math.max(0, Math.min(1, Number(value) || 0))

  Behavior on _animValue {
    NumberAnimation {
      duration: Style.duration(220)
      easing.type: Easing.OutCubic
    }
  }

  on_AnimValueChanged: ringCanvas.requestPaint()
  onFillColorChanged: ringCanvas.requestPaint()
  onTrackColorChanged: ringCanvas.requestPaint()
  onWidthChanged: ringCanvas.requestPaint()
  onHeightChanged: ringCanvas.requestPaint()
  onStrokeWidthChanged: ringCanvas.requestPaint()

  Canvas {
    id: ringCanvas
    anchors.fill: parent
    antialiasing: true
    renderStrategy: Canvas.Cooperative

    onPaint: {
      var ctx = getContext("2d")
      var w = width
      var h = height
      if (w <= 2 || h <= 2) return
      ctx.clearRect(0, 0, w, h)

      var cx = w / 2
      var cy = h / 2
      var sw = Math.max(1.4, Math.min(root.strokeWidth, Math.min(w, h) * 0.28))
      var r = Math.max(1, (Math.min(w, h) - sw) / 2 - 0.5)
      var startRad = (root.startDeg * Math.PI) / 180
      var endRad = ((root.startDeg + root.sweepDeg) * Math.PI) / 180

      ctx.lineCap = "round"
      ctx.lineWidth = sw

      // Background arc track
      ctx.beginPath()
      ctx.strokeStyle = root.trackColor.toString()
      ctx.arc(cx, cy, r, startRad, endRad, false)
      ctx.stroke()

      // Active value arc
      var frac = Math.max(0, Math.min(1, root._animValue))
      if (frac > 0.005) {
        var valEnd = startRad + (endRad - startRad) * frac
        ctx.beginPath()
        ctx.strokeStyle = root.fillColor.toString()
        ctx.arc(cx, cy, r, startRad, valEnd, false)
        ctx.stroke()
      }

      if (root.showCenterDot) {
        ctx.beginPath()
        ctx.fillStyle = root.fillColor.toString()
        ctx.arc(cx, cy, Math.max(1.2, sw * 0.65), 0, Math.PI * 2, false)
        ctx.fill()
      }
    }
  }

  PlainText {
    visible: root.centerGlyph !== ""
    anchors.centerIn: parent
    text: root.centerGlyph
    color: root.glyphColor
    font.family: Style.font.family
    font.pixelSize: Math.max(7, Math.round(root.glyphSize))
  }
}
