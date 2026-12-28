//! Windows power request objects and session queries, ported from `src/Power.cs`.

use std::ptr::{null, null_mut};

use windows_registry::{CURRENT_USER, Key, LOCAL_MACHINE, Type};
use windows_sys::Win32::Foundation::{CloseHandle, GetLastError, HANDLE, INVALID_HANDLE_VALUE};
use windows_sys::Win32::System::Power::{
    CallNtPowerInformation, ES_DISPLAY_REQUIRED, GetSystemPowerStatus, POWER_REQUEST_TYPE,
    PowerClearRequest, PowerCreateRequest, PowerRequestDisplayRequired,
    PowerRequestExecutionRequired, PowerRequestSystemRequired, PowerSetRequest,
    SYSTEM_POWER_STATUS, SystemExecutionState,
};
use windows_sys::Win32::System::RemoteDesktop::{
    WTS_CURRENT_SERVER_HANDLE, WTS_CURRENT_SESSION, WTS_SESSIONSTATE_LOCK, WTSFreeMemory,
    WTSINFOEXW, WTSQuerySessionInformationW, WTSSessionInfoEx,
};
use windows_sys::Win32::System::Shutdown::LockWorkStation;
use windows_sys::Win32::System::SystemInformation::GetTickCount;
use windows_sys::Win32::System::SystemServices::POWER_REQUEST_CONTEXT_VERSION;
use windows_sys::Win32::System::Threading::{
    POWER_REQUEST_CONTEXT_SIMPLE_STRING, REASON_CONTEXT, REASON_CONTEXT_0,
};
use windows_sys::Win32::UI::Input::KeyboardAndMouse::{GetLastInputInfo, LASTINPUTINFO};
use yayavar_core::policy::{Assertions, Input, screen_saver_lock_seconds};
use yayavar_core::ports::{OsError, Power, PowerSource, Session};
use yayavar_core::state::Platform;

pub const PLATFORM: Platform = Platform::Windows;
pub const DISPLAY_CONTROL: bool = true;

const DEVICE_LOCK: &str = r"SOFTWARE\Microsoft\PolicyManager\current\device\DeviceLock";
const SYSTEM_POLICIES: &str = r"SOFTWARE\Microsoft\Windows\CurrentVersion\Policies\System";
const SCREEN_SAVER_POLICY: &str = r"Software\Policies\Microsoft\Windows\Control Panel\Desktop";
const SCREEN_SAVER: &str = r"Control Panel\Desktop";
/// `HRESULT_FROM_WIN32(ERROR_FILE_NOT_FOUND)`: a missing key or value.
const NOT_FOUND: i32 = 0x8007_0002_u32 as i32;

pub struct OsPower {
    reason: Vec<u16>,
    request: Option<HANDLE>,
    /// Which requests are set, indexed by `POWER_REQUEST_TYPE`.
    active: [bool; 4],
    failure_logged: bool,
}

// SAFETY: a power request handle may be used from any thread, and only `self` uses this one.
unsafe impl Send for OsPower {}

impl OsPower {
    pub(crate) fn new(description: &str) -> Self {
        Self {
            reason: description.encode_utf16().chain([0]).collect(),
            request: None,
            active: [false; 4],
            failure_logged: false,
        }
    }

    fn create(&mut self) -> Option<HANDLE> {
        let context = REASON_CONTEXT {
            Version: POWER_REQUEST_CONTEXT_VERSION,
            Flags: POWER_REQUEST_CONTEXT_SIMPLE_STRING,
            Reason: REASON_CONTEXT_0 {
                SimpleReasonString: self.reason.as_mut_ptr(),
            },
        };
        // SAFETY: `context` points at a NUL-terminated string that lives as long as `self`.
        let handle = unsafe { PowerCreateRequest(&context) };
        if handle.is_null() || handle == INVALID_HANDLE_VALUE {
            self.report("PowerCreateRequest");
            return None;
        }
        self.request = Some(handle);
        self.request
    }

