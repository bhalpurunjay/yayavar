//! The keep-awake rules, ported from `src/Controller.cs`: events in, commands out.

use std::time::Duration;

use crate::ports::{Now, OsError};

/// The window still counts as present for this long after it closes, so a reload keeps the screen.
pub const WINDOW_GRACE: Duration = Duration::from_secs(10);
/// A display request can also stop the inactivity lock, so it is released this long before the lock
/// is due.
pub const RELEASE_BEFORE_LOCK_SECONDS: u32 = 5;
/// Having held the screen, lock it this long before the limit so that the policy is met on time.
pub const LOCK_BEFORE_LIMIT_SECONDS: u32 = 3;
/// A longer gap between ticks, on either clock, means sleep or standby.
pub const SUSPENDED_GAP: Duration = Duration::from_secs(10);
/// Input after this much idle time takes the requests afresh.
pub const REFRESH_AFTER_IDLE_SECONDS: u32 = 180;
/// Retries of a failed lock within one idle spell.
pub const LOCK_RETRIES: u8 = 3;

/// What the user wants.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Intent {
    pub awake: bool,
    pub keep_screen_on: bool,
}

/// The tick of the last input and the current tick, in milliseconds (`GetLastInputInfo` and
/// `GetTickCount`, which wrap every 49.7 days).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Input {
    pub last_tick: u32,
    pub now_tick: u32,
}

impl Input {
    /// Idle time, also right when the tick count wraps. Injected input can carry a tick later than
    /// the current one: that is no idle time, not 49 days.
    pub fn idle_seconds(self) -> u32 {
        let elapsed = self.now_tick.wrapping_sub(self.last_tick);
        if elapsed > i32::MAX as u32 {
            0
        } else {
            elapsed / 1000
        }
    }
}

/// The timeout of a screen saver that locks, ported from `ScreenSaverLockSeconds` in
/// `src/Power.cs`. Policy overrides each value on its own, so each is read from `policy` first and
/// then from `user`. A lookup returns `None` when the value is not set.
pub fn screen_saver_lock_seconds<E>(
    mut policy: impl FnMut(&str) -> Result<Option<String>, E>,
    mut user: impl FnMut(&str) -> Result<Option<String>, E>,
) -> Result<Option<u32>, E> {
    let mut effective = |name: &str| -> Result<Option<String>, E> {
        match policy(name)? {
            Some(value) => Ok(Some(value)),
            None => user(name),
        }
    };
    let locks = effective("ScreenSaverIsSecure")?.as_deref() == Some("1")
        && effective("ScreenSaveActive")?.as_deref() != Some("0")
        && effective("SCRNSAVE.EXE")?.is_some_and(|exe| !exe.is_empty());
    if !locks {
        return Ok(None);
    }
    Ok(effective("ScreenSaveTimeOut")?
        .and_then(|text| text.trim().parse::<i32>().ok())
        .and_then(|seconds| u32::try_from(seconds).ok())
        .filter(|&seconds| seconds > 0))
}

/// What the OS reports on one tick.
#[derive(Debug, Clone, PartialEq)]
pub struct Observation {
    pub now: Now,
    /// The window is open, even minimised; not hidden to the tray.
    pub window_present: bool,
    /// `None` if unreadable.
    pub input: Option<Input>,
    /// The inactivity lock in seconds.
    pub lock_limit: Option<u32>,
    pub locked: bool,
    pub on_ac: bool,
    pub battery: Option<u8>,
}

/// Holds on the system (no sleep) and the display (stays on).
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub struct Assertions {
    pub system: bool,
    pub display: bool,
}

/// Something worth telling the user once.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Notice {
    WindowClosedWhileAwake,
    OnBattery,
}

#[derive(Debug, Clone, PartialEq)]
pub enum Event {
    Tick(Intent, Observation),
    Applied(Assertions),
    Holders(Result<bool, OsError>),
    LockDone(Result<(), OsError>),
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Command {
    Reset,
    Apply(Assertions),
    QueryHolders,
    Lock,
    Notify(Notice),
}

/// The state the rules carry from one tick to the next. An idle spell runs from one input to the
/// next.
#[derive(Debug, Clone)]
pub struct Policy {
    display_control: bool,
    previous: Option<Now>,
    on_ac: bool,
    locked: bool,
    last_input: Option<u32>,
    idle: u32,
    idle_when_last_read: u32,
    window_open: bool,
    closed_at: Option<Duration>,
    present: bool,
    close_notice_shown: bool,
    awake_on_battery: bool,
    lock_limit: Option<u32>,
    wanted: Assertions,
    reapplied: bool,
    screen_held: bool,
    held_this_spell: bool,
    lock_decided: bool,
    lock_retries: u8,
    query_pending: bool,
}

impl Policy {
    /// `display_control` is false where only the system can be held (macOS).
    pub fn new(display_control: bool) -> Self {
        Self {
            display_control,
            previous: None,
            on_ac: true,
            locked: false,
            last_input: None,
            idle: 0,
            idle_when_last_read: 0,
            window_open: false,
            closed_at: None,
            present: false,
            close_notice_shown: false,
            awake_on_battery: false,
            lock_limit: None,
            wanted: Assertions::default(),
            reapplied: false,
            screen_held: false,
            held_this_spell: false,
            lock_decided: false,
            lock_retries: 0,
            query_pending: false,
        }
    }

