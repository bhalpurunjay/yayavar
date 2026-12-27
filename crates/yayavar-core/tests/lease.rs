//! The agent's keep-awake hold against a simulated machine.

mod common;

use std::cell::RefCell;
use std::rc::Rc;
use std::time::Duration;

use common::*;
use jiff::SignedDuration;
use yayavar_core::lease::Lease;
use yayavar_core::state::Platform;

const MINUTE: Duration = Duration::from_secs(60);

type TestLease = Lease<Fake, Fake, Fake, Box<dyn FnMut(&str) -> Fake>>;

/// A lease and the descriptions its holds were given.
fn lease(fake: &Fake, platform: Platform) -> (TestLease, Rc<RefCell<Vec<String>>>) {
    let descriptions = Rc::new(RefCell::new(Vec::new()));
    let (seen, power) = (descriptions.clone(), fake.clone());
    let new_power: Box<dyn FnMut(&str) -> Fake> = Box::new(move |description| {
        seen.borrow_mut().push(description.to_owned());
        power.clone()
    });
    (
        Lease::new(platform, new_power, fake.clone(), fake.clone()),
        descriptions,
    )
}

fn take_ops(fake: &Fake) -> Vec<Op> {
    std::mem::take(&mut fake.0.borrow_mut().ops)
}

#[test]
fn holds_the_system_only_until_the_time_is_up() {
    let fake = Fake::new();
    let (mut lease, descriptions) = lease(&fake, Platform::Windows);
    let status = lease
        .start(90 * MINUTE, Some("  long\tbuild \n"))
        .expect("held");
    assert_eq!(take_ops(&fake), [SYSTEM]);
    assert_eq!(
        *descriptions.borrow(),
        ["Yayavar: awake for an agent (long build)"]
    );
    insta::assert_json_snapshot!(status, @r#"
    {
      "awake": true,
      "onBattery": false,
      "batteryPercent": 87,
      "until": "2026-12-28T08:00:00+05:30",
      "minutesLeft": 90,
      "reason": "long build",
      "note": "Only the system is held: the screen can still turn off and lock. Closing the lid or pressing the power button still sleeps the laptop."
    }
    "#);

    for _ in 0..90 * 60 - 1 {
        fake.0.borrow_mut().advance(1);
        lease.tick();
    }
    assert_eq!(take_ops(&fake), []);
    assert_eq!(lease.status().minutes_left, Some(1));

    fake.0.borrow_mut().advance(1);
    lease.tick();
    assert_eq!(take_ops(&fake), [Op::Reset]);
    let status = lease.status();
    assert!(!status.awake);
    assert_eq!(status.note, "This server is not keeping the laptop awake.");
}

#[test]
fn a_new_hold_replaces_the_old_and_stopping_releases_once() {
    let fake = Fake::new();
    let (mut lease, descriptions) = lease(&fake, Platform::Windows);
    lease.start(MINUTE, None).expect("held");
    let status = lease.start(5 * MINUTE, Some("   ")).expect("held");
    assert_eq!(take_ops(&fake), [SYSTEM, Op::Reset, SYSTEM]);
    assert_eq!(status.reason, None);
    assert_eq!(descriptions.borrow()[1], "Yayavar: awake for an agent");

    let stopped = lease.stop();
    assert_eq!((stopped.released, stopped.awake), (Some(true), false));
    assert_eq!(lease.stop().released, Some(false));
    assert_eq!(take_ops(&fake), [Op::Reset]);
}

#[test]
fn takes_the_hold_again_after_sleep_and_power_changes() {
    let fake = Fake::new();
    let (mut lease, _) = lease(&fake, Platform::Macos);
    lease.start(30 * MINUTE, None).expect("held");
    take_ops(&fake);

    fake.0.borrow_mut().source.on_ac = false;
    fake.0.borrow_mut().advance(1);
    lease.tick();
    assert_eq!(take_ops(&fake), [Op::Reset, SYSTEM]);
    assert!(
        lease
            .status()
            .note
            .starts_with("On battery: idle sleep is held off")
    );

    fake.0.borrow_mut().advance(11);
    lease.tick();
    assert_eq!(take_ops(&fake), [Op::Reset, SYSTEM]);
}

#[test]
fn counts_sleep_the_monotonic_clock_missed_but_not_a_clock_set_back() {
    let fake = Fake::new();
    let (mut lease, _) = lease(&fake, Platform::Windows);
    lease.start(120 * MINUTE, None).expect("held");

    fake.0.borrow_mut().wall += SignedDuration::from_mins(60);
    fake.0.borrow_mut().advance(1);
    lease.tick();
    assert_eq!(lease.status().minutes_left, Some(60));

    fake.0.borrow_mut().wall += SignedDuration::from_mins(-600);
    fake.0.borrow_mut().advance(60);
    lease.tick();
    assert_eq!(lease.status().minutes_left, Some(59));

    fake.0.borrow_mut().wall += SignedDuration::from_mins(60);
    assert!(!lease.status().awake);
}

#[test]
fn a_refused_request_holds_nothing_and_dropping_releases() {
    let fake = Fake::new();
    fake.0.borrow_mut().refused = true;
    let (mut refused, _) = lease(&fake, Platform::Windows);
    let error = refused.start(MINUTE, None).expect_err("refused");
    assert_eq!(
        error.to_string(),
        "Windows did not accept the keep-awake request."
    );
    assert!(!refused.status().awake);

    fake.0.borrow_mut().refused = false;
    let (mut lease, _) = lease(&fake, Platform::Windows);
    lease.start(MINUTE, None).expect("held");
    take_ops(&fake);
    drop(lease);
    assert_eq!(take_ops(&fake), [Op::Reset]);
}
