//! The operating system behind the `yayavar-core` ports: power requests, session state and the
//! clock. The only crate with `unsafe` code.

use std::time::Instant;

use jiff::ZonedDateTime;
use yayavar_core::ports::{Clock, Now};

#[cfg(target_os = "macos")]
mod macos;
#[cfg(not(any(windows, target_os = "macos")))]
mod unsupported;
#[cfg(windows)]
mod windows;

#[cfg(target_os = "macos")]
use macos as os;
#[cfg(not(any(windows, target_os = "macos")))]
use unsupported as os;
#[cfg(windows)]
use windows as os;

pub use os::{DISPLAY_CONTROL, OsPower, OsSession, PLATFORM};

/// Holds that `powercfg /requests` or `pmset -g assertions` list with `description`.
pub fn power(description: &str) -> OsPower {
    OsPower::new(description)
}

pub fn session() -> OsSession {
    os::session()
}

pub fn clock() -> SystemClock {
    SystemClock {
        started: Instant::now(),
    }
}

#[derive(Debug, Clone)]
pub struct SystemClock {
    started: Instant,
}

impl Clock for SystemClock {
    fn now(&self) -> Now {
        Now {
            mono: self.started.elapsed(),
            wall: ZonedDateTime::now(),
        }
    }
}
