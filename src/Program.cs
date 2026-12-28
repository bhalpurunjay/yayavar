using System;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Net.Sockets;
using System.Reflection;
using System.Security.Cryptography;
using System.Threading;
using System.Windows.Forms;

[assembly: AssemblyTitle("Yayavar")]
[assembly: AssemblyDescription("Keeps this laptop awake while it shows a living Himalaya")]
[assembly: AssemblyProduct("Yayavar")]
[assembly: AssemblyVersion("1.0.0.0")]
[assembly: AssemblyFileVersion("1.0.0.0")]
[assembly: AssemblyInformationalVersion("1.0.0")]

namespace Yayavar
{
    internal sealed class Options
    {
        public int? Port; // --port; null means the default port
        public string Token;
        public bool NoWindow;
        public bool Quit;
        public bool Mcp;
        public string Browser; // testing: launch this instead of Edge
        public string ExportIcon;

        public static Options Parse(string[] args)
        {
            Options options = new Options();
            for (int i = 0; i < args.Length; i++)
            {
                string value = i + 1 < args.Length ? args[i + 1] : null;
                switch (args[i].ToLowerInvariant())
                {
                    case "--no-window": options.NoWindow = true; break;
                    case "--quit": options.Quit = true; break;
                    case "--mcp": options.Mcp = true; break;
                    case "--port":
                        int port;
                        if (int.TryParse(value, out port) && port >= 0 && port <= 65535) { options.Port = port; i++; }
                        break;
                    case "--token": if (!string.IsNullOrEmpty(value)) { options.Token = value; i++; } break;
                    case "--browser": if (value != null) { options.Browser = value; i++; } break;
                    case "--export-icon": if (value != null) { options.ExportIcon = value; i++; } break;
                }
            }
            return options;
        }
    }

    internal static class Program
    {
        private const string SingletonName = @"Local\YayavarSingleton";
        private const string OpenSignalName = @"Local\YayavarOpen";
        private const string QuitSignalName = @"Local\YayavarQuit";
        private const int DefaultPort = 41108;

        [STAThread]
        private static int Main(string[] args)
        {
            Options options = Options.Parse(args);
            if (options.ExportIcon != null)
            {
                FlameIcon.SaveIco(Path.GetFullPath(options.ExportIcon));
                return 0;
            }
            // No single-instance mutex, server, tray or window: it only speaks over stdin and stdout.
            if (options.Mcp) return McpServer.Run();
            using (Mutex singleton = new Mutex(false, SingletonName))
            {
                if (!Acquire(singleton, 0)) return options.Quit ? QuitRunning(singleton) : SignalRunning();
                try { return options.Quit ? 0 : Run(options); }
                finally { singleton.ReleaseMutex(); }
            }
        }

        private static int Run(Options options)
        {
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            Application.SetUnhandledExceptionMode(UnhandledExceptionMode.CatchException);
            Application.ThreadException += (sender, e) => Log.Write("ui error: " + e.Exception);
            AppDomain.CurrentDomain.UnhandledException += (sender, e) => Log.Write("fatal: " + e.ExceptionObject);

            using (EventWaitHandle open = new EventWaitHandle(false, EventResetMode.AutoReset, OpenSignalName))
            using (EventWaitHandle quit = new EventWaitHandle(false, EventResetMode.AutoReset, QuitSignalName))
            {
                quit.Reset();
                string token = options.Token ?? NewToken();
                Settings settings = Settings.Load(AppPaths.SettingsFile);
                using (Controller controller = new Controller(settings, new PowerRequests(), new WindowsSession(), Application.ProductVersion))
                {
                    Api api = new Api(controller, token, Path.Combine(AppPaths.Web, "themes"));
                    using (WebServer server = new WebServer(api, AppPaths.Web))
                    {
                        SocketException failure = Listen(server, options.Port);
                        if (failure != null)
                        {
                            if (!options.NoWindow) MessageBox.Show("Yayavar could not start: " + failure.Message, "Yayavar");
                            return 2;
                        }
                        Log.Write("Yayavar " + Application.ProductVersion + " started (pid " + Process.GetCurrentProcess().Id + "), serving 127.0.0.1:" + server.Port);
                        Browser browser = new Browser(server.Port, token, options.Browser);
                        using (ScreenSpan span = new ScreenSpan(browser))
                        using (TrayApp tray = new TrayApp(controller, browser))
                        {
                            api.Span = span;
                            tray.Listen(open, quit);
                            controller.Start();
                            if (!options.NoWindow) tray.OpenWindow();
                            Application.Run(tray);
                        }
                    }
                }
            }
            Log.Write("stopped");
            return 0;
        }

        // The UI's saved settings belong to its origin, port included, so the port stays the same between
        // launches; only when the default is unavailable is a random one used. --port is used as given.
        private static SocketException Listen(WebServer server, int? requested)
        {
            SocketException failure = null;
            foreach (int port in requested.HasValue ? new[] { requested.Value } : new[] { DefaultPort, 0 })
            {
                try
                {
                    server.Start(port);
                    return null;
                }
                catch (SocketException ex)
                {
                    Log.Write("could not listen on port " + port + ": " + ex.Message);
                    failure = ex;
                }
            }
            return failure;
        }

        private static int SignalRunning()
        {
            NativeMethods.AllowSetForegroundWindow(-1); // let the running instance bring its window forward
            using (EventWaitHandle open = FindSignal(OpenSignalName))
            {
                if (open == null) return 1;
                open.Set();
                return 0;
            }
        }

        private static int QuitRunning(Mutex singleton)
        {
            Process current = Process.GetCurrentProcess();
            // MCP servers belong to their clients and keep running.
            Process[] others = Process.GetProcessesByName(current.ProcessName)
                .Where(p => p.Id != current.Id && p.SessionId == current.SessionId && !McpServer.IsServing(p.Id)).ToArray();
            using (EventWaitHandle quit = FindSignal(QuitSignalName))
            {
                if (quit == null) return 1;
                quit.Set();
            }
            if (!Acquire(singleton, 10000)) return 1;
            singleton.ReleaseMutex();
            // Wait for the process itself so build.cmd can overwrite the exe.
            return others.All(p => p.WaitForExit(10000)) ? 0 : 1;
        }

        private static EventWaitHandle FindSignal(string name)
        {
            for (int attempt = 0; attempt < 30; attempt++)
            {
                EventWaitHandle signal;
                if (EventWaitHandle.TryOpenExisting(name, out signal)) return signal;
                Thread.Sleep(100); // the first instance may still be starting
            }
            return null;
        }

        private static bool Acquire(Mutex mutex, int milliseconds)
        {
            try { return mutex.WaitOne(milliseconds); }
            catch (AbandonedMutexException) { return true; }
        }

        private static string NewToken()
        {
            byte[] bytes = new byte[32];
            using (RNGCryptoServiceProvider random = new RNGCryptoServiceProvider()) random.GetBytes(bytes);
            return BitConverter.ToString(bytes).Replace("-", "").ToLowerInvariant();
        }
    }
}
