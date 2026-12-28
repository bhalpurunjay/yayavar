//! The four commands the web UI may call, granted by `capabilities/main.json`.

use tauri::AppHandle;
use tauri_plugin_opener::OpenerExt;
use yayavar_core::state::{IpcError, IpcErrorCode, PowerState, check_url};

use crate::runner;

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
