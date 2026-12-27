//! The protocol handling and tool calls, as in `src/Mcp.cs` and `src/McpAwake.cs`.

use std::borrow::Cow;
use std::collections::VecDeque;
use std::hash::{BuildHasher, RandomState};
use std::sync::{Arc, Mutex, MutexGuard, PoisonError};
use std::time::Duration;

use rmcp::model::{
    CacheScope, CallToolRequestParams, CallToolResponse, CallToolResult, ContentBlock,
    CustomRequest, CustomResult, DiscoverResult, ErrorCode, Implementation, ListToolsResult,
    MetaObject, PaginatedRequestParams, ProtocolVersion, ServerCapabilities, ServerConfig,
    SubscriptionFilter,
};
use rmcp::service::{RequestContext, SubscriptionContext};
use rmcp::{ErrorData, RoleServer, ServerHandler};
use serde::Serialize;
use serde_json::Value;
use tokio::sync::watch;
use tokio::time::Instant;
use yayavar_core::guide;
use yayavar_core::lease::{Lease, LeaseStatus, Refused};
use yayavar_core::ports::{Clock, Power, Session};

use crate::content::ThemeContent;
use crate::tools::{self, Values, clip};

const INSTRUCTIONS: &str = "Yayavar keeps this laptop awake on request and answers from its \
    Himalaya guide (places, routes, customs, verses). keep_awake holds the system only, never the screen, \
    and ends when it expires, on allow_sleep, or when this connection closes. Beliefs are tagged \
    scripture, legend, local belief or history: keep the tag when you repeat them.";

/// Revision 2026-07-28 is stateless; older clients open with an `initialize` handshake instead.
const VERSIONS: &[ProtocolVersion] = &[
    ProtocolVersion::V_2026_07_28,
    ProtocolVersion::V_2025_11_25,
    ProtocolVersion::V_2025_06_18,
    ProtocolVersion::V_2025_03_26,
    ProtocolVersion::V_2024_11_05,
];
/// `structuredContent` arrived in this revision; the text block carries the same JSON.
const STRUCTURED_SINCE: &str = "2025-06-18";
const SERVER_INFO_KEY: &str = "io.modelcontextprotocol/serverInfo";
const CACHE_MILLIS: u64 = 3_600_000;
const MAX_CALLS: usize = 100;
const CALL_WINDOW: Duration = Duration::from_secs(10);

/// The agent's [`Lease`], with its ports' types erased.
pub(crate) trait Keeper: Send {
    fn start(&mut self, duration: Duration, reason: Option<&str>) -> Result<LeaseStatus, Refused>;
    fn stop(&mut self) -> LeaseStatus;
    fn status(&mut self) -> LeaseStatus;
    fn tick(&mut self);
}

impl<P, S, C, F> Keeper for Lease<P, S, C, F>
where
    P: Power + Send,
    S: Session + Send,
    C: Clock + Send,
    F: FnMut(&str) -> P + Send,
{
    fn start(&mut self, duration: Duration, reason: Option<&str>) -> Result<LeaseStatus, Refused> {
        Lease::start(self, duration, reason)
    }

    fn stop(&mut self) -> LeaseStatus {
        Lease::stop(self)
    }

    fn status(&mut self) -> LeaseStatus {
        Lease::status(self)
    }

    fn tick(&mut self) {
        Lease::tick(self);
    }
}

pub(crate) type SharedKeeper = Arc<Mutex<Box<dyn Keeper>>>;

pub(crate) fn lock<T: ?Sized>(mutex: &Mutex<T>) -> MutexGuard<'_, T> {
    mutex.lock().unwrap_or_else(PoisonError::into_inner)
}

pub(crate) struct Server {
    content: ThemeContent,
    keeper: SharedKeeper,
    calls: Mutex<VecDeque<Instant>>,
    /// Becomes true at the end of input.
    closed: watch::Receiver<bool>,
}

impl Server {
    pub fn new(content: ThemeContent, keeper: SharedKeeper, closed: watch::Receiver<bool>) -> Self {
        Self {
            content,
            keeper,
            calls: Mutex::default(),
            closed,
        }
    }

    fn call(
        &self,
        request: CallToolRequestParams,
        structured: bool,
    ) -> Result<CallToolResult, ErrorData> {
        let name = request.name.as_ref();
        let Some(tool) = tools::find(name) else {
            return Err(ErrorData::invalid_params(
                format!("Unknown tool: {}", clip(name, 64)),
                None,
            ));
        };
        let outcome = if self.throttled() {
            Err(format!(
                "Too many tool calls ({MAX_CALLS} in 10 s). Wait a moment and try again."
            ))
        } else {
            tool.check(&request.arguments.unwrap_or_default())
                .and_then(|values| self.run(tool.name, &values))
        };
        Ok(match outcome {
            Ok(output) => {
                let mut result =
                    CallToolResult::success(vec![ContentBlock::text(output.to_string())]);
                if structured {
                    result.structured_content = Some(output);
                }
                result
            }
            Err(message) => CallToolResult::error(vec![ContentBlock::text(message)]),
        })
    }

