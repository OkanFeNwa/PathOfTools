# PathOfTools

Un'app sola per gli strumenti di Path of Exile, per Windows e Android.

- **Temple Solver**: calcola il Vaal Temple di PoE2, anche da uno screenshot.
- **PoE2DB**: oggetti, gemme, modificatori, keyword, crafting, quest, ascendancy, alberi, atti e mappe, senza Internet.

*A companion app for Path of Exile 2, for Windows and Android. The interface is in Italian, game names are in English.*

**[Scarica l'ultima versione](https://github.com/OkanFeNwa/PathOfTools/releases/latest)**: `PathOfTools.exe` per Windows,
`PathOfTools.apk` per Android.

PathOfTools è un progetto di appassionati, non affiliato né approvato da Grinding Gear Games.

## Windows

Metti `PathOfTools.exe` dove vuoi e avvialo, con il gioco in finestra o borderless. Non serve installare altro.

- **F8** legge lo schermo del gioco. Controlla l'anteprima e premi *Apply & solve*.
- **F7** porta la finestra in primo piano, o la riduce se lo è già.
- Puoi anche incollare uno screenshot, caricare un'immagine o cliccare tile, carte e medaglioni.
- *Impostazioni*, in fondo alla barra, contiene tasti e aggiornamenti.

Solver, tasti e tempio salvato stanno in `%LOCALAPPDATA%\local.pathoftools.temple-overlay`.

All'avvio l'app controlla se c'è una versione nuova e propone di installarla, senza account. Il solver è incluso e si aggiorna con lei.
Con [Git](https://git-scm.com) e [Node.js](https://nodejs.org) installati, l'app tiene invece una sua copia del solver, che si aggiorna
appena l'autore pubblica una novità. La nuova versione viene attivata solo se i suoi test passano con le nostre correzioni
e la sua pagina si apre nell'app.

L'exe non ha una firma digitale a pagamento: al primo avvio Windows può mostrare un avviso di SmartScreen.

## Android

Installa `PathOfTools.apk` consentendo le app da origini sconosciute (Android 8 o successivo).
In Temple Solver tocca la fotocamera e poi *Upload screenshot* per caricare lo screenshot fatto dalla console.
L'app funziona senza Internet. Se c'è rete, all'avvio cerca una versione nuova e propone di installarla: il tempio salvato resta.
La prima volta Android chiede di consentire a PathOfTools l'installazione di app.

## Sicurezza e privacy

- Screenshot e tempio restano sul dispositivo: le pagine dell'app non possono inviare nulla in rete.
- L'app va in rete solo per cercare e scaricare gli aggiornamenti da GitHub, sempre in HTTPS.
- Android installa un aggiornamento solo se ha la stessa firma della versione presente.
- Exe e APK sono compilati da GitHub Actions a partire da questo codice.

Hai trovato un problema di sicurezza? Segnalalo in privato da
[Security](https://github.com/OkanFeNwa/PathOfTools/security/advisories/new).

## Crediti e fonti

| Cosa | Da dove | Licenza |
| --- | --- | --- |
| Temple Solver | [a-temple-solver](https://github.com/HonorCodes/a-temple-solver) di HonorCodes | MPL-2.0, tranne le icone del gioco |
| Le nostre correzioni al solver, `correzioni.patch` | questa repo | MPL-2.0 |
| Oggetti, gemme, modificatori, keyword, aree, ascendancy, atlante e quasi tutte le icone | [RePoE](https://github.com/repoe-fork/repoe-fork), [dati per PoE2](https://repoe-fork.github.io/poe2/) | MIT per il codice |
| Unici, albero delle passive e sue icone, mappe, Liquid Emotions | [Path of Building PoE2](https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2) | MIT |
| Essence e Alloy per tipo di equipaggiamento | [poe2-data](https://github.com/JASYTIONLINE/poe2-data-1.0.0.5.3) di JASYTIONLINE | non indicata: sono dati del gioco |
| Elenco degli oggetti esistenti | [sito di scambio ufficiale](https://www.pathofexile.com/trade2) | Grinding Gear Games |
| Struttura delle sezioni | ispirata a [PoE2DB](https://poe2db.tw/us/), non collegato a quest'app: i dati non vengono da lì, solo quattro icone del gioco che le altre fonti non hanno | |
| Finestra su Windows | [Tauri](https://tauri.app/) | MIT o Apache-2.0 |
| Cattura dello schermo, immagini | [xcap](https://github.com/nashaofu/xcap), [image](https://github.com/image-rs/image) | Apache-2.0, MIT o Apache-2.0 |

Le altre librerie Rust sono in `src-tauri/Cargo.lock`. I testi delle licenze di RePoE e Path of Building sono in
[LICENZE.txt](guscio/poe2db/LICENZE.txt); quello del solver è nella sua repo e dentro l'APK.

Path of Exile, i suoi nomi, testi, immagini e dati sono di [Grinding Gear Games](https://www.grindinggear.com).

## Modificare

| Cosa | Dove |
| --- | --- |
| Barra, impostazioni e aspetto (Windows e Android) | `guscio/` |
| Finestra e cattura | `src-tauri/src/main.rs` |
| Tasti globali | `src-tauri/src/keys.rs` |
| Aggiornamento del solver e dell'app | `src-tauri/src/solver.rs`, `src-tauri/src/app_update.rs` |
| App Android e suo aggiornamento | `android/` |
| Pagine del database | `guscio/poe2db/` |
| Dati del database | `strumenti/genera-poe2db.py`, `strumenti/sezioni.py` |
| Correzioni al solver, vuoto se l'autore le ha già accettate tutte | `correzioni.patch` |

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

GitHub compila exe e APK e crea la release; la prima riga del commit compare nella proposta di aggiornamento.
*Prova Android*, tra le Actions, controlla su un emulatore l'APK e il suo aggiornamento.
*Prova Windows* avvia l'exe su un PC senza Git né Node.js.
`cargo test -- --ignored`, in `src-tauri/`, controlla che l'ultima release si scarichi senza account.

La firma dell'APK è nei secret `FIRMA_KEYSTORE` e `FIRMA_PASSWORD`. Tieni una copia di `firma-android.keystore` e
`firma-android.txt`: senza, gli APK nuovi non si installano sopra i vecchi.
