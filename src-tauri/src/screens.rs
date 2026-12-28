//! A full-screen window on every other display, each showing a different view.

use std::sync::atomic::{AtomicUsize, Ordering};

use tauri::webview::NewWindowResponse;
use tauri::{AppHandle, Manager, WebviewUrl, WebviewWindow, WebviewWindowBuilder};

const PREFIX: &str = "screen-";
/// Gives each window a new label, as a closed window may not be gone yet.
static OPENED: AtomicUsize = AtomicUsize::new(0);

/// Fills every display except `home`'s with the next views. True if any window opened.
pub fn open(
    app: &AppHandle,
    home: &WebviewWindow,
    views: &[String],
    lang: &str,
) -> tauri::Result<bool> {
    close(app);
    let current = home.current_monitor()?.map(|monitor| *monitor.position());
    let mut others: Vec<_> = app
        .available_monitors()?
        .into_iter()
        .filter(|monitor| Some(*monitor.position()) != current)
        .collect();
    others.sort_by_key(|monitor| (monitor.position().x, monitor.position().y));
    for (i, (monitor, view)) in others.iter().zip(views.iter().cycle()).enumerate() {
        let screen = i + 2;
        let label = format!("{PREFIX}{}", OPENED.fetch_add(1, Ordering::Relaxed));
        let url = format!("index.html?screen={screen}&lang={lang}#{view}");
        let dev = crate::dev_url(app);
        let window = WebviewWindowBuilder::new(app, label, WebviewUrl::App(url.into()))
            .title("Yayavar")
            .visible(false)
            .on_navigation(move |url| crate::is_app_page(url, dev.as_ref()))
            .on_new_window(|_, _| NewWindowResponse::Deny)
            .build()?;
        window.set_position(*monitor.position())?;
        window.set_fullscreen(true)?;
        window.show()?;
    }
    Ok(!others.is_empty())
}

/// Closes the windows on the other displays.
pub fn close(app: &AppHandle) {
    for (label, window) in app.webview_windows() {
        if label.starts_with(PREFIX) {
            crate::report(window.destroy());
        }
    }
}
