//! Il solver con le nostre correzioni è incluso nell'exe (guscio/temple/, lo aggiunge pubblica.yml).
//! Con Git e Node.js installati se ne tiene una copia nella cartella dati, che si aggiorna e si modifica da sola.
//! Qui la si gestisce e si servono i file: la cornice da guscio/, il solver sotto temple/.

use std::{
    collections::hash_map::{DefaultHasher, RandomState},
    fs,
    hash::{BuildHasher, Hash, Hasher},
    path::{Component, Path, PathBuf},
    process::Command,
    sync::{Mutex, OnceLock},
};

use serde_json::{Value, json};
use tauri::{
    AppHandle,
    http::{Request, Response, StatusCode, header},
};

const SOURCE: &str = "https://github.com/HonorCodes/a-temple-solver";
/// Commit nostri da riapplicare sopra ogni versione dell'autore (git format-patch).
const FIXES: &str = include_str!("../../correzioni.patch");
/// Copia temporanea su cui provare la nuova versione.
const TRIAL: &str = "solver-prova";
/// Ricorda quali correzioni sono state applicate, per riprovarci quando l'app ne porta di nuove.
const APPLIED: &str = "correzioni.txt";
/// La versione che l'utente ha chiesto di installare ma che non andava d'accordo con le nostre correzioni.
const WANTED: &str = "solver-richiesto.txt";

/// La pagina non può inviare nulla in rete: le catture dello schermo restano qui.
const POLICY: &str = "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; \
    connect-src 'self' ipc: http://ipc.localhost; form-action 'none'; base-uri 'none'";

static GIT: Mutex<()> = Mutex::new(());
/// Mostrato al posto del solver finché non è pronto.
static STATUS: Mutex<String> = Mutex::new(String::new());

/// Il file del solver richiesto, solo se resta nella sua cartella.
/// Si controlla dopo aver tolto il prefisso: "temple/C:/x" sembra relativo, "C:/x" no.
fn solver_file(path: &str) -> Option<&str> {
    let file = path.strip_prefix("temple/")?;
    Path::new(file).components().all(|c| matches!(c, Component::Normal(_))).then_some(file)
}

/// Senza Git e Node.js la copia su disco non si potrebbe aggiornare: si usa il solver incluso nell'exe.
fn updatable() -> bool {
    static FOUND: OnceLock<bool> = OnceLock::new();
    *FOUND.get_or_init(|| git_program().and(node()).is_ok())
}

/// La pagina del solver contiene script suoi: un codice nuovo a ogni apertura permette solo quelli, come in MainActivity.java.
fn allow_scripts(page: &[u8]) -> (Vec<u8>, String) {
    let code = RandomState::new().build_hasher().finish();
    let page = String::from_utf8_lossy(page).replace("<script", &format!("<script nonce=\"{code}\""));
    (page.into(), format!("{POLICY}; script-src 'self' 'nonce-{code}'"))
}

/// Il file richiesto: il solver tutto dalla copia su disco, se c'è, altrimenti tutto dall'exe. Mai metà e metà.
fn find(path: &str, disk: Option<&Path>, embedded: impl Fn(&str) -> Option<Vec<u8>>) -> Option<Vec<u8>> {
    match disk.filter(|_| path.starts_with("temple/")) {
        Some(disk) => fs::read(disk.join(solver_file(path)?)).ok(),
        None => embedded(path),
    }
}

pub fn serve(app: &AppHandle, request: &Request<Vec<u8>>) -> Response<Vec<u8>> {
    let path = match request.uri().path().trim_start_matches('/') {
        "" => "index.html",
        path => path,
    };
    // La copia di prova si apre da prova/, per vedere se funziona prima di attivarla
    let (path, folder) = match path.strip_prefix("prova/") {
        Some(file) => (&*format!("temple/{file}"), TRIAL),
        None => (path, "solver"),
    };
    let response = |mime: &str, policy: &str| {
        Response::builder()
            .header(header::CONTENT_TYPE, mime)
            .header(header::CACHE_CONTROL, "no-store")
            .header(header::CONTENT_SECURITY_POLICY, policy)
    };
    let disk = Some(crate::folder().join(folder)).filter(|solver| updatable() && solver.join("index.html").is_file());
    let body = find(path, disk.as_deref(), |path| {
        Path::new(path).extension()?;
        app.asset_resolver().get(path.into()).map(|asset| asset.bytes)
    });
    let mime = match Path::new(path).extension().and_then(|e| e.to_str()) {
        Some("html") => "text/html",
        Some("mjs" | "js") => "text/javascript",
        Some("css") => "text/css",
        Some("svg") => "image/svg+xml",
        Some("webp") => "image/webp",
        Some("png") => "image/png",
        Some("jpg") => "image/jpeg",
        Some("json") => "application/json",
        _ => "application/octet-stream",
    };
    if let Some(body) = body {
        let (body, policy) = if path == "temple/index.html" { allow_scripts(&body) } else { (body, POLICY.into()) };
        response(mime, &policy).body(body)
    } else if path == "temple/index.html" {
        response(mime, POLICY).body(
            format!(
                "<meta charset=utf-8><meta http-equiv=refresh content=1><title>Temple Solver</title>\
                 <body style='background:#231c17;color:#f3d795;font:18px system-ui;padding:15vh 10vw'>{}",
                STATUS.lock().unwrap()
            )
            .into(),
        )
    } else {
        response(mime, POLICY).status(StatusCode::NOT_FOUND).body(Vec::new())
    }
    .expect("intestazioni costanti")
}

