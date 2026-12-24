//! Aggiornamento dell'app dalle release pubbliche su GitHub, senza account.

use std::{fs, path::Path, process::Command};

use serde_json::{Value, json};
use tauri::AppHandle;

const RELEASES: &str = "https://github.com/OkanFeNwa/PathOfTools/releases";
const ASSET: &str = "PathOfTools.exe";

/// curl fa parte di Windows. Accetta solo HTTPS, anche nei rinvii, e si arrende se la rete si blocca.
fn curl(url: &str, more: &[&str]) -> Result<String, String> {
    let mut command = Command::new(crate::windows_folder().join(r"System32\curl.exe"));
    command
        .args(["-q", "--fail", "--silent", "--show-error", "--location", "--proto", "=https", "--proto-redir", "=https"])
        .args(["--connect-timeout", "20", "--speed-limit", "1000", "--speed-time", "30"])
        .args(more)
        .arg(url);
    crate::output(&mut command).map_err(|e| format!("Aggiornamento dell'app non raggiungibile. {e}"))
}

/// Solo tag nella forma v1.2.3.
fn number(tag: &str) -> Option<[u32; 3]> {
    let parts: Vec<u32> = tag.strip_prefix('v')?.split('.').map(|n| n.parse().ok()).collect::<Option<_>>()?;
    parts.try_into().ok()
}

fn newer(tag: &str) -> bool {
    number(tag) > number(concat!("v", env!("CARGO_PKG_VERSION")))
}

/// {"tag": "v1.2.3", "notes": "…"}, allegato a ogni release. Non usa l'API di GitHub, che limita le richieste per indirizzo.
fn latest() -> Result<Value, String> {
    let release = curl(&format!("{RELEASES}/latest/download/versione.json"), &[])?;
    serde_json::from_str(&release).map_err(|e| e.to_string())
}

/// Il tag è già controllato da newer(): l'indirizzo non dipende da altro testo scaricato.
fn download(tag: &str, file: &Path) -> Result<(), String> {
    curl(&format!("{RELEASES}/download/{tag}/{ASSET}"), &["--output", &file.to_string_lossy()])?;
    if !fs::read(file).map_err(|e| e.to_string())?.starts_with(b"MZ") {
        return Err("Il file scaricato non è un programma valido: resta la versione attuale.".into());
    }
    Ok(())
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
    let tag = release["tag"].as_str().unwrap_or_default();
    Ok(json!({
        "version": env!("CARGO_PKG_VERSION"),
        "latest": tag,
        "available": newer(tag),
        "notes": release["notes"].as_str().unwrap_or_default(),
    }))
}

/// Sostituisce l'eseguibile e riavvia. Windows permette di rinominare un programma in uso, non di sovrascriverlo.
#[tauri::command(async)]
pub fn app_install(app: AppHandle) -> Result<(), String> {
    let release = latest()?;
    let version = release["tag"].as_str().filter(|tag| newer(tag)).ok_or("L'app è già aggiornata.")?;
    let text = |e: std::io::Error| format!("Aggiornamento dell'app non installato: {e}");
    let exe = std::env::current_exe().map_err(text)?;
    let new = exe.with_extension("exe.nuovo");
    download(version, &new)?;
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
    use super::{download, latest, newer, number};

    #[test]
    fn only_newer_well_formed_tags_are_installed() {
        assert!(number("v0.10.0") > number("v0.9.3"));
        assert!(newer("v999.0.0"));
        assert!(!newer("v0.0.1"));
        for tag in ["", "999.0.0", "v999", "v999.0.0-beta", "--help"] {
            assert!(!newer(tag), "{tag}");
        }
    }

    /// Con la rete: cargo test -- --ignored
    #[test]
    #[ignore]
    fn the_latest_release_can_be_downloaded_without_an_account() {
        let release = latest().unwrap();
        let tag = release["tag"].as_str().unwrap();
        assert!(number(tag).is_some(), "{release}");
        let file = std::env::temp_dir().join("PathOfTools-prova.exe");
        download(tag, &file).unwrap();
        std::fs::remove_file(file).unwrap();
        assert!(download("v0.0.0", &std::env::temp_dir().join("manca.exe")).is_err());
    }
}
