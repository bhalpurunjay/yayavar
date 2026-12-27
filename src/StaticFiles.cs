using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text;

namespace Yayavar
{
    internal sealed class StaticFiles
    {
        private const string ContentSecurityPolicy = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; "
            + "img-src 'self' data: blob: https://upload.wikimedia.org; media-src 'self'; font-src 'self'; "
            + "connect-src 'self' https://api.open-meteo.com https://*.wikimedia.org https://en.wikipedia.org; "
            + "object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'";

        private static readonly Dictionary<string, string> Types = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase)
        {
            { ".html", "text/html; charset=utf-8" },
            { ".js", "text/javascript; charset=utf-8" },
            { ".mjs", "text/javascript; charset=utf-8" },
            { ".css", "text/css; charset=utf-8" },
            { ".json", "application/json; charset=utf-8" },
            { ".txt", "text/plain; charset=utf-8" },
            { ".md", "text/markdown; charset=utf-8" },
            { ".png", "image/png" },
            { ".jpg", "image/jpeg" },
            { ".jpeg", "image/jpeg" },
            { ".webp", "image/webp" },
            { ".gif", "image/gif" },
            { ".avif", "image/avif" },
            { ".svg", "image/svg+xml" },
            { ".ico", "image/x-icon" },
            { ".ttf", "font/ttf" },
            { ".otf", "font/otf" },
            { ".woff", "font/woff" },
            { ".woff2", "font/woff2" },
            { ".mp3", "audio/mpeg" },
            { ".ogg", "audio/ogg" },
            { ".wav", "audio/wav" },
            { ".m4a", "audio/mp4" },
            { ".mp4", "video/mp4" },
            { ".webm", "video/webm" },
            { ".wasm", "application/wasm" }
        };

        private static readonly string[] Revalidated = { ".html", ".js", ".mjs", ".css", ".json" };
        private static readonly Encoding StrictUtf8 = new UTF8Encoding(false, true);

        private readonly string _root;

        public StaticFiles(string root)
        {
            _root = Path.GetFullPath(root).TrimEnd('\\');
        }

        public void Serve(HttpRequest request, HttpResponse response)
        {
            if (request.Method == "POST")
            {
                response.Text(405, "Method not allowed", "Allow: GET, HEAD");
                return;
            }
            string file;
            int status = Resolve(request.Path, out file);
            if (status != 200)
            {
                response.Text(status, status == 404 ? "Not found" : status == 403 ? "Forbidden" : "Bad request");
                return;
            }

            FileStream content;
            try { content = new FileStream(file, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete); }
            catch (IOException) { response.Text(503, "File is busy"); return; }
            catch (UnauthorizedAccessException) { response.Text(403, "Forbidden"); return; }

            using (content)
            {
                string extension = Path.GetExtension(file).ToLowerInvariant();
                string type;
                if (!Types.TryGetValue(extension, out type)) type = "application/octet-stream";
                List<string> headers = new List<string>();
                if (Revalidated.Contains(extension)) headers.Add("Cache-Control: no-cache");
                if (extension == ".html") headers.Add("Content-Security-Policy: " + ContentSecurityPolicy);

                long remaining = content.Length;
                response.WriteHead(200, type, remaining, headers.ToArray());
                if (response.HeadOnly) return;
                byte[] buffer = new byte[64 * 1024];
                while (remaining > 0)
                {
                    int read = content.Read(buffer, 0, (int)Math.Min(buffer.Length, remaining));
                    if (read == 0) { response.KeepAlive = false; return; } // truncated while being served
                    response.Stream.Write(buffer, 0, read);
                    remaining -= read;
                }
            }
        }

        /// <summary>Maps a raw URL path to a file under the web root; returns 200, 400, 403 or 404.</summary>
        private int Resolve(string rawPath, out string file)
        {
            file = null;
            string path = Decode(rawPath);
            if (path == null) return 400;
            if (path.IndexOfAny(new[] { '\\', ':', '\0' }) >= 0) return 403;

            string[] segments = path.Substring(1).Split('/');
            for (int i = 0; i < segments.Length; i++)
            {
                string segment = segments[i];
                if (segment == "." || segment == "..") return 403;
                if (segment.Length == 0 && i < segments.Length - 1) return 404;
                // Windows silently trims trailing dots and spaces and maps device names; refuse both.
                if (segment.EndsWith(".", StringComparison.Ordinal) || segment.EndsWith(" ", StringComparison.Ordinal)) return 404;
                if (segment.IndexOfAny(Path.GetInvalidFileNameChars()) >= 0 || IsDeviceName(segment)) return 404;
            }
            if (segments[segments.Length - 1].Length == 0) segments[segments.Length - 1] = "index.html";

            string full = Path.GetFullPath(_root + "\\" + string.Join("\\", segments));
            if (!full.StartsWith(_root + "\\", StringComparison.OrdinalIgnoreCase)) return 403;
            if (!File.Exists(full)) return 404;
            file = full;
            return 200;
        }

        private static bool IsDeviceName(string segment)
        {
            string name = segment.Split('.')[0].TrimEnd(' ').ToUpperInvariant();
            return name == "CON" || name == "PRN" || name == "AUX" || name == "NUL"
                || (name.Length == 4 && (name.StartsWith("COM", StringComparison.Ordinal) || name.StartsWith("LPT", StringComparison.Ordinal)) && char.IsDigit(name[3]));
        }

        private static string Decode(string raw)
        {
            List<byte> bytes = new List<byte>(raw.Length);
            for (int i = 0; i < raw.Length; i++)
            {
                if (raw[i] != '%') { bytes.Add((byte)raw[i]); continue; }
                if (i + 2 >= raw.Length || !Uri.IsHexDigit(raw[i + 1]) || !Uri.IsHexDigit(raw[i + 2])) return null;
                bytes.Add((byte)(Uri.FromHex(raw[i + 1]) * 16 + Uri.FromHex(raw[i + 2])));
                i += 2;
            }
            try { return StrictUtf8.GetString(bytes.ToArray()); }
            catch (ArgumentException) { return null; }
        }
    }
}
