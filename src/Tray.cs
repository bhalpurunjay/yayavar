using System;
using System.Drawing;
using System.Threading;
using System.Windows.Forms;
using Microsoft.Win32;

namespace Yayavar
{
    internal sealed class TrayApp : ApplicationContext
    {
        private readonly Controller _controller;
        private readonly Browser _browser;
        private readonly Control _dispatcher = new Control();
        private readonly ManualResetEvent _stopListening = new ManualResetEvent(false);
        private readonly NotifyIcon _tray = new NotifyIcon();
        private readonly ContextMenu _menu;
        private readonly MenuItem _awakeItem;
        private readonly MenuItem _screenItem;
        private readonly IntPtr _litHandle;
        private readonly IntPtr _bankedHandle;
        private readonly Icon _lit;
        private readonly Icon _banked;
        private bool _quitting;
        private bool _disposed;

        public TrayApp(Controller controller, Browser browser)
        {
            _controller = controller;
            _browser = browser;
            IntPtr handle = _dispatcher.Handle; // create the window that marshals calls onto this thread

            int size = SystemInformation.SmallIconSize.Width;
            _litHandle = FlameIcon.CreateHandle(size, true);
            _bankedHandle = FlameIcon.CreateHandle(size, false);
            _lit = Icon.FromHandle(_litHandle);
            _banked = Icon.FromHandle(_bankedHandle);

            MenuItem open = new MenuItem("Open Yayavar", delegate { OpenWindow(); });
            open.DefaultItem = true;
            _awakeItem = new MenuItem("Akhand Dhuni (keep awake)", delegate { _controller.SetAwake(!_controller.Awake); });
            _screenItem = new MenuItem("Keep screen on while open", delegate { _controller.SetKeepScreenOn(!_controller.KeepScreenOn); });
            MenuItem quit = new MenuItem("Quit", delegate { Quit("tray menu"); });
            _menu = new ContextMenu(new[] { open, _awakeItem, _screenItem, new MenuItem("-"), quit });
            _menu.Popup += delegate { Refresh(); };

            _tray.ContextMenu = _menu;
            _tray.DoubleClick += delegate { OpenWindow(); };
            _tray.BalloonTipClicked += delegate { OpenWindow(); };
            Refresh();
            _tray.Visible = true;

            _controller.Changed += delegate { Post(Refresh); };
            _controller.Noticed += notice => Post(delegate { Show(notice); });
            _controller.QuitRequested += reason => Post(delegate { Quit(reason); });
            SystemEvents.PowerModeChanged += OnPowerModeChanged;
            SystemEvents.SessionSwitch += OnSessionSwitch;
            SystemEvents.SessionEnded += OnSessionEnded;
        }

        /// <summary>Waits for the signals a second launch or "--quit" sends.</summary>
        public void Listen(WaitHandle open, WaitHandle quit)
        {
            Thread listener = new Thread(delegate()
            {
                WaitHandle[] signals = { _stopListening, open, quit };
                while (true)
                {
                    int signal = WaitHandle.WaitAny(signals);
                    if (signal == 0) return;
                    if (signal == 1) Post(OpenWindow);
                    else Post(delegate { Quit("--quit"); });
                }
            });
            listener.IsBackground = true;
            listener.Start();
        }

        public void OpenWindow()
        {
            if (_quitting) return;
            try
            {
                _browser.Open();
            }
            catch (Exception ex)
            {
                Log.Write("could not open a window: " + ex.Message);
                _tray.ShowBalloonTip(10000, "Yayavar", "Could not open a window: " + ex.Message, ToolTipIcon.Warning);
            }
        }

        protected override void Dispose(bool disposing)
        {
            // Called by both the message loop and "using", so only clean up once.
            if (disposing && !_disposed)
            {
                _disposed = true;
                SystemEvents.PowerModeChanged -= OnPowerModeChanged;
                SystemEvents.SessionSwitch -= OnSessionSwitch;
                SystemEvents.SessionEnded -= OnSessionEnded;
                _stopListening.Set();
                _tray.Visible = false;
                _tray.Dispose();
                _menu.Dispose();
                NativeMethods.DestroyIcon(_litHandle);
                NativeMethods.DestroyIcon(_bankedHandle);
                _dispatcher.Dispose();
            }
            base.Dispose(disposing);
        }

        private void Post(MethodInvoker action)
        {
            try
            {
                if (_dispatcher.IsHandleCreated) _dispatcher.BeginInvoke(action);
            }
            catch (InvalidOperationException)
            {
                // the app is shutting down
            }
        }

        private void Refresh()
        {
            if (_quitting) return;
            bool awake = _controller.Awake;
            _awakeItem.Checked = awake;
            _screenItem.Checked = _controller.KeepScreenOn;
            _tray.Icon = awake ? _lit : _banked;
            _tray.Text = awake ? "Yayavar: the Akhand Dhuni is lit" : "Yayavar: dhuni banked, laptop may sleep";
        }

        private void Show(Notice notice)
        {
            if (_quitting) return;
            string text = notice == Notice.WindowClosedWhileAwake
                ? "Yayavar is still keeping your laptop awake. Right-click the flame to quit."
                : "On battery: Yayavar keeps the laptop awake, but Windows may still sleep it a few minutes after the screen turns off.";
            Log.Write("notification: " + notice);
            _tray.ShowBalloonTip(10000, "Yayavar", text, ToolTipIcon.Info);
        }

        private void Quit(string reason)
        {
            if (_quitting) return;
            _quitting = true;
            Log.Write("quitting (" + reason + ")");
            _tray.Visible = false;
            ExitThread();
        }

        private void OnPowerModeChanged(object sender, PowerModeChangedEventArgs e)
        {
            if (e.Mode == PowerModes.Resume) _controller.Resumed();
            else if (e.Mode == PowerModes.Suspend) Log.Write("system suspending");
            else _controller.Tick();
        }

        private void OnSessionSwitch(object sender, SessionSwitchEventArgs e)
        {
            if (e.Reason == SessionSwitchReason.SessionLock) _controller.SetSessionLocked(true);
            else if (e.Reason == SessionSwitchReason.SessionUnlock) _controller.SetSessionLocked(false);
        }

        private void OnSessionEnded(object sender, SessionEndedEventArgs e)
        {
            Log.Write("Windows session ending");
            _controller.Dispose(); // release now; Windows may end the process before the loop exits
            Quit("session end");
        }
    }
}