fn run_git(folder: &str, args: &[&str]) -> Result<String, String> {
    crate::output(
        Command::new(git_program()?)
            // Niente pulizia in sottofondo: riscrive tutti i dati, e interrotta può rovinarli
            .args(["-c", "maintenance.auto=false", "-c", "gc.auto=0"])
            .args(args)
            .current_dir(crate::folder().join(folder))
            .env("GIT_TERMINAL_PROMPT", "0")
            // Se la rete si blocca per 30 secondi, meglio un errore che un'attesa infinita
            .env("GIT_HTTP_LOW_SPEED_LIMIT", "1000")
            .env("GIT_HTTP_LOW_SPEED_TIME", "30"),
    )
}

fn git(args: &[&str]) -> Result<String, String> {
    run_git("solver", args)
}

/// I test sono codice dell'autore: girano senza variabili d'ambiente e possono solo leggere la copia di prova.
fn test() -> Result<String, String> {
    let trial = crate::folder().join(TRIAL);
    let mut read = std::ffi::OsString::from("--allow-fs-read=");
    read.push(&trial);
    let system = std::env::var_os("SystemRoot").unwrap_or_default();
    crate::output(
        Command::new(node()?)
            .args(["--permission", "--test", "--test-isolation=none"])
            .arg(read)
            .current_dir(&trial)
            .env_clear()
            .env("SystemRoot", system),
    )
}

/// Il percorso completo di un programma installato: mai uno trovato accanto all'exe.
fn program(name: &str, usual: &str) -> Result<PathBuf, String> {
    let path = std::env::var_os("PATH").unwrap_or_default();
    std::env::split_paths(&path)
        .filter(|folder| folder.is_absolute())
        .map(|folder| folder.join(name))
        .chain([PathBuf::from(usual)])
        .find(|file| file.is_file())
        .ok_or_else(|| format!("Per il solver serve {name}, che non trovo."))
}

fn git_program() -> Result<PathBuf, String> {
    program("git.exe", r"C:\Program Files\Git\cmd\git.exe")
}

fn node() -> Result<PathBuf, String> {
    program("node.exe", r"C:\Program Files\nodejs\node.exe")
}

fn fixes_id() -> String {
    let mut hasher = DefaultHasher::new();
    FIXES.hash(&mut hasher);
    hasher.finish().to_string()
}

fn mark_fixes() -> Result<(), String> {
    fs::write(crate::folder().join(APPLIED), fixes_id()).map_err(|e| e.to_string())
}

/// Applica le correzioni nella cartella indicata. Se non si applicano la lascia com'era e restituisce false.
fn apply_fixes(folder: &str) -> Result<bool, String> {
    if FIXES.trim().is_empty() {
        return Ok(true);
    }
    let file = crate::folder().join("correzioni.patch");
    fs::write(&file, FIXES).map_err(|e| e.to_string())?;
    let file = file.to_string_lossy();
    let name = ["-c", "user.name=Temple Solver", "-c", "user.email=locale@localhost"];
    let applied = run_git(folder, &[&name[..], &["am", "--3way", &file]].concat()).is_ok();
    if !applied {
        let _ = run_git(folder, &["am", "--abort"]);
    }
    Ok(applied)
}

/// Scarica il solver con le nostre correzioni. Una copia già presente viene messa da parte, non cancellata:
/// potrebbe contenere modifiche fatte a mano.
fn download() -> Result<(), String> {
    let (solver, half) = (crate::folder().join("solver"), crate::folder().join("solver-scarico"));
    let text = |e: std::io::Error| e.to_string();
    if half.exists() {
        fs::remove_dir_all(&half).map_err(text)?;
    }
    run_git(".", &["clone", "--quiet", "--config", "core.autocrlf=false", SOURCE, "solver-scarico"])?;
    apply_fixes("solver-scarico")?;
    if solver.exists() {
        let now = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map_or(0, |t| t.as_secs());
        fs::rename(&solver, crate::folder().join(format!("solver-rovinato-{now}"))).map_err(text)?;
    }
    fs::rename(&half, &solver).map_err(text)?;
    mark_fixes()
}

