using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Web.Script.Serialization;
using System.Windows.Forms;

namespace Yayavar
{
    internal static class JsonData
    {
        public static JavaScriptSerializer Serializer()
        {
            JavaScriptSerializer serializer = new JavaScriptSerializer();
            serializer.MaxJsonLength = int.MaxValue;
            serializer.RecursionLimit = 64;
            return serializer;
        }

        /// <summary>Reads a property of a parsed JSON object; null when absent or not an object.</summary>
        public static object Get(object value, string key)
        {
            Dictionary<string, object> map = value as Dictionary<string, object>;
            object found;
            return map != null && map.TryGetValue(key, out found) ? found : null;
        }
    }

    internal sealed class RpcException : Exception
    {
        public readonly int Code;
        public readonly object Detail;

        public RpcException(int code, string message, object detail = null)
            : base(message)
        {
            Code = code;
            Detail = detail;
        }
    }

    /// <summary>"--mcp": Model Context Protocol over stdio, newline-delimited JSON-RPC 2.0.</summary>
    /// <remarks>
    /// Revision 2026-07-28 is stateless (every request names its version in _meta); older clients open
    /// with an initialize handshake instead. Both are served. Nothing but protocol goes to stdout.
    /// </remarks>
    internal sealed class McpServer
    {
        private const string VersionKey = "io.modelcontextprotocol/protocolVersion";
        private const string CapabilitiesKey = "io.modelcontextprotocol/clientCapabilities";
        private const string ServerInfoKey = "io.modelcontextprotocol/serverInfo";
        private const string SubscriptionKey = "io.modelcontextprotocol/subscriptionId";
        private const int MaxMessageBytes = 1024 * 1024;
        private const int MaxCallsPerTenSeconds = 100;
        private const string Instructions = "Yayavar keeps this laptop awake on request and answers from its "
            + "Himalaya guide (places, routes, customs, verses). keep_awake holds the system only, never the screen, "
            + "and ends when it expires, on allow_sleep, or when this connection closes. Beliefs are tagged "
            + "scripture, legend, local belief or history: keep the tag when you repeat them.";

        private static readonly string[] HandshakeVersions = { "2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05" };
        private static readonly string[] Versions = new[] { "2026-07-28" }.Concat(HandshakeVersions).ToArray();
        private static readonly Encoding Utf8 = new UTF8Encoding(false);

        private readonly Stream _input;
        private readonly Stream _output;
        private readonly McpTools _tools;
        private readonly List<object> _subscriptions = new List<object>();
        private readonly Queue<DateTime> _recentCalls = new Queue<DateTime>();
        private string _handshake; // version agreed by initialize

        private McpServer(Stream input, Stream output, McpTools tools)
        {
            _input = input;
            _output = output;
            _tools = tools;
        }

        public static int Run()
        {
            AppDomain.CurrentDomain.UnhandledException += (sender, e) => Log.Write("mcp fatal: " + e.ExceptionObject);
            int pid = Process.GetCurrentProcess().Id;
            // Marks this process so that "--quit" (run by build.cmd) does not wait for it.
            using (new EventWaitHandle(false, EventResetMode.ManualReset, Marker(pid)))
            using (Stream input = new BufferedStream(Console.OpenStandardInput()))
            using (Stream output = Console.OpenStandardOutput())
            using (AwakeHold hold = new AwakeHold())
            {
                Log.Write("mcp server started (pid " + pid + ")");
                try { new McpServer(input, output, new McpTools(hold, new McpContent(AppPaths.Web))).Serve(); }
                catch (IOException ex) { Log.Write("mcp connection lost: " + ex.Message); }
                Log.Write("mcp server stopping (pid " + pid + ")");
            }
            return 0;
        }

        public static bool IsServing(int processId)
        {
            EventWaitHandle marker;
            if (!EventWaitHandle.TryOpenExisting(Marker(processId), out marker)) return false;
            marker.Dispose();
            return true;
        }

        private static string Marker(int processId)
        {
            return @"Local\YayavarMcp." + processId;
        }

        private void Serve()
        {
            string line;
            while ((line = ReadLine()) != null)
            {
                if (line.Trim().Length == 0) continue;
                object reply = Receive(line);
                if (reply != null) Send(reply);
            }
            // The client closed stdin: finish any open subscription before exiting.
            foreach (object id in _subscriptions)
                Send(Success(id, new Dictionary<string, object> { { "resultType", "complete" }, { "_meta", SubscriptionMeta(id) } }));
        }

        // Returns null at end of input. Oversized messages come back as "[" so they fail to parse.
        private string ReadLine()
        {
            MemoryStream bytes = new MemoryStream();
            bool tooLong = false;
            int next;
            while ((next = _input.ReadByte()) >= 0 && next != '\n')
            {
                if (bytes.Length >= MaxMessageBytes) tooLong = true;
                else bytes.WriteByte((byte)next);
            }
            if (next < 0 && bytes.Length == 0) return null;
            return tooLong ? "[" : Utf8.GetString(bytes.ToArray()).TrimEnd('\r').TrimStart('\uFEFF');
        }

