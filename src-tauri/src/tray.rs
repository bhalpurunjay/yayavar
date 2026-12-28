//! The flame in the tray (Windows) or menu bar (macOS), lit or banked, and its menu.

use tauri::image::Image;
use tauri::menu::{CheckMenuItem, Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::TrayIconBuilder;
#[cfg(windows)]
use tauri::tray::{MouseButton, TrayIconEvent};
use tauri::{AppHandle, Manager, Wry};
use yayavar_core::state::PowerState;
use yayavar_platform::DISPLAY_CONTROL;

use crate::{report, runner, show_window};

const ID: &str = "dhuni";
const LIT: &[u8] = include_bytes!("../icons/tray-lit.png");
const BANKED: &[u8] = include_bytes!("../icons/tray-banked.png");

struct Checks {
    awake: CheckMenuItem<Wry>,
    keep_screen_on: CheckMenuItem<Wry>,
}

pub fn build(app: &AppHandle) -> tauri::Result<()> {
    let open = MenuItem::with_id(app, "open", "Open Yayavar", true, None::<&str>)?;
    let awake = CheckMenuItem::with_id(
        app,
        "awake",
        "Akhand Dhuni (keep awake)",
        true,
        true,
        None::<&str>,
    )?;
    let keep_screen_on = CheckMenuItem::with_id(
        app,
        "screen",
        "Keep screen on while open",
        true,
        true,
        None::<&str>,
    )?;
    let menu = Menu::with_items(app, &[&open, &awake])?;
    if DISPLAY_CONTROL {
        menu.append(&keep_screen_on)?;
    }
    menu.append(&PredefinedMenuItem::separator(app)?)?;
    menu.append(&MenuItem::with_id(app, "quit", "Quit", true, None::<&str>)?)?;
    app.manage(Checks {
        awake,
        keep_screen_on,
    });
    let tray = TrayIconBuilder::with_id(ID)
        .icon(Image::from_bytes(LIT)?)
        .menu(&menu)
        .on_menu_event(|app, event| on_menu(app, event.id().as_ref()));
    // On Windows a right click opens the menu and a double click opens the window.
    #[cfg(windows)]
    let tray = tray
        .show_menu_on_left_click(false)
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::DoubleClick {
                button: MouseButton::Left,
                ..
            } = event
            {
                show_window(tray.app_handle());
            }
        });
    tray.build(app)?;
    refresh(app, &runner::state(app));
    Ok(())
}

/// Shows the state in the icon, tooltip and check marks.
pub fn refresh(app: &AppHandle, state: &PowerState) {
    if let Some(checks) = app.try_state::<Checks>() {
        report(checks.awake.set_checked(state.awake));
        report(checks.keep_screen_on.set_checked(state.keep_screen_on));
    }
    let Some(tray) = app.tray_by_id(ID) else {
        return;
    };
    let (icon, tooltip) = if state.awake {
        (LIT, "Yayavar: the Akhand Dhuni is lit")
    } else {
        (BANKED, "Yayavar: dhuni banked, computer may sleep")
    };
    report(Image::from_bytes(icon).and_then(|icon| tray.set_icon(Some(icon))));
    report(tray.set_tooltip(Some(tooltip)));
}

fn on_menu(app: &AppHandle, id: &str) {
    match id {
        "open" => show_window(app),
        "awake" => {
            let awake = !runner::state(app).awake;
            runner::update(app, |engine| engine.set_awake(awake));
        }
        "screen" => {
            let keep = !runner::state(app).keep_screen_on;
            runner::set_keep_screen_on(app, keep);
        }
        "quit" => {
            log::info!("quitting (tray menu)");
            app.exit(0);
        }
        _ => {}
    }
    // The menu toggles a check mark by itself; put back what the engine says.
    refresh(app, &runner::state(app));
}
