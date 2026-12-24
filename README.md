# PathOfTools

Un'app sola per gli strumenti di Path of Exile, per Windows e Android.

- **Temple Solver**: il Vaal Temple di PoE2. Usa [a-temple-solver](https://github.com/HonorCodes/a-temple-solver)
  di HonorCodes (licenza MPL-2.0; le icone del gioco non ne fanno parte) con sopra le nostre correzioni.
- **PoE2DB**: le sezioni di PoE2DB (oggetti, gemme, modificatori, keyword, crafting, quest, ascendancy, alberi, atti, mappe), senza Internet.
  I dati vengono da [RePoE](https://repoe-fork.github.io/poe2/) e
  [Path of Building](https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2), non dal sito PoE2DB.

Le versioni pronte sono nelle [release](https://github.com/OkanFeNwa/PathOfTools/releases/latest).

## Windows

Metti `PathOfTools.exe` dove vuoi e avvialo, con il gioco in finestra o borderless. Al primo avvio scarica il solver.

- **F8** legge lo schermo del gioco. Controlla l'anteprima e premi *Apply & solve*.
- **F7** porta la finestra in primo piano, o la riduce se lo è già.
- Puoi anche incollare uno screenshot, caricare un'immagine o cliccare tile, carte e medaglioni.
- *Impostazioni*, in fondo alla barra, contiene tasti e aggiornamenti.

Solver, tasti e tempio salvato stanno in `%LOCALAPPDATA%\local.pathoftools.temple-overlay`.

All'avvio l'app controlla se ci sono nuove versioni sue o del solver e propone di installarle.
Il nuovo solver viene attivato solo se i suoi test passano con le nostre correzioni.
Servono [Git](https://git-scm.com), [Node.js](https://nodejs.org) e, per aggiornare l'app finché la repo è privata,
[GitHub CLI](https://cli.github.com) con l'accesso effettuato (`gh auth login`).

## Android

Installa `PathOfTools.apk` consentendo le app da origini sconosciute (Android 8 o successivo).
In Temple Solver tocca la fotocamera e poi *Upload screenshot* per caricare lo screenshot fatto dalla console.
L'app funziona senza Internet. Per aggiornarla installa il nuovo APK sopra il vecchio: il tempio salvato resta.

## Modificare

| Cosa | Dove |
| --- | --- |
| Barra, impostazioni e aspetto (Windows e Android) | `guscio/` |
| Finestra e cattura | `src-tauri/src/main.rs` |
| Tasti globali | `src-tauri/src/keys.rs` |
| Aggiornamento del solver e dell'app | `src-tauri/src/solver.rs`, `src-tauri/src/app_update.rs` |
| App Android | `android/` |
| Pagine del database | `guscio/poe2db/` |
| Dati del database | `strumenti/genera-poe2db.py`, `strumenti/sezioni.py` |
| Correzioni al solver | `correzioni.patch` |

La pagina dell'app è `guscio/index.html`; il solver sta in un iframe sotto `temple/`.

Dopo una patch del gioco, aggiorna il database e pubblica una nuova versione (serve `pip install pillow`):

```sh
python strumenti/genera-poe2db.py
```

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
