//! Table tests of the keep-awake rules (from `src/Controller.cs`), run through the engine against a
//! simulated machine. The default machine is on AC, idle time starts at zero and the inactivity lock
//! is 300 s.

mod common;

use common::*;
use jiff::SignedDuration;
use yayavar_core::engine::Effects;
use yayavar_core::policy::{Input, Notice, screen_saver_lock_seconds};
use yayavar_core::state::Platform;

#[derive(Clone, Copy)]
enum Act {
    /// This many ticks a second apart; the last is checked.
    Ticks(u32),
    /// Ticks a second apart until this much idle time; the last is checked.
    IdleTo(u32),
    /// Input, then a tick a second later.
    Touch,
    /// One tick this many seconds after the previous one.
    Late(u64),
    /// The wall clock is changed by this many seconds, then a tick a second later.
    WallJump(i64),
    /// The window is opened or hidden, which ticks at once.
    Window(bool),
    Awake(bool),
    KeepScreenOn(bool),
    /// The machine changes, then a tick a second later.
    Change(fn(&mut World)),
}

use Act::*;

const RESET: Op = Op::Reset;
const QUERY: Op = Op::Query;
const LOCK: Op = Op::Lock;
const WINDOW_NOTICE: Op = Op::Told(Notice::WindowClosedWhileAwake);
const BATTERY_NOTICE: Op = Op::Told(Notice::OnBattery);

fn run(rig: &mut Rig, table: &[(Act, &[Op])]) {
    for (row, &(act, expected)) in table.iter().enumerate() {
        let ops = match act {
            Ticks(times) => ticks(rig, times),
            IdleTo(idle) => {
                let now = rig.world.borrow().idle();
                ticks(rig, idle - now)
            }
            Touch => {
                rig.world.borrow_mut().touch();
                rig.after(1)
            }
            Late(seconds) => rig.after(seconds),
            WallJump(seconds) => {
                rig.world.borrow_mut().wall += SignedDuration::from_secs(seconds);
                rig.after(1)
            }
            Window(present) => rig.ops(|engine| engine.set_window_present(present)),
            Awake(awake) => rig.ops(|engine| engine.set_awake(awake)),
            KeepScreenOn(keep) => rig.ops(|engine| engine.set_keep_screen_on(keep)),
            Change(change) => {
                change(&mut rig.world.borrow_mut());
                rig.after(1)
            }
        };
        assert_eq!(
            ops,
            expected,
            "row {row}, idle {} s",
            rig.world.borrow().idle()
        );
    }
}

/// Ticks `times` times a second apart; all but the last may only apply holds.
fn ticks(rig: &mut Rig, times: u32) -> Vec<Op> {
    assert!(times > 0, "no time to pass");
    for _ in 1..times {
        let ops = rig.after(1);
        assert!(
            matches!(ops[..], [Op::Apply(..)]),
            "not a quiet tick: {ops:?}"
        );
    }
    rig.after(1)
}

#[test]
fn holds_the_screen_only_while_wanted_and_present() {
    run(
        &mut Rig::new(),
        &[
            (Ticks(1), &[SYSTEM]),
            (Window(true), &[SCREEN]),
            (KeepScreenOn(false), &[SYSTEM]),
            (KeepScreenOn(true), &[SCREEN]),
            (Awake(false), &[NONE]),
            (Awake(true), &[SCREEN]),
            (Window(false), &[SCREEN]),
            (Ticks(9), &[SCREEN]),
            (Ticks(1), &[SYSTEM, WINDOW_NOTICE]),
        ],
    );
}

#[test]
fn tells_of_the_hidden_window_once_and_of_battery_once_per_spell() {
    run(
        &mut Rig::new(),
        &[
            (Window(true), &[SCREEN]),
            (Window(false), &[SCREEN]),
            (Ticks(10), &[SYSTEM, WINDOW_NOTICE]),
            (Window(true), &[SCREEN]),
            (Window(false), &[SCREEN]),
            (Ticks(10), &[SYSTEM]),
            (
                Change(|w| w.source.on_ac = false),
                &[RESET, SYSTEM, BATTERY_NOTICE],
            ),
            (Ticks(1), &[SYSTEM]),
            (Change(|w| w.source.on_ac = true), &[RESET, SYSTEM]),
            (
                Change(|w| w.source.on_ac = false),
                &[RESET, SYSTEM, BATTERY_NOTICE],
            ),
            (Awake(false), &[NONE]),
            (Awake(true), &[SYSTEM, BATTERY_NOTICE]),
        ],
    );
}

#[test]
fn takes_requests_afresh_after_sleep_unlock_and_power_changes() {
    run(
        &mut Rig::new(),
        &[
            (Window(true), &[SCREEN]),
            (Late(10), &[SCREEN]),
            (Late(11), &[RESET, SCREEN]),
            (Change(|w| w.locked = true), &[SYSTEM]),
            (Change(|w| w.locked = false), &[RESET, SCREEN]),
            (
                Change(|w| w.source.on_ac = false),
                &[RESET, SCREEN, BATTERY_NOTICE],
            ),
        ],
    );
}

