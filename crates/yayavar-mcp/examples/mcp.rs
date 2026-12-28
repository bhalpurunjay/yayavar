//! `Yayavar --mcp` without the desktop app, for `tools/mcp-parity.js` where the app cannot be built.

fn main() -> std::io::Result<()> {
    yayavar_mcp::run_stdio()
}
