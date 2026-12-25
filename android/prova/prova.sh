#!/usr/bin/env bash
# Sull'emulatore: carica uno screenshot vero dal selettore di file e controlla che il tempio venga riconosciuto.
set -euo pipefail
cd "$(dirname "$0")"
app=local.pathoftools.templesolver
# Gli avvisi di sistema dell'emulatore coprono l'app e prendono il tasto Indietro
adb shell settings put global hide_error_dialogs 1
adb install -r nuova.apk
adb shell am start -W -n $app/.MainActivity
sleep 12
adb forward tcp:9333 localabstract:webview_devtools_remote_"$(adb shell pidof $app | tr -d '\r')"
node prova.mjs

# La versione vecchia propone l'ultima release, la scarica e la consegna ad Android
tocca() { # testo da aspettare, nome della schermata
  for _ in $(seq 40); do
    adb shell uiautomator dump /sdcard/ui.xml > /dev/null 2>&1 || true
    dove=$(adb shell cat /sdcard/ui.xml | grep -oiP "text=\"$1\"[^>]*bounds=\"\K[^\"]+" | head -1 || true)
    if [ -n "$dove" ]; then
      adb exec-out screencap -p > "$2.png"
      adb shell input tap $(echo "$dove" | tr -c '0-9\n' ' ' | awk '{print int(($1+$3)/2), int(($2+$4)/2)}')
      return
    fi
    sleep 2
  done
  adb exec-out screencap -p > "$2-manca.png"
  echo "Non trovo: $1"
  # Chi ha chiuso l'app, o le è passato davanti
  adb logcat -d -b main,system,crash,events | grep -E "E AndroidRuntime|FATAL|am_(crash|kill|proc_died|proc_start|low_memory)|wm_(finish|set_resumed|create|destroy|task_moved)|START u0|Force stopping|Killing|$app" | grep -v uiautomator | head -90 || true
  return 1
}
# Chrome, aperto dal collegamento, resterebbe dietro l'app
adb shell am force-stop com.android.chrome
adb uninstall $app
adb install vecchia.apk
# Android finisce la rimozione in ritardo e può chiudere l'app appena riaperta
adb shell am wait-for-broadcast-idle > /dev/null 2>&1 || true
sleep 5
# Letta adesso: durante la prova potrebbe uscire una versione nuova
ultima=$(curl -fsSL https://github.com/OkanFeNwa/PathOfTools/releases/latest/download/versione.json | jq -r .tag)
adb logcat -c
adb shell am start -W -n $app/.MainActivity
# La proposta dell'avvio si può rimandare e richiamare dalle impostazioni
tocca "Non ora" 11-avvio
tocca Impostazioni 11-barra
tocca "Controlla aggiornamenti" 11-impostazioni
tocca Installa 11-proposta
# Il percorso di chi aggiorna per la prima volta: consenso nelle impostazioni, ritorno e conferma
tocca Settings 12-consenso
tocca "Allow from this source" 12-interruttore
# Il primo Indietro può andare perso: si ripete solo finché davanti ci sono le Impostazioni
for _ in $(seq 10); do
  sleep 2
  davanti=$(adb shell dumpsys window | grep mCurrentFocus | tr -d '\r')
  echo "Davanti: $davanti"
  [[ $davanti == *com.android.settings* ]] || break
  adb shell input keyevent BACK
done
# Se Android ha già aggiornato senza conferma decide il controllo della versione qui sotto
tocca Update 12-conferma || true
for _ in $(seq 30); do
  sleep 2
  adb shell dumpsys package $app | grep versionName= > versione.txt
  grep -q 0.0.1 versione.txt || break
done
adb exec-out screencap -p > 13-esito.png
adb logcat -d | grep -i "PackageInstaller\|INSTALL_FAILED" | tail -5 || true
grep "versionName=${ultima#v}" versione.txt
# La nuova versione parte con la stessa firma e gli stessi dati
adb shell am start -W -n $app/.MainActivity
sleep 8
adb exec-out screencap -p > 14-aggiornata.png
echo "Aggiornamento a posto"
