#![windows_subsystem = "windows"]

mod app_update;
mod keys;
mod position;
mod solver;

use std::{
    fs,
    io::Cursor,
    os::windows::process::CommandExt,
    path::{Path, PathBuf},
    process::Command,
    sync::{Mutex, OnceLock},
    thread,
    time::Duration,
};

use image::{DynamicImage, ImageFormat};
use serde_json::json;
use tauri::{AppHandle, Manager, RunEvent, State, WebviewWindow, WebviewWindowBuilder, WindowEvent, ipc::Response, webview::NewWindowResponse};
use xcap::{Monitor, Window};

const GAME: &str = "Path of Exile 2";
/// Gli unici collegamenti esterni, aperti nel browser: questi e le pagine di PoE2DB.
const LINKS: [&str; 9] = [
    "https://github.com/HonorCodes/a-temple-solver",
    "https://buymeacoffee.com/honorcodes",
    "https://pathofexile2.com/en/community/post/26966",
    "https://github.com/OkanFeNwa/PathOfTools",
    "https://github.com/repoe-fork/repoe-fork",
    "https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2",
    "https://github.com/JASYTIONLINE/poe2-data-1.0.0.5.3",
    "https://www.pathofexile.com/trade2",
    "https://tauri.app/",
];

/// Ultima cattura, in BMP, in attesa che la pagina la ritiri.
struct Shot(Mutex<Vec<u8>>);
/// Evita catture sovrapposte se si preme il tasto più volte.
struct Busy(Mutex<()>);

type Outcome<T> = Result<T, Box<dyn std::error::Error>>;

static FOLDER: OnceLock<PathBuf> = OnceLock::new();

/// Dati dell'app in %LOCALAPPDATA%: solver, tasti e tempio salvato.
fn folder() -> &'static Path {
    FOLDER.get().expect("impostata all'avvio")
}

/// I programmi si avviano dal percorso completo: Windows cercherebbe prima accanto all'exe, magari tra i download.
fn windows_folder() -> PathBuf {
    std::env::var_os("SystemRoot").map_or_else(|| r"C:\Windows".into(), PathBuf::from)
}

/// Esegue un programma senza mostrare finestre. Restituisce il suo output, o il suo errore.
fn output(command: &mut Command) -> Result<String, String> {
    const CREATE_NO_WINDOW: u32 = 0x0800_0000;
    let name = command.get_program().to_string_lossy().into_owned();
    let output = command
        .creation_flags(CREATE_NO_WINDOW)
        .output()
        .map_err(|e| format!("Non riesco ad avviare {name}: {e}"))?;
    let text = |bytes: &[u8]| String::from_utf8_lossy(bytes).trim().to_string();
    if output.status.success() { Ok(text(&output.stdout)) } else { Err(text(&output.stderr)) }
}

#[tauri::command]
fn screenshot(shot: State<Shot>) -> Response {
    Response::new(std::mem::take(&mut *shot.0.lock().unwrap()))
}

fn panel(app: &AppHandle) -> WebviewWindow {
    app.get_webview_window("main").expect("la finestra main vive quanto l'app")
}

fn show(window: &WebviewWindow) {
    let _ = window.unminimize();
    let _ = window.set_focus();
}

#[link(name = "user32")]
unsafe extern "system" {
    fn GetForegroundWindow() -> isize;
}

fn toggle(app: &AppHandle) {
    let window = panel(app);
    // is_focused() di Tauri è falso quando il focus è nella pagina, cioè quasi sempre
    let front = unsafe { GetForegroundWindow() };
    if window.hwnd().is_ok_and(|own| own.0 as isize == front) {
        let _ = window.minimize();
    } else {
        show(&window);
    }
}

/// Il monitor del gioco; se il gioco non è aperto, quello del cursore.
fn target(app: &AppHandle) -> Outcome<Monitor> {
    let game = Window::all()?.into_iter().find(|w| {
        w.title().is_ok_and(|t| t.trim() == GAME) && !w.is_minimized().unwrap_or(true)
    });
    if let Some(window) = game {
        return Ok(window.current_monitor()?);
    }
    let cursor = app.cursor_position()?;
    Ok(Monitor::from_point(cursor.x as i32, cursor.y as i32)?)
}