        private object Receive(string line)
        {
            object message;
            try { message = JsonData.Serializer().DeserializeObject(line); }
            catch (Exception) { return Failure(null, -32700, "Parse error"); }

            object[] batch = message as object[]; // allowed up to revision 2025-03-26
            if (batch == null) return Handle(message as Dictionary<string, object>);
            if (batch.Length == 0) return Failure(null, -32600, "Invalid request: empty batch");
            object[] replies = batch.Select(item => Handle(item as Dictionary<string, object>)).Where(reply => reply != null).ToArray();
            return replies.Length > 0 ? replies : null;
        }

        private Dictionary<string, object> Handle(Dictionary<string, object> message)
        {
            if (message == null) return Failure(null, -32600, "Invalid request");
            object id;
            bool hasId = message.TryGetValue("id", out id);
            bool validId = id is string || id is int || id is long || id is decimal || id is double;
            if (!message.ContainsKey("method"))
            {
                if (message.ContainsKey("result") || message.ContainsKey("error")) return null; // we send no requests
                return Failure(validId ? id : null, -32600, "Invalid request");
            }
            string method = message["method"] as string;
            if (method == null || !"2.0".Equals(JsonData.Get(message, "jsonrpc"))) return Failure(validId ? id : null, -32600, "Invalid request");
            object parameters = JsonData.Get(message, "params");

            if (!hasId)
            {
                if (method == "notifications/cancelled") _subscriptions.Remove(JsonData.Get(parameters, "requestId"));
                return null;
            }
            if (!validId) return Failure(null, -32600, "Invalid request: id must be a string or number");
            if (parameters != null && !(parameters is Dictionary<string, object>)) return Failure(id, -32602, "params must be an object");

            try
            {
                return Dispatch(id, method, parameters as Dictionary<string, object> ?? new Dictionary<string, object>());
            }
            catch (RpcException ex)
            {
                return Failure(id, ex.Code, ex.Message, ex.Detail);
            }
            catch (Exception ex)
            {
                Log.Write("mcp " + method + " failed: " + ex);
                return Failure(id, -32603, "Internal error");
            }
        }

        private Dictionary<string, object> Dispatch(object id, string method, Dictionary<string, object> parameters)
        {
            if (method == "initialize") return Success(id, Initialize(parameters));

            object meta = JsonData.Get(parameters, "_meta");
            bool stateless = JsonData.Get(meta, VersionKey) != null || JsonData.Get(meta, CapabilitiesKey) != null;
            if (stateless) CheckMeta(meta);
            else if (_handshake == null && method != "ping")
                throw new RpcException(-32602, "Send initialize first, or include _meta " + VersionKey);
            string version = stateless ? (string)JsonData.Get(meta, VersionKey) : _handshake;

            Dictionary<string, object> result;
            switch (method)
            {
                case "ping":
                    result = new Dictionary<string, object>();
                    break;
                case "server/discover":
                    if (!stateless) goto default;
                    result = Cacheable(new Dictionary<string, object>
                    {
                        { "supportedVersions", Versions },
                        { "capabilities", Capabilities() },
                        { "instructions", Instructions }
                    });
                    break;
                case "tools/list":
                    if (JsonData.Get(parameters, "cursor") != null) throw new RpcException(-32602, "Invalid cursor");
                    result = new Dictionary<string, object> { { "tools", _tools.Definitions() } };
                    if (stateless) Cacheable(result);
                    break;
                case "tools/call":
                    result = CallTool(parameters, version);
                    break;
                case "subscriptions/listen":
                    if (!stateless) goto default;
                    Listen(id, parameters);
                    return null;
                default:
                    throw new RpcException(-32601, "Method not found: " + method);
            }
            if (stateless)
            {
                result["resultType"] = "complete";
                result["_meta"] = new Dictionary<string, object> { { ServerInfoKey, ServerInfo() } };
            }
            return Success(id, result);
        }

        private static void CheckMeta(object meta)
        {
            string version = JsonData.Get(meta, VersionKey) as string;
            if (version == null) throw new RpcException(-32602, "Missing _meta " + VersionKey);
            if (!Versions.Contains(version))
                throw new RpcException(-32022, "Unsupported protocol version",
                    new Dictionary<string, object> { { "supported", Versions }, { "requested", version } });
            if (!(JsonData.Get(meta, CapabilitiesKey) is Dictionary<string, object>))
                throw new RpcException(-32602, "Missing _meta " + CapabilitiesKey);
        }

