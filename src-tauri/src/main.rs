//! Yayavar's desktop program: `--mcp` serves MCP over stdio; anything else starts the app.

#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::process::ExitCode;

fn main() -> ExitCode {
    // Before Tauri and single-instance start-up: each MCP client gets its own process.
    if std::env::args_os()
        .skip(1)
        .any(|arg| arg.eq_ignore_ascii_case("--mcp"))
    {
        return match yayavar_mcp::run_stdio() {
            Ok(()) => ExitCode::SUCCESS,
            Err(error) => {
                eprintln!("mcp server failed: {error}");
                ExitCode::FAILURE
            }
        };
    }
    yayavar_desktop::run(tauri::generate_context!());
    ExitCode::SUCCESS
}