/// All'avvio: scarica il solver se manca o è rovinato e allinea le correzioni a quelle di questa versione dell'app.
/// Restituisce true se la pagina già aperta va ricaricata.
pub fn prepare() -> Result<bool, String> {
    if !updatable() {
        return Ok(false);
    }
    let _guard = GIT.lock().unwrap();
    if !crate::folder().join("solver").exists() {
        *STATUS.lock().unwrap() = "Primo avvio: scarico il solver, può volerci un minuto…".into();
        download().inspect_err(|e| {
            *STATUS.lock().unwrap() =
                format!("Non riesco a scaricare il solver. Servono Internet e Git: poi riavvia l'app.<p>{e}");
        })?;
        return Ok(true);
    }
    // Con i dati di git rovinati il solver funziona ancora, ma non si aggiornerebbe mai più
    if git(&["fsck", "--connectivity-only"]).is_err() {
        download().map_err(|e| format!("La copia del solver è rovinata e non riesco a riscaricarla: riprovo al prossimo avvio. {e}"))?;
        return Ok(true);
    }
    if fs::read_to_string(crate::folder().join(APPLIED)).unwrap_or_default() == fixes_id() {
        return Ok(false);
    }
    // Le correzioni dell'app nuova possono sbloccare il solver già richiesto. Mai uno più recente, che nessuno ha approvato
    let wanted = crate::folder().join(WANTED);
    if let Ok(version) = fs::read_to_string(&wanted) {
        let _ = fs::remove_file(&wanted);
        if matches!(install(&version), Ok(true)) {
            return Ok(true);
        }
    }
    let base = git(&["merge-base", "HEAD", "@{upstream}"])?;
    if !install(&base)? {
        // Riproverà con la prossima versione dell'app
        mark_fixes()?;
    }
    Ok(true)
}

fn clean_trial() {
    let _ = git(&["worktree", "remove", "--force", &format!("../{TRIAL}")]);
}

/// Monta la versione indicata in una copia a parte e ne esegue i test.
/// Restituisce false se le correzioni non si applicano.
fn prepare_trial(version: &str, with_fixes: bool) -> Result<bool, String> {
    clean_trial();
    git(&["worktree", "add", "--detach", &format!("../{TRIAL}"), version])?;
    if with_fixes && !matches!(apply_fixes(TRIAL), Ok(true)) {
        clean_trial();
        return Ok(false);
    }
    test().inspect_err(|_| clean_trial()).map_err(|e| format!("La nuova versione non supera i test: resta quella attuale. {e}"))?;
    Ok(true)
}

/// Passa alla versione della copia di prova.
fn activate() -> Result<(), String> {
    let next = run_git(TRIAL, &["rev-parse", "HEAD"])?;
    clean_trial();
    git(&["branch", "--force", "precedente", "HEAD"])?;
    // --keep: se tocca file modificati a mano, git si ferma e non cambia nulla
    git(&["reset", "--keep", &next])
        .map_err(|e| format!("Aggiornamento non installato, niente è cambiato. {e}"))?;
    mark_fixes()
}

fn install(version: &str) -> Result<bool, String> {
    let ready = prepare_trial(version, true)?;
    if ready {
        activate()?;
    }
    Ok(ready)
}

/// Versione installata e novità disponibili, dalla più recente.
#[tauri::command(async)]
pub fn update_check() -> Result<Value, String> {
    if !updatable() {
        return Ok(json!({ "version": null, "news": [] }));
    }
    let _guard = GIT.lock().unwrap();
    git(&["fetch", "--quiet"]).map_err(|e| format!("Controllo non riuscito. {e}"))?;
    let base = git(&["merge-base", "HEAD", "@{upstream}"])?;
    let news = git(&["log", "--format=%s", "HEAD..@{upstream}"])?;
    Ok(json!({
        "version": git(&["log", "-1", "--format=%cd · %h", "--date=format:%d/%m/%Y", &base])?,
        "fixes": git(&["log", "--format=%h", "@{upstream}..HEAD"])?.lines().count(),
        "news": news.lines().collect::<Vec<_>>(),
    }))
}

