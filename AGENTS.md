# Yayavar · यायावर: guide for coding agents

A living, interactive Himalaya (pilgrimage, village custom and belief; sadhu, yogi and nomad in spirit) that
keeps the computer awake while it runs. Themes are folders; the Himalaya is the first.
The cross-platform design and its delivery phases are in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Layout

| Path | What it is |
|---|---|
| `web/` | The whole UI: vanilla ES modules and WebGL2. No build step, no packages. |
| `web/js/core/` | Shell: router, languages, platform bridge (Tauri, Windows launcher or browser). |
| `web/js/{sanctuary,yatra,lok,aaj}/` | One module per view: Darshan, Yatra, Lok, Aaj. |
| `web/css/` | `base.css` holds the design tokens; one stylesheet per view. |
| `web/themes/<id>/` | `theme.json`, `content/`, `media/`, `terrain/`. Schemas: [docs/CONTENT.md](docs/CONTENT.md). |
| `src/`, `build.cmd` | Windows tray launcher and MCP server (C#, compiled with the compiler built into Windows). |
| `crates/yayavar-core/` | Pure Rust: keep-awake policy, engine, leases, guide. |
| `crates/yayavar-platform/` | Windows and macOS implementations of the core's ports. |
| `crates/yayavar-mcp/` | MCP server library behind `Yayavar --mcp`. |
| `src-tauri/` | Tauri shell for Windows and macOS: composition root, tray and IPC commands. |
| `types/` | `generated/` (written from the core by `cargo test`; do not edit) and `globals.d.ts`. |
| `tools/` | `check-content.js` (content), `shot.js` (screenshots), `web-smoke.js` (views under the app's CSP), `mcp-parity.js` (the Rust MCP server against golden replies and the C# server; sessions in `tests/mcp/`). |

## Build and check

```powershell
.\build.cmd                                   # builds .\Yayavar.exe
node tools\check-content.js                   # must pass before committing content
node tools\shot.js --view=darshan --lang=hi --size=390x844 --out=shot.png   # see the file header
npm ci; npm run lint; npm run typecheck; npm run smoke                      # web and tools
cargo test -p yayavar-core -p yayavar-platform -p yayavar-mcp               # Rust
cargo build -p yayavar-mcp --example mcp
node tools\mcp-parity.js target\debug\examples\mcp.exe --reference=Yayavar.exe   # --update rewrites golden replies
```

The Windows, macOS and Tauri builds happen in CI (`.github/workflows/ci.yml`): CI compiles; read the Actions logs
when it fails.

## Rust layers

- Dependencies point one way: `src-tauri` → `yayavar-mcp` → `yayavar-platform` → `yayavar-core`.
- The core has no OS calls, I/O, threads or async, and forbids `unsafe`; all `unsafe` lives in the platform crate.
- Web code reaches the shell only through `web/js/core/bridge.js`.
- Keep-awake constants (`crates/yayavar-core/src/policy.rs`), mirroring `src/Controller.cs`: window grace 10 s;
  screen released 5 s and lock 3 s before the inactivity limit; a tick gap over 10 s means sleep; input after 180 s
  idle retakes the requests; 3 lock retries. The shell ticks every second.

## MCP

`Yayavar.exe --mcp` is a stdio MCP server. `.mcp.json` (Copilot CLI and others) and `.vscode/mcp.json` point to it;
build first and start your agent from the repository root.

- `keep_awake`, `allow_sleep`, `awake_status`: hold the computer awake for a long job. The screen may still turn
  off and lock; the request ends on expiry or disconnect.
- `search_places`, `get_place`, `list_routes`, `search_customs`, `get_verse`: read-only theme content.

## View modules

`web/js/<view>/index.js` exports `mount(root, ctx)` and returns `{ show(params), hide(), setLang(lang) }`.
`ctx` gives `theme`, `asset(path)`, `load(name)`, `lang()`, `t({en,hi,hl})`, `bus`, `prefs`, `now()`,
`reducedMotion()`, `online()`, `navigate(view, params)`, `openExternal(url)`, `toast(text)` and `bridge`.
Use `ctx.now()` instead of `new Date()`, and handle missing content gracefully.

## Conventions

- No npm or NuGet packages, frameworks or CDNs in the app. Vendored code goes in `web/vendor` with its licence.
- UI text in `en`, `hi` (Devanagari) and `hl` (Hindi in Roman script); proper names in both scripts.
- Works offline. Online calls only to Open-Meteo and Wikimedia, only when `ctx.online()`.
- Keyboard and touch usable, visible focus, reduced motion honoured, readable contrast over imagery.
- Runs for hours: device pixel ratio at most 1.5, render loops stop when hidden.
- Must work on desktop and on portrait phones (390x844), where the tabs become a bottom dock (`var(--dock)`).

## Content rules

- Tag every belief `shastra`, `katha`, `lok` or `itihas`. Never state legend as fact.
- At shared places name each tradition, Hindu roots first; never present another tradition's belief as Hindu.
- No temple-sanctum photos, no political borders on maps, nothing that promotes animal sacrifice.
- Only freely licensed media without watermarks, credited in `media.json`. Cite sources with https links.

## Git

Branch from `main` and merge through a pull request; don't push to `main` directly. Delete the branch once it's
merged. Small, focused [Conventional Commits](https://www.conventionalcommits.org/). Never commit build output or
secrets.
