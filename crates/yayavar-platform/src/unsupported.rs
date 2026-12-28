//! Other systems: nothing can be held. The web app is the way to run Yayavar there; this lets the
//! workspace build and test.

use yayavar_core::policy::{Assertions, Input};
use yayavar_core::ports::{OsError, Power, PowerSource, Session};
use yayavar_core::state::Platform;

pub const PLATFORM: Platform = Platform::Linux;
pub const DISPLAY_CONTROL: bool = false;

pub struct OsPower;

impl OsPower {
    pub(crate) fn new(_description: &str) -> Self {
        Self
    }
}

impl Power for OsPower {
    fn apply(&mut self, _want: Assertions) -> Assertions {
        Assertions::default()
    }

    fn reset(&mut self) {}
}

#[derive(Debug, Default)]
pub struct OsSession;

pub fn session() -> OsSession {
    OsSession
}

impl Session for OsSession {
    fn input(&mut self) -> Option<Input> {
        None
    }

    fn lock_limit(&mut self) -> Result<Option<u32>, OsError> {
        Ok(None)
    }

    fn locked(&mut self) -> bool {
        false
    }

    fn power_source(&mut self) -> PowerSource {
        PowerSource {
            on_ac: true,
            battery: None,
        }
    }

    fn display_held_by_any(&mut self) -> Result<bool, OsError> {
        Ok(false)
    }

    fn lock(&mut self) -> Result<(), OsError> {
        Err(OsError {
            call: "lock",
            code: 0,
        })
    }
}