    fn set(&mut self, request: HANDLE, kind: POWER_REQUEST_TYPE, wanted: bool) {
        if self.active[kind as usize] == wanted {
            return;
        }
        // SAFETY: `request` is the open handle owned by `self`.
        let done = unsafe {
            if wanted {
                PowerSetRequest(request, kind)
            } else {
                PowerClearRequest(request, kind)
            }
        };
        if done != 0 {
            self.active[kind as usize] = wanted;
        } else if wanted {
            self.report("PowerSetRequest");
        } else {
            self.report("PowerClearRequest");
        }
    }

    /// Logs the first failure only, as a refused request is retried every tick.
    fn report(&mut self, call: &str) {
        // SAFETY: GetLastError only reads this thread's last error.
        let code = unsafe { GetLastError() };
        if !std::mem::replace(&mut self.failure_logged, true) {
            log::error!("{call} failed, error {code}");
        }
    }
}

impl Power for OsPower {
    fn apply(&mut self, want: Assertions) -> Assertions {
        if !want.system && !want.display {
            self.reset();
            return Assertions::default();
        }
        let Some(request) = self.request.or_else(|| self.create()) else {
            return Assertions::default();
        };
        self.set(request, PowerRequestSystemRequired, want.system);
        self.set(request, PowerRequestExecutionRequired, want.system);
        self.set(request, PowerRequestDisplayRequired, want.display);
        Assertions {
            system: self.active[PowerRequestSystemRequired as usize],
            display: self.active[PowerRequestDisplayRequired as usize],
        }
    }

    fn reset(&mut self) {
        // Closing the request releases everything it holds.
        if let Some(request) = self.request.take() {
            // SAFETY: the handle came from PowerCreateRequest and is closed only here.
            unsafe { CloseHandle(request) };
        }
        self.active = [false; 4];
    }
}

impl Drop for OsPower {
    fn drop(&mut self) {
        self.reset();
    }
}

#[derive(Debug, Default)]
pub struct OsSession {
    /// The last good limit of each inactivity-lock source.
    lock_limits: [Option<u32>; 3],
}

pub fn session() -> OsSession {
    OsSession::default()
}

impl Session for OsSession {
    fn input(&mut self) -> Option<Input> {
        let mut info = LASTINPUTINFO {
            cbSize: size_of::<LASTINPUTINFO>() as u32,
            dwTime: 0,
        };
        // SAFETY: `info` is a LASTINPUTINFO with its size set.
        if unsafe { GetLastInputInfo(&mut info) } == 0 {
            return None;
        }
        // Read after the input, so that it is not older. Injected input can still be newer, which
        // `Input::idle_seconds` counts as no idle time.
        // SAFETY: GetTickCount has no preconditions.
        let now = unsafe { GetTickCount() };
        Some(Input {
            last_tick: info.dwTime,
            now_tick: now,
        })
    }

    fn lock_limit(&mut self) -> Result<Option<u32>, OsError> {
        let reads = [
            // Device-management lock policy, in minutes.
            number(LOCAL_MACHINE, DEVICE_LOCK, "MaxInactivityTimeDeviceLock")
                .map(|minutes| minutes.map(|minutes| minutes.saturating_mul(60))),
            // Group Policy "Interactive logon: Machine inactivity limit", in seconds.
            number(LOCAL_MACHINE, SYSTEM_POLICIES, "InactivityTimeoutSecs"),
            screen_saver_lock_seconds(
                |name| value(CURRENT_USER, SCREEN_SAVER_POLICY, name),
                |name| value(CURRENT_USER, SCREEN_SAVER, name),
            ),
        ];
        // Each source is kept on its own, so one unreadable value cannot hide the others.
        for (limit, read) in self.lock_limits.iter_mut().zip(reads) {
            match read {
                Ok(seconds) => *limit = seconds.filter(|&seconds| seconds > 0),
                Err(error) => log::warn!("{error}; keeping that source's last lock limit"),
            }
        }
        Ok(self.lock_limits.into_iter().flatten().min())
    }

