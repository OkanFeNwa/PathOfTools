#!/usr/bin/env bash
# Sull'emulatore: carica uno screenshot vero dal selettore di file e controlla che il tempio venga riconosciuto.
set -euo pipefail
cd "$(dirname "$0")"
app=local.pathoftools.templesolver
# Gli avvisi di sistema dell'emulatore coprono l'app e prendono il tasto Indietro
adb shell settings put global hide_error_dialogs 1
adb install -r ../app/build/outputs/apk/debug/app-debug.apk
adb shell am start -W -n $app/.MainActivity
sleep 12
adb forward tcp:9333 localabstract:webview_devtools_remote_"$(adb shell pidof $app | tr -d '\r')"
node prova.mjs
