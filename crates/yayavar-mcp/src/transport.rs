//! rmcp's line framing with two changes: a null `arguments` means none, as the C# server reads it,
//! and the end of input is announced so that open subscriptions can finish.

use std::future::Future;

use rmcp::RoleServer;
use rmcp::model::{CallToolRequest, CallToolRequestParams, ClientRequest, JsonRpcMessage};
use rmcp::service::{RxJsonRpcMessage, TxJsonRpcMessage};
use rmcp::transport::Transport;
use rmcp::transport::async_rw::AsyncRwTransport;
use serde_json::Value;
use tokio::io::{AsyncRead, AsyncWrite};
use tokio::sync::watch;

const MAX_LINE_BYTES: usize = 1024 * 1024;

pub(crate) struct Lines<R: AsyncRead, W: AsyncWrite> {
    inner: AsyncRwTransport<RoleServer, R, W>,
    closed: watch::Sender<bool>,
}

impl<R, W> Lines<R, W>
where
    R: AsyncRead + Send + Unpin + 'static,
    W: AsyncWrite + Send + Unpin + 'static,
{
    pub fn new(input: R, output: W, closed: watch::Sender<bool>) -> Self {
        let inner = AsyncRwTransport::new(input, output).with_max_line_length(MAX_LINE_BYTES);
        Self { inner, closed }
    }
}

impl<R, W> Transport<RoleServer> for Lines<R, W>
where
    R: AsyncRead + Send + Unpin + 'static,
    W: AsyncWrite + Send + Unpin + 'static,
{
    type Error = std::io::Error;

    fn send(
        &mut self,
        item: TxJsonRpcMessage<RoleServer>,
    ) -> impl Future<Output = Result<(), Self::Error>> + Send + 'static {
        self.inner.send(item)
    }

    async fn receive(&mut self) -> Option<RxJsonRpcMessage<RoleServer>> {
        let message = self.inner.receive().await;
        if message.is_none() {
            self.closed.send_replace(true);
        }
        message.map(without_null_arguments)
    }

    fn close(&mut self) -> impl Future<Output = Result<(), Self::Error>> + Send {
        self.inner.close()
    }
}

// rmcp cannot read `"arguments": null` as a tool call and passes it on as an unknown request.
fn without_null_arguments(
    mut message: RxJsonRpcMessage<RoleServer>,
) -> RxJsonRpcMessage<RoleServer> {
    if let JsonRpcMessage::Request(request) = &mut message
        && let ClientRequest::CustomRequest(custom) = &request.request
        && custom.method == "tools/call"
        && let Some(Value::Object(params)) = &custom.params
    {
        let mut params = params.clone();
        params.retain(|key, value| {
            !(value.is_null()
                && matches!(
                    key.as_str(),
                    "arguments" | "inputResponses" | "requestState"
                ))
        });
        if let Ok(params) = serde_json::from_value::<CallToolRequestParams>(params.into()) {
            let mut call = CallToolRequest::new(params);
            call.extensions = custom.extensions.clone();
            request.request = ClientRequest::CallToolRequest(call);
        }
    }
    message
}
