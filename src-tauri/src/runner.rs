//! The running engine. Commands and the tray change it, a thread ticks it every second, and what
//! changed reaches the window and the tray on the main thread.

use std::sync::{Mutex, MutexGuard, PoisonError};
use std::thread;
use std::time::Duration;

use tauri::{AppHandle, Emitter, Manager};
use tauri_plugin_notification::NotificationExt;
use yayavar_core::engine::{Config, Effects, Engine};
use yayavar_core::policy::Notice;
use yayavar_core::state::{Platform, PowerState};
use yayavar_platform::{DISPLAY_CONTROL, OsPower, OsSession, PLATFORM, SystemClock};

use crate::{report, settings, tray};

const TICK: Duration = Duration::from_secs(1);

pub type OsEngine = Engine<OsPower, OsSession, SystemClock>;

struct Dhuni {
    engine: OsEngine,
    released: bool,
}

pub struct Runner(Mutex<Dhuni>);

impl Runner {
    fn lock(&self) -> MutexGuard<'_, Dhuni> {
        // A panic in one update must not stop later ones, least of all the release on exit.
        self.0.lock().unwrap_or_else(PoisonError::into_inner)
    }
}

pub fn start(app: &AppHandle) {
    let engine = Engine::new(
        Config {
            version: app.package_info().version.to_string(),
            platform: PLATFORM,
            screen_control: DISPLAY_CONTROL,
            keep_screen_on: settings::load(app).keep_screen_on,
        },
        yayavar_platform::power("Yayavar: the Akhand Dhuni is lit"),
        yayavar_platform::session(),
        yayavar_platform::clock(),
    );
    app.manage(Runner(Mutex::new(Dhuni {
        engine,
        released: false,
    })));
}

pub fn spawn_ticker(app: AppHandle) -> std::io::Result<()> {
    thread::Builder::new().name("dhuni".into()).spawn(move || {
        loop {
            update(&app, Engine::tick);
            thread::sleep(TICK);
        }
    })?;
    Ok(())
}

pub fn state(app: &AppHandle) -> PowerState {
    app.state::<Runner>().lock().engine.state()
}

/// Applies `change`, publishes a changed state, shows any notices and returns the new state.
/// Does nothing once released.
pub fn update(app: &AppHandle, change: impl FnOnce(&mut OsEngine) -> Effects) -> PowerState {
    let (effects, state) = {
        let runner = app.state::<Runner>();
        let mut dhuni = runner.lock();
        let effects = if dhuni.released {
            Effects::default()
        } else {
            change(&mut dhuni.engine)
        };
        (effects, dhuni.engine.state())
    };
    if effects.changed.is_some() {
        // Publish on the main thread and read the state there, so that a slow tick can never
        // overwrite a newer change with an older one.
        let handle = app.clone();
        report(app.run_on_main_thread(move || publish(&handle)));
    }
    for notice in effects.notices {
        notify(app, notice);
    }
    state
}

pub fn set_keep_screen_on(app: &AppHandle, keep: bool) -> PowerState {
    let state = update(app, |engine| engine.set_keep_screen_on(keep));
    settings::save(
        app,
        settings::Settings {
            keep_screen_on: state.keep_screen_on,
        },
    );
    state
}

/// Releases every hold before exit.
pub fn release(app: &AppHandle) {
    if let Some(runner) = app.try_state::<Runner>() {
        let mut dhuni = runner.lock();
        dhuni.released = true;
        dhuni.engine.release();
    }
}

fn publish(app: &AppHandle) {
    let state = state(app);
    report(app.emit("state", &state));
    tray::refresh(app, &state);
}

fn notify(app: &AppHandle, notice: Notice) {
    let text = match (notice, PLATFORM) {
        (Notice::WindowClosedWhileAwake, Platform::Macos) => {
            "Yayavar is still keeping your computer awake. Use the flame in the menu bar to quit."
        }
        (Notice::WindowClosedWhileAwake, _) => {
            "Yayavar is still keeping your computer awake. Right-click the flame to quit."
        }
        (Notice::OnBattery, Platform::Windows) => {
            "On battery: Yayavar keeps the computer awake, but Windows may still sleep it a few \
             minutes after the screen turns off."
        }
        (Notice::OnBattery, _) => {
            "On battery: Yayavar keeps the computer awake, which drains the battery."
        }
    };
    log::info!("notification: {notice:?}");
    report(
        app.notification()
            .builder()
            .title("Yayavar")
            .body(text)
            .show(),
    );
}
