//! Yayavar's Tauri shell: a window over the shared web UI, a flame in the tray and the Akhand
//! Dhuni holding the computer awake. The keep-awake rules live in `yayavar-core`.

mod commands;
mod runner;
mod screens;
mod settings;
mod tray;

use std::ffi::OsStr;
use std::fmt::Display;

use tauri::webview::NewWindowResponse;
use tauri::{
    AppHandle, Context, Emitter, Manager, RunEvent, Url, Webview, WebviewWindowBuilder,
    WindowEvent, Wry,
};
use tauri_plugin_log::{RotationStrategy, TimezoneStrategy};
use tauri_plugin_window_state::StateFlags;

const MAIN_WINDOW: &str = "main";

/// Runs the app until it quits. `main` passes `tauri::generate_context!()`.
pub fn run(context: Context<Wry>) {
    let app = tauri::Builder::default()
        // Registered first, so that a second launch only hands over its arguments.
        .plugin(tauri_plugin_single_instance::init(|app, args, _cwd| {
            if wants_quit(&args) {
                log::info!("quitting (--quit)");
                app.exit(0);
            } else {
                show_window(app);
            }
        }))
        .plugin(
            tauri_plugin_log::Builder::new()
                .level(log::LevelFilter::Info)
                .max_file_size(1024 * 1024)
                .rotation_strategy(RotationStrategy::KeepSome(1))
                .timezone_strategy(TimezoneStrategy::UseLocal)
                .build(),
        )
        .plugin(tauri_plugin_notification::init())
        .plugin(
            tauri_plugin_opener::Builder::new()
                .open_js_links_on_click(false)
                .build(),
        )
        // Not VISIBLE: a window hidden to the tray at exit still opens on the next launch.
        .plugin(
            tauri_plugin_window_state::Builder::default()
                .with_state_flags(StateFlags::all() - StateFlags::VISIBLE)
                // Windows on other displays are placed afresh each time.
                .with_filter(|label| label == MAIN_WINDOW)
                .build(),
        )
        .invoke_handler(tauri::generate_handler![
            commands::get_state,
            commands::set_awake,
            commands::set_keep_screen_on,
            commands::open_external,
            commands::span,
        ])
        .on_window_event(|window, event| {
            if let WindowEvent::CloseRequested { api, .. } = event
                && window.label() == MAIN_WINDOW
            {
                api.prevent_close();
                hide_window(window.app_handle());
            }
        })
        .setup(|app| {
            let app = app.handle();
            if wants_quit(std::env::args_os()) {
                app.exit(0);
                return Ok(());
            }
            log::info!(
                "Yayavar {} started (pid {})",
                app.package_info().version,
                std::process::id()
            );
            runner::start(app);
            tray::build(app)?;
            create_window(app)?;
            show_window(app);
            runner::spawn_ticker(app.clone())?;
            Ok(())
        })
        .build(context)
        .expect("failed to build the Yayavar app");

    app.run(|app, event| match event {
        #[cfg(target_os = "macos")]
        RunEvent::Reopen { .. } => show_window(app),
        RunEvent::Exit => runner::release(app),
        _ => {}
    });
}

fn wants_quit<I>(args: I) -> bool
where
    I: IntoIterator,
    I::Item: AsRef<OsStr>,
{
    args.into_iter()
        .skip(1)
        .any(|arg| arg.as_ref().eq_ignore_ascii_case("--quit"))
}

fn create_window(app: &AppHandle) -> tauri::Result<()> {
    let config = app
        .config()
        .app
        .windows
        .iter()
        .find(|window| window.label == MAIN_WINDOW)
        .expect("tauri.conf.json declares the main window");
    let dev = dev_url(app);
    WebviewWindowBuilder::from_config(app, config)?
        .on_navigation(move |url| is_app_page(url, dev.as_ref()))
        .on_new_window(|_, _| NewWindowResponse::Deny)
        .build()?;
    Ok(())
}

/// The dev server's URL under `tauri dev`.
fn dev_url(app: &AppHandle) -> Option<Url> {
    app.config()
        .build
        .dev_url
        .clone()
        .filter(|_| tauri::is_dev())
}

/// Only the app's own pages (and the dev server under `tauri dev`) may load in the window.
fn is_app_page(url: &Url, dev: Option<&Url>) -> bool {
    matches!(
        (url.scheme(), url.host_str()),
        ("tauri", Some("localhost")) | ("http" | "https", Some("tauri.localhost"))
    ) || dev.is_some_and(|dev| dev.origin() == url.origin())
}

fn show_window(app: &AppHandle) {
    let Some(window) = app.get_webview_window(MAIN_WINDOW) else {
        return;
    };
    let webview: &Webview = window.as_ref();
    report(webview.show());
    report(window.unminimize());
    report(window.show());
    report(window.set_focus());
    runner::update(app, |engine| engine.set_window_present(true));
}

fn hide_window(app: &AppHandle) {
    let Some(window) = app.get_webview_window(MAIN_WINDOW) else {
        return;
    };
    screens::close(app);
    report(app.emit("span-ended", ()));
    report(window.hide());
    // Also marks the page hidden, so its render loops stop.
    let webview: &Webview = window.as_ref();
    report(webview.hide());
    runner::update(app, |engine| engine.set_window_present(false));
}

fn report<E: Display>(result: Result<(), E>) {
    if let Err(error) = result {
        log::warn!("{error}");
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_the_apps_own_pages_load() {
        let url = |text: &str| Url::parse(text).unwrap();
        let dev = url("http://127.0.0.1:1430/");
        for page in [
            "tauri://localhost/index.html",
            "http://tauri.localhost/",
            "http://127.0.0.1:1430/index.html",
        ] {
            assert!(is_app_page(&url(page), Some(&dev)), "{page}");
        }
        for page in [
            "https://example.org/",
            "http://tauri.localhost.example.org/",
            "http://127.0.0.1:41108/",
            "file:///index.html",
        ] {
            assert!(!is_app_page(&url(page), Some(&dev)), "{page}");
        }
        assert!(!is_app_page(&dev, None));
    }
}