    fn locked(&mut self) -> bool {
        session_flags() == Some(WTS_SESSIONSTATE_LOCK as i32)
    }

    fn power_source(&mut self) -> PowerSource {
        let mut status = SYSTEM_POWER_STATUS::default();
        // SAFETY: `status` is a valid out-pointer.
        if unsafe { GetSystemPowerStatus(&mut status) } == 0 {
            return PowerSource {
                on_ac: true,
                battery: None,
            };
        }
        let battery = status.BatteryFlag & 128 == 0 && status.BatteryLifePercent <= 100;
        PowerSource {
            on_ac: status.ACLineStatus != 0,
            battery: battery.then_some(status.BatteryLifePercent),
        }
    }

    fn display_held_by_any(&mut self) -> Result<bool, OsError> {
        let mut state: u32 = 0;
        // SAFETY: SystemExecutionState writes one ULONG to the output buffer.
        let status = unsafe {
            CallNtPowerInformation(
                SystemExecutionState,
                null(),
                0,
                (&raw mut state).cast(),
                size_of::<u32>() as u32,
            )
        };
        if status != 0 {
            return Err(OsError {
                call: "CallNtPowerInformation",
                code: status.into(),
            });
        }
        Ok(state & ES_DISPLAY_REQUIRED != 0)
    }

    fn lock(&mut self) -> Result<(), OsError> {
        // SAFETY: LockWorkStation has no preconditions.
        if unsafe { LockWorkStation() } != 0 {
            return Ok(());
        }
        // SAFETY: GetLastError only reads this thread's last error.
        let code = unsafe { GetLastError() };
        Err(OsError {
            call: "LockWorkStation",
            code: code.into(),
        })
    }
}

/// `SessionFlags` of this session, from `WTSSessionInfoEx`.
fn session_flags() -> Option<i32> {
    let mut buffer = null_mut();
    let mut bytes = 0;
    // SAFETY: the out-pointers are valid; on success `buffer` is to be freed.
    let queried = unsafe {
        WTSQuerySessionInformationW(
            WTS_CURRENT_SERVER_HANDLE,
            WTS_CURRENT_SESSION,
            WTSSessionInfoEx,
            &mut buffer,
            &mut bytes,
        )
    };
    if queried == 0 {
        return None;
    }
    let flags = (bytes as usize >= size_of::<WTSINFOEXW>())
        // SAFETY: `buffer` holds at least a WTSINFOEXW.
        .then(|| unsafe { buffer.cast::<WTSINFOEXW>().read_unaligned() })
        .filter(|info| info.Level == 1)
        // SAFETY: level 1 fills `WTSInfoExLevel1`.
        .map(|info| unsafe { info.Data.WTSInfoExLevel1.SessionFlags });
    // SAFETY: `buffer` was allocated by WTSQuerySessionInformationW.
    unsafe { WTSFreeMemory(buffer.cast()) };
    flags
}

fn number(root: &Key, path: &str, name: &str) -> Result<Option<u32>, OsError> {
    Ok(value(root, path, name)?.and_then(|text| text.trim().parse().ok()))
}

/// A string or number value as text; `None` when the key or value is missing.
fn value(root: &Key, path: &str, name: &str) -> Result<Option<String>, OsError> {
    let value = match root.open(path).and_then(|key| key.get_value(name)) {
        Ok(value) => value,
        Err(error) if error.code().0 == NOT_FOUND => return Ok(None),
        Err(error) => {
            return Err(OsError {
                call: "registry read",
                code: error.code().0.into(),
            });
        }
    };
    Ok(match value.ty() {
        Type::U32 | Type::U64 => u64::try_from(value).ok().map(|number| number.to_string()),
        _ => String::try_from(value).ok(),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn this_session_can_be_queried() {
        assert!(session_flags().is_some(), "WTSSessionInfoEx query failed");
        let mut os = session();
        assert!(os.input().is_some());
        assert!(os.lock_limit().is_ok());
    }
}
