//! `Yayavar --mcp` over an in-memory connection, with a simulated machine.

use std::sync::{Arc, Mutex};
use std::time::Duration;

use jiff::ZonedDateTime;
use rmcp::model::{CallToolRequestParams, ProtocolVersion};
use rmcp::service::{ClientLifecycleMode, ClientServiceExt};
use serde_json::{Value, json};
use tokio::io::{
    AsyncBufReadExt, AsyncWriteExt, BufReader, DuplexStream, Lines, ReadHalf, WriteHalf,
};
use tokio::task::JoinHandle;
use yayavar_core::lease::Lease;
use yayavar_core::policy::{Assertions, Input};
use yayavar_core::ports::{Clock, Now, OsError, Power, PowerSource, Session};
use yayavar_core::state::Platform;
use yayavar_mcp::ThemeContent;

#[derive(Default)]
struct Machine {
    refuses: bool,
    /// The description of the current hold.
    held: Option<String>,
}

#[derive(Clone, Default)]
struct Fake(Arc<Mutex<Machine>>);

impl Fake {
    fn held(&self) -> Option<String> {
        self.0.lock().unwrap().held.clone()
    }
}

struct FakePower(Fake, String);

impl Power for FakePower {
    fn apply(&mut self, want: Assertions) -> Assertions {
        let mut machine = self.0.0.lock().unwrap();
        if machine.refuses {
            return Assertions::default();
        }
        machine.held = want.system.then(|| self.1.clone());
        want
    }

    fn reset(&mut self) {
        self.0.0.lock().unwrap().held = None;
    }
}

impl Session for Fake {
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
        PowerSource {
            on_ac: true,
            battery: Some(87),
        }
    }

    fn display_held_by_any(&mut self) -> Result<bool, OsError> {
        Ok(false)
    }

    fn lock(&mut self) -> Result<(), OsError> {
        unreachable!("an agent's hold never locks")
    }
}

impl Clock for Fake {
    fn now(&self) -> Now {
        Now {
            mono: Duration::ZERO,
            wall: ZonedDateTime::now(),
        }
    }
}

struct Client {
    input: WriteHalf<DuplexStream>,
    output: Lines<BufReader<ReadHalf<DuplexStream>>>,
    server: JoinHandle<()>,
    machine: Fake,
    next_id: u64,
}

fn start_with(content: ThemeContent, machine: Fake) -> Client {
    let (ours, theirs) = tokio::io::duplex(1 << 20);
    let (server_input, server_output) = tokio::io::split(theirs);
    let power = machine.clone();
    let lease = Lease::new(
        Platform::Windows,
        move |description: &str| FakePower(power.clone(), description.to_owned()),
        machine.clone(),
        machine.clone(),
    );
    let server = tokio::spawn(yayavar_mcp::serve(
        server_input,
        server_output,
        content,
        lease,
    ));
    let (output, input) = tokio::io::split(ours);
    Client {
        input,
        output: BufReader::new(output).lines(),
        server,
        machine,
        next_id: 0,
    }
}

fn start() -> Client {
    start_with(ThemeContent::BuiltIn, Fake::default())
}

impl Client {
    async fn send_line(&mut self, line: &str) {
        self.input
            .write_all(format!("{line}\n").as_bytes())
            .await
            .unwrap();
    }

    async fn send(&mut self, message: Value) {
        self.send_line(&message.to_string()).await;
    }

    async fn receive(&mut self) -> Value {
        let line = tokio::time::timeout(Duration::from_secs(30), self.output.next_line())
            .await
            .expect("a reply in time")
            .unwrap()
            .expect("an open connection");
        serde_json::from_str(&line).expect("JSON")
    }

    async fn request(&mut self, method: &str, params: Value) -> Value {
        self.next_id += 1;
        let id = self.next_id;
        self.send(json!({ "jsonrpc": "2.0", "id": id, "method": method, "params": params }))
            .await;
        let reply = self.receive().await;
        assert_eq!(reply["id"], id, "{reply}");
        reply
    }

