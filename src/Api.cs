using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Net.Sockets;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Web.Script.Serialization;

namespace Yayavar
{
    /// <summary>The /api surface described in the build contract.</summary>
    internal sealed class Api
    {
        private readonly Controller _controller;
        private readonly byte[] _token;
        private readonly string _themes;

        public Api(Controller controller, string token, string themesFolder)
        {
            _controller = controller;
            _token = Encoding.UTF8.GetBytes(token);
            _themes = themesFolder;
        }

        /// <summary>Set once the server has its port; windows on other displays need it.</summary>
        public ScreenSpan Span { get; set; }

        public void Handle(Exchange x)
        {
            HttpRequest request = x.Request;
            string origin = request.Header("Origin");
            if (origin != null && !x.Origins.Contains(origin, StringComparer.OrdinalIgnoreCase)) { Error(x, 403, "Foreign origin"); return; }
            if (!KeyMatches(request.QueryValue("k") ?? request.Header("X-Yayavar-Key"))) { Error(x, 403, "Missing or wrong key"); return; }

            bool post = request.Method == "POST";
            switch (request.Path)
            {
                case "/api/state": if (Allow(x, !post, "GET, HEAD")) Json(x, 200, State()); break;
                case "/api/events": if (Allow(x, !post, "GET, HEAD")) Events(x); break;
                case "/api/themes": if (Allow(x, !post, "GET, HEAD")) Json(x, 200, Themes()); break;
                case "/api/awake": if (Allow(x, post, "POST")) SetFlag(x, "awake", _controller.SetAwake); break;
                case "/api/screen": if (Allow(x, post, "POST")) SetFlag(x, "keepScreenOn", _controller.SetKeepScreenOn); break;
                case "/api/span": if (Allow(x, post, "POST")) SpanScreens(x); break;
                case "/api/open": if (Allow(x, post, "POST")) Open(x); break;
                case "/api/quit": if (Allow(x, post, "POST")) Quit(x); break;
                default: Error(x, 404, "Unknown API"); break;
            }
        }

        private static bool Allow(Exchange x, bool allowed, string methods)
        {
            if (!allowed) x.Response.Text(405, "Method not allowed", "Allow: " + methods);
            return allowed;
        }

        private bool KeyMatches(string key)
        {
            if (key == null) return false;
            byte[] given = Encoding.UTF8.GetBytes(key);
            if (given.Length != _token.Length) return false;
            int difference = 0;
            for (int i = 0; i < given.Length; i++) difference |= given[i] ^ _token[i];
            return difference == 0;
        }

        private void SetFlag(Exchange x, string name, Action<bool> apply)
        {
            Dictionary<string, object> body = ReadJson(x.Request);
            object value;
            if (body == null || !body.TryGetValue(name, out value) || !(value is bool))
            {
                Error(x, 400, "Expected {\"" + name + "\": true or false}");
                return;
            }
            apply((bool)value);
            Json(x, 200, State());
        }

        private Dictionary<string, object> State()
        {
            Dictionary<string, object> state = _controller.State();
            state["spanned"] = Span != null && Span.On;
            return state;
        }

        // {"on": true, "views": [...], "lang": "hi"} fills the other displays; {"on": false} closes them.
        private void SpanScreens(Exchange x)
        {
            Dictionary<string, object> body = ReadJson(x.Request);
            object on = null, views = null, lang = null;
            if (body != null)
            {
                body.TryGetValue("on", out on);
                body.TryGetValue("views", out views);
                body.TryGetValue("lang", out lang);
            }
            if (!(on is bool)) { Error(x, 400, "Expected {\"on\": true or false}"); return; }
            if (Span == null) { Error(x, 503, "Still starting"); return; }
            if ((bool)on)
            {
                // These end up on a command line, so only short lower-case words are accepted.
                string[] names = views is object[] ? ((object[])views).OfType<string>().Where(Word).ToArray() : new string[0];
                if (names.Length == 0) { Error(x, 400, "Expected \"views\""); return; }
                Span.Open(names, Word(lang as string) ? (string)lang : "en");
            }
            else
            {
                Span.Close();
            }
            _controller.Broadcast();
            Json(x, 200, State());
        }

        private static bool Word(string text)
        {
            return text != null && Regex.IsMatch(text, @"\A[a-z]{1,16}\z");
        }

