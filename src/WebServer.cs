using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Net;
using System.Net.Sockets;
using System.Threading;

namespace Yayavar
{
    internal sealed class Exchange
    {
        public HttpRequest Request;
        public HttpResponse Response;
        public Socket Socket;
        public WaitHandle Stopping;
        public string[] Origins;
    }

    /// <summary>A small loopback-only HTTP server: one thread per connection.</summary>
    internal sealed class WebServer : IDisposable
    {
        private const int MaxConnections = 96;
        private const int IdleTimeoutMs = 60000;

        private readonly StaticFiles _files;
        private readonly Api _api;
        private readonly ManualResetEvent _stopping = new ManualResetEvent(false);
        private readonly HashSet<TcpClient> _clients = new HashSet<TcpClient>();
        private TcpListener _listener;
        private string[] _hosts;
        private string[] _origins;

        public WebServer(Api api, string webRoot)
        {
            _api = api;
            _files = new StaticFiles(webRoot);
        }

        public int Port { get; private set; }

        public void Start(int port)
        {
            TcpListener listener = new TcpListener(IPAddress.Loopback, port);
            listener.ExclusiveAddressUse = true;
            listener.Start();
            _listener = listener;
            Port = ((IPEndPoint)listener.LocalEndpoint).Port;
            _hosts = new[] { "127.0.0.1:" + Port, "localhost:" + Port };
            _origins = _hosts.Select(host => "http://" + host).ToArray();
            Thread accept = new Thread(AcceptLoop);
            accept.IsBackground = true;
            accept.Start();
        }

        public void Dispose()
        {
            if (_listener == null) return;
            _stopping.Set();
            _listener.Stop();
            _listener = null;
            // Give in-flight responses (such as /api/quit) a moment before closing.
            for (int i = 0; i < 10 && ActiveCount() > 0; i++) Thread.Sleep(50);
            lock (_clients)
            {
                foreach (TcpClient client in _clients) client.Close();
            }
        }

        private int ActiveCount()
        {
            lock (_clients) return _clients.Count;
        }

        private void AcceptLoop()
        {
            TcpListener listener = _listener;
            while (!_stopping.WaitOne(0))
            {
                TcpClient client;
                try { client = listener.AcceptTcpClient(); }
                catch (ObjectDisposedException) { return; }
                catch (InvalidOperationException) { return; }
                catch (SocketException) { Thread.Sleep(100); continue; }

                lock (_clients)
                {
                    if (_clients.Count >= MaxConnections) { client.Close(); continue; }
                    _clients.Add(client);
                }
                Thread worker = new Thread(Serve, 256 * 1024);
                worker.IsBackground = true;
                worker.Start(client);
            }
        }

        private void Serve(object state)
        {
            TcpClient client = (TcpClient)state;
            try
            {
                client.NoDelay = true;
                using (NetworkStream stream = client.GetStream())
                {
                    stream.ReadTimeout = IdleTimeoutMs;
                    stream.WriteTimeout = 30000;
                    RequestReader reader = new RequestReader(stream);
                    bool more = true;
                    while (more && !_stopping.WaitOne(0))
                    {
                        HttpRequest request;
                        try { request = reader.Read(); }
                        catch (HttpException ex) { Reject(client.Client, stream, ex.Status); return; }
                        if (request == null) return;
                        more = Dispatch(request, client.Client, stream);
                    }
                }
            }
            catch (IOException) { }
            catch (SocketException) { }
            catch (ObjectDisposedException) { }
            catch (Exception ex) { Log.Write("connection failed: " + ex.GetType().Name + ": " + ex.Message); }
            finally
            {
                lock (_clients) _clients.Remove(client);
                client.Close();
            }
        }

        private static void Reject(Socket socket, NetworkStream stream, int status)
        {
            new HttpResponse(stream).Text(status, "Request rejected");
            // Drain briefly so closing does not reset the connection before the client reads the reply.
            socket.Shutdown(SocketShutdown.Send);
            stream.ReadTimeout = 500;
            byte[] sink = new byte[4096];
            for (int i = 0; i < 32 && stream.Read(sink, 0, sink.Length) > 0; i++) { }
        }

        private bool Dispatch(HttpRequest request, Socket socket, Stream stream)
        {
            HttpResponse response = new HttpResponse(stream);
            response.KeepAlive = request.KeepAlive;
            response.HeadOnly = request.Method == "HEAD";
            try
            {
                if (request.Method != "GET" && request.Method != "HEAD" && request.Method != "POST")
                {
                    response.KeepAlive = false;
                    response.Text(405, "Method not allowed", "Allow: GET, HEAD, POST");
                }
                else if (!_hosts.Contains(request.Header("Host"), StringComparer.OrdinalIgnoreCase))
                {
                    response.KeepAlive = false;
                    response.Text(403, "Forbidden host");
                }
                else if (request.Path == "/api" || request.Path.StartsWith("/api/", StringComparison.Ordinal))
                {
                    _api.Handle(new Exchange { Request = request, Response = response, Socket = socket, Stopping = _stopping, Origins = _origins });
                }
                else
                {
                    _files.Serve(request, response);
                }
            }
            catch (IOException) { return false; }
            catch (Exception ex)
            {
                Log.Write(request.Method + " " + request.Path + " failed: " + ex.GetType().Name + ": " + ex.Message);
                if (response.Started) return false;
                response.KeepAlive = false;
                response.Text(500, "Internal error");
            }
            return response.KeepAlive;
        }
    }
}
