//! Properties that must hold however the machine behaves.

mod common;

use std::time::Duration;

use common::*;
use jiff::SignedDuration;
use proptest::prelude::*;
use yayavar_core::engine::Engine;
use yayavar_core::policy::WINDOW_GRACE;

#[derive(Debug, Clone)]
enum Step {
    Tick(u64),
    Sleep(u64),
    WallJump(i64),
    Touch,
    Window(bool),
    Awake(bool),
    KeepScreenOn(bool),
    Locked(bool),
    OnAc(bool),
    Readable(bool),
    /// `None` is a read error.
    Limit(Option<Option<u32>>),
    Holders(Option<bool>),
    LockFails(bool),
    Stuck(bool),
}

fn step() -> impl Strategy<Value = Step> {
    let limit = prop_oneof![Just(None), (0..60u32).prop_map(Some), Just(Some(300))];
    prop_oneof![
        12 => (1..=10u64).prop_map(Step::Tick),
        1 => (11..4000u64).prop_map(Step::Sleep),
        1 => (-4000..4000i64).prop_map(Step::WallJump),
        3 => Just(Step::Touch),
        3 => any::<bool>().prop_map(Step::Window),
        1 => any::<bool>().prop_map(Step::Awake),
        1 => any::<bool>().prop_map(Step::KeepScreenOn),
        1 => any::<bool>().prop_map(Step::Locked),
        1 => any::<bool>().prop_map(Step::OnAc),
        1 => any::<bool>().prop_map(Step::Readable),
        2 => prop::option::of(limit).prop_map(Step::Limit),
        1 => any::<Option<bool>>().prop_map(Step::Holders),
        1 => any::<bool>().prop_map(Step::LockFails),
        1 => any::<bool>().prop_map(Step::Stuck),
    ]
}

/// What the test knows the user wants and what has happened.
struct Model {
    screen_control: bool,
    awake: bool,
    keep_screen_on: bool,
    window: bool,
    hidden_at: Option<Duration>,
    seen_input: Option<u32>,
    held_this_spell: bool,
}

impl Model {
    fn present(&self, mono: Duration) -> bool {
        self.window
            || self
                .hidden_at
                .is_some_and(|at| mono.saturating_sub(at) < WINDOW_GRACE)
    }

    fn check(&mut self, world: &World, ops: &[Op]) -> Result<(), TestCaseError> {
        for op in ops {
            match *op {
                Op::Apply(system, display) => {
                    prop_assert_eq!(system, self.awake);
                    if display {
                        prop_assert!(self.screen_control && self.awake && self.keep_screen_on);
                        prop_assert!(self.present(world.mono), "screen held with no window");
                        prop_assert!(!world.locked && world.readable);
                        let due = world
                            .limit_read
                            .is_some_and(|limit| world.idle() >= limit.saturating_sub(5));
                        prop_assert!(!due, "screen held with the lock due");
                        self.held_this_spell = true;
                    }
                }
                Op::Query => {
                    prop_assert!(self.screen_control && !world.held.display);
                }
                Op::Lock => {
                    prop_assert!(self.screen_control && !world.locked);
                    prop_assert!(
                        self.held_this_spell,
                        "locked without having held the screen"
                    );
                }
                Op::Reset | Op::Told(_) => {}
            }
        }
        Ok(())
    }
}

/// Carries out one step and returns what the engine asked of the machine.
fn perform(rig: &mut Rig, model: &mut Model, step: Step) -> Vec<Op> {
    {
        let mut world = rig.world.borrow_mut();
        match &step {
            Step::Touch => world.touch(),
            Step::WallJump(seconds) => world.wall += SignedDuration::from_secs(*seconds),
            Step::Locked(locked) => world.locked = *locked,
            Step::OnAc(on_ac) => world.source.on_ac = *on_ac,
            Step::Readable(readable) => world.readable = *readable,
            Step::Limit(limit) => world.limit = limit.ok_or(ERROR),
            Step::Holders(held) => world.holders = held.ok_or(ERROR),
            Step::LockFails(fails) => {
                world.lock_result = if *fails { Err(ERROR) } else { Ok(()) };
            }
            Step::Stuck(stuck) => world.stuck = *stuck,
            Step::Tick(seconds) | Step::Sleep(seconds) => world.advance(*seconds),
            Step::Window(_) | Step::Awake(_) | Step::KeepScreenOn(_) => {}
        }
        if !matches!(
            step,
            Step::Tick(_)
                | Step::Sleep(_)
                | Step::Window(_)
                | Step::Awake(_)
                | Step::KeepScreenOn(_)
        ) {
            world.advance(1);
        }
        if world.readable && model.seen_input != Some(world.last_input) {
            model.seen_input = Some(world.last_input);
            model.held_this_spell = false;
        }
        match step {
            Step::Window(present) => {
                if model.window && !present {
                    model.hidden_at = Some(world.mono);
                }
                model.window = present;
            }
            Step::Awake(awake) => model.awake = awake,
            Step::KeepScreenOn(keep) => model.keep_screen_on = keep,
            _ => {}
        }
    }
    match step {
        Step::Window(present) => rig.ops(|engine| engine.set_window_present(present)),
        Step::Awake(awake) => rig.ops(|engine| engine.set_awake(awake)),
        Step::KeepScreenOn(keep) => rig.ops(|engine| engine.set_keep_screen_on(keep)),
        _ => rig.ops(Engine::tick),
    }
}

proptest! {
    #![proptest_config(ProptestConfig::with_cases(512))]

    #[test]
    fn never_holds_the_screen_or_locks_when_it_must_not(
        screen_control in prop::bool::weighted(0.9),
        steps in prop::collection::vec(step(), 1..150),
    ) {
        let mut rig = Rig::with(config(screen_control));
        let mut model = Model {
            screen_control,
            awake: true,
            keep_screen_on: true,
            window: false,
            hidden_at: None,
            seen_input: None,
            held_this_spell: false,
        };
        for step in steps {
            let ops = perform(&mut rig, &mut model, step);
            model.check(&rig.world.borrow(), &ops)?;
        }
    }
}
