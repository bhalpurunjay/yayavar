# Yayavar · यायावर

> चरैवेति चरैवेति · keep walking

A living, interactive Himalaya of pilgrimage, village custom and belief, sadhu, yogi and nomad in spirit,
that keeps your computer awake while it runs.

![Darshan: Neelkanth above Badrinath in the morning light, with the akhand dhuni burning](docs/screenshots/darshan.jpg)

| Yatra: sacred paths over a 3D Himalaya | Lok: customs and beliefs |
|---|---|
| ![Yatra](docs/screenshots/yatra.jpg) | ![Lok](docs/screenshots/lok.jpg) |

![Aaj: today's tithi, panchang and sky](docs/screenshots/aaj.jpg)

- **Darshan:** photographs of the mountains in the light of the hour, verses, deepdaan, a bell, and the akhand
  dhuni that keeps the computer awake.
- **Yatra:** a 3D Himalaya from real elevation data, with pilgrimage paths, journeys and the winter seats of the
  deities.
- **Lok:** customs, festivals and a year in the hills, every belief labelled Scripture, Legend, Local belief or
  History.
- **Aaj:** tithi and panchang, the sun over the ridges, winter seats and weather.
- **Every screen:** full screen (the ⛶ button or F) fills each display with a different view; Esc brings it back.
- **Languages:** English, हिन्दी and Hinglish. **Themes:** the Himalaya comes first; a new theme is a new folder.
- **Private:** no accounts or telemetry. Online weather and Wikimedia lookups can be turned off.

## Run it

**Windows** (nothing to install: it builds with the C# compiler that ships with Windows)

```powershell
.\build.cmd
.\Yayavar.exe
```

It sits in the notification area. Closing the window keeps the computer awake; Quit releases it. On battery,
Windows ends the hold a few minutes after the sleep timeout, so stay on mains power. A screen-lock policy still
applies.

**Desktop app for Windows and macOS** ([Tauri](https://tauri.app/)): download the unsigned builds from the
latest run of the [CI workflow](../../actions/workflows/ci.yml), or build with Rust (see `rust-toolchain.toml`)
and Node: `npm ci`, then `npm run tauri -- build`.

**Phone:** `web/` is an installable web app that keeps the screen on while it is open. Publishing it is manual
(the `Pages` workflow); a native iPhone app is planned.

**For AI agents:** `Yayavar.exe --mcp` is an MCP server that can keep the computer awake and look up the guide.
See [AGENTS.md](AGENTS.md).

## License

Code and original text are under the [MIT License](LICENSE). Photographs, paintings, fonts and third-party
data keep their own licenses; see [CREDITS.md](CREDITS.md) and the credits in the app.