    async fn initialize(&mut self, version: &str) -> Value {
        let params = json!({
            "protocolVersion": version,
            "capabilities": {},
            "clientInfo": { "name": "test", "version": "1" }
        });
        let reply = self.request("initialize", params).await;
        self.send(json!({ "jsonrpc": "2.0", "method": "notifications/initialized" }))
            .await;
        reply["result"].clone()
    }

    /// The result of a successful `tools/call`.
    async fn call(&mut self, name: &str, arguments: Value) -> Value {
        let reply = self
            .request(
                "tools/call",
                json!({ "name": name, "arguments": arguments }),
            )
            .await;
        assert!(reply["error"].is_null(), "{reply}");
        reply["result"].clone()
    }

    /// The text of a `tools/call` that the tool refused.
    async fn refused(&mut self, name: &str, arguments: Value) -> String {
        let result = self.call(name, arguments).await;
        assert_eq!(result["isError"], true, "{result}");
        assert!(result["structuredContent"].is_null(), "{result}");
        result["content"][0]["text"].as_str().unwrap().to_owned()
    }

    /// Ends our side and waits for the server to finish.
    async fn close(mut self) -> Fake {
        self.input.shutdown().await.unwrap();
        tokio::time::timeout(Duration::from_secs(30), self.server)
            .await
            .expect("the server ends")
            .unwrap();
        self.machine
    }
}

fn structured(result: &Value) -> Value {
    assert_eq!(result["isError"], false, "{result}");
    let text: Value = serde_json::from_str(result["content"][0]["text"].as_str().unwrap()).unwrap();
    assert_eq!(result["structuredContent"], text);
    text
}

/// `params` with the `_meta` of a stateless request.
fn stateless(mut params: Value) -> Value {
    params["_meta"] = json!({
        "io.modelcontextprotocol/protocolVersion": "2026-07-28",
        "io.modelcontextprotocol/clientCapabilities": {}
    });
    params
}

const SERVER_INFO: &str = "io.modelcontextprotocol/serverInfo";

#[tokio::test]
async fn serves_clients_that_initialize() {
    let mut client = start();
    let result = client.initialize("2025-06-18").await;
    assert_eq!(result["protocolVersion"], "2025-06-18");
    assert_eq!(result["capabilities"], json!({ "tools": {} }));
    assert_eq!(result["serverInfo"]["name"], "yayavar");
    assert_eq!(result["serverInfo"]["title"], "Yayavar");
    assert!(
        result["instructions"]
            .as_str()
            .unwrap()
            .contains("Himalaya guide")
    );

    let list = client.request("tools/list", json!({})).await["result"].clone();
    let names: Vec<&str> = list["tools"]
        .as_array()
        .unwrap()
        .iter()
        .map(|tool| tool["name"].as_str().unwrap())
        .collect();
    assert_eq!(
        names,
        [
            "keep_awake",
            "allow_sleep",
            "awake_status",
            "search_places",
            "get_place",
            "list_routes",
            "search_customs",
            "get_verse"
        ]
    );
    assert_eq!(
        list["tools"][4]["inputSchema"],
        json!({
            "type": "object",
            "properties": {
                "id": { "type": "string", "description": "Place id, for example kedarnath (see search_places).", "maxLength": 64 },
                "lang": { "type": "string", "description": "en (English, default), hi (Hindi) or hl (Hinglish).", "enum": ["en", "hi", "hl"], "default": "en" }
            },
            "additionalProperties": false,
            "required": ["id"]
        })
    );
    assert_eq!(
        list["tools"][0]["annotations"],
        json!({ "title": "Keep the laptop awake", "readOnlyHint": false, "destructiveHint": false, "idempotentHint": false, "openWorldHint": false })
    );
    // Stateless fields belong to the stateless revision only.
    for field in ["resultType", "_meta", "ttlMs", "cacheScope"] {
        assert!(list[field].is_null(), "{field}: {list}");
    }

    let started = structured(
        &client
            .call("keep_awake", json!({ "minutes": 5.0, "reason": "build" }))
            .await,
    );
    assert_eq!(started["awake"], true);
    assert_eq!(started["minutesLeft"], 5);
    assert_eq!(
        client.machine.held().as_deref(),
        Some("Yayavar: awake for an agent (build)")
    );
    let status = structured(&client.call("awake_status", json!({})).await);
    assert_eq!(status["batteryPercent"], 87);
    let stopped = structured(&client.call("allow_sleep", Value::Null).await);
    assert_eq!(stopped["released"], true);
    assert_eq!(client.machine.held(), None);
    client.close().await;
}

