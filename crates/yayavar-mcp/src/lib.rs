//! The Model Context Protocol server behind `Yayavar --mcp`, matching the C# one in `src/Mcp*.cs`.
//!
//! Newline-delimited JSON-RPC over stdio. Nothing but protocol goes to stdout; logs go to stderr.

mod content;
mod server;
mod tools;
mod transport;

use std::io::Write as _;
use std::sync::{Arc, Mutex};
use std::time::Duration;

use rmcp::ServiceExt;
use tokio::io::{AsyncRead, AsyncWrite};
use tokio::sync::watch;
use yayavar_core::lease::Lease;
use yayavar_core::ports::{Clock, Power, Session};

pub use content::ThemeContent;

use server::{Server, SharedKeeper, lock};
use transport::Lines;

/// Serves this computer on stdin and stdout until the client disconnects.
pub fn run_stdio() -> std::io::Result<()> {
    if log::set_logger(&StderrLog).is_ok() {
        log::set_max_level(log::LevelFilter::Info);
    }
    let runtime = tokio::runtime::Builder::new_current_thread()
        .enable_all()
        .build()?;
    let lease = Lease::new(
        yayavar_platform::PLATFORM,
        yayavar_platform::power,
        yayavar_platform::session(),
        yayavar_platform::clock(),
    );
    let pid = std::process::id();
    log::info!("mcp server started (pid {pid})");
    runtime.block_on(serve(
        tokio::io::stdin(),
        tokio::io::stdout(),
        ThemeContent::beside_exe(),
        lease,
    ));
    log::info!("mcp server stopping (pid {pid})");
    // A read of stdin may still be blocked if the connection was lost some other way.
    runtime.shutdown_background();
    Ok(())
}

/// Serves one client until `input` ends. The lease is the client's keep-awake hold and is released
/// when it disconnects.
pub async fn serve<R, W, P, S, C, F>(
    input: R,
    output: W,
    content: ThemeContent,
    lease: Lease<P, S, C, F>,
) where
    R: AsyncRead + Send + Unpin + 'static,
    W: AsyncWrite + Send + Unpin + 'static,
    P: Power + Send + 'static,
    S: Session + Send + 'static,
    C: Clock + Send + 'static,
    F: FnMut(&str) -> P + Send + 'static,
{
    let keeper: SharedKeeper = Arc::new(Mutex::new(Box::new(lease)));
    let ticker = tokio::spawn({
        let keeper = Arc::clone(&keeper);
        async move {
            let mut every = tokio::time::interval(Duration::from_secs(1));
            loop {
                every.tick().await;
                lock(&keeper).tick();
            }
        }
    });

    let (closed, is_closed) = watch::channel(false);
    let server = Server::new(content, Arc::clone(&keeper), is_closed);
    match server.serve(Lines::new(input, output, closed)).await {
        Ok(running) => {
            if let Err(error) = running.waiting().await {
                log::error!("mcp server failed: {error}");
            }
        }
        // The client left before or during the handshake.
        Err(error) => log::info!("mcp connection ended: {error}"),
    }
    ticker.abort();
    let _ = ticker.await;
}

struct StderrLog;

impl log::Log for StderrLog {
    fn enabled(&self, metadata: &log::Metadata<'_>) -> bool {
        metadata.level() <= log::Level::Info
    }

    fn log(&self, record: &log::Record<'_>) {
        if self.enabled(record.metadata()) {
            // A closed stderr must not stop the server.
            let _ = writeln!(std::io::stderr(), "{}", record.args());
        }
    }

    fn flush(&self) {}
}
