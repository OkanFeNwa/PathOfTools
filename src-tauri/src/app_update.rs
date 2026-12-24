//! Aggiornamento dell'app dalle release della repo privata, con l'accesso di GitHub CLI.

use std::{fs, path::Path, process::Command};

use serde_json::{Value, json};
use tauri::AppHandle;

const REPO: &str = "OkanFeNwa/temple-solver-app";
const ASSET: &str = "TempleSolver.exe";

fn gh(args: &[&str]) -> Result<String, String> {
    // Percorso completo se c'è: un PATH malformato può nascondere gh
    let fixed = Path::new(r"C:\Program Files\GitHub CLI\gh.exe");
    let program = if fixed.exists() { fixed } else { Path::new("gh") };
    crate::output(Command::new(program).args(args).env("GH_PROMPT_DISABLED", "1"))
}

fn number(version: &str) -> Vec<u32> {
    version.trim_start_matches('v').split('.').map(|n| n.parse().unwrap_or(0)).collect()
}

fn previous() -> std::io::Result<std::path::PathBuf> {
    Ok(std::env::current_exe()?.with_extension("exe.vecchio"))
}

/// Elimina l'eseguibile sostituito dall'ultimo aggiornamento.
pub fn cleanup() {
    if let Ok(old) = previous() {
        let _ = fs::remove_file(old);
    }
}

#[tauri::command(async)]
pub fn app_check() -> Result<Value, String> {
    let current = env!("CARGO_PKG_VERSION");
    let release = gh(&["api", &format!("repos/{REPO}/releases/latest")])
        .map_err(|e| format!("Per gli aggiornamenti dell'app serve GitHub CLI con l'accesso a {REPO}. {e}"))?;
    let release: Value = serde_json::from_str(&release).map_err(|e| e.to_string())?;
    let latest = release["tag_name"].as_str().unwrap_or_default();
    Ok(json!({
        "version": current,
        "latest": latest,
        "available": number(latest) > number(current),
        "notes": release["body"].as_str().unwrap_or_default(),
    }))
}

/// Sostituisce l'eseguibile e riavvia. Windows permette di rinominare un programma in uso, non di sovrascriverlo.
#[tauri::command(async)]
pub fn app_install(app: AppHandle, version: String) -> Result<(), String> {
    let text = |e: std::io::Error| format!("Aggiornamento dell'app non installato: {e}");
    let exe = std::env::current_exe().map_err(text)?;
    let new = exe.with_extension("exe.nuovo");
    let target = new.to_string_lossy();
    gh(&["release", "download", &version, "--repo", REPO, "--pattern", ASSET, "--output", &target, "--clobber"])?;
    if !fs::read(&new).map_err(text)?.starts_with(b"MZ") {
        return Err("Il file scaricato non è un programma valido: resta la versione attuale.".into());
    }
    let old = previous().map_err(text)?;
    fs::rename(&exe, &old).map_err(text)?;
    if let Err(e) = fs::rename(&new, &exe) {
        let _ = fs::rename(&old, &exe);
        return Err(text(e));
    }
    app.request_restart();
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::number;

    #[test]
    fn versions_compare_by_number() {
        assert!(number("v0.10.0") > number("0.9.3"));
        assert!(number("v1.0.0") == number("1.0.0"));
        assert!(number("") < number("0.1.0"));
    }
}