#[tokio::test]
async fn serves_stateless_clients() {
    let mut client = start();
    let result = client
        .request("server/discover", stateless(json!({})))
        .await["result"]
        .clone();
    assert_eq!(result["supportedVersions"][0], "2026-07-28");
    assert_eq!(result["capabilities"], json!({ "tools": {} }));
    assert_eq!(result["resultType"], "complete");
    assert_eq!(result["ttlMs"], 3_600_000);
    assert_eq!(result["cacheScope"], "public");
    assert_eq!(result["_meta"][SERVER_INFO]["name"], "yayavar");

    let list = client.request("tools/list", stateless(json!({}))).await["result"].clone();
    assert_eq!(list["tools"].as_array().unwrap().len(), 8);
    assert_eq!(list["resultType"], "complete");
    assert_eq!(list["ttlMs"], 3_600_000);
    assert_eq!(list["cacheScope"], "public");
    assert_eq!(list["_meta"][SERVER_INFO]["title"], "Yayavar");

    let call =
        stateless(json!({ "name": "get_place", "arguments": { "id": "kedarnath", "lang": "hi" } }));
    let result = client.request("tools/call", call).await["result"].clone();
    assert_eq!(result["resultType"], "complete");
    assert_eq!(result["_meta"][SERVER_INFO]["name"], "yayavar");
    let place = structured(&result);
    assert_eq!(place["id"], "kedarnath");
    assert!(
        place["routes"]
            .as_array()
            .is_some_and(|routes| !routes.is_empty())
    );
    client.close().await;
}

#[tokio::test]
async fn older_clients_get_no_structured_content() {
    let mut client = start();
    client.initialize("2024-11-05").await;
    let result = client.call("get_verse", json!({})).await;
    assert_eq!(result["isError"], false);
    assert!(result["structuredContent"].is_null());
    assert!(
        result["content"][0]["text"]
            .as_str()
            .unwrap()
            .contains("\"mood\"")
    );
    client.close().await;

    let mut client = start();
    let result = client.initialize("1999-01-01").await;
    assert_eq!(result["protocolVersion"], "2025-11-25");
    client.close().await;
}

#[tokio::test]
async fn mistakes_in_arguments_are_explained_to_the_model() {
    let mut client = start();
    client.initialize("2025-11-25").await;
    let long = "x".repeat(101);
    for (name, arguments, message) in [
        (
            "keep_awake",
            json!({ "hours": 1 }),
            "Unknown argument 'hours'. Allowed: minutes, reason.",
        ),
        (
            "allow_sleep",
            json!({ "why": 1 }),
            "Unknown argument 'why'. allow_sleep takes none.",
        ),
        ("get_place", json!({}), "Missing required argument 'id'."),
        (
            "get_place",
            json!({ "id": null }),
            "Missing required argument 'id'.",
        ),
        (
            "get_place",
            json!({ "id": "nowhere" }),
            "No place with id 'nowhere'. Use search_places to find ids.",
        ),
        (
            "keep_awake",
            json!({ "minutes": 0 }),
            "'minutes' must be from 1 to 1440.",
        ),
        (
            "keep_awake",
            json!({ "minutes": 1.5 }),
            "'minutes' must be an integer.",
        ),
        (
            "keep_awake",
            json!({ "minutes": "5" }),
            "'minutes' must be an integer.",
        ),
        (
            "search_places",
            json!({ "query": 5 }),
            "'query' must be a string.",
        ),
        (
            "search_places",
            json!({ "query": long }),
            "'query' must be at most 100 characters.",
        ),
        (
            "search_places",
            json!({ "lang": "fr" }),
            "'lang' must be one of: en, hi, hl.",
        ),
    ] {
        assert_eq!(
            client.refused(name, arguments.clone()).await,
            message,
            "{name} {arguments}"
        );
    }
    let found = structured(
        &client
            .call("search_places", json!({ "kind": null, "limit": 2 }))
            .await,
    );
    assert_eq!(found["places"].as_array().unwrap().len(), 2);
    client.close().await;
}

