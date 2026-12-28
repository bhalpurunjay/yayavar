using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Globalization;
using System.IO;
using System.Text;
using System.Web.Script.Serialization;
using Microsoft.Win32;

namespace Yayavar
{
    internal static class AppPaths
    {
        public static readonly string App = AppDomain.CurrentDomain.BaseDirectory;
        public static readonly string Web = Path.Combine(App, "web");
        public static readonly string Data = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Yayavar");
        public static readonly string LogFile = Path.Combine(Data, "yayavar.log");
        public static readonly string SettingsFile = Path.Combine(Data, "settings.json");
        public static readonly string EdgeProfile = Path.Combine(Data, "edge");
    }

    internal static class Log
    {
        private const long MaxBytes = 1024 * 1024;
        private static readonly object Gate = new object();

        public static string Target = AppPaths.LogFile;

        public static void Write(string message)
        {
            try
            {
                lock (Gate)
                {
                    Directory.CreateDirectory(Path.GetDirectoryName(Target));
                    FileInfo file = new FileInfo(Target);
                    if (file.Exists && file.Length >= MaxBytes)
                    {
                        File.Delete(Target + ".1");
                        File.Move(Target, Target + ".1");
                    }
                    string stamp = DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss.fff", CultureInfo.InvariantCulture);
                    File.AppendAllText(Target, stamp + "  " + message + Environment.NewLine, Encoding.UTF8);
                }
            }
            catch (Exception)
            {
                // Logging must never break the app.
            }
        }
    }

    internal sealed class Settings
    {
        private readonly string _path;

        public bool KeepScreenOn = true;

        private Settings(string path)
        {
            _path = path;
        }

        public static Settings Load(string path)
        {
            Settings settings = new Settings(path);
            try
            {
                if (File.Exists(path))
                {
                    Dictionary<string, object> data = new JavaScriptSerializer().DeserializeObject(File.ReadAllText(path)) as Dictionary<string, object>;
                    object value;
                    if (data != null && data.TryGetValue("keepScreenOn", out value) && value is bool) settings.KeepScreenOn = (bool)value;
                }
            }
            catch (Exception ex)
            {
                Log.Write("settings unreadable, using defaults: " + ex.Message);
            }
            return settings;
        }

        public void Save()
        {
            try
            {
                Directory.CreateDirectory(Path.GetDirectoryName(_path));
                Dictionary<string, object> data = new Dictionary<string, object> { { "keepScreenOn", KeepScreenOn } };
                File.WriteAllText(_path, new JavaScriptSerializer().Serialize(data));
            }
            catch (Exception ex)
            {
                Log.Write("settings not saved: " + ex.Message);
            }
        }
    }

    /// <summary>Opens the UI as an Edge app window with its own profile.</summary>
    internal sealed class Browser
    {
        private readonly string _url;
        private readonly string _override;

        public Browser(int port, string token, string overridePath)
        {
            _url = "http://127.0.0.1:" + port + "/?k=" + Uri.EscapeDataString(token);
            _override = overridePath;
        }

        public void Open()
        {
            using (Start("--app=" + _url + " --user-data-dir=\"" + AppPaths.EdgeProfile
                + "\" --no-first-run --no-default-browser-check --window-size=1600,1000")) { }
            Log.Write("opening a window");
        }

        /// <summary>A full-screen window on one display, in its own profile so that Edge honours the position.</summary>
        public Process OpenFullScreen(string suffix, int screen, Rectangle bounds)
        {
            return Start("--app=\"" + _url + suffix + "\" --user-data-dir=\"" + AppPaths.EdgeProfile + "-" + screen
                + "\" --no-first-run --no-default-browser-check --disable-sync --hide-crash-restore-bubble"
                + " --window-position=" + (bounds.X + 40) + "," + (bounds.Y + 40) + " --window-size=800,600 --start-fullscreen");
        }

        private Process Start(string arguments)
        {
            string executable = _override ?? FindEdge();
            if (executable == null) throw new FileNotFoundException("Edge (msedge.exe) was not found.");
            ProcessStartInfo start = new ProcessStartInfo(executable, arguments);
            start.UseShellExecute = true; // the browser then inherits none of our socket handles
            return Process.Start(start);
        }

        private static string FindEdge()
        {
            foreach (RegistryKey hive in new[] { Registry.LocalMachine, Registry.CurrentUser })
            {
                using (RegistryKey key = hive.OpenSubKey(@"SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\msedge.exe"))
                {
                    string registered = key == null ? null : key.GetValue(null) as string;
                    if (registered != null && File.Exists(registered.Trim('"'))) return registered.Trim('"');
                }
            }
            foreach (string variable in new[] { "ProgramFiles(x86)", "ProgramFiles" })
            {
                string root = Environment.GetEnvironmentVariable(variable);
                if (root == null) continue;
                string candidate = Path.Combine(root, @"Microsoft\Edge\Application\msedge.exe");
                if (File.Exists(candidate)) return candidate;
            }
            return null;
        }
    }
}
