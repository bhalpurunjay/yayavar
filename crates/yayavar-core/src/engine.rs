//! Runs the policy against the ports and keeps the state the UI shows. The shell calls
//! [`Engine::tick`] every second.

use std::collections::VecDeque;
use std::time::Duration;

use jiff::ZonedDateTime;

use crate::policy::{Assertions, Command, Event, Intent, Notice, Observation, Policy};
use crate::ports::{Clock, Now, Power, PowerSource, Session};
use crate::state::{Platform, PowerState, local_time};

/// How long a lock limit is used before it is read again.
pub const LOCK_LIMIT_CACHE: Duration = Duration::from_secs(60);

#[derive(Debug, Clone)]
pub struct Config {
    pub version: String,
    pub platform: Platform,
    /// False where only the system can be held (macOS).
    pub screen_control: bool,
    pub keep_screen_on: bool,
}

/// What the shell has to act on after a call.
#[derive(Debug, Default, PartialEq)]
pub struct Effects {
    pub notices: Vec<Notice>,
    /// The state, when it differs from the last one reported here.
    pub changed: Option<PowerState>,
}

pub struct Engine<P, S, C> {
    power: P,
    session: S,
    clock: C,
    config: Config,
    policy: Policy,
    awake: bool,
    awake_since: Option<ZonedDateTime>,
    window_present: bool,
    held: Assertions,
    source: PowerSource,
    lock_limit: Option<u32>,
    lock_limit_read: Option<Duration>,
    reported: Option<PowerState>,
}

impl<P: Power, S: Session, C: Clock> Engine<P, S, C> {
    /// Starts awake, with nothing held until the first tick.
    pub fn new(config: Config, power: P, session: S, clock: C) -> Self {
        let awake_since = Some(clock.now().wall);
        Self {
            policy: Policy::new(config.screen_control),
            config,
            power,
            session,
            clock,
            awake: true,
            awake_since,
            window_present: false,
            held: Assertions::default(),
            source: PowerSource {
                on_ac: true,
                battery: None,
            },
            lock_limit: None,
            lock_limit_read: None,
            reported: None,
        }
    }

    pub fn state(&self) -> PowerState {
        PowerState {
            app: "Yayavar".into(),
            version: self.config.version.clone(),
            platform: self.config.platform,
            awake: self.awake,
            system_held: self.held.system,
            keep_screen_on: self.config.keep_screen_on,
            screen_held: self.held.display,
            screen_control: self.config.screen_control,
            on_ac: self.source.on_ac,
            battery: self.source.battery,
            awake_since: self.awake_since.as_ref().map(local_time),
        }
    }

    pub fn set_awake(&mut self, awake: bool) -> Effects {
        if self.awake == awake {
            return Effects::default();
        }
        self.awake = awake;
        self.awake_since = awake.then(|| self.clock.now().wall);
        log::info!(
            "{}",
            if awake {
                "akhand dhuni lit: keeping the laptop awake"
            } else {
                "dhuni banked: normal sleep settings apply"
            }
        );
        self.tick()
    }

    pub fn set_keep_screen_on(&mut self, keep: bool) -> Effects {
        if self.config.keep_screen_on == keep {
            return Effects::default();
        }
        self.config.keep_screen_on = keep;
        log::info!("keep screen on: {}", if keep { "on" } else { "off" });
        self.tick()
    }

    /// Whether the window is open (even minimised) rather than closed or hidden to the tray.
    pub fn set_window_present(&mut self, present: bool) -> Effects {
        if self.window_present == present {
            return Effects::default();
        }
        self.window_present = present;
        self.tick()
    }

    /// Observes the machine, applies the rules and returns what changed.
    pub fn tick(&mut self) -> Effects {
        let now = self.clock.now();
        self.source = self.session.power_source();
        let seen = Observation {
            window_present: self.window_present,
            input: self.session.input(),
            lock_limit: self.lock_limit(&now),
            locked: self.session.locked(),
            on_ac: self.source.on_ac,
            battery: self.source.battery,
            now,
        };
        let intent = Intent {
            awake: self.awake,
            keep_screen_on: self.config.keep_screen_on,
        };
        let notices = self.run(Event::Tick(intent, seen));
        Effects {
            notices,
            changed: self.changed(),
        }
    }

    /// Releases every hold, as when quitting.
    pub fn release(&mut self) {
        self.power.reset();
        self.held = Assertions::default();
        log::info!("power requests released");
    }

    /// Feeds `event` to the policy and carries out its commands until there are none left.
    fn run(&mut self, event: Event) -> Vec<Notice> {
        let mut notices = Vec::new();
        let mut queue = VecDeque::from(self.policy.step(event));
        while let Some(command) = queue.pop_front() {
            let event = match command {
                Command::Reset => {
                    self.power.reset();
                    self.held = Assertions::default();
                    continue;
                }
                Command::Notify(notice) => {
                    notices.push(notice);
                    continue;
                }
                Command::Apply(want) => {
                    self.held = self.power.apply(want);
                    Event::Applied(self.held)
                }
                Command::QueryHolders => Event::Holders(self.session.display_held_by_any()),
                Command::Lock => Event::LockDone(self.session.lock()),
            };
            queue.extend(self.policy.step(event));
        }
        notices
    }

    fn lock_limit(&mut self, now: &Now) -> Option<u32> {
        let due = self
            .lock_limit_read
            .is_none_or(|read| now.mono.saturating_sub(read) >= LOCK_LIMIT_CACHE);
        if due {
            self.lock_limit_read = Some(now.mono);
            match self.session.lock_limit() {
                Ok(limit) => {
                    let limit = limit.filter(|&seconds| seconds > 0);
                    if limit != self.lock_limit {
                        match limit {
                            Some(seconds) => log::info!("inactivity lock policy: {seconds} s"),
                            None => log::info!("inactivity lock policy: none"),
                        }
                    }
                    self.lock_limit = limit;
                }
                Err(error) => log::warn!("{error}; keeping the last inactivity lock policy"),
            }
        }
        self.lock_limit
    }

    fn changed(&mut self) -> Option<PowerState> {
        let state = self.state();
        if self.reported.as_ref() == Some(&state) {
            return None;
        }
        self.reported = Some(state.clone());
        Some(state)
    }
}
