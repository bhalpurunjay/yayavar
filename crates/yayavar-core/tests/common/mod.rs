//! A simulated machine behind all three ports, for driving the engine.

#![allow(dead_code)]

use std::cell::RefCell;
use std::rc::Rc;
use std::time::Duration;

use jiff::Timestamp;
use jiff::tz::{Offset, TimeZone};
use yayavar_core::engine::{Config, Effects, Engine};
use yayavar_core::policy::{Assertions, Input, Notice};
use yayavar_core::ports::{Clock, Now, OsError, Power, PowerSource, Session};
use yayavar_core::state::Platform;

pub const ERROR: OsError = OsError {
    call: "Test",
    code: 5,
};

/// Something the engine asked of the machine, or a notice it gave.
#[derive(Debug, Clone, Copy, PartialEq)]
pub enum Op {
    Apply(bool, bool),
    Reset,
    Query,
    Lock,
    Told(Notice),
}

pub const SCREEN: Op = Op::Apply(true, true);
pub const SYSTEM: Op = Op::Apply(true, false);
pub const NONE: Op = Op::Apply(false, false);

pub struct World {
    pub mono: Duration,
    pub wall: Timestamp,
    pub now_tick: u32,
    pub last_input: u32,
    pub readable: bool,
    pub limit: Result<Option<u32>, OsError>,
    pub locked: bool,
    pub source: PowerSource,
    pub holders: Result<bool, OsError>,
    pub lock_result: Result<(), OsError>,
    /// The display stays held even when released.
    pub stuck: bool,
    /// The system hold is not granted.
    pub refused: bool,
    pub held: Assertions,
    pub ops: Vec<Op>,
    /// The lock limit last read without error.
    pub limit_read: Option<u32>,
}

impl World {
    pub fn idle(&self) -> u32 {
        self.now_tick.wrapping_sub(self.last_input) / 1000
    }

    pub fn advance(&mut self, seconds: u64) {
        self.mono += Duration::from_secs(seconds);
        self.wall += Duration::from_secs(seconds);
        self.now_tick = self.now_tick.wrapping_add((seconds * 1000) as u32);
    }

    pub fn touch(&mut self) {
        self.last_input = self.now_tick;
    }
}

/// 2026-12-28 06:30 in India.
pub fn morning() -> Timestamp {
    "2026-12-28T06:30:00+05:30".parse().expect("a timestamp")
}

pub fn india() -> TimeZone {
    TimeZone::fixed(Offset::from_seconds(5 * 3600 + 30 * 60).expect("an offset"))
}

/// Every port, backed by one shared [`World`].
#[derive(Clone)]
pub struct Fake(pub Rc<RefCell<World>>);

impl Fake {
    pub fn new() -> Self {
        Fake(Rc::new(RefCell::new(World {
            mono: Duration::from_secs(1000),
            wall: morning(),
            now_tick: 50_000,
            last_input: 50_000,
            readable: true,
            limit: Ok(Some(300)),
            locked: false,
            source: PowerSource {
                on_ac: true,
                battery: Some(87),
            },
            holders: Ok(false),
            lock_result: Ok(()),
            stuck: false,
            refused: false,
            held: Assertions::default(),
            ops: Vec::new(),
            limit_read: None,
        })))
    }
}

impl Clock for Fake {
    fn now(&self) -> Now {
        let world = self.0.borrow();
        Now {
            mono: world.mono,
            wall: world.wall.to_zoned_datetime(india()),
        }
    }
}

impl Power for Fake {
    fn apply(&mut self, want: Assertions) -> Assertions {
        let mut world = self.0.borrow_mut();
        world.ops.push(Op::Apply(want.system, want.display));
        let display = want.display || (world.stuck && world.held.display);
        world.held = Assertions {
            system: want.system && !world.refused,
            display,
        };
        world.held
    }

    fn reset(&mut self) {
        let mut world = self.0.borrow_mut();
        world.ops.push(Op::Reset);
        world.held = Assertions {
            system: false,
            display: world.stuck && world.held.display,
        };
    }
}

impl Session for Fake {
    fn input(&mut self) -> Option<Input> {
        let world = self.0.borrow();
        world.readable.then_some(Input {
            last_tick: world.last_input,
            now_tick: world.now_tick,
        })
    }

    fn lock_limit(&mut self) -> Result<Option<u32>, OsError> {
        let mut world = self.0.borrow_mut();
        let limit = world.limit.clone();
        if let Ok(limit) = limit {
            world.limit_read = limit.filter(|&seconds| seconds > 0);
        }
        limit
    }

    fn locked(&mut self) -> bool {
        self.0.borrow().locked
    }

    fn power_source(&mut self) -> PowerSource {
        self.0.borrow().source
    }

    fn display_held_by_any(&mut self) -> Result<bool, OsError> {
        let mut world = self.0.borrow_mut();
        world.ops.push(Op::Query);
        world.holders.clone()
    }

    fn lock(&mut self) -> Result<(), OsError> {
        let mut world = self.0.borrow_mut();
        world.ops.push(Op::Lock);
        world.lock_result.clone()
    }
}

pub fn config(screen_control: bool) -> Config {
    Config {
        version: "1.1.0".into(),
        platform: Platform::Windows,
        screen_control,
        keep_screen_on: true,
    }
}

pub struct Rig {
    pub world: Rc<RefCell<World>>,
    pub engine: Engine<Fake, Fake, Fake>,
}

impl Rig {
    pub fn new() -> Self {
        Self::with(config(true))
    }

    pub fn with(config: Config) -> Self {
        let fake = Fake::new();
        Self {
            world: fake.0.clone(),
            engine: Engine::new(config, fake.clone(), fake.clone(), fake),
        }
    }

    /// Runs `call` on the engine and returns what it asked of the machine, then any notices.
    pub fn ops(&mut self, call: impl FnOnce(&mut Engine<Fake, Fake, Fake>) -> Effects) -> Vec<Op> {
        self.world.borrow_mut().ops.clear();
        let effects = call(&mut self.engine);
        let mut ops = std::mem::take(&mut self.world.borrow_mut().ops);
        ops.extend(effects.notices.into_iter().map(Op::Told));
        ops
    }

    /// Ticks `seconds` later.
    pub fn after(&mut self, seconds: u64) -> Vec<Op> {
        self.world.borrow_mut().advance(seconds);
        self.ops(Engine::tick)
    }
}