        private void Open(Exchange x)
        {
            Dictionary<string, object> body = ReadJson(x.Request);
            object value = null;
            if (body != null) body.TryGetValue("url", out value);
            string url = value as string;
            Uri link;
            if (url == null || url.Length > 4096 || !url.StartsWith("https://", StringComparison.OrdinalIgnoreCase)
                || !Uri.TryCreate(url, UriKind.Absolute, out link) || link.Scheme != Uri.UriSchemeHttps || link.Host.Length == 0)
            {
                Error(x, 400, "Only https URLs can be opened");
                return;
            }
            ProcessStartInfo start = new ProcessStartInfo(link.AbsoluteUri);
            start.UseShellExecute = true;
            using (Process.Start(start)) { }
            Log.Write("opened a link to " + link.Host);
            Json(x, 200, new Dictionary<string, object> { { "ok", true } });
        }

        private void Quit(Exchange x)
        {
            x.Response.KeepAlive = false;
            Json(x, 200, new Dictionary<string, object> { { "ok", true } });
            x.Response.Stream.Flush();
            _controller.RequestQuit("/api/quit");
        }

        private Dictionary<string, object> Themes()
        {
            List<object> themes = new List<object>();
            if (Directory.Exists(_themes))
            {
                foreach (string folder in Directory.GetDirectories(_themes).OrderBy(path => path, StringComparer.OrdinalIgnoreCase))
                {
                    if (File.Exists(Path.Combine(folder, "theme.json")))
                        themes.Add(new Dictionary<string, object> { { "id", Path.GetFileName(folder) } });
                }
            }
            return new Dictionary<string, object> { { "themes", themes } };
        }

        private void Events(Exchange x)
        {
            x.Response.KeepAlive = false;
            x.Response.WriteHead(200, "text/event-stream; charset=utf-8", -1, "Cache-Control: no-store");
            if (x.Response.HeadOnly) return;

            using (AutoResetEvent changed = new AutoResetEvent(false))
            {
                _controller.WindowOpened();
                _controller.AddListener(changed);
                try
                {
                    WaitHandle[] signals = { changed, x.Stopping };
                    DateTime nextData = DateTime.UtcNow;
                    DateTime nextBeat = nextData.AddSeconds(5);
                    int signalled = WaitHandle.WaitTimeout;
                    while (signalled != 1 && !Disconnected(x.Socket))
                    {
                        DateTime now = DateTime.UtcNow;
                        if (signalled == 0 || now >= nextData)
                        {
                            Write(x, "data: " + new JavaScriptSerializer().Serialize(State()) + "\n\n");
                            nextData = now.AddSeconds(15);
                        }
                        if (now >= nextBeat)
                        {
                            Write(x, ": keepalive\n\n");
                            nextBeat = now.AddSeconds(5);
                        }
                        signalled = WaitHandle.WaitAny(signals, 500);
                    }
                }
                finally
                {
                    _controller.RemoveListener(changed);
                    _controller.WindowClosed();
                }
            }
        }

        // A readable socket with nothing to read means the browser has closed the stream.
        private static bool Disconnected(Socket socket)
        {
            try { return socket.Poll(0, SelectMode.SelectRead) && socket.Available == 0; }
            catch (SocketException) { return true; }
            catch (ObjectDisposedException) { return true; }
        }

        private static void Write(Exchange x, string text)
        {
            byte[] bytes = Encoding.UTF8.GetBytes(text);
            x.Response.Stream.Write(bytes, 0, bytes.Length);
        }

        private static Dictionary<string, object> ReadJson(HttpRequest request)
        {
            try
            {
                JavaScriptSerializer serializer = new JavaScriptSerializer();
                serializer.RecursionLimit = 8;
                return serializer.DeserializeObject(Encoding.UTF8.GetString(request.Body)) as Dictionary<string, object>;
            }
            catch (ArgumentException) { return null; }
            catch (InvalidOperationException) { return null; }
        }

        private static void Json(Exchange x, int status, object value)
        {
            byte[] bytes = Encoding.UTF8.GetBytes(new JavaScriptSerializer().Serialize(value));
            x.Response.Send(status, "application/json; charset=utf-8", bytes, "Cache-Control: no-store");
        }

        private static void Error(Exchange x, int status, string message)
        {
            Json(x, status, new Dictionary<string, object> { { "error", message } });
        }
    }
}
