//! La finestra si riapre dov'era, a tutto schermo se lo era.

use std::{fs, path::PathBuf, sync::Mutex};

use serde_json::{Value, json};
use tauri::{AppHandle, Manager, PhysicalPosition, PhysicalSize, WebviewWindow};

#[derive(Clone, Copy, Default)]
struct Area {
    x: i32,
    y: i32,
    width: i32,
    height: i32,
}

impl Area {
    /// Basta un pezzo in comune: la finestra può essere più larga del monitor.
    fn overlaps(self, other: Area) -> bool {
        self.x < other.x + other.width
            && other.x < self.x + self.width
            && self.y < other.y + other.height
            && other.y < self.y + self.height
    }
}

/// Posizione della finestra quando non è a tutto schermo, e se ora lo è.
#[derive(Default)]
pub struct Position(Mutex<(Area, bool)>);

fn file(app: &AppHandle) -> tauri::Result<PathBuf> {
    Ok(app.path().app_config_dir()?.join("finestra.json"))
}

fn area(position: PhysicalPosition<i32>, size: PhysicalSize<u32>) -> Area {
    Area { x: position.x, y: position.y, width: size.width as i32, height: size.height as i32 }
}

fn read(app: &AppHandle) -> Option<(Area, bool)> {
    let saved: Value = serde_json::from_slice(&fs::read(file(app).ok()?).ok()?).ok()?;
    let saved = &saved["main"];
    let number = |key: &str| i32::try_from(saved[key].as_i64()?).ok();
    let area = Area { x: number("x")?, y: number("y")?, width: number("width")?, height: number("height")? };
    (area.width > 0 && area.height > 0).then_some((area, saved["maximized"] == true))
}

/// Se il monitor di allora non c'è più, la finestra resta dove la mette Windows.
pub fn restore(window: &WebviewWindow) -> tauri::Result<()> {
    let Some((saved, maximized)) = read(window.app_handle()) else { return Ok(()) };
    *window.state::<Position>().0.lock().unwrap() = (saved, maximized);
    let monitors = window.available_monitors()?;
    if monitors.iter().any(|m| saved.overlaps(area(*m.position(), *m.size()))) {
        window.set_position(PhysicalPosition::new(saved.x, saved.y))?;
    }
    window.set_size(PhysicalSize::new(saved.width as u32, saved.height as u32))?;
    if maximized {
        window.maximize()?;
    }
    Ok(())
}

/// Da chiamare a ogni spostamento: alla chiusura la finestra potrebbe essere ridotta a icona.
pub fn track(window: &WebviewWindow) -> tauri::Result<()> {
    if window.is_minimized()? {
        return Ok(());
    }
    let maximized = window.is_maximized()?;
    let state = window.state::<Position>();
    let mut now = state.0.lock().unwrap();
    now.1 = maximized;
    if !maximized {
        now.0 = area(window.outer_position()?, window.inner_size()?);
    } else if let Some(monitor) = window.current_monitor()? {
        // Portata a tutto schermo su un altro monitor
        let monitor = area(*monitor.position(), *monitor.size());
        if !now.0.overlaps(monitor) {
            (now.0.x, now.0.y) = (monitor.x, monitor.y);
        }
    }
    Ok(())
}

pub fn save(app: &AppHandle) {
    let (area, maximized) = *app.state::<Position>().0.lock().unwrap();
    let Ok(file) = file(app) else { return };
    if area.width == 0 || area.height == 0 {
        return;
    }
    let _ = file.parent().map(fs::create_dir_all);
    let Area { x, y, width, height } = area;
    let main = json!({ "x": x, "y": y, "width": width, "height": height, "maximized": maximized });
    let _ = fs::write(file, json!({ "main": main }).to_string());
}

#[cfg(test)]
mod tests {
    use super::Area;

    #[test]
    fn a_window_wider_than_its_monitor_is_still_on_it() {
        let portrait = Area { x: -1080, y: -898, width: 1080, height: 2560 };
        let window = |x, y| Area { x, y, width: 1330, height: 900 };
        assert!(window(-1200, -950).overlaps(portrait));
        assert!(!window(0, 0).overlaps(portrait));
        assert!(!window(-1200, 1662).overlaps(portrait));
    }
}
