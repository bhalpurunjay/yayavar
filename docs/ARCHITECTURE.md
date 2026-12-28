# Yayavar architecture

Ready to implement, 2026-12-28. A Tauri 2 shell puts the existing `web/` UI on Windows and macOS. The keep-awake rules move into a pure Rust core that also serves agents over MCP. All builds run in GitHub Actions.

## Delivery phases

| Phase | Scope | Done when |
|---|---|---|
| **1: the cloud agent builds this first** | CI, core and platform crates, Tauri shell (Windows, macOS), `--mcp`, installable web app and `pages.yml` | CI is green |
| Gate | Verify the Windows build on the development laptop (see Testing) | Then remove `src/`, `build.cmd` |
| 2 | Releases and auto-update, start at login | A tagged release installs and updates |
| 3 | Native iPhone app (`tauri ios init` on CI; keep-screen-on off by default and disclosed), Android later | |

**Fixed:** `bhalpurunjay/yayavar`, `io.github.bhalpurunjay.yayavar`, unsigned Windows and ad-hoc macOS builds, one binary (no sidecar).

## Versions (verified 2026-12-28)

npm versions were checked through registry mirrors.

- [Rust](https://github.com/rust-lang/rust/releases/tag/1.101.0) 1.101.0, [edition 2024](https://doc.rust-lang.org/edition-guide/rust-2024/index.html)
- [tauri](https://crates.io/crates/tauri) 2.13.1 (3.0 is alpha), [tauri-build](https://crates.io/crates/tauri-build) 2.8.1, [CLI](https://www.npmjs.com/package/@tauri-apps/cli) 2.13.1, [api](https://www.npmjs.com/package/@tauri-apps/api) 2.13.0
- Plugins: [single-instance](https://crates.io/crates/tauri-plugin-single-instance) 2.5.5, [opener](https://crates.io/crates/tauri-plugin-opener) 2.7.3, [window-state](https://crates.io/crates/tauri-plugin-window-state) 2.5.1, [notification](https://crates.io/crates/tauri-plugin-notification) 2.8.1, [log](https://crates.io/crates/tauri-plugin-log) 2.10.2
- Phase 2: [updater](https://crates.io/crates/tauri-plugin-updater) 2.14.1, [process](https://crates.io/crates/tauri-plugin-process) 2.4.0, [autostart](https://crates.io/crates/tauri-plugin-autostart) 2.7.0
- [windows-sys](https://crates.io/crates/windows-sys) and [windows-registry](https://crates.io/crates/windows-registry) 0.101.0
- [objc2](https://crates.io/crates/objc2) 0.6.5, [core-foundation](https://crates.io/crates/objc2-core-foundation) and [io-kit](https://crates.io/crates/objc2-io-kit) 0.3.2
- [rmcp](https://github.com/modelcontextprotocol/rust-sdk/releases/tag/rmcp-v3.17.0) 3.17.0, [MCP spec](https://modelcontextprotocol.io/specification/2026-07-28) 2026-07-28
- [tokio](https://crates.io/crates/tokio) 1.55.1, [serde](https://crates.io/crates/serde) 1.0.230, [serde_json](https://crates.io/crates/serde_json) 1.0.157, [jiff](https://crates.io/crates/jiff) 1.1.1, [url](https://crates.io/crates/url) 2.5.9, [thiserror](https://crates.io/crates/thiserror) 2.0.24, [log](https://crates.io/crates/log) 0.4.35
- [ts-rs](https://crates.io/crates/ts-rs) 12.0.1, [proptest](https://crates.io/crates/proptest) 1.12.0, [insta](https://crates.io/crates/insta) 1.49.0, [cargo-deny](https://crates.io/crates/cargo-deny) 0.22.3
- [TypeScript](https://www.npmjs.com/package/typescript) 7.1.2, [Biome](https://github.com/biomejs/biome/releases/tag/@biomejs/biome@2.6.12) 2.6.12, [Node](https://nodejs.org/dist/v26.15.1/) 26.15.1, [Playwright](https://www.npmjs.com/package/playwright) 1.66.1
- [Runners](https://github.com/actions/runner-images): windows-latest, macos-latest (26), ubuntu-latest (26.04)

Actions, pinned by commit:

- [checkout v7.0.1](https://github.com/actions/checkout/releases/tag/v7.0.1) `3d3c42e5aac5ba805825da76410c181273ba90b1`
- [setup-node v7.2.0](https://github.com/actions/setup-node/releases/tag/v7.2.0) `8fccf151e3ba8038c300f83b40c8fd1e94f9c5ce`
- [rust-cache v2.9.3](https://github.com/Swatinem/rust-cache/releases/tag/v2.9.3) `d1527c8f67ef9af357290475d4af4b0fab8f12e0`
- [upload-artifact v7.0.2](https://github.com/actions/upload-artifact/releases/tag/v7.0.2) `cf430e030ddbb5b0abf93d22962f4752f3646cd9`
- [download-artifact v8.0.2](https://github.com/actions/download-artifact/releases/tag/v8.0.2) `9000827ccba6bdab643e8b6fd33ac0654aef8333`
- [cargo-deny-action v2.1.5](https://github.com/EmbarkStudios/cargo-deny-action/releases/tag/v2.1.5) `bb119f768ea239e765aeaef5769558d4f21213aa`
- [configure-pages v6.0.0](https://github.com/actions/configure-pages/releases/tag/v6.0.0) `45bfe0192ca1faeb007ade9deae92b16b8254a0d`
- [upload-pages-artifact v5.0.1](https://github.com/actions/upload-pages-artifact/releases/tag/v5.0.1) `184611a949513b20f61dfa428290541c8711cfdf`
- [deploy-pages v5.0.1](https://github.com/actions/deploy-pages/releases/tag/v5.0.1) `368f82528645a54fb793d4d04e342629a3f51346`
- [attest v4.2.2](https://github.com/actions/attest/releases/tag/v4.2.2) `1e69f48acb82d1966a394da916b4c1698aa569d6`

## Layers

```
web UI ─IPC─► src-tauri ──┐
                          ├─► yayavar-platform ─► yayavar-core (pure)
MCP client ─► yayavar-mcp ┘
```

- `yayavar-core`: policy, engine, leases, guide search, `PowerState`. No OS calls, I/O, threads or async; `#![forbid(unsafe_code)]`.
- `yayavar-platform`: implements the ports; the only `unsafe`.
- `yayavar-mcp`: a **library** that the desktop binary calls.
- `src-tauri`: thin composition root.

**Clocks.** A `Clock` port returns `Now { mono, wall }`. Durations (window grace, 60 s lock-limit cache, leases, throttle) use `mono`. `wall` is only for display (`awakeSince`, `until`) and sleep detection: a gap is either clock advancing more than 10 s between ticks. Leases also lose time `mono` missed while asleep.

## Keep-awake policy

```rust
pub struct Observation {
    pub now: Now,
    pub window_present: bool,    // open, even minimised; not hidden to tray
    pub input: Option<Input>,    // None if unreadable
    pub lock_limit: Option<u32>, // seconds
    pub locked: bool,
    pub on_ac: bool,
    pub battery: Option<u8>,
}
pub struct Input { pub last_tick: u32, pub now_tick: u32 } // GetLastInputInfo, GetTickCount
pub struct Assertions { pub system: bool, pub display: bool }
pub enum Event { Tick(Intent, Observation), Applied(Assertions),
                 Holders(Result<bool, OsError>), LockDone(Result<(), OsError>) }
pub enum Command { Reset, Apply(Assertions), QueryHolders, Lock, Notify(Notice) }
```

Behaviour follows `src/Controller.cs`; idle is `now_tick.wrapping_sub(last_tick) / 1000`, and a difference above
`i32::MAX` counts as zero (input can arrive after the tick is read, so read the last input first). Each tick (every second, and at once when intent changes):

1. Gap, power-source change or unlock → `Reset`.
2. `last_tick` changed (new input, as in C#): if idle had reached 180 s → `Reset`; clear `held_this_spell`, `lock_decided` and lock retries.
3. `present` = window present now or in the last 10 s. Going away while awake → one notice. Newly awake on battery → notice.
4. `lock_due` = idle ≥ `limit.saturating_sub(5)`.
5. `Apply { system: awake, display }`, where display = `display_control` ∧ awake ∧ keep_screen_on ∧ present ∧ ¬locked ∧ ¬lock_due ∧ input readable.

Then:

6. `Applied`: if release was wanted but the display is still held → `Reset`, `Apply` once more; if still held, log and retry next tick. Never query while holding.
7. A held display sets `held_this_spell`. With release **confirmed**, held this spell, undecided, unlocked and idle ≥ `limit.saturating_sub(3)` → set `lock_decided`, `QueryHolders`.
8. `Holders(Ok(true))` → leave locking to Windows. `Ok(false)` or `Err` (logged) → `Lock` (fail secure).
9. `LockDone(Err)` → log and clear `lock_decided` to retry, at most 3 times per spell. The display stays released, so Windows' own lock still applies.

Errors: a missing registry value means no limit; other read errors keep the last limit of that source. A failed lock-state query counts as unlocked. Unreadable input releases the display.

`display_control` is false on macOS, which only ever holds the system: no display assertion, private API or lock logic.

Invariants (proptest): display implies awake, setting on, present, unlocked and not due; no `QueryHolders` while holding; no `Lock` while locked or unless held this spell.

## Ports and OS APIs

```rust
pub trait Power { fn apply(&mut self, want: Assertions) -> Assertions; fn reset(&mut self); }
pub trait Session {
    fn input(&mut self) -> Option<Input>;
    fn lock_limit(&mut self) -> Result<Option<u32>, OsError>;
    fn locked(&mut self) -> bool;
    fn power_source(&mut self) -> PowerSource;
    fn display_held_by_any(&mut self) -> Result<bool, OsError>;
    fn lock(&mut self) -> Result<(), OsError>;
}
```

`Engine` (core) owns the ports, runs the command loop and returns UI effects; the shell calls `tick()`.

| Concern | Windows (`windows-sys`) | macOS (`objc2-io-kit`) |
|---|---|---|
| Keep system awake | `PowerCreateRequest`; `PowerSetRequest` with `SystemRequired` and `ExecutionRequired`; `CloseHandle` | `IOPMAssertionCreateWithName("PreventUserIdleSystemSleep")`, `IOPMAssertionRelease` |
| Keep display on | `PowerRequestDisplayRequired` | never |
| Input, lock state | `GetLastInputInfo`, `GetTickCount`; `WTSQuerySessionInformationW(WTSSessionInfoEx)` | |
| Holders, lock | `CallNtPowerInformation(SystemExecutionState)` for `ES_DISPLAY_REQUIRED`; `LockWorkStation` | |
| Power source | `GetSystemPowerStatus` | `IOPSCopyPowerSourcesInfo`, `IOPSGetPowerSourceDescription` |
| Lock limit | port `LockPolicySeconds()` from `src/Power.cs` using `windows-registry` (saturating minutes × 60; smallest non-zero). Screensaver values are overridden one by one: read each from the policy key first, then the user key | |

## IPC

`get_state`, `set_awake {awake}` and `set_keep_screen_on {keepScreenOn}` return `PowerState`; `open_external {url}` returns null. Event `state` sends `PowerState` on change.

**Every display:** `span {on, views, lang}` fills each display except the caller's with a full-screen window showing the next view (`screen-*` windows, `?screen=N&lang=..#view`), or closes them; it returns whether any is open. Event `span-ended` tells the main window. The C# launcher does the same through `POST /api/span` (`src/ScreenSpan.cs`), with one Edge profile per display.

```json
{ "app": "Yayavar", "version": "1.1.0", "platform": "windows",
  "awake": true, "systemHeld": true,
  "keepScreenOn": true, "screenHeld": true, "screenControl": true,
  "onAc": true, "battery": 87, "awakeSince": "2026-12-28T06:30:00+05:30" }
```

`awake` and `keepScreenOn` are requests; `systemHeld` and `screenHeld` are what the OS granted. `screenControl` is false on macOS. Errors: `{ "code": "invalid_url" | "not_https" | "open_failed", "message": "…" }`. Serialise camelCase; export types with ts-rs.

## Web changes (phase 1)

- `bridge.js`, the only platform port, maps the new fields. Its wake-lock strategy (web app) is **off by default on phones**, remembers the choice, and says it keeps the screen on only while open and uses battery.
- When `screenControl` is false, replace the screen toggle with "The screen follows your macOS settings" (en, hi, hl). Keep the battery warning, worded per OS. If `awake && !systemHeld`, say the system refused.
- Replace `style: '…'` strings with `style.setProperty` for the CSP.
- JSDoc checked by `tsc` (`checkJs`, `strict: false` at first, `types: []`), using `types/generated/`.
- Installable web app: `manifest.webmanifest` (`start_url` and `scope` `./`, `standalone`, `#0b0f1e`), icons 192, 512, maskable and 180 apple-touch from `favicon.svg`, linked in `index.html`. No service worker yet.
- `pages.yml`, triggered **only by `workflow_dispatch`**: `contents: read`, `pages: write`, `id-token: write`; publishes `web/` to `https://bhalpurunjay.github.io/yayavar/`. One-time: Settings → Pages → Source: GitHub Actions.

## MCP: `Yayavar --mcp`

`main()` checks for `--mcp` (any case) **before** Tauri and single-instance start-up, calls `yayavar_mcp::run_stdio()` and exits; pipes work from the Windows GUI-subsystem binary. Each client gets its own process.

The committed C# server (`src/Mcp*.cs`) is the contract: spec 2026-07-28 plus `initialize` back to 2024-11-05; tools `keep_awake`, `allow_sleep`, `awake_status`, `search_places`, `get_place`, `list_routes`, `search_customs`, `get_verse`; the same schemas, annotations and text.

Dependency: `rmcp = { version = "3.17", default-features = false, features = ["base64", "macros", "server", "transport-io"] }` (avoids unmaintained `chrono`).

rmcp 3.17.0 already handles those versions, `server/discover`, `-32022`, undecodable arguments as `isError` and unknown tools as `-32602`. Override:

- `list_tools` and `discover`: `ttlMs` 3600000, `cacheScope: public`, C# tool order;
- hand-written input schemas, ranges checked in handlers;
- accept `subscriptions/listen` with an empty filter;
- 1 MiB line limit; 100 calls per 10 s.

Parity tests skip known differences: rmcp ignores unparsable JSON, rejects batches, rejects `ping` on 2026-07-28 and sends `structuredContent` to old clients.

One hold per process (a new call replaces it), system-only, ending on `allow_sleep`, expiry, EOF or exit. Guide content comes from `web/themes` beside the executable if present, else is embedded. Only protocol goes to stdout.

**Clients:** committed `.mcp.json` and `.vscode/mcp.json` run `Yayavar.exe --mcp` from the repository root (C# now; the CI portable exe works there later). Installed: `%LOCALAPPDATA%\Yayavar\Yayavar.exe --mcp`, or `/Applications/Yayavar.app/Contents/MacOS/Yayavar --mcp`.

## Desktop shell and packaging

- Tray / menu bar: Open · Akhand Dhuni ✓ · Keep screen on while open ✓ (Windows) · Quit; lit or banked flame.
- Single instance: a second launch focuses the window; `--quit` exits the running app.
- Closing hides to the tray with one notice; a macOS Dock click reopens.
- Awake starts on; `settings.json` keeps `keepScreenOn`. Rotating log file.
- Windows: per-user NSIS installer and portable `Yayavar.exe` (needs WebView2, built into Windows 11). The installer closes running Yayavar processes, `--mcp` included; clients restart them.
- macOS: universal dmg, `signingIdentity: "-"`, minimum 12.0.
- `productName` and `mainBinaryName` are `Yayavar`.

## Security

CSP: `default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' blob:; media-src 'self'; font-src 'self'; connect-src 'self' ipc: http://ipc.localhost https://api.open-meteo.com; object-src 'none'; base-uri 'none'; form-action 'none'; frame-src 'none'`. Set `withGlobalTauri` and `freezePrototype`.

`build.rs` declares the commands with `AppManifest::commands` (otherwise every window may call them). `capabilities/main.json` grants `main` and `screen-*` only `core:event:allow-listen`, `core:event:allow-unlisten`, `allow-get-state`, `allow-set-awake`, `allow-set-keep-screen-on`, `allow-open-external` and `allow-span`. `open_external` accepts only `https` with a host, no user info, up to 4096 characters. `on_navigation` allows only the app origin.

## CI and releases

`ci.yml` runs on `push`, `pull_request` and `workflow_dispatch`, with `permissions: contents: read`, `shell: bash` and superseded runs cancelled.

| Job | Runner | Work |
|---|---|---|
| web | ubuntu | `npm ci`, `biome lint` (no formatter yet), `tsc`, `check-content.js`, Playwright smoke under the CSP |
| core | ubuntu | fmt, clippy `-D warnings`, core/platform/mcp tests, type drift, cargo-deny |
| desktop | windows, macos | clippy, tests, `tauri build` (NSIS and portable; universal dmg), MCP golden cases against the built `--mcp` (Windows also against the C# from `build.cmd`), upload artifacts |

Logs come from the Actions API (authenticated `GET /repos/bhalpurunjay/yayavar/actions/jobs/{job_id}/logs`) or the web UI.

**Cloud agent:** `copilot-setup-steps.yml` installs the [Tauri Linux prerequisites](https://v2.tauri.app/start/prerequisites/), Rust and Node. The agent commits `Cargo.lock`, `package-lock.json` and icons (`tauri icon web/favicon.svg`). Its pull-request workflows wait for approval unless [that setting is off](https://docs.github.com/en/copilot/how-tos/use-copilot-agents/cloud-agent/configuring-agent-settings).

**`release.yml` (phase 2):** on `v*` tags in a `release` environment holding the updater key. Permissions: `contents: write`, `id-token: write`, `attestations: write`. Build with `createUpdaterArtifacts`, attest, and write `latest.json` with `windows-x86_64`, `darwin-x86_64` and `darwin-aarch64` (both macOS entries use the universal `.app.tar.gz`). Fail unless every entry has a signature and a URL among the uploaded assets; then `gh release create`. Generate the updater key pair in a Codespace, never in CI or an agent session.

## Testing

- **Policy:** table tests from `Controller.cs`, plus delayed ticks (idle jumping past the limit), resume (reset; lock only if held before sleep), failed release, query and lock errors, and wall-clock jumps.
- **Platform, on runners:** `powercfg /requests` and `pmset -g assertions` show holds appear and vanish.
- **MCP:** rmcp client over an in-memory stream in both eras; golden cases against the binary. **IPC:** insta snapshot.
- **Gate, on the development laptop:** idle lock while the screen was held; a video call holding the display; sleep and resume; tray; `--mcp` from a client.

## Risks

- Unsigned builds may be blocked (SmartScreen, Smart App Control, application control); macOS needs [Open Anyway](https://support.apple.com/en-us/102445). Never bypass a policy: the C# launcher and web app remain.
- Modern Standby or battery can drop requests: retaken after gaps and power changes, with a warning.
- About 96 MB of photos inflate the binary; re-encode later.

## Repository layout

```
Cargo.toml  Cargo.lock  rust-toolchain.toml  deny.toml
package.json  package-lock.json  jsconfig.json  biome.json    (dev tools only)
crates/yayavar-core/      src/{lib,policy,engine,ports,lease,state}.rs  src/guide/  tests/
crates/yayavar-platform/  src/{lib,windows,macos,unsupported}.rs  tests/
crates/yayavar-mcp/       src/{lib,server,tools}.rs  tests/
src-tauri/                tauri.conf.json  build.rs  capabilities/  icons/
                          src/{main,lib,commands,runner,tray,settings}.rs
web/                      existing, plus manifest.webmanifest and icons/
types/                    generated/  globals.d.ts
tests/mcp/                golden JSON-RPC cases
tools/                    existing, plus web-smoke.js and mcp-parity.js
.github/                  workflows/{ci,pages,copilot-setup-steps}.yml  dependabot.yml
src/  build.cmd           C# launcher until the gate
```

`.gitignore` adds `/target`, `/node_modules` and `/src-tauri/gen`. Dependabot covers cargo, npm and actions. `AGENTS.md` stays canonical; add the layer rule, policy constants and "CI compiles; read Actions logs".