        private Dictionary<string, object> Initialize(Dictionary<string, object> parameters)
        {
            string requested = JsonData.Get(parameters, "protocolVersion") as string;
            if (requested == null) throw new RpcException(-32602, "initialize needs a protocolVersion string");
            _handshake = HandshakeVersions.Contains(requested) ? requested : HandshakeVersions[0];
            return new Dictionary<string, object>
            {
                { "protocolVersion", _handshake },
                { "capabilities", Capabilities() },
                { "serverInfo", ServerInfo() },
                { "instructions", Instructions }
            };
        }

        private Dictionary<string, object> CallTool(Dictionary<string, object> parameters, string version)
        {
            string name = JsonData.Get(parameters, "name") as string;
            if (name == null) throw new RpcException(-32602, "tools/call needs a tool name");
            object arguments = JsonData.Get(parameters, "arguments");
            if (arguments != null && !(arguments is Dictionary<string, object>)) throw new RpcException(-32602, "arguments must be an object");
            McpTool tool = _tools.Find(name);
            if (tool == null) throw new RpcException(-32602, "Unknown tool: " + (name.Length > 64 ? name.Substring(0, 64) : name));

            object output = null;
            string text;
            try
            {
                if (Throttled()) throw new ToolException("Too many tool calls (" + MaxCallsPerTenSeconds + " in 10 s). Wait a moment and try again.");
                output = tool.Run(tool.Check(arguments as Dictionary<string, object> ?? new Dictionary<string, object>()));
                text = Readable(JsonData.Serializer().Serialize(output));
            }
            catch (ToolException ex)
            {
                text = ex.Message;
            }
            Dictionary<string, object> result = new Dictionary<string, object>
            {
                { "content", new object[] { new Dictionary<string, object> { { "type", "text" }, { "text", text } } } },
                { "isError", output == null }
            };
            // structuredContent arrived in 2025-06-18; the text block carries the same JSON.
            if (output != null && string.CompareOrdinal(version, "2025-06-18") >= 0) result["structuredContent"] = output;
            return result;
        }

        private bool Throttled()
        {
            DateTime now = DateTime.UtcNow;
            while (_recentCalls.Count > 0 && (now - _recentCalls.Peek()).TotalSeconds >= 10) _recentCalls.Dequeue();
            if (_recentCalls.Count >= MaxCallsPerTenSeconds) return true;
            _recentCalls.Enqueue(now);
            return false;
        }

        // The serializer writes ' & < > as \u00xx; put them back so the model reads plain text.
        private static string Readable(string json)
        {
            return Regex.Replace(json, @"(?<!\\)((?:\\\\)*)\\u00(27|26|3c|3e)",
                match => match.Groups[1].Value + (char)Convert.ToInt32(match.Groups[2].Value, 16));
        }

        private void Listen(object id, Dictionary<string, object> parameters)
        {
            if (!(JsonData.Get(parameters, "notifications") is Dictionary<string, object>))
                throw new RpcException(-32602, "subscriptions/listen needs a notifications filter");
            _subscriptions.Add(id);
            // Nothing here changes while running, so no notification type is acknowledged.
            Send(new Dictionary<string, object>
            {
                { "jsonrpc", "2.0" },
                { "method", "notifications/subscriptions/acknowledged" },
                { "params", new Dictionary<string, object> { { "_meta", SubscriptionMeta(id) }, { "notifications", new Dictionary<string, object>() } } }
            });
        }

        private static Dictionary<string, object> Capabilities()
        {
            return new Dictionary<string, object> { { "tools", new Dictionary<string, object>() } };
        }

        private static Dictionary<string, object> ServerInfo()
        {
            return new Dictionary<string, object> { { "name", "yayavar" }, { "title", "Yayavar" }, { "version", Application.ProductVersion } };
        }

        private static Dictionary<string, object> SubscriptionMeta(object id)
        {
            return new Dictionary<string, object> { { SubscriptionKey, id } };
        }

        private static Dictionary<string, object> Cacheable(Dictionary<string, object> result)
        {
            result["ttlMs"] = 3600000;
            result["cacheScope"] = "public";
            return result;
        }

        private static Dictionary<string, object> Success(object id, Dictionary<string, object> result)
        {
            return new Dictionary<string, object> { { "jsonrpc", "2.0" }, { "id", id }, { "result", result } };
        }

        private static Dictionary<string, object> Failure(object id, int code, string message, object detail = null)
        {
            Dictionary<string, object> error = new Dictionary<string, object> { { "code", code }, { "message", message } };
            if (detail != null) error["data"] = detail;
            Dictionary<string, object> reply = new Dictionary<string, object> { { "jsonrpc", "2.0" } };
            if (id != null) reply["id"] = id;
            reply["error"] = error;
            return reply;
        }

        // The serializer escapes newlines, so each message is exactly one line.
        private void Send(object message)
        {
            byte[] bytes = Utf8.GetBytes(JsonData.Serializer().Serialize(message) + "\n");
            _output.Write(bytes, 0, bytes.Length);
            _output.Flush();
        }
    }
}
