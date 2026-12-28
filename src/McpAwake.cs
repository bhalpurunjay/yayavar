using System;
using System.Collections.Generic;
using System.Globalization;
using System.Linq;
using System.Threading;

namespace Yayavar
{
    /// <summary>The keep-awake an MCP server holds for its client: the system only, never the display.</summary>
    internal sealed class AwakeHold : IDisposable
    {
        private const string Plugged = "Only the system is held: the screen can still turn off and lock. "
            + "Closing the lid or pressing the power button still sleeps the laptop.";
        private const string OnBattery = "On battery: Windows drops this request a few minutes after the sleep timeout, "
            + "so the laptop can still sleep. Closing the lid or pressing the power button also sleeps it.";

        private readonly object _gate = new object();
        private readonly WindowsSession _session = new WindowsSession();
        private readonly Timer _timer;
        private PowerRequests _request;
        private DateTime _until;
        private DateTime _lastTick;
        private bool _onAc;
        private string _reason;

        public AwakeHold()
        {
            _timer = new Timer(delegate { Tick(); }, null, 1000, 1000);
        }

        public Dictionary<string, object> Start(int minutes, string reason)
        {
            lock (_gate)
            {
                Release("replaced");
                string clean = string.IsNullOrWhiteSpace(reason) ? null : new string(reason.Trim().Select(c => char.IsControl(c) ? ' ' : c).ToArray());
                PowerRequests request = new PowerRequests("Yayavar: awake for an agent" + (clean == null ? "" : " (" + clean + ")"));
                request.Apply(true, false);
                if (!request.Active)
                {
                    request.Dispose();
                    throw new ToolException("Windows did not accept the keep-awake request.");
                }
                _request = request;
                _reason = clean;
                _until = DateTime.UtcNow.AddMinutes(minutes);
                _lastTick = DateTime.UtcNow;
                _onAc = _session.ReadPower().OnAc;
                Log.Write("mcp: keeping the laptop awake for " + minutes + " min");
                return Status();
            }
        }

        public Dictionary<string, object> Stop()
        {
            lock (_gate)
            {
                bool released = _request != null;
                Release("allow_sleep");
                Dictionary<string, object> status = Status();
                status["released"] = released;
                return status;
            }
        }

        public Dictionary<string, object> Status()
        {
            lock (_gate)
            {
                Expire();
                PowerInfo power = _session.ReadPower();
                Dictionary<string, object> status = new Dictionary<string, object> { { "awake", _request != null }, { "onBattery", !power.OnAc } };
                if (power.Battery != null) status["batteryPercent"] = power.Battery;
                if (_request == null)
                {
                    status["note"] = "This server is not keeping the laptop awake.";
                    return status;
                }
                status["until"] = new DateTimeOffset(_until).ToLocalTime().ToString("yyyy-MM-dd'T'HH:mm:sszzz", CultureInfo.InvariantCulture);
                status["minutesLeft"] = (int)Math.Ceiling((_until - DateTime.UtcNow).TotalMinutes);
                if (_reason != null) status["reason"] = _reason;
                status["note"] = power.OnAc ? Plugged : OnBattery;
                return status;
            }
        }

        public void Dispose()
        {
            _timer.Dispose();
            lock (_gate) Release("disconnected");
        }

        // Ends on time and takes the request again after sleep or a power-source change.
        private void Tick()
        {
            try
            {
                lock (_gate)
                {
                    Expire();
                    if (_request == null) return;
                    DateTime now = DateTime.UtcNow;
                    bool onAc = _session.ReadPower().OnAc;
                    if (onAc != _onAc || (now - _lastTick).TotalSeconds > 10)
                    {
                        _request.Reset();
                        _request.Apply(true, false);
                    }
                    _onAc = onAc;
                    _lastTick = now;
                }
            }
            catch (Exception ex)
            {
                Log.Write("mcp: tick failed: " + ex.Message);
            }
        }

        private void Expire()
        {
            if (_request != null && DateTime.UtcNow >= _until) Release("expired");
        }

        private void Release(string why)
        {
            if (_request == null) return;
            _request.Dispose();
            _request = null;
            Log.Write("mcp: keep-awake released (" + why + ")");
        }
    }
}
