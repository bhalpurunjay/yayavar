using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.Diagnostics;
using System.Drawing;
using System.Linq;
using System.Threading;
using System.Windows.Forms;

namespace Yayavar
{
    /// <summary>A full-screen window on every other display, each showing a different view.</summary>
    internal sealed class ScreenSpan : IDisposable
    {
        private const uint CloseMessage = 0x0010; // WM_CLOSE
        private const uint KeepOrderAndFocus = 0x0004 | 0x0010; // SWP_NOZORDER | SWP_NOACTIVATE

        private readonly object _gate = new object();
        private readonly Browser _browser;
        private readonly List<Process> _windows = new List<Process>();
        private bool _on;

        public ScreenSpan(Browser browser)
        {
            _browser = browser;
        }

        public bool On { get { lock (_gate) return _on; } }

        /// <summary>The display the user is on keeps its window; each other display gets the next view.</summary>
        public void Open(IList<string> views, string lang)
        {
            lock (_gate)
            {
                CloseWindows();
                Screen home = Screen.FromHandle(NativeMethods.GetForegroundWindow());
                Screen[] others = Screen.AllScreens.Where(screen => screen.DeviceName != home.DeviceName)
                    .OrderBy(screen => screen.Bounds.X).ThenBy(screen => screen.Bounds.Y).ToArray();
                List<KeyValuePair<Process, Screen>> opened = new List<KeyValuePair<Process, Screen>>();
                for (int i = 0; i < others.Length; i++)
                {
                    string suffix = "&screen=" + (i + 2) + "&lang=" + lang + "#" + views[i % views.Count];
                    Process window = _browser.OpenFullScreen(suffix, i + 2, others[i].Bounds);
                    if (window == null) continue;
                    _windows.Add(window);
                    opened.Add(new KeyValuePair<Process, Screen>(window, others[i]));
                }
                _on = others.Length > 0;
                Log.Write("filling " + others.Length + " more display(s)");
                Place(opened);
            }
        }

        public void Close()
        {
            lock (_gate)
            {
                CloseWindows();
                _on = false;
            }
        }

        public void Dispose()
        {
            Close();
        }

        private void CloseWindows()
        {
            foreach (Process process in _windows) Ask(process);
            foreach (Process process in _windows)
            {
                try
                {
                    if (!process.WaitForExit(2000))
                    {
                        process.Kill(); // only the browser of our own display window
                        Log.Write("a display window was slow to close; ended it");
                    }
                }
                catch (InvalidOperationException) { }
                catch (Win32Exception ex) { Log.Write("could not close a window: " + ex.Message); }
                process.Dispose();
            }
            _windows.Clear();
        }

        private static void Ask(Process process)
        {
            try
            {
                IntPtr window = WindowOf(process.Id);
                if (window != IntPtr.Zero) NativeMethods.PostMessage(window, CloseMessage, IntPtr.Zero, IntPtr.Zero);
            }
            catch (InvalidOperationException) { }
        }

        // Edge reads --window-position in scaled coordinates, which differ between displays of different
        // scaling, so any window that landed elsewhere is moved to its display.
        private static void Place(List<KeyValuePair<Process, Screen>> waiting)
        {
            Thread placer = new Thread(delegate()
            {
                DateTime until = DateTime.UtcNow.AddSeconds(10);
                while (waiting.Count > 0 && DateTime.UtcNow < until)
                {
                    Thread.Sleep(250);
                    waiting.RemoveAll(pair => Settled(pair.Key, pair.Value));
                }
            });
            placer.IsBackground = true;
            placer.Start();
        }

        private static bool Settled(Process process, Screen screen)
        {
            try
            {
                IntPtr window = WindowOf(process.Id);
                if (window == IntPtr.Zero) return process.HasExited;
                if (Screen.FromHandle(window).DeviceName == screen.DeviceName) return true;
                Rectangle bounds = screen.Bounds;
                NativeMethods.SetWindowPos(window, IntPtr.Zero, bounds.X, bounds.Y, bounds.Width, bounds.Height, KeepOrderAndFocus);
                return false;
            }
            catch (InvalidOperationException) { return true; }
        }

        private static IntPtr WindowOf(int processId)
        {
            IntPtr found = IntPtr.Zero;
            NativeMethods.EnumWindows((window, unused) =>
            {
                uint owner;
                NativeMethods.GetWindowThreadProcessId(window, out owner);
                if (owner != processId || !NativeMethods.IsWindowVisible(window)) return true;
                found = window;
                return false;
            }, IntPtr.Zero);
            return found;
        }
    }
}
