//! The interfaces to the operating system. `yayavar-platform` implements them.

use std::time::Duration;

use jiff::ZonedDateTime;

use crate::policy::{Assertions, Input, SUSPENDED_GAP};

/// A moment on two clocks: `mono` measures durations; `wall` is shown to people and, with `mono`,
/// spots sleep.
#[derive(Debug, Clone, PartialEq)]
pub struct Now {
    pub mono: Duration,
    pub wall: ZonedDateTime,
}

impl Now {
    /// Time passed since `earlier` on the monotonic and wall clocks (a wall clock set back counts
    /// as no time).
    pub fn since(&self, earlier: &Now) -> (Duration, Duration) {
        let mono = self.mono.saturating_sub(earlier.mono);
        let wall = self
            .wall
            .timestamp()
            .duration_since(earlier.wall.timestamp());
        (mono, Duration::try_from(wall).unwrap_or_default())
    }

    /// Whether the machine slept or the process stalled since `earlier`: either clock moved on by
    /// more than [`SUSPENDED_GAP`].
    pub fn gap_since(&self, earlier: &Now) -> bool {
        let (mono, wall) = self.since(earlier);
        mono > SUSPENDED_GAP || wall > SUSPENDED_GAP
    }
}

pub trait Clock {
    fn now(&self) -> Now;
}

/// Holds that stop the computer from sleeping.
pub trait Power {
    /// Takes or releases holds to match `want`; returns what is held afterwards.
    fn apply(&mut self, want: Assertions) -> Assertions;
    /// Releases everything.
    fn reset(&mut self);
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct PowerSource {
    pub on_ac: bool,
    /// Percent, when there is a battery and its level is known.
    pub battery: Option<u8>,
}

pub trait Session {
    /// The last keyboard or mouse input and the current tick; `None` if unreadable.
    fn input(&mut self) -> Option<Input>;
    /// The shortest inactivity lock in seconds, `None` when there is none.
    fn lock_limit(&mut self) -> Result<Option<u32>, OsError>;
    /// Whether the session is locked; a failed query counts as unlocked.
    fn locked(&mut self) -> bool;
    fn power_source(&mut self) -> PowerSource;
    /// Whether any process asks for the display, such as a video call.
    fn display_held_by_any(&mut self) -> Result<bool, OsError>;
    fn lock(&mut self) -> Result<(), OsError>;
}

#[derive(Debug, Clone, PartialEq, Eq, thiserror::Error)]
#[error("{call} failed with error {code}")]
pub struct OsError {
    pub call: &'static str,
    pub code: i64,
}