#[tokio::test]
async fn protocol_mistakes_are_errors() {
    let mut client = start();
    let reply = client.request("tools/list", json!({})).await;
    assert_eq!(reply["error"]["code"], -32602, "before initialize: {reply}");
    client.initialize("2025-11-25").await;

    for (method, params, code) in [
        ("tools/call", json!({ "name": "fly" }), -32602),
        (
            "tools/call",
            json!({ "name": "get_verse", "arguments": [] }),
            -32602,
        ),
        ("tools/call", json!({ "arguments": {} }), -32602),
        ("tools/list", json!({ "cursor": "next" }), -32602),
        ("resources/read", json!({ "uri": "x:y" }), -32601),
        ("no/such", json!({}), -32601),
        (
            "subscriptions/listen",
            json!({ "notifications": {} }),
            -32601,
        ),
        ("subscriptions/listen", stateless(json!({})), -32602),
    ] {
        let reply = client.request(method, params.clone()).await;
        assert_eq!(reply["error"]["code"], code, "{method} {params}: {reply}");
    }
    let reply = client.request("tools/call", json!({ "name": "fly" })).await;
    assert_eq!(reply["error"]["message"], "Unknown tool: fly");

    let mut meta = stateless(json!({}));
    meta["_meta"]["io.modelcontextprotocol/protocolVersion"] = json!("2001-01-01");
    let reply = client.request("tools/list", meta).await;
    assert_eq!(reply["error"]["code"], -32022, "{reply}");
    assert_eq!(reply["error"]["data"]["requested"], "2001-01-01");
    client.close().await;
}

#[tokio::test]
async fn a_refused_hold_is_a_tool_error() {
    let machine = Fake::default();
    machine.0.lock().unwrap().refuses = true;
    let mut client = start_with(ThemeContent::BuiltIn, machine);
    client.initialize("2025-11-25").await;
    assert_eq!(
        client.refused("keep_awake", json!({})).await,
        "Windows did not accept the keep-awake request."
    );
    client.close().await;
}

#[tokio::test(start_paused = true)]
async fn calls_are_throttled() {
    let mut client = start();
    client.initialize("2025-11-25").await;
    for _ in 0..100 {
        assert_eq!(
            client.call("awake_status", json!({})).await["isError"],
            false
        );
    }
    assert_eq!(
        client.refused("awake_status", json!({})).await,
        "Too many tool calls (100 in 10 s). Wait a moment and try again."
    );
    tokio::time::advance(Duration::from_secs(10)).await;
    assert_eq!(
        client.call("awake_status", json!({})).await["isError"],
        false
    );
    client.close().await;
}

