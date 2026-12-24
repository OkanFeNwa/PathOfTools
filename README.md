# Temple Solver

App per il Vaal Temple di Path of Exile 2, per Windows e Android. Usa
[a-temple-solver](https://github.com/HonorCodes/a-temple-solver) di HonorCodes (licenza MPL-2.0; le icone del gioco
non ne fanno parte) con sopra le nostre correzioni.

Le versioni pronte sono nelle [release](https://github.com/OkanFeNwa/temple-solver-app/releases/latest).

## Windows

Metti `TempleSolver.exe` dove vuoi e avvialo, con il gioco in finestra o borderless. Al primo avvio scarica il solver.

- **F8** legge lo schermo del gioco. Controlla l'anteprima e premi *Apply & solve*.
- **F7** porta la finestra in primo piano, o la riduce se lo è già.
- Puoi anche incollare uno screenshot, caricare un'immagine o cliccare tile, carte e medaglioni.
- L'ingranaggio apre le impostazioni: tasti e aggiornamenti.

Solver, tasti e tempio salvato stanno in `%LOCALAPPDATA%\local.pathoftools.temple-overlay`.

All'avvio l'app controlla se ci sono nuove versioni sue o del solver e propone di installarle.
Il nuovo solver viene attivato solo se i suoi test passano con le nostre correzioni.
Servono [Git](https://git-scm.com), [Node.js](https://nodejs.org) e, per aggiornare l'app finché la repo è privata,
[GitHub CLI](https://cli.github.com) con l'accesso effettuato (`gh auth login`).

## Android

Installa `TempleSolver.apk` consentendo le app da origini sconosciute (Android 8 o successivo).
Tocca la fotocamera e poi *Upload screenshot* per caricare lo screenshot fatto dalla console.
L'app funziona senza Internet. Per aggiornarla installa il nuovo APK sopra il vecchio: il tempio salvato resta.

## Modificare

| Cosa | Dove |
| --- | --- |
| Impostazioni e aspetto su Windows | `overlay.js` |
| Finestra e cattura | `src-tauri/src/main.rs` |
| Tasti globali | `src-tauri/src/keys.rs` |
| Aggiornamento del solver e dell'app | `src-tauri/src/solver.rs`, `src-tauri/src/app_update.rs` |
| App Android | `android/` |
| Correzioni al solver | `correzioni.patch` |

Per cambiare le correzioni: clona il solver, applica la patch con `git am`, fai i tuoi commit e rigenera il file con
`git format-patch origin/main --stdout > correzioni.patch`.

## Pubblicare una versione

Aggiorna `version` in `src-tauri/Cargo.toml`, fai un commit e spingi il tag:

```sh
git tag v1.1.0
git push origin main v1.1.0
```

GitHub compila exe e APK e crea la release; il messaggio del commit compare nella proposta di aggiornamento.
*Prova Android*, tra le Actions, controlla l'APK su un emulatore.

La firma dell'APK è nei secret `FIRMA_KEYSTORE` e `FIRMA_PASSWORD`. Tieni una copia di `firma-android.keystore` e
`firma-android.txt`: senza, gli APK nuovi non si installano sopra i vecchi.