#[test]
fn takes_requests_afresh_on_input_after_three_idle_minutes() {
    run(
        &mut Rig::new(),
        &[
            (Window(true), &[SCREEN]),
            (IdleTo(179), &[SCREEN]),
            (Touch, &[SCREEN]),
            (IdleTo(180), &[SCREEN]),
            (Touch, &[RESET, SCREEN]),
        ],
    );
}

#[test]
fn releases_before_the_lock_is_due_and_locks_once_on_time() {
    run(
        &mut Rig::new(),
        &[
            (Window(true), &[SCREEN]),
            (IdleTo(294), &[SCREEN]),
            (Ticks(1), &[SYSTEM]),
            (Ticks(1), &[SYSTEM]),
            (Ticks(1), &[SYSTEM, QUERY, LOCK]),
            (Ticks(100), &[SYSTEM]),
            (Touch, &[RESET, SCREEN]),
            (IdleTo(297), &[SYSTEM, QUERY, LOCK]),
        ],
    );
}

#[test]
fn never_locks_without_having_held_the_screen() {
    run(&mut Rig::new(), &[(IdleTo(400), &[SYSTEM])]);
    let mut rig = Rig::new();
    run(
        &mut rig,
        &[
            (KeepScreenOn(false), &[SYSTEM]),
            (Window(true), &[SYSTEM]),
            (IdleTo(400), &[SYSTEM]),
        ],
    );
}

#[test]
fn leaves_the_lock_to_the_system_while_another_app_holds_the_display() {
    run(
        &mut Rig::new(),
        &[
            (Window(true), &[SCREEN]),
            (Change(|w| w.holders = Ok(true)), &[SCREEN]),
            (IdleTo(296), &[SYSTEM]),
            (Ticks(1), &[SYSTEM, QUERY]),
            (Ticks(1), &[SYSTEM]),
        ],
    );
}

#[test]
fn locks_when_the_display_query_fails() {
    run(
        &mut Rig::new(),
        &[
            (Window(true), &[SCREEN]),
            (Change(|w| w.holders = Err(ERROR)), &[SCREEN]),
            (IdleTo(297), &[SYSTEM, QUERY, LOCK]),
        ],
    );
}

#[test]
fn retries_a_failed_lock_three_times_per_spell() {
    run(
        &mut Rig::new(),
        &[
            (Window(true), &[SCREEN]),
            (Change(|w| w.lock_result = Err(ERROR)), &[SCREEN]),
            (IdleTo(296), &[SYSTEM]),
            (Ticks(1), &[SYSTEM, QUERY, LOCK]),
            (Ticks(1), &[SYSTEM, QUERY, LOCK]),
            (Ticks(1), &[SYSTEM, QUERY, LOCK]),
            (Ticks(1), &[SYSTEM, QUERY, LOCK]),
            (Ticks(1), &[SYSTEM]),
            (Touch, &[RESET, SCREEN]),
            (IdleTo(297), &[SYSTEM, QUERY, LOCK]),
        ],
    );
}

#[test]
fn a_late_tick_past_the_limit_releases_and_locks_at_once() {
    run(
        &mut Rig::new(),
        &[
            (Window(true), &[SCREEN]),
            (IdleTo(290), &[SCREEN]),
            (Late(9), &[SYSTEM, QUERY, LOCK]),
        ],
    );
}

#[test]
fn after_sleep_locks_only_if_the_screen_was_held_before() {
    run(
        &mut Rig::new(),
        &[
            (Window(true), &[SCREEN]),
            (Late(3600), &[RESET, SYSTEM, QUERY, LOCK]),
        ],
    );
    run(
        &mut Rig::new(),
        &[(Ticks(1), &[SYSTEM]), (Late(3600), &[RESET, SYSTEM])],
    );
}

#[test]
fn a_failed_release_is_retried_and_nothing_else_happens_until_it_works() {
    run(
        &mut Rig::new(),
        &[
            (Window(true), &[SCREEN]),
            (IdleTo(294), &[SCREEN]),
            (Change(|w| w.stuck = true), &[SYSTEM, RESET, SYSTEM]),
            (Ticks(1), &[SYSTEM, RESET, SYSTEM]),
            (Ticks(1), &[SYSTEM, RESET, SYSTEM]),
            (Change(|w| w.stuck = false), &[SYSTEM, QUERY, LOCK]),
        ],
    );
}

#[test]
fn releases_the_screen_while_input_cannot_be_read() {
    run(
        &mut Rig::new(),
        &[
            (Window(true), &[SCREEN]),
            (Change(|w| w.readable = false), &[SYSTEM]),
            (Change(|w| w.readable = true), &[SCREEN]),
        ],
    );
}

#[test]
fn a_wall_clock_set_forward_counts_as_sleep_but_not_one_set_back() {
    run(
        &mut Rig::new(),
        &[
            (Window(true), &[SCREEN]),
            (WallJump(3600), &[RESET, SCREEN]),
            (WallJump(-3600), &[SCREEN]),
            (Ticks(1), &[SCREEN]),
        ],
    );
}

