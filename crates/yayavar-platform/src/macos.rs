//! macOS IOKit: a power assertion holds the system, never the display, which follows System
//! Settings.

use std::ffi::CStr;

use objc2_core_foundation::{CFArray, CFDictionary, CFNumber, CFRetained, CFString, CFType};
use objc2_io_kit::{
    IOPMAssertionCreateWithName, IOPMAssertionID, IOPMAssertionRelease, IOPSCopyPowerSourcesInfo,
    IOPSCopyPowerSourcesList, IOPSGetPowerSourceDescription, kIOPMAssertionLevelOn,
    kIOPSBatteryPowerValue, kIOPSCurrentCapacityKey, kIOPSInternalBatteryType, kIOPSMaxCapacityKey,
    kIOPSPowerSourceStateKey, kIOPSTypeKey, kIOReturnSuccess,
};
use yayavar_core::policy::{Assertions, Input};
use yayavar_core::ports::{OsError, Power, PowerSource, Session};
use yayavar_core::state::Platform;

pub const PLATFORM: Platform = Platform::Macos;
pub const DISPLAY_CONTROL: bool = false;

/// `kIOPMAssertionTypePreventUserIdleSystemSleep`, a macro the bindings omit.
const PREVENT_IDLE_SLEEP: &str = "PreventUserIdleSystemSleep";

pub struct OsPower {
    description: String,
    assertion: Option<IOPMAssertionID>,
    failure_logged: bool,
}

impl OsPower {
    pub(crate) fn new(description: &str) -> Self {
        Self {
            description: description.to_owned(),
            assertion: None,
            failure_logged: false,
        }
    }

    fn take(&mut self) {
        let kind = CFString::from_static_str(PREVENT_IDLE_SLEEP);
        let name = CFString::from_str(&self.description);
        let mut id = 0;
        // SAFETY: both strings are live and `id` is a valid out-pointer.
        let result = unsafe {
            IOPMAssertionCreateWithName(Some(&kind), kIOPMAssertionLevelOn, Some(&name), &mut id)
        };
        if result == kIOReturnSuccess {
            self.assertion = Some(id);
        } else if !std::mem::replace(&mut self.failure_logged, true) {
            log::error!("IOPMAssertionCreateWithName failed, error {result:#x}");
        }
    }
}

impl Power for OsPower {
    fn apply(&mut self, want: Assertions) -> Assertions {
        if !want.system {
            self.reset();
        } else if self.assertion.is_none() {
            self.take();
        }
        Assertions {
            system: self.assertion.is_some(),
            display: false,
        }
    }

    fn reset(&mut self) {
        if let Some(id) = self.assertion.take() {
            IOPMAssertionRelease(id);
        }
    }
}

impl Drop for OsPower {
    fn drop(&mut self) {
        self.reset();
    }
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
        let mut source = PowerSource {
            on_ac: true,
            battery: None,
        };
        for description in power_sources() {
            let state = string(&description, kIOPSPowerSourceStateKey);
            if state.as_deref() == kIOPSBatteryPowerValue.to_str().ok() {
                source.on_ac = false;
            }
            let kind = string(&description, kIOPSTypeKey);
            if kind.as_deref() == kIOPSInternalBatteryType.to_str().ok() {
                let current = number(&description, kIOPSCurrentCapacityKey);
                let max = number(&description, kIOPSMaxCapacityKey).filter(|&max| max > 0);
                source.battery = current
                    .zip(max)
                    .map(|(current, max)| (current * 100 / max).clamp(0, 100) as u8);
            }
        }
        source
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

/// One dictionary per battery or UPS.
fn power_sources() -> Vec<CFRetained<CFDictionary<CFString, CFType>>> {
    let Some(snapshot) = IOPSCopyPowerSourcesInfo() else {
        return Vec::new();
    };
    // SAFETY: `snapshot` is what IOPSCopyPowerSourcesInfo returned.
    let Some(list) = (unsafe { IOPSCopyPowerSourcesList(Some(&snapshot)) }) else {
        return Vec::new();
    };
    // SAFETY: the list holds CF objects.
    let list = unsafe { CFRetained::cast_unchecked::<CFArray<CFType>>(list) };
    list.iter()
        .filter_map(|source| {
            // SAFETY: `source` belongs to `snapshot`.
            let description =
                unsafe { IOPSGetPowerSourceDescription(Some(&snapshot), Some(&source)) }?;
            // SAFETY: a power source description is a dictionary with string keys.
            Some(unsafe { CFRetained::cast_unchecked(description) })
        })
        .collect()
}

fn lookup(dictionary: &CFDictionary<CFString, CFType>, key: &CStr) -> Option<CFRetained<CFType>> {
    dictionary.get(&CFString::from_str(key.to_str().ok()?))
}

fn string(dictionary: &CFDictionary<CFString, CFType>, key: &CStr) -> Option<String> {
    let value = lookup(dictionary, key)?;
    value.downcast_ref::<CFString>().map(ToString::to_string)
}

fn number(dictionary: &CFDictionary<CFString, CFType>, key: &CStr) -> Option<i64> {
    let value = lookup(dictionary, key)?;
    value.downcast_ref::<CFNumber>().and_then(CFNumber::as_i64)
}
