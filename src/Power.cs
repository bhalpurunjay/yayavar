using System;
using System.Collections.Generic;
using System.Globalization;
using System.Linq;
using System.Runtime.InteropServices;
using System.Windows.Forms;
using Microsoft.Win32;

namespace Yayavar
{
    internal sealed class PowerRequests : IPowerRequests
    {
        private readonly string _description;
        private IntPtr _request = IntPtr.Zero;
        private IntPtr _reason = IntPtr.Zero;
        private bool _system;
        private bool _execution;
        private bool _display;
        private bool _failureLogged;

        public PowerRequests() : this("Yayavar: the Akhand Dhuni is lit") { }

        public PowerRequests(string description)
        {
            _description = description;
        }

        /// <summary>True while the system is being kept awake.</summary>
        public bool Active { get { return _system; } }

        /// <summary>Takes or releases requests to match; returns true while the display is held.</summary>
        public bool Apply(bool stayAwake, bool keepDisplay)
        {
            if (!stayAwake && !keepDisplay) { Reset(); return false; }
            if (_request == IntPtr.Zero && !Create()) return false;
            Set(NativeMethods.PowerRequestType.SystemRequired, stayAwake, ref _system);
            Set(NativeMethods.PowerRequestType.ExecutionRequired, stayAwake, ref _execution);
            Set(NativeMethods.PowerRequestType.DisplayRequired, keepDisplay, ref _display);
            return _display;
        }

        public void Reset()
        {
            // Closing the request object releases everything it holds.
            if (_request != IntPtr.Zero) NativeMethods.CloseHandle(_request);
            if (_reason != IntPtr.Zero) Marshal.FreeHGlobal(_reason);
            _request = IntPtr.Zero;
            _reason = IntPtr.Zero;
            _system = _execution = _display = false;
        }

        public void Dispose()
        {
            Reset();
        }

        private bool Create()
        {
            _reason = Marshal.StringToHGlobalUni(_description);
            NativeMethods.ReasonContext context = new NativeMethods.ReasonContext();
            context.Flags = 1; // POWER_REQUEST_CONTEXT_SIMPLE_STRING
            context.SimpleReasonString = _reason;
            IntPtr handle = NativeMethods.PowerCreateRequest(ref context);
            if (handle == IntPtr.Zero || handle == new IntPtr(-1))
            {
                ReportFailure("PowerCreateRequest");
                Marshal.FreeHGlobal(_reason);
                _reason = IntPtr.Zero;
                return false;
            }
            _request = handle;
            return true;
        }

        private void Set(NativeMethods.PowerRequestType type, bool wanted, ref bool active)
        {
            if (wanted == active) return;
            bool done = wanted ? NativeMethods.PowerSetRequest(_request, type) : NativeMethods.PowerClearRequest(_request, type);
            if (done) active = wanted;
            else ReportFailure((wanted ? "PowerSetRequest " : "PowerClearRequest ") + type);
        }

        private void ReportFailure(string call)
        {
            int error = Marshal.GetLastWin32Error();
            if (_failureLogged) return;
            _failureLogged = true;
            Log.Write(call + " failed, error " + error);
        }
    }

    internal sealed class WindowsSession : ISession
    {
        public DateTime UtcNow { get { return DateTime.UtcNow; } }

        public uint LastInputTick { get { return ReadLastInput(); } }

        public int IdleSeconds { get { return (int)(unchecked(NativeMethods.GetTickCount() - ReadLastInput()) / 1000); } }

        public PowerInfo ReadPower()
        {
            PowerStatus status = SystemInformation.PowerStatus;
            float level = status.BatteryLifePercent;
            bool noBattery = (status.BatteryChargeStatus & BatteryChargeStatus.NoSystemBattery) != 0;
            PowerInfo info = new PowerInfo();
            info.OnAc = status.PowerLineStatus != PowerLineStatus.Offline;
            info.Battery = noBattery || level < 0 || level > 1 ? (int?)null : (int)Math.Round(level * 100);
            return info;
        }

        /// <summary>Shortest inactivity lock configured for this user, in seconds; 0 when there is none.</summary>
        public int LockPolicySeconds()
        {
            List<int> limits = new List<int>();
            // Device-management lock policy, in minutes.
            limits.Add(ReadInt(Registry.LocalMachine, @"SOFTWARE\Microsoft\PolicyManager\current\device\DeviceLock", "MaxInactivityTimeDeviceLock") * 60);
            // Group Policy "Interactive logon: Machine inactivity limit", in seconds.
            limits.Add(ReadInt(Registry.LocalMachine, @"SOFTWARE\Microsoft\Windows\CurrentVersion\Policies\System", "InactivityTimeoutSecs"));
            limits.Add(SecureScreenSaverSeconds(@"Software\Policies\Microsoft\Windows\Control Panel\Desktop"));
            limits.Add(SecureScreenSaverSeconds(@"Control Panel\Desktop"));
            return limits.Where(seconds => seconds > 0).DefaultIfEmpty(0).Min();
        }

        public bool DisplayRequiredByAnyone()
        {
            uint state;
            uint status = NativeMethods.CallNtPowerInformation(NativeMethods.SystemExecutionState, IntPtr.Zero, 0, out state, sizeof(uint));
            return status == 0 && (state & NativeMethods.EsDisplayRequired) != 0;
        }

        public void LockWorkstation()
        {
            if (!NativeMethods.LockWorkStation()) Log.Write("LockWorkStation failed, error " + Marshal.GetLastWin32Error());
        }

        private static uint ReadLastInput()
        {
            NativeMethods.LastInputInfo info = new NativeMethods.LastInputInfo();
            info.Size = (uint)Marshal.SizeOf(typeof(NativeMethods.LastInputInfo));
            return NativeMethods.GetLastInputInfo(ref info) ? info.Time : NativeMethods.GetTickCount();
        }

        private static int SecureScreenSaverSeconds(string key)
        {
            bool locks = ReadInt(Registry.CurrentUser, key, "ScreenSaverIsSecure") == 1
                && ReadString(Registry.CurrentUser, key, "ScreenSaveActive") != "0"
                && ReadString(Registry.CurrentUser, key, "SCRNSAVE.EXE").Length > 0;
            return locks ? ReadInt(Registry.CurrentUser, key, "ScreenSaveTimeOut") : 0;
        }

        private static int ReadInt(RegistryKey hive, string path, string name)
        {
            int value;
            return int.TryParse(ReadString(hive, path, name), out value) ? value : 0;
        }

        private static string ReadString(RegistryKey hive, string path, string name)
        {
            try
            {
                using (RegistryKey key = hive.OpenSubKey(path))
                {
                    object value = key == null ? null : key.GetValue(name);
                    return value == null ? "" : Convert.ToString(value, CultureInfo.InvariantCulture);
                }
            }
            catch (Exception)
            {
                return "";
            }
        }
    }
}