    pub fn step(&mut self, event: Event) -> Vec<Command> {
        match event {
            Event::Tick(intent, seen) => self.tick(intent, &seen),
            Event::Applied(held) => self.applied(held),
            Event::Holders(result) => self.holders(result),
            Event::LockDone(result) => self.lock_done(result),
        }
    }

    fn tick(&mut self, intent: Intent, seen: &Observation) -> Vec<Command> {
        let mut commands = Vec::new();

        // Sleep, standby, a new power source and unlocking can all drop requests: take them afresh.
        let gap = self
            .previous
            .as_ref()
            .is_some_and(|p| seen.now.gap_since(p));
        let power_changed = seen.on_ac != self.on_ac;
        if gap {
            log::info!("was paused (sleep or standby); taking power requests afresh");
        }
        if power_changed {
            log::info!(
                "{}",
                if seen.on_ac {
                    "plugged in"
                } else {
                    "running on battery"
                }
            );
        }
        if gap || power_changed || (self.locked && !seen.locked) {
            commands.push(Command::Reset);
        }
        self.previous = Some(seen.now.clone());
        self.on_ac = seen.on_ac;
        self.locked = seen.locked;

        self.idle = 0;
        if let Some(input) = seen.input {
            if self.last_input != Some(input.last_tick) {
                if self.idle_when_last_read >= REFRESH_AFTER_IDLE_SECONDS
                    && !commands.contains(&Command::Reset)
                {
                    commands.push(Command::Reset);
                }
                self.last_input = Some(input.last_tick);
                self.held_this_spell = false;
                self.lock_decided = false;
                self.lock_retries = 0;
            }
            self.idle = input.idle_seconds();
            self.idle_when_last_read = self.idle;
        }

        if seen.window_present {
            self.closed_at = None;
        } else if self.window_open {
            self.closed_at = Some(seen.now.mono);
        }
        self.window_open = seen.window_present;
        let present = seen.window_present
            || self
                .closed_at
                .is_some_and(|at| seen.now.mono.saturating_sub(at) < WINDOW_GRACE);
        if self.present && !present && intent.awake && !self.close_notice_shown {
            self.close_notice_shown = true;
            commands.push(Command::Notify(Notice::WindowClosedWhileAwake));
        }
        self.present = present;

        let awake_on_battery = intent.awake && !seen.on_ac;
        if awake_on_battery && !self.awake_on_battery {
            commands.push(Command::Notify(Notice::OnBattery));
        }
        self.awake_on_battery = awake_on_battery;

        self.lock_limit = seen.lock_limit.filter(|&seconds| seconds > 0);
        let display = self.display_control
            && intent.awake
            && intent.keep_screen_on
            && present
            && !seen.locked
            && !self.lock_due_within(RELEASE_BEFORE_LOCK_SECONDS)
            && seen.input.is_some();
        self.wanted = Assertions {
            system: intent.awake,
            display,
        };
        self.reapplied = false;
        self.query_pending = false;
        commands.push(Command::Apply(self.wanted));
        commands
    }

    fn applied(&mut self, held: Assertions) -> Vec<Command> {
        if held.display && !self.wanted.display {
            if !self.reapplied {
                self.reapplied = true;
                return vec![Command::Reset, Command::Apply(self.wanted)];
            }
            log::warn!("the screen is still held after releasing it; trying again next tick");
            self.screen_held = true;
            return Vec::new();
        }

        if held.display != self.screen_held {
            log::info!(
                "{}",
                if held.display {
                    "screen held on"
                } else if self.lock_due_within(RELEASE_BEFORE_LOCK_SECONDS) {
                    "screen released: inactivity lock is due"
                } else {
                    "screen released"
                }
            );
        }
        self.screen_held = held.display;
        if held.display {
            self.held_this_spell = true;
            return Vec::new();
        }

        // Having held the screen in this idle spell, lock it ourselves so the policy is met on time,
        // unless another app is asking for the display itself.
        if !self.wanted.display
            && self.held_this_spell
            && !self.lock_decided
            && !self.locked
            && self.lock_due_within(LOCK_BEFORE_LIMIT_SECONDS)
        {
            self.lock_decided = true;
            self.query_pending = true;
            return vec![Command::QueryHolders];
        }
        Vec::new()
    }

    fn holders(&mut self, result: Result<bool, OsError>) -> Vec<Command> {
        if !std::mem::take(&mut self.query_pending) {
            return Vec::new();
        }
        match result {
            Ok(true) => {
                log::info!("inactivity lock left to the system: another app keeps the display on");
                return Vec::new();
            }
            Ok(false) => {}
            Err(error) => log::warn!("{error}; locking to be safe"),
        }
        if self.locked || !self.held_this_spell {
            return Vec::new();
        }
        log::info!(
            "locking: {} s inactivity policy",
            self.lock_limit.unwrap_or_default()
        );
        vec![Command::Lock]
    }

    fn lock_done(&mut self, result: Result<(), OsError>) -> Vec<Command> {
        if let Err(error) = result {
            log::warn!("{error}");
            if self.lock_retries < LOCK_RETRIES {
                self.lock_retries += 1;
                self.lock_decided = false;
            }
        }
        Vec::new()
    }

    /// Whether idle time is within `margin` seconds of the inactivity lock, or past it.
    fn lock_due_within(&self, margin: u32) -> bool {
        self.lock_limit
            .is_some_and(|limit| self.idle >= limit.saturating_sub(margin))
    }
}
