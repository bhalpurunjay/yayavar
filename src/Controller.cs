using System;
using System.Collections.Generic;
using System.Globalization;
using System.Threading;

namespace Yayavar
{
    internal enum Notice { WindowClosedWhileAwake, OnBattery }

    internal struct PowerInfo
    {
        public bool OnAc;
        public int? Battery;
    }

    internal interface IPowerRequests : IDisposable
    {
        bool Apply(bool stayAwake, bool keepDisplay);
        void Reset();
    }

    internal interface ISession
    {
        DateTime UtcNow { get; }
        uint LastInputTick { get; }
        int IdleSeconds { get; }
        PowerInfo ReadPower();
        int LockPolicySeconds();
        bool DisplayRequiredByAnyone();
        void LockWorkstation();
    }

    /// <summary>Owns the launcher state and turns it into power requests.</summary>
    internal sealed class Controller : IDisposable
    {
        private const int WindowGraceSeconds = 10;
        private const int ReleaseBeforeLockSeconds = 5;
        private const int LockBeforeLimitSeconds = 3;
        private const int SuspendedGapSeconds = 10;
        private const int RefreshAfterIdleSeconds = 180;

        private readonly object _gate = new object();
        private readonly List<EventWaitHandle> _listeners = new List<EventWaitHandle>();
        private readonly Settings _settings;
        private readonly IPowerRequests _power;
        private readonly ISession _session;
        private readonly string _version;
        private Timer _timer;
        private bool _disposed;
        private string _snapshot;

        private bool _awake = true;
        private DateTimeOffset? _awakeSince;
        private bool _screenHeld;
        private bool _onAc = true;
        private int? _battery;
        private int _windows;
        private DateTime _lastWindowClosed = DateTime.MinValue;
        private bool _windowPresent;
        private bool _closeNoticeShown;
        private bool _wasAwakeOnBattery;
        private bool _locked;
        private uint _lastInput;
        private int _lastIdle;
        private bool _heldSinceInput;
        private bool _lockDecided;
        private int _lockPolicy;
        private DateTime _lockPolicyReadAt = DateTime.MinValue;
        private DateTime _lastUpdate = DateTime.MinValue;

        public Controller(Settings settings, IPowerRequests power, ISession session, string version)
        {
            _settings = settings;
            _power = power;
            _session = session;
            _version = version;
            _awakeSince = LocalNow();
        }

        public event Action Changed;
        public event Action<Notice> Noticed;
        public event Action<string> QuitRequested;

        public bool Awake { get { lock (_gate) return _awake; } }

        public bool KeepScreenOn { get { lock (_gate) return _settings.KeepScreenOn; } }

        public void Start()
        {
            _timer = new Timer(delegate { SafeTick(); }, null, 0, 1000);
        }

        public void SetAwake(bool awake)
        {
            lock (_gate)
            {
                if (_awake == awake) return;
                _awake = awake;
                _awakeSince = awake ? LocalNow() : (DateTimeOffset?)null;
                Log.Write(awake ? "akhand dhuni lit: keeping the laptop awake" : "dhuni banked: normal sleep settings apply");
            }
            Tick();
        }

        public void SetKeepScreenOn(bool keep)
        {
            lock (_gate)
            {
                if (_settings.KeepScreenOn == keep) return;
                _settings.KeepScreenOn = keep;
                _settings.Save();
                Log.Write("keep screen on: " + (keep ? "on" : "off"));
            }
            Tick();
        }

        public void WindowOpened()
        {
            lock (_gate)
            {
                _windows++;
                Log.Write("window connected (" + _windows + " open)");
            }
            Tick();
        }

        public void WindowClosed()
        {
            lock (_gate)
            {
                _windows = Math.Max(0, _windows - 1);
                if (_windows == 0) _lastWindowClosed = _session.UtcNow;
                Log.Write("window disconnected (" + _windows + " open)");
            }
            Tick();
        }

        public void SetSessionLocked(bool locked)
        {
            lock (_gate)
            {
                _locked = locked;
                Log.Write(locked ? "session locked" : "session unlocked");
                if (!locked) _power.Reset();
            }
            Tick();
        }

        public void Resumed()
        {
            lock (_gate)
            {
                Log.Write("resumed from sleep");
                _power.Reset();
            }
            Tick();
        }

        public void RequestQuit(string reason)
        {
            Action<string> handler = QuitRequested;
            if (handler != null) handler(reason);
        }

        public void AddListener(EventWaitHandle listener)
        {
            lock (_gate) _listeners.Add(listener);
        }

        public void RemoveListener(EventWaitHandle listener)
        {
            lock (_gate) _listeners.Remove(listener);
        }

        /// <summary>Sends the current state to every window again.</summary>
        public void Broadcast()
        {
            lock (_gate) foreach (EventWaitHandle listener in _listeners) listener.Set();
        }

