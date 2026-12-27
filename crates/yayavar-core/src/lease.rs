//! The single keep-awake hold an MCP server takes for its client, from `src/McpAwake.cs`: the system
//! only, never the display, ending on time.

use std::time::Duration;

use serde::Serialize;

use crate::policy::{Assertions, SUSPENDED_GAP};
use crate::ports::{Clock, Now, Power, Session};
use crate::state::{Platform, local_time};

const SYSTEM_ONLY: Assertions = Assertions {
    system: true,
    display: false,
};

const NOT_HELD: &str = "This server is not keeping the laptop awake.";

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LeaseStatus {
    pub awake: bool,
    pub on_battery: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub battery_percent: Option<u8>,
    /// Local time with offset.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub until: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub minutes_left: Option<u64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub reason: Option<String>,
    pub note: &'static str,
    /// Set by [`Lease::stop`]: whether there was a hold to release.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub released: Option<bool>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, thiserror::Error)]
#[error("{0} did not accept the keep-awake request.")]
pub struct Refused(&'static str);

/// At most one hold, taken with a fresh [`Power`] so that it can carry its own reason.
pub struct Lease<P: Power, S, C, F> {
    platform: Platform,
    new_power: F,
    session: S,
    clock: C,
    hold: Option<Hold<P>>,
}

struct Hold<P> {
    power: P,
    reason: Option<String>,
    remaining: Duration,
    /// Up to when `remaining` is counted.
    accounted: Now,
    /// When [`Lease::tick`] last looked for sleep.
    ticked: Now,
    on_ac: bool,
}

impl<P, S, C, F> Lease<P, S, C, F>
where
    P: Power,
    S: Session,
    C: Clock,
    F: FnMut(&str) -> P,
{
    /// `new_power` makes a [`Power`] whose holds carry the given description.
    pub fn new(platform: Platform, new_power: F, session: S, clock: C) -> Self {
        Self {
            platform,
            new_power,
            session,
            clock,
            hold: None,
        }
    }

    /// Replaces any current hold with one lasting `duration`.
    pub fn start(
        &mut self,
        duration: Duration,
        reason: Option<&str>,
    ) -> Result<LeaseStatus, Refused> {
        self.release("replaced");
        let reason = reason
            .map(str::trim)
            .filter(|reason| !reason.is_empty())
            .map(|reason| reason.replace(char::is_control, " "));
        let mut description = String::from("Yayavar: awake for an agent");
        if let Some(reason) = &reason {
            description = format!("{description} ({reason})");
        }

        let mut power = (self.new_power)(&description);
        if !power.apply(SYSTEM_ONLY).system {
            return Err(Refused(match self.platform {
                Platform::Windows => "Windows",
                Platform::Macos => "macOS",
                Platform::Linux => "This system",
            }));
        }
        let now = self.clock.now();
        self.hold = Some(Hold {
            power,
            reason,
            remaining: duration,
            accounted: now.clone(),
            ticked: now,
            on_ac: self.session.power_source().on_ac,
        });
        log::info!(
            "mcp: keeping the laptop awake for {} min",
            duration.as_secs() / 60
        );
        Ok(self.status())
    }

    pub fn stop(&mut self) -> LeaseStatus {
        let released = self.release("allow_sleep");
        LeaseStatus {
            released: Some(released),
            ..self.status()
        }
    }

    pub fn status(&mut self) -> LeaseStatus {
        let now = self.clock.now();
        self.expire(&now);
        let source = self.session.power_source();
        let mut status = LeaseStatus {
            awake: self.hold.is_some(),
            on_battery: !source.on_ac,
            battery_percent: source.battery,
            until: None,
            minutes_left: None,
            reason: None,
            note: NOT_HELD,
            released: None,
        };
        if let Some(hold) = &self.hold {
            // Rounded to the second so that repeated reads agree.
            let until = now
                .wall
                .checked_add(hold.remaining + Duration::from_millis(500));
            status.until = until.ok().map(|until| local_time(&until));
            status.minutes_left = Some(hold.remaining.as_millis().div_ceil(60_000) as u64);
            status.reason.clone_from(&hold.reason);
            status.note = note(self.platform, source.on_ac);
        }
        status
    }

    /// Ends an expired hold and takes a current one again after sleep or a power-source change.
    /// Call every second.
    pub fn tick(&mut self) {
        let now = self.clock.now();
        self.expire(&now);
        let Some(hold) = &mut self.hold else {
            return;
        };
        let on_ac = self.session.power_source().on_ac;
        if on_ac != hold.on_ac || now.gap_since(&hold.ticked) {
            hold.power.reset();
            hold.power.apply(SYSTEM_ONLY);
        }
        hold.on_ac = on_ac;
        hold.ticked = now;
    }

    fn expire(&mut self, now: &Now) {
        let Some(hold) = &mut self.hold else {
            return;
        };
        // The monotonic clock can stop during sleep; the wall clock tells how long that was.
        let (mono, wall) = now.since(&hold.accounted);
        let spent = if wall > mono + SUSPENDED_GAP {
            wall
        } else {
            mono
        };
        hold.remaining = hold.remaining.saturating_sub(spent);
        hold.accounted = now.clone();
        if hold.remaining.is_zero() {
            self.release("expired");
        }
    }
}

impl<P: Power, S, C, F> Lease<P, S, C, F> {
    fn release(&mut self, why: &str) -> bool {
        let Some(mut hold) = self.hold.take() else {
            return false;
        };
        hold.power.reset();
        log::info!("mcp: keep-awake released ({why})");
        true
    }
}

impl<P: Power, S, C, F> Drop for Lease<P, S, C, F> {
    fn drop(&mut self) {
        self.release("disconnected");
    }
}

fn note(platform: Platform, on_ac: bool) -> &'static str {
    match (platform, on_ac) {
        (Platform::Windows, true) => {
            "Only the system is held: the screen can still turn off and lock. \
             Closing the lid or pressing the power button still sleeps the laptop."
        }
        (Platform::Windows, false) => {
            "On battery: Windows drops this request a few minutes after the sleep timeout, \
             so the laptop can still sleep. Closing the lid or pressing the power button also \
             sleeps it."
        }
        (_, true) => {
            "Only the system is held: the screen can still turn off and lock. \
             Closing the lid or pressing the power button still sleeps the computer."
        }
        (_, false) => {
            "On battery: idle sleep is held off, but closing the lid, pressing the power button \
             or a low battery still sleeps the computer."
        }
    }
}