    fn run(&self, name: &str, values: &Values) -> Result<Value, String> {
        let content = &self.content;
        let lang = values.text("lang").unwrap_or("en");
        let found = match name {
            "keep_awake" => {
                let minutes = values.whole("minutes").unwrap_or(60).unsigned_abs();
                let duration = Duration::from_secs(minutes * 60);
                let status = lock(&self.keeper)
                    .start(duration, values.text("reason"))
                    .map_err(|refused| refused.to_string())?;
                return json(&status);
            }
            "allow_sleep" => return json(&lock(&self.keeper).stop()),
            "awake_status" => return json(&lock(&self.keeper).status()),
            "search_places" => guide::search_places(
                content,
                values.text("query"),
                values.text("kind"),
                values
                    .whole("limit")
                    .and_then(|limit| usize::try_from(limit).ok())
                    .unwrap_or(10),
                lang,
            ),
            "get_place" => guide::get_place(content, values.text("id").unwrap_or_default(), lang),
            "list_routes" => guide::list_routes(content, lang),
            "search_customs" => guide::search_customs(
                content,
                values.text("query"),
                values.whole("month"),
                values.text("group"),
                lang,
            ),
            "get_verse" => guide::get_verse(
                content,
                values.text("mood"),
                lang,
                jiff::ZonedDateTime::now().time(),
                RandomState::new().hash_one(0_u8),
            ),
            _ => unreachable!("{name} has a definition but no code"),
        };
        found.map_err(|error| error.0)
    }

    // Counts the calls that run; refused ones do not extend the wait.
    fn throttled(&self) -> bool {
        let now = Instant::now();
        let mut calls = lock(&self.calls);
        while calls
            .front()
            .is_some_and(|call| now.duration_since(*call) >= CALL_WINDOW)
        {
            calls.pop_front();
        }
        if calls.len() >= MAX_CALLS {
            return true;
        }
        calls.push_back(now);
        false
    }
}

fn json(value: &impl Serialize) -> Result<Value, String> {
    serde_json::to_value(value).map_err(|error| error.to_string())
}

fn server_info() -> Implementation {
    Implementation::new("yayavar", env!("CARGO_PKG_VERSION")).with_title("Yayavar")
}

/// Whether the request names its own version in `_meta`, so no handshake preceded it.
fn is_stateless(context: &RequestContext<RoleServer>) -> bool {
    context.meta.protocol_version().is_some()
}

// The SDK names the server only on `server/discover`; the C# server does on every stateless result.
fn name_server(meta: &mut Option<MetaObject>) {
    if let Ok(info) = serde_json::to_value(server_info()) {
        meta.get_or_insert_default()
            .0
            .insert(SERVER_INFO_KEY.into(), info);
    }
}

impl ServerHandler for Server {
    fn get_info(&self) -> ServerConfig {
        ServerConfig::new(ServerCapabilities::builder().enable_tools().build())
            .with_protocol_version(ProtocolVersion::V_2025_11_25)
            .with_server_info(server_info())
            .with_instructions(INSTRUCTIONS)
    }

    fn supported_protocol_versions(&self) -> Cow<'static, [ProtocolVersion]> {
        Cow::Borrowed(VERSIONS)
    }

    async fn discover(
        &self,
        _context: RequestContext<RoleServer>,
    ) -> Result<DiscoverResult, ErrorData> {
        Ok(
            DiscoverResult::from_server_info(VERSIONS.to_vec(), self.get_info())
                .with_ttl_ms(CACHE_MILLIS)
                .with_cache_scope(CacheScope::Public),
        )
    }

    async fn list_tools(
        &self,
        request: Option<PaginatedRequestParams>,
        context: RequestContext<RoleServer>,
    ) -> Result<ListToolsResult, ErrorData> {
        if request.is_some_and(|request| request.cursor.is_some()) {
            return Err(ErrorData::invalid_params("Invalid cursor", None));
        }
        let mut result = ListToolsResult::with_all_items(tools::definitions());
        if is_stateless(&context) {
            result.ttl_ms = Some(CACHE_MILLIS);
            result.cache_scope = Some(CacheScope::Public);
            name_server(&mut result.meta);
        }
        Ok(result)
    }

    async fn call_tool(
        &self,
        request: CallToolRequestParams,
        context: RequestContext<RoleServer>,
    ) -> Result<CallToolResponse, ErrorData> {
        let structured = context
            .protocol_version()
            .is_some_and(|version| version.as_str() >= STRUCTURED_SINCE);
        let mut result = self.call(request, structured)?;
        if is_stateless(&context) {
            name_server(&mut result.meta);
        }
        Ok(result.into())
    }

    // Unknown methods, and a `subscriptions/listen` that did not parse.
    async fn on_custom_request(
        &self,
        request: CustomRequest,
        context: RequestContext<RoleServer>,
    ) -> Result<CustomResult, ErrorData> {
        Err(match request.method.as_str() {
            "subscriptions/listen" if is_stateless(&context) => {
                ErrorData::invalid_params("subscriptions/listen needs a notifications filter", None)
            }
            method => ErrorData::new(
                ErrorCode::METHOD_NOT_FOUND,
                format!("Method not found: {method}"),
                None,
            ),
        })
    }

    // Nothing here changes while running, so no notification type is acknowledged.
    fn accepted_subscription_filter(
        &self,
        _requested: &SubscriptionFilter,
    ) -> Option<SubscriptionFilter> {
        Some(SubscriptionFilter::default())
    }

    // Open until the client cancels, or closes its end and gets the final response.
    async fn listen(&self, context: SubscriptionContext) -> Result<(), ErrorData> {
        let mut closed = self.closed.clone();
        tokio::select! {
            () = context.cancelled() => {}
            _ = closed.wait_for(|closed| *closed) => {}
        }
        Ok(())
    }
}
