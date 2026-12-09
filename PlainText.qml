import QtQuick

// Safe plain-text wrapper: never interprets untrusted strings as rich HTML/Qt markup.
Text {
  textFormat: Text.PlainText
}
