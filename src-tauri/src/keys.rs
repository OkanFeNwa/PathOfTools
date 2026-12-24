//! Tasti globali: lettura da hotkeys.json nella cartella dati, registrazione e modifica dal pannello.

use std::{collections::BTreeMap, fs, path::PathBuf, sync::Mutex, thread};

use tauri::{AppHandle, State};
use tauri_plugin_global_shortcut::{GlobalShortcutExt, Shortcut, ShortcutState};

type Map = BTreeMap<String, String>;
pub struct Keys(Mutex<Map>);

fn defaults() -> Map {
    [("capture", "F8"), ("toggle", "F7")].map(|(a, k)| (a.into(), k.into())).into()
}

fn file() -> PathBuf {
    crate::folder().join("hotkeys.json")
}

fn run(app: &AppHandle, action: &str) {
    match action {
        "capture" => {
            let app = app.clone();
            thread::spawn(move || crate::capture(&app));
        }
        _ => crate::toggle(app),
    }
}

/// Registra tutti i tasti e restituisce le azioni rimaste senza.
fn bind(app: &AppHandle, keys: &Map) -> Vec<String> {
    let shortcuts = app.global_shortcut();
    let _ = shortcuts.unregister_all();
    let mut failed = Vec::new();
    for (action, key) in keys {
        let name = action.clone();
        let result = shortcuts.on_shortcut(key.as_str(), move |app, _, event| {
            if event.state == ShortcutState::Pressed {
                run(app, &name);
            }
        });
        if result.is_err() {
            failed.push(action.clone());
        }
    }
    failed
}

/// All'avvio. Restituisce lo stato da gestire e il messaggio di benvenuto.
pub fn load(app: &AppHandle) -> (Keys, String) {
    let mut keys = defaults();
    let mut errors = String::new();
    if let Ok(text) = fs::read_to_string(file()) {
        match serde_json::from_str::<Map>(text.trim_start_matches('\u{feff}')) {
            Ok(saved) => {
                for (action, key) in &mut keys {
                    if let Some(k) = saved.get(action) {
                        key.clone_from(k);
                    }
                }
            }
            Err(_) => errors += "hotkeys.json non è valido: uso i tasti predefiniti. ",
        }
    }
    for action in bind(app, &keys) {
        errors += &format!("Il tasto {} è già usato da un altro programma: cambialo dalle impostazioni. ", keys[&action]);
    }
    let hello = if errors.is_empty() {
        format!("{} legge lo schermo · {} apre o riduce la finestra", keys["capture"], keys["toggle"])
    } else {
        errors
    };
    (Keys(Mutex::new(keys)), hello)
}

#[tauri::command(async)]
pub fn hotkeys(keys: State<Keys>) -> Map {
    keys.0.lock().unwrap().clone()
}

/// Sospende i tasti mentre se ne sceglie uno nuovo, altrimenti il vecchio scatterebbe.
#[tauri::command(async)]
pub fn hotkeys_pause(app: AppHandle) {
    let _ = app.global_shortcut().unregister_all();
}

#[tauri::command(async)]
pub fn hotkeys_resume(app: AppHandle, keys: State<Keys>) {
    bind(&app, &keys.0.lock().unwrap());
}

#[tauri::command(async)]
pub fn hotkeys_set(app: AppHandle, keys: State<Keys>, action: String, key: String) -> Result<Map, String> {
    let mut current = keys.0.lock().unwrap();
    let attempt = || {
        if !current.contains_key(&action) {
            return Err("Azione sconosciuta.".to_string());
        }
        let wanted: Shortcut = key.parse().map_err(|_| "Questo tasto non è supportato.".to_string())?;
        let taken = |(a, k): (&String, &String)| *a != action && k.parse().is_ok_and(|s: Shortcut| s == wanted);
        if current.iter().any(taken) {
            return Err("Tasto già assegnato all'altra funzione.".to_string());
        }
        let mut next = current.clone();
        next.insert(action.clone(), key.clone());
        if bind(&app, &next).contains(&action) {
            return Err("Tasto già usato da un altro programma.".to_string());
        }
        let text = serde_json::to_string_pretty(&next).map_err(|e| e.to_string())?;
        fs::write(file(), text).map_err(|e| format!("Impossibile salvare hotkeys.json: {e}"))?;
        Ok(next)
    };
    match attempt() {
        Ok(next) => {
            current.clone_from(&next);
            Ok(next)
        }
        Err(e) => {
            bind(&app, &current);
            Err(e)
        }
    }
}