#[test]
fn idle_time_survives_the_tick_count_wrapping() {
    let mut rig = Rig::new();
    {
        let mut world = rig.world.borrow_mut();
        world.now_tick = u32::MAX - 100_000;
        world.touch();
    }
    run(
        &mut rig,
        &[
            (Window(true), &[SCREEN]),
            (IdleTo(296), &[SYSTEM]),
            (Ticks(1), &[SYSTEM, QUERY, LOCK]),
        ],
    );
}

#[test]
fn input_newer_than_the_tick_is_not_idle_time() {
    for (last_tick, now_tick, idle) in [
        (1_000, 181_000, 180),
        (u32::MAX - 999, 2_000, 3),
        (5_000, 4_000, 0),
        (0, i32::MAX as u32, 2_147_483),
        (0, i32::MAX as u32 + 1, 0),
    ] {
        let input = Input {
            last_tick,
            now_tick,
        };
        assert_eq!(input.idle_seconds(), idle, "{last_tick} to {now_tick}");
    }
}

#[test]
fn each_screen_saver_value_comes_from_policy_first() {
    const USER: &[(&str, &str)] = &[
        ("ScreenSaverIsSecure", "1"),
        ("SCRNSAVE.EXE", "scrnsave.scr"),
        ("ScreenSaveTimeOut", "900"),
    ];
    type Values = &'static [(&'static str, &'static str)];
    let lookup = |values: Values| {
        move |name: &str| -> Result<Option<String>, ()> {
            Ok(values
                .iter()
                .find(|(key, _)| *key == name)
                .map(|(_, value)| value.to_string()))
        }
    };
    let table: &[(Values, Values, Option<u32>)] = &[
        (&[], &[], None),
        (&[], USER, Some(900)),
        (USER, &[], Some(900)),
        (&[("ScreenSaveTimeOut", "60")], USER, Some(60)),
        (&[("ScreenSaveTimeOut", "0")], USER, None),
        (&[("ScreenSaverIsSecure", "0")], USER, None),
        (&[("ScreenSaveActive", "0")], USER, None),
        (&[("SCRNSAVE.EXE", "")], USER, None),
        (&[("ScreenSaverIsSecure", "1")], &USER[1..], Some(900)),
    ];
    for (row, &(policy, user, expected)) in table.iter().enumerate() {
        assert_eq!(
            screen_saver_lock_seconds(lookup(policy), lookup(user)),
            Ok(expected),
            "row {row}"
        );
    }
    let denied = |_: &str| -> Result<Option<String>, ()> { Err(()) };
    assert_eq!(screen_saver_lock_seconds(denied, lookup(USER)), Err(()));
}

#[test]
fn the_lock_limit_is_reread_after_a_minute_and_kept_when_it_cannot_be_read() {
    let mut rig = Rig::new();
    rig.world.borrow_mut().limit = Ok(Some(100));
    run(
        &mut rig,
        &[
            (Window(true), &[SCREEN]),
            (Change(|w| w.limit = Err(ERROR)), &[SCREEN]),
            (IdleTo(94), &[SCREEN]),
            (Ticks(1), &[SYSTEM]),
            (Change(|w| w.limit = Ok(None)), &[SYSTEM]),
            (Ticks(1), &[SYSTEM, QUERY, LOCK]),
            (IdleTo(119), &[SYSTEM]),
            (Ticks(1), &[SCREEN]),
            (IdleTo(1000), &[SCREEN]),
        ],
    );
}

#[test]
fn only_the_system_is_held_without_screen_control() {
    let mut rig = Rig::with(config(false));
    run(
        &mut rig,
        &[(Window(true), &[SYSTEM]), (IdleTo(400), &[SYSTEM])],
    );
    assert!(!rig.engine.state().screen_control);
}

#[test]
fn reports_requests_and_grants() {
    let mut rig = Rig::new();
    rig.engine.set_window_present(true);
    insta::assert_json_snapshot!(rig.engine.state(), @r#"
    {
      "app": "Yayavar",
      "version": "1.1.0",
      "platform": "windows",
      "awake": true,
      "systemHeld": true,
      "keepScreenOn": true,
      "screenHeld": true,
      "screenControl": true,
      "onAc": true,
      "battery": 87,
      "awakeSince": "2026-12-28T06:30:00+05:30"
    }
    "#);
}

#[test]
fn reports_each_change_once() {
    let mut rig = Rig::new();
    let first = rig.engine.tick().changed.expect("the first state");
    assert!(first.system_held);
    assert_eq!(first.platform, Platform::Windows);
    assert_eq!(rig.engine.tick(), Effects::default());
    assert_eq!(rig.engine.set_awake(true), Effects::default());

    rig.world.borrow_mut().advance(60);
    let off = rig.engine.set_awake(false).changed.expect("a change");
    assert_eq!(
        (off.awake, off.system_held, off.awake_since),
        (false, false, None)
    );

    let on = rig.engine.set_awake(true).changed.expect("a change");
    assert_eq!(on.awake_since.as_deref(), Some("2026-12-28T06:31:00+05:30"));

    rig.engine.release();
    assert!(!rig.engine.state().system_held);
}