fn grab(app: &AppHandle) -> Outcome<Vec<u8>> {
    let pixels = target(app)?.capture_image()?;
    let mut bmp = Cursor::new(Vec::new());
    // RGB senza compressione: istantaneo, e un 4K resta sotto i 40 MB accettati dal solver
    DynamicImage::ImageRgba8(pixels).to_rgb8().write_to(&mut bmp, ImageFormat::Bmp)?;
    Ok(bmp.into_inner())
}

fn capture(app: &AppHandle) {
    let busy = app.state::<Busy>();
    let Ok(_guard) = busy.0.try_lock() else { return };
    let window = panel(app);
    // Se copre il gioco, la finestra resta fuori dalla cattura
    let _ = window.set_content_protected(true);
    thread::sleep(Duration::from_millis(60));
    let result = grab(app);
    let _ = window.set_content_protected(false);
    show(&window);
    let script = match result {
        Ok(bmp) => {
            *app.state::<Shot>().0.lock().unwrap() = bmp;
            "overlay.capture()".to_string()
        }
        Err(e) => format!("overlay.say({})", json!(format!("Cattura non riuscita: {e}"))),
    };
    let _ = window.eval(script);
}

fn main() {
    tauri::Builder::default()
        // Due copie aperte si sovrascriverebbero il tempio salvato
        .plugin(tauri_plugin_single_instance::init(|app, _, _| show(&panel(app))))
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .manage(Shot(Mutex::default()))
        .manage(Busy(Mutex::default()))
        .manage(position::Position::default())
        // Stesso indirizzo dei file incorporati da Tauri, così il tempio salvato resta valido
        .register_uri_scheme_protocol("tauri", |context, request| solver::serve(context.app_handle(), &request))
        .invoke_handler(tauri::generate_handler![
            screenshot,
            keys::hotkeys,
            keys::hotkeys_pause,
            keys::hotkeys_resume,
            keys::hotkeys_set,
            solver::update_check,
            solver::update_prepare,
            solver::update_activate,
            app_update::app_check,
            app_update::app_install,
        ])
        .setup(|app| {
            let folder = FOLDER.get_or_init(|| app.path().app_local_data_dir().expect("cartella dati"));
            fs::create_dir_all(folder)?;
            app_update::cleanup();
            let (keys, hello) = keys::load(app.handle());
            app.manage(keys);
            let hello = json!(hello);
            let script = format!("window.overlayHello = {hello}");
            let window = WebviewWindowBuilder::new(app, "main", Default::default())
                .title("PathOfTools")
                .inner_size(1330.0, 900.0)
                .min_inner_size(340.0, 400.0)
                // Appare quando è già al suo posto
                .visible(false)
                // Lascia al solver il trascinamento degli screenshot
                .disable_drag_drop_handler()
                .initialization_script(script)
                // La finestra resta sull'app: un altro indirizzo potrebbe portare fuori le catture
                .on_navigation(|url| url.host_str() == Some("tauri.localhost"))
                .on_new_window(|url, _| {
                    let poe2db = url.scheme() == "https" && url.host_str() == Some("poe2db.tw");
                    let mut page = url.clone();
                    page.set_fragment(None);
                    if poe2db || LINKS.contains(&page.as_str()) {
                        let _ = Command::new(windows_folder().join("explorer.exe")).arg(url.as_str()).spawn();
                    }
                    NewWindowResponse::Deny
                })
                .build()?;
            let _ = position::restore(&window);
            let tracked = window.clone();
            window.on_window_event(move |event| {
                if let WindowEvent::Moved(_) | WindowEvent::Resized(_) = event {
                    let _ = position::track(&tracked);
                }
            });
            window.show()?;
            let _ = position::track(&window);
            let handle = app.handle().clone();
            thread::spawn(move || {
                let script = match solver::prepare() {
                    Ok(false) => return,
                    Ok(true) => "frame.contentWindow.location.reload()".to_string(),
                    Err(e) => format!("window.overlay?.say({})", json!(e)),
                };
                let _ = panel(&handle).eval(script);
            });
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("avvio di PathOfTools non riuscito")
        .run(|app, event| {
            if let RunEvent::Exit = event {
                position::save(app);
            }
        });
}