/// Prepara l'ultima versione in prova/: la pagina la apre e, se funziona, chiama update_activate.
/// Restituisce false se le nostre correzioni sono in conflitto; con drop_fixes si usa senza.
#[tauri::command(async)]
pub fn update_prepare(drop_fixes: bool) -> Result<bool, String> {
    let _guard = GIT.lock().unwrap();
    let upstream = git(&["rev-parse", "@{upstream}"])?;
    let wanted = crate::folder().join(WANTED);
    fs::write(&wanted, &upstream).map_err(|e| e.to_string())?;
    let ready = prepare_trial(&upstream, !drop_fixes)?;
    if ready {
        let _ = fs::remove_file(wanted);
    }
    Ok(ready)
}

#[tauri::command(async)]
pub fn update_activate() -> Result<(), String> {
    let _guard = GIT.lock().unwrap();
    activate()
}

#[cfg(test)]
mod tests {
    use super::{allow_scripts, download, find, git, prepare, solver_file};
    use std::fs;

    #[test]
    fn the_solver_comes_whole_from_the_exe_or_from_the_disk() {
        let disk = std::env::temp_dir().join(format!("PathOfTools-file-{}", std::process::id()));
        fs::create_dir_all(&disk).unwrap();
        fs::write(disk.join("app.mjs"), "disco").unwrap();
        let embedded = |_: &str| Some(b"exe".to_vec());
        assert_eq!(find("temple/app.mjs", None, embedded).unwrap(), b"exe");
        assert_eq!(find("temple/app.mjs", Some(&disk), embedded).unwrap(), b"disco");
        assert_eq!(find("temple/manca.mjs", Some(&disk), embedded), None);
        assert_eq!(find("temple/../app.mjs", Some(&disk), embedded), None);
        assert_eq!(find("index.html", Some(&disk), embedded).unwrap(), b"exe");
        fs::remove_dir_all(disk).unwrap();
    }

    #[test]
    fn only_the_scripts_written_in_the_solver_page_are_allowed() {
        let (page, policy) = allow_scripts(b"<script type=module>1</script>");
        let page = String::from_utf8(page).unwrap();
        let code = page.split('"').nth(1).unwrap();
        assert_eq!(page, format!("<script nonce=\"{code}\" type=module>1</script>"));
        assert!(policy.ends_with(&format!("; script-src 'self' 'nonce-{code}'")));
        assert_ne!(allow_scripts(b"").1, policy);
    }

    /// Con la rete: cargo test -- --ignored
    #[test]
    #[ignore]
    fn a_damaged_solver_is_downloaded_again_and_kept_aside() {
        let folder = std::env::temp_dir().join(format!("PathOfTools-solver-{}", std::process::id()));
        fs::create_dir_all(&folder).unwrap();
        crate::FOLDER.set(folder.clone()).unwrap();
        download().unwrap();
        assert_eq!(prepare(), Ok(false), "una copia sana non si tocca");
        // Come nel guasto vero: il ramo indica un commit che non c'è più
        fs::write(folder.join("solver/.git/refs/heads/main"), "7ddeb047ccb472baba7c7f8a4fb321e463d7a513\n").unwrap();
        fs::write(folder.join("solver/mio.txt"), "mio").unwrap();
        assert!(git(&["fetch", "--quiet"]).is_err());
        assert_eq!(prepare(), Ok(true));
        git(&["fetch", "--quiet"]).unwrap();
        assert!(folder.join("solver/index.html").is_file());
        let aside = fs::read_dir(&folder).unwrap().flatten().find(|f| f.file_name().to_string_lossy().starts_with("solver-rovinato-"));
        assert!(aside.unwrap().path().join("mio.txt").is_file());
        // App nuova con correzioni nuove: il solver passa alla versione richiesta, e senza richiesta non avanza
        let news = |requested: bool| {
            git(&["reset", "--hard", "@{upstream}~3"]).unwrap();
            if requested {
                fs::write(folder.join(super::WANTED), git(&["rev-parse", "@{upstream}"]).unwrap()).unwrap();
            }
            fs::write(folder.join(super::APPLIED), "vecchie").unwrap();
            assert_eq!(prepare(), Ok(true));
            assert!(!folder.join(super::WANTED).exists());
            super::update_check().unwrap()["news"].as_array().unwrap().len()
        };
        assert_eq!((news(true), news(false)), (0, 3));
        let _ = fs::remove_dir_all(folder);
    }

    #[test]
    fn only_files_inside_the_solver_are_served() {
        assert_eq!(solver_file("temple/assets/a.webp"), Some("assets/a.webp"));
        for path in ["hotkeys.json", "temple/../hotkeys.json", "temple/C:/x", "temple/C:x", "temple//x", r"temple/\\pc\x"] {
            assert_eq!(solver_file(path), None, "{path}");
        }
    }
}
