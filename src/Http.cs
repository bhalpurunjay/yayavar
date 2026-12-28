using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Net.Sockets;
using System.Text;

namespace Yayavar
{
    internal sealed class HttpException : Exception
    {
        public readonly int Status;

        public HttpException(int status)
        {
            Status = status;
        }
    }

    internal sealed class HttpRequest
    {
        public string Method;
        public string Path; // still percent-encoded
        public string Query;
        public bool KeepAlive;
        public byte[] Body = new byte[0];
        public readonly Dictionary<string, string> Headers = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);

        public string Header(string name)
        {
            string value;
            return Headers.TryGetValue(name, out value) ? value : null;
        }

        public string QueryValue(string name)
        {
            foreach (string pair in Query.Split('&'))
            {
                int equals = pair.IndexOf('=');
                if ((equals < 0 ? pair : pair.Substring(0, equals)) == name)
                    return equals < 0 ? "" : Uri.UnescapeDataString(pair.Substring(equals + 1));
            }
            return null;
        }
    }

    internal sealed class HttpResponse
    {
        public readonly Stream Stream;
        public bool KeepAlive;
        public bool HeadOnly;
        public bool Started;

        public HttpResponse(Stream stream)
        {
            Stream = stream;
        }

        /// <summary>Writes the status line and headers; a negative length means "stream until close".</summary>
        public void WriteHead(int status, string contentType, long length, params string[] headers)
        {
            if (length < 0) KeepAlive = false;
            StringBuilder head = new StringBuilder();
            head.Append("HTTP/1.1 ").Append(status).Append(' ').Append(Reason(status)).Append("\r\n");
            head.Append("Date: ").Append(DateTime.UtcNow.ToString("r", CultureInfo.InvariantCulture)).Append("\r\n");
            if (contentType != null) head.Append("Content-Type: ").Append(contentType).Append("\r\n");
            if (length >= 0) head.Append("Content-Length: ").Append(length.ToString(CultureInfo.InvariantCulture)).Append("\r\n");
            head.Append("Connection: ").Append(KeepAlive ? "keep-alive" : "close").Append("\r\n");
            head.Append("X-Content-Type-Options: nosniff\r\nReferrer-Policy: no-referrer\r\n");
            foreach (string header in headers) head.Append(header).Append("\r\n");
            head.Append("\r\n");
            byte[] bytes = Encoding.ASCII.GetBytes(head.ToString());
            Stream.Write(bytes, 0, bytes.Length);
            Started = true;
        }

        public void Send(int status, string contentType, byte[] body, params string[] headers)
        {
            WriteHead(status, contentType, body.Length, headers);
            if (!HeadOnly) Stream.Write(body, 0, body.Length);
        }

        public void Text(int status, string message, params string[] headers)
        {
            Send(status, "text/plain; charset=utf-8", Encoding.UTF8.GetBytes(message), headers);
        }

        private static string Reason(int status)
        {
            switch (status)
            {
                case 200: return "OK";
                case 400: return "Bad Request";
                case 403: return "Forbidden";
                case 404: return "Not Found";
                case 405: return "Method Not Allowed";
                case 413: return "Payload Too Large";
                case 431: return "Request Header Fields Too Large";
                case 501: return "Not Implemented";
                case 503: return "Service Unavailable";
                case 505: return "HTTP Version Not Supported";
                default: return "Error";
            }
        }
    }

    /// <summary>Reads HTTP/1.x requests (Content-Length bodies only) from one connection.</summary>
    internal sealed class RequestReader
    {
        private const int MaxHeadBytes = 16 * 1024;
        private const int MaxBodyBytes = 64 * 1024;
        private static readonly Encoding Latin1 = Encoding.GetEncoding(28591);

        private readonly Stream _stream;
        private readonly byte[] _buffer = new byte[MaxHeadBytes];
        private int _start;
        private int _end;

        public RequestReader(Stream stream)
        {
            _stream = stream;
        }

        /// <summary>Returns null when the client closes the connection.</summary>
        public HttpRequest Read()
        {
            string head = ReadHead();
            if (head == null) return null;
            HttpRequest request = Parse(head);
            ReadBody(request);
            return request;
        }

        private string ReadHead()
        {
            while (true)
            {
                while (_end - _start >= 2 && _buffer[_start] == '\r' && _buffer[_start + 1] == '\n') _start += 2;
                for (int i = _start; i + 3 < _end; i++)
                {
                    if (_buffer[i] != '\r' || _buffer[i + 1] != '\n' || _buffer[i + 2] != '\r' || _buffer[i + 3] != '\n') continue;
                    string head = Latin1.GetString(_buffer, _start, i - _start);
                    _start = i + 4;
                    return head;
                }
                if (_start > 0)
                {
                    Buffer.BlockCopy(_buffer, _start, _buffer, 0, _end - _start);
                    _end -= _start;
                    _start = 0;
                }
                if (_end == _buffer.Length) throw new HttpException(431);
                int read = _stream.Read(_buffer, _end, _buffer.Length - _end);
                if (read == 0) return null;
                _end += read;
            }
        }

        private static HttpRequest Parse(string head)
        {
            string[] lines = head.Split(new[] { "\r\n" }, StringSplitOptions.None);
            string[] parts = lines[0].Split(' ');
            if (parts.Length != 3 || parts[0].Length == 0) throw new HttpException(400);
            string version = parts[2];
            if (version != "HTTP/1.1" && version != "HTTP/1.0") throw new HttpException(version.StartsWith("HTTP/", StringComparison.Ordinal) ? 505 : 400);
            string target = parts[1];
            if (target.Length == 0 || target[0] != '/' || target.Any(c => c < 0x21 || c > 0x7e)) throw new HttpException(400);

            HttpRequest request = new HttpRequest();
            request.Method = parts[0];
            int question = target.IndexOf('?');
            request.Path = question < 0 ? target : target.Substring(0, question);
            request.Query = question < 0 ? "" : target.Substring(question + 1);

            foreach (string line in lines.Skip(1))
            {
                int colon = line.IndexOf(':');
                string name = colon > 0 ? line.Substring(0, colon) : null;
                if (name == null || name.IndexOf(' ') >= 0 || name.IndexOf('\t') >= 0) throw new HttpException(400);
                string value = line.Substring(colon + 1).Trim(' ', '\t');
                string previous;
                if (!request.Headers.TryGetValue(name, out previous)) request.Headers[name] = value;
                else if (name.Equals("Host", StringComparison.OrdinalIgnoreCase)) throw new HttpException(400);
                else if (!name.Equals("Content-Length", StringComparison.OrdinalIgnoreCase)) request.Headers[name] = previous + ", " + value;
                else if (previous != value) throw new HttpException(400);
            }

            string connection = (request.Header("Connection") ?? "").ToLowerInvariant();
            request.KeepAlive = version == "HTTP/1.1" && !connection.Contains("close");
            return request;
        }

        private void ReadBody(HttpRequest request)
        {
            if (request.Header("Transfer-Encoding") != null) throw new HttpException(501);
            string declared = request.Header("Content-Length");
            if (declared == null) return;
            long length;
            if (!long.TryParse(declared, NumberStyles.None, CultureInfo.InvariantCulture, out length)) throw new HttpException(400);
            if (length > MaxBodyBytes) throw new HttpException(413);
            if (length == 0) return;
            if (string.Equals(request.Header("Expect"), "100-continue", StringComparison.OrdinalIgnoreCase))
            {
                byte[] proceed = Encoding.ASCII.GetBytes("HTTP/1.1 100 Continue\r\n\r\n");
                _stream.Write(proceed, 0, proceed.Length);
            }

            byte[] body = new byte[length];
            int have = (int)Math.Min(length, _end - _start);
            Buffer.BlockCopy(_buffer, _start, body, 0, have);
            _start += have;
            while (have < body.Length)
            {
                int read = _stream.Read(body, have, body.Length - have);
                if (read == 0) throw new EndOfStreamException();
                have += read;
            }
            request.Body = body;
        }
    }
}
