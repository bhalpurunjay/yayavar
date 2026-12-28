//! On Windows and macOS the holds show up in the system's own list and vanish when released.
//! `powercfg /requests` needs administrator rights; CI sets `YAYAVAR_REQUIRE_OS_CHECKS` so that
//! the check cannot be skipped there.

#![cfg(any(windows, target_os = "macos"))]

use std::process::Command;

use yayavar_core::policy::Assertions;
use yayavar_core::ports::{Power, Session};

/// Whether the system lists a hold with `description`; `None` when it cannot be listed.
fn listed(description: &str) -> Option<bool> {
    let (program, args): (&str, &[&str]) = if cfg!(windows) {
        ("powercfg", &["/requests"])
    } else {
        ("pmset", &["-g", "assertions"])
    };
    let output = Command::new(program).args(args).output().ok()?;
    if !output.status.success() {
        eprintln!("{program}: {}", String::from_utf8_lossy(&output.stdout));
        return None;
    }
    Some(String::from_utf8_lossy(&output.stdout).contains(description))
}

#[test]
fn holds_are_listed_while_held_and_gone_once_released() {
    let description = format!("Yayavar test hold {}", std::process::id());
    let mut power = yayavar_platform::power(&description);
    let held = power.apply(Assertions {
        system: true,
        display: true,
    });
    assert!(held.system);
    assert_eq!(held.display, yayavar_platform::DISPLAY_CONTROL);

    let Some(shown) = listed(&description) else {
        assert!(
            std::env::var_os("YAYAVAR_REQUIRE_OS_CHECKS").is_none(),
            "the power requests cannot be listed"
        );
        return;
    };
    assert!(shown, "{description} is not listed");
    power.reset();
    assert_eq!(listed(&description), Some(false));
}

#[test]
fn the_session_can_be_read() {
    let mut session = yayavar_platform::session();
    let source = session.power_source();
    assert!(source.battery.is_none_or(|percent| percent <= 100));
    assert!(session.lock_limit().is_ok());
    assert!(session.display_held_by_any().is_ok());
}