        public Dictionary<string, object> State()
        {
            lock (_gate)
            {
                return new Dictionary<string, object>
                {
                    { "app", "Yayavar" },
                    { "version", _version },
                    { "awake", _awake },
                    { "keepScreenOn", _settings.KeepScreenOn },
                    { "screenHeld", _screenHeld },
                    { "onAc", _onAc },
                    { "battery", _battery },
                    { "awakeSince", _awakeSince.HasValue ? _awakeSince.Value.ToString("yyyy-MM-dd'T'HH:mm:sszzz", CultureInfo.InvariantCulture) : null },
                    { "windows", _windows }
                };
            }
        }

        public void Tick()
        {
            List<Notice> notices = new List<Notice>();
            bool changed = false;
            lock (_gate)
            {
                if (_disposed) return;
                Update(notices);
                string snapshot = string.Join("|", _awake, _settings.KeepScreenOn, _screenHeld, _onAc, _battery, _awakeSince, _windows);
                if (snapshot != _snapshot)
                {
                    _snapshot = snapshot;
                    changed = true;
                    foreach (EventWaitHandle listener in _listeners) listener.Set();
                }
            }
            Action onChanged = Changed;
            if (changed && onChanged != null) onChanged();
            Action<Notice> onNotice = Noticed;
            if (onNotice != null) foreach (Notice notice in notices) onNotice(notice);
        }

        public void Dispose()
        {
            lock (_gate)
            {
                if (_disposed) return;
                _disposed = true;
                if (_timer != null) _timer.Dispose();
                _power.Dispose();
                _screenHeld = false;
                Log.Write("power requests released");
            }
        }

        private void SafeTick()
        {
            try { Tick(); }
            catch (Exception ex) { Log.Write("tick failed: " + ex); }
        }

        private DateTimeOffset LocalNow()
        {
            return new DateTimeOffset(_session.UtcNow).ToLocalTime();
        }

        private void Update(List<Notice> notices)
        {
            DateTime now = _session.UtcNow;
            // Modern Standby does not always raise a resume event, so also spot a pause in our own ticks.
            if (_lastUpdate != DateTime.MinValue && (now - _lastUpdate).TotalSeconds > SuspendedGapSeconds)
            {
                Log.Write("was paused for " + (int)(now - _lastUpdate).TotalSeconds + " s (sleep or standby); taking power requests afresh");
                _power.Reset();
            }
            _lastUpdate = now;

            PowerInfo power = _session.ReadPower();
            if (power.OnAc != _onAc)
            {
                Log.Write(power.OnAc ? "plugged in" : "running on battery");
                _power.Reset(); // Windows may have dropped requests on battery; take them afresh.
            }
            _onAc = power.OnAc;
            _battery = power.Battery;

            uint input = _session.LastInputTick;
            int idle = _session.IdleSeconds;
            if (input != _lastInput)
            {
                if (_lastIdle >= RefreshAfterIdleSeconds) _power.Reset();
                _lastInput = input;
                _heldSinceInput = false;
                _lockDecided = false;
            }
            _lastIdle = idle;

            bool present = _windows > 0 || (now - _lastWindowClosed).TotalSeconds < WindowGraceSeconds;
            if (_windowPresent && !present && _awake && !_closeNoticeShown)
            {
                _closeNoticeShown = true;
                notices.Add(Notice.WindowClosedWhileAwake);
            }
            _windowPresent = present;

            bool awakeOnBattery = _awake && !_onAc;
            if (awakeOnBattery && !_wasAwakeOnBattery) notices.Add(Notice.OnBattery);
            _wasAwakeOnBattery = awakeOnBattery;

            if (Math.Abs((now - _lockPolicyReadAt).TotalSeconds) >= 60)
            {
                int seconds = _session.LockPolicySeconds();
                if (seconds != _lockPolicy) Log.Write("inactivity lock policy: " + (seconds > 0 ? seconds + " s" : "none"));
                _lockPolicy = seconds;
                _lockPolicyReadAt = now;
            }

            // A display request can also stop Windows' inactivity lock, so let go just before the lock is due.
            bool lockDue = _lockPolicy > 0 && idle >= _lockPolicy - ReleaseBeforeLockSeconds;
            bool held = _power.Apply(_awake, _awake && _settings.KeepScreenOn && present && !_locked && !lockDue);
            if (held != _screenHeld) Log.Write(held ? "screen held on" : lockDue ? "screen released: inactivity lock is due" : "screen released");
            _screenHeld = held;
            if (held) _heldSinceInput = true;

            // Having held the screen in this idle spell, lock it ourselves so the policy is met on time,
            // unless another app (a call, a video) is asking for the display itself. Acting a few seconds
            // early matters on battery, where Windows can suspend us soon after the screen turns off.
            if (_heldSinceInput && !_lockDecided && !_locked && _lockPolicy > 0 && idle >= _lockPolicy - LockBeforeLimitSeconds)
            {
                _lockDecided = true;
                if (_session.DisplayRequiredByAnyone())
                {
                    Log.Write("inactivity lock left to Windows: another app is keeping the display on");
                }
                else
                {
                    Log.Write("locking: " + _lockPolicy + " s inactivity policy");
                    _session.LockWorkstation();
                }
            }
        }
    }
}
