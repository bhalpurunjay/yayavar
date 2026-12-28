//! `settings.json` in the app's local data folder. It remembers only `keepScreenOn`.

use std::fs;
use std::path::PathBuf;

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Manager};

#[derive(Debug, Clone, Copy, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Settings {
    pub keep_screen_on: bool,
}

impl Default for Settings {
    fn default() -> Self {
        Self {
            keep_screen_on: true,
        }
    }
}

/// The saved settings, or the defaults when there are none or they cannot be read.
pub fn load(app: &AppHandle) -> Settings {
    let Some(text) = path(app).and_then(|path| fs::read_to_string(path).ok()) else {
        return Settings::default();
    };
    serde_json::from_str(&text).unwrap_or_else(|error| {
        log::warn!("settings unreadable, using defaults: {error}");
        Settings::default()
    })
}

pub fn save(app: &AppHandle, settings: Settings) {
    let Some(path) = path(app) else {
        return;
    };
    let written = path
        .parent()
        .map_or(Ok(()), fs::create_dir_all)
        .and_then(|()| fs::write(&path, serde_json::to_string(&settings)?));
    if let Err(error) = written {
        log::warn!("settings not saved: {error}");
    }
}

fn path(app: &AppHandle) -> Option<PathBuf> {
    match app.path().app_local_data_dir() {
        Ok(dir) => Some(dir.join("settings.json")),
        Err(error) => {
            log::warn!("no settings folder: {error}");
            None
        }
    }
}
