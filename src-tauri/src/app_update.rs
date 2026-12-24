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

/// Solo tag nella forma v1.2.3.
fn number(tag: &str) -> Option<[u32; 3]> {
    let parts: Vec<u32> = tag.strip_prefix('v')?.split('.').map(|n| n.parse().ok()).collect::<Option<_>>()?;
    parts.try_into().ok()
}

fn newer(tag: &str) -> bool {
    number(tag) > number(concat!("v", env!("CARGO_PKG_VERSION")))
}

fn latest() -> Result<Value, String> {
    let release = gh(&["api", &format!("repos/{REPO}/releases/latest")])
        .map_err(|e| format!("Per gli aggiornamenti dell'app serve GitHub CLI con l'accesso a {REPO}. {e}"))?;
    serde_json::from_str(&release).map_err(|e| e.to_string())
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
    let release = latest()?;
    let tag = release["tag_name"].as_str().unwrap_or_default();
    Ok(json!({
        "version": env!("CARGO_PKG_VERSION"),
        "latest": tag,
        "available": newer(tag),
        "notes": release["body"].as_str().unwrap_or_default(),
    }))
}

/// Sostituisce l'eseguibile e riavvia. Windows permette di rinominare un programma in uso, non di sovrascriverlo.
#[tauri::command(async)]
pub fn app_install(app: AppHandle) -> Result<(), String> {
    let release = latest()?;
    let version = release["tag_name"].as_str().filter(|tag| newer(tag)).ok_or("L'app è già aggiornata.")?;
    let text = |e: std::io::Error| format!("Aggiornamento dell'app non installato: {e}");
    let exe = std::env::current_exe().map_err(text)?;
    let new = exe.with_extension("exe.nuovo");
    let target = new.to_string_lossy();
    gh(&["release", "download", version, "--repo", REPO, "--pattern", ASSET, "--output", &target, "--clobber"])?;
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
    use super::{newer, number};

    #[test]
    fn only_newer_well_formed_tags_are_installed() {
        assert!(number("v0.10.0") > number("v0.9.3"));
        assert!(newer("v999.0.0"));
        assert!(!newer("v0.0.1"));
        for tag in ["", "999.0.0", "v999", "v999.0.0-beta", "--help"] {
            assert!(!newer(tag), "{tag}");
        }
    }
}
