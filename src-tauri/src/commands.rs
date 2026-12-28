//! The commands the web UI may call, granted by `capabilities/main.json`.

use tauri::{AppHandle, Emitter, WebviewWindow};
use tauri_plugin_opener::OpenerExt;
use yayavar_core::state::{IpcError, IpcErrorCode, PowerState, check_url};

use crate::{runner, screens};

/// A view full screen on every other display (on), or none. True while any is open.
// Async: a window created from a synchronous command deadlocks on Windows.
#[tauri::command]
pub async fn span(
    app: AppHandle,
    window: WebviewWindow,
    on: bool,
    views: Vec<String>,
    lang: String,
) -> bool {
    let views: Vec<String> = views.into_iter().filter(|view| is_word(view)).collect();
    if !on || views.is_empty() {
        screens::close(&app);
        crate::report(app.emit("span-ended", ()));
        return false;
    }
    let lang = if is_word(&lang) { lang.as_str() } else { "en" };
    screens::open(&app, &window, &views, lang).unwrap_or_else(|error| {
        log::warn!("could not fill the other displays: {error}");
        false
    })
}

/// Ids go into a URL, so only short lower-case words are accepted.
fn is_word(text: &str) -> bool {
    (1..=16).contains(&text.len()) && text.bytes().all(|b| b.is_ascii_lowercase())
}

#[tauri::command]
pub fn get_state(app: AppHandle) -> PowerState {
    runner::state(&app)
}

#[tauri::command]
pub fn set_awake(app: AppHandle, awake: bool) -> PowerState {
    runner::update(&app, |engine| engine.set_awake(awake))
}

#[tauri::command]
pub fn set_keep_screen_on(app: AppHandle, keep_screen_on: bool) -> PowerState {
    runner::set_keep_screen_on(&app, keep_screen_on)
}

#[tauri::command]
pub fn open_external(app: AppHandle, url: String) -> Result<(), IpcError> {
    let url = check_url(&url)?;
    app.opener()
        .open_url(url.as_str(), None::<&str>)
        .map_err(|error| {
            log::warn!("could not open a link: {error}");
            IpcError::new(IpcErrorCode::OpenFailed, "Could not open the link.")
        })
}
