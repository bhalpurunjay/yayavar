//! Types sent to the web UI over IPC (exported to TypeScript), and checks on what it sends back.

use jiff::ZonedDateTime;
use serde::Serialize;
use ts_rs::TS;
use url::Url;

/// The longest link `open_external` accepts.
const MAX_URL_BYTES: usize = 4096;

/// Local time with offset, such as `2026-12-28T06:30:00+05:30`.
pub(crate) fn local_time(time: &ZonedDateTime) -> String {
    time.strftime("%Y-%m-%dT%H:%M:%S%:z").to_string()
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, TS)]
#[serde(rename_all = "lowercase")]
#[ts(export)]
pub enum Platform {
    Windows,
    Macos,
    Linux,
}

/// `awake` and `keepScreenOn` are requests; `systemHeld` and `screenHeld` are what the OS granted.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export)]
pub struct PowerState {
    pub app: String,
    pub version: String,
    pub platform: Platform,
    pub awake: bool,
    pub system_held: bool,
    pub keep_screen_on: bool,
    pub screen_held: bool,
    /// False where the screen follows the system's own settings (macOS).
    pub screen_control: bool,
    pub on_ac: bool,
    pub battery: Option<u8>,
    /// Local time with offset, such as `2026-12-28T06:30:00+05:30`.
    pub awake_since: Option<String>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, TS)]
#[serde(rename_all = "snake_case")]
#[ts(export)]
pub enum IpcErrorCode {
    InvalidUrl,
    NotHttps,
    OpenFailed,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS, thiserror::Error)]
#[error("{message}")]
#[ts(export)]
pub struct IpcError {
    pub code: IpcErrorCode,
    pub message: String,
}

impl IpcError {
    pub fn new(code: IpcErrorCode, message: impl Into<String>) -> Self {
        Self {
            code,
            message: message.into(),
        }
    }
}

/// Accepts only an `https` link with a host and no user name or password, up to 4096 bytes.
pub fn check_url(link: &str) -> Result<Url, IpcError> {
    let invalid = |message: &str| IpcError::new(IpcErrorCode::InvalidUrl, message);
    if link.len() > MAX_URL_BYTES {
        return Err(invalid("The link is too long."));
    }
    let url = Url::parse(link).map_err(|_| invalid("That is not a valid link."))?;
    if url.scheme() != "https" {
        return Err(IpcError::new(
            IpcErrorCode::NotHttps,
            "Only https links can be opened.",
        ));
    }
    if url.host_str().is_none_or(str::is_empty) {
        return Err(invalid("The link has no host."));
    }
    if !url.username().is_empty() || url.password().is_some() {
        return Err(invalid(
            "Links with a user name or password are not opened.",
        ));
    }
    Ok(url)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_plain_https_links_open() {
        for link in [
            "https://en.wikipedia.org/wiki/Kedarnath",
            "HTTPS://example.org:8443/a?b#c",
        ] {
            assert!(check_url(link).is_ok(), "{link}");
        }
        let long = format!("https://example.org/{}", "a".repeat(MAX_URL_BYTES));
        for (link, code) in [
            ("http://example.org", IpcErrorCode::NotHttps),
            ("file:///etc/passwd", IpcErrorCode::NotHttps),
            ("javascript:alert(1)", IpcErrorCode::NotHttps),
            ("ms-settings:power", IpcErrorCode::NotHttps),
            ("https://user@example.org", IpcErrorCode::InvalidUrl),
            ("https://:secret@example.org", IpcErrorCode::InvalidUrl),
            ("https://", IpcErrorCode::InvalidUrl),
            ("not a link", IpcErrorCode::InvalidUrl),
            (long.as_str(), IpcErrorCode::InvalidUrl),
        ] {
            assert_eq!(check_url(link).map_err(|e| e.code), Err(code), "{link}");
        }
    }
}