#[tokio::test]
async fn disconnecting_releases_the_hold_and_ends_subscriptions() {
    let mut client = start();
    client
        .request("server/discover", stateless(json!({})))
        .await;
    let call = stateless(json!({ "name": "keep_awake", "arguments": {} }));
    client.request("tools/call", call).await;
    assert!(client.machine.held().is_some());

    for id in ["cancelled", "open"] {
        client
            .send(json!({ "jsonrpc": "2.0", "id": id, "method": "subscriptions/listen", "params": stateless(json!({ "notifications": { "toolsListChanged": true } })) }))
            .await;
        let ack = client.receive().await;
        assert_eq!(ack["method"], "notifications/subscriptions/acknowledged");
        assert_eq!(ack["params"]["notifications"], json!({}));
        assert_eq!(
            ack["params"]["_meta"]["io.modelcontextprotocol/subscriptionId"],
            id
        );
    }
    client
        .send(json!({ "jsonrpc": "2.0", "method": "notifications/cancelled", "params": stateless(json!({ "requestId": "cancelled" })) }))
        .await;
    // The cancellation is handled before the next request.
    client.request("tools/list", stateless(json!({}))).await;

    client.input.shutdown().await.unwrap();
    let last = client.receive().await;
    assert_eq!(last["id"], "open", "{last}");
    assert_eq!(last["result"]["resultType"], "complete");
    assert_eq!(
        last["result"]["_meta"]["io.modelcontextprotocol/subscriptionId"],
        "open"
    );
    assert!(client.output.next_line().await.unwrap().is_none());
    client.server.await.unwrap();
    assert_eq!(client.machine.held(), None);
}

#[tokio::test]
async fn reads_themes_from_a_folder_and_explains_what_is_missing() {
    let folder = std::env::temp_dir().join(format!("yayavar-mcp-test-{}", std::process::id()));
    let theme = folder.join("sea");
    std::fs::create_dir_all(theme.join("text")).unwrap();
    std::fs::write(
        theme.join("theme.json"),
        r#"{ "content": { "places": "text/harbours.json", "verses": "../../verses.json" } }"#,
    )
    .unwrap();
    std::fs::write(
        theme.join("text/harbours.json"),
        "\u{feff}{ \"places\": [ { \"id\": \"port\", \"name\": { \"en\": \"Port\" } }, 3 ] }",
    )
    .unwrap();
    std::fs::create_dir_all(theme.join("content")).unwrap();
    std::fs::write(theme.join("content/customs.json"), "{ \"customs\": [").unwrap();

    let mut client = start_with(ThemeContent::Folder(folder.clone()), Fake::default());
    client.initialize("2025-11-25").await;
    let found = structured(&client.call("search_places", json!({})).await);
    assert_eq!(found["total"], 1);
    for (tool, message) in [
        (
            "list_routes",
            "The routes content is not installed (missing web/themes/sea/content/routes.json).",
        ),
        (
            "get_verse",
            "The verses content is not installed (missing web/themes/sea/../../verses.json).",
        ),
        (
            "search_customs",
            "Could not read customs.json (it may be incomplete or being edited).",
        ),
    ] {
        assert_eq!(client.refused(tool, json!({})).await, message);
    }
    std::fs::remove_dir_all(&theme).unwrap();
    assert_eq!(
        client.refused("search_places", json!({})).await,
        "No theme is installed (web/themes has no theme.json)."
    );
    client.close().await;
    std::fs::remove_dir_all(folder).unwrap();
}

#[tokio::test]
async fn works_with_the_sdk_client_in_both_lifecycles() {
    for lifecycle in [
        ClientLifecycleMode::Initialize,
        ClientLifecycleMode::Discover {
            preferred_versions: vec![ProtocolVersion::V_2026_07_28],
        },
    ] {
        let (ours, theirs) = tokio::io::duplex(1 << 20);
        let (input, output) = tokio::io::split(theirs);
        let machine = Fake::default();
        let power = machine.clone();
        let lease = Lease::new(
            Platform::Macos,
            move |description: &str| FakePower(power.clone(), description.to_owned()),
            machine.clone(),
            machine.clone(),
        );
        let server = tokio::spawn(yayavar_mcp::serve(
            input,
            output,
            ThemeContent::BuiltIn,
            lease,
        ));
        let (output, input) = tokio::io::split(ours);
        let client = ().serve_with_lifecycle((output, input), lifecycle).await.unwrap();
        assert_eq!(client.list_all_tools().await.unwrap().len(), 8);
        let result = client
            .call_tool(CallToolRequestParams::new("keep_awake"))
            .await
            .unwrap();
        assert_eq!(result.is_error, Some(false));
        assert!(machine.held().is_some());
        client.cancel().await.unwrap();
        server.await.unwrap();
        assert_eq!(machine.held(), None);
    }
}
