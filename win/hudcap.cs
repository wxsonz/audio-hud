// hudcap: the Windows side of audio-hud (what pw-record + pactl are on Linux).
// Built by the C# compiler that ships with Windows (C# 5 / .NET Framework 4.8): win\setup.ps1 compiles it.
//   hudcap capture                  what plays on the default output (WASAPI loopback) -> raw f32 stereo 48 kHz on stdout
//   hudcap capture include <pid>    only that process tree (process loopback, Windows 10 2004+)
//   hudcap capture exclude <pid>    everything except that process tree
//   hudcap apps                     once a second, one JSON line: default output device + its audio sessions
//   hudcap win <info|clip|min|max|close|drag>   the HUD's Edge window (title "audio-hud"): our own slim title bar
//     clip: Edge draws its title bar inside the window, so the window is shown only from the page down (a window
//     region), re-applied whenever Edge resets it; runs until the window closes
// While nothing plays, loopback delivers no packets; the stream is kept on the wall clock with silence.
using System;
using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;

namespace AudioHud {
  [ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")] class MMDeviceEnumeratorCo { }

  [ComImport, Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IMMDeviceEnumerator {
    void EnumAudioEndpoints(int dataFlow, int stateMask, out IntPtr devices);
    void GetDefaultAudioEndpoint(int dataFlow, int role, out IMMDevice device);
  }

  [ComImport, Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IMMDevice {
    void Activate(ref Guid iid, int clsCtx, IntPtr activationParams, [MarshalAs(UnmanagedType.IUnknown)] out object iface);
    void OpenPropertyStore(int access, out IPropertyStore store);
    void GetId([MarshalAs(UnmanagedType.LPWStr)] out string id);
    void GetState(out int state);
  }

  [StructLayout(LayoutKind.Sequential)] struct PropertyKey { public Guid fmtid; public int pid; }
  [StructLayout(LayoutKind.Sequential)] struct PropVariant { public ushort vt; public ushort r1, r2, r3; public IntPtr p; public IntPtr p2; }

  [ComImport, Guid("886d8eeb-8cf2-4446-8d02-cdba1dbdcf99"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IPropertyStore {
    void GetCount(out int count);
    void GetAt(int i, out PropertyKey key);
    void GetValue(ref PropertyKey key, out PropVariant value);
  }

  [ComImport, Guid("1CB9AD4C-DBFA-4c32-B178-C2F568A703B2"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IAudioClient {
    void Initialize(int shareMode, uint streamFlags, long bufferDuration, long periodicity, IntPtr format, IntPtr sessionGuid);
    void GetBufferSize(out uint frames);
    void GetStreamLatency(out long latency);
    void GetCurrentPadding(out uint frames);
    void IsFormatSupported(int shareMode, IntPtr format, out IntPtr closest);
    void GetMixFormat(out IntPtr format);
    void GetDevicePeriod(out long defaultPeriod, out long minimumPeriod);
    void Start();
    void Stop();
    void Reset();
    void SetEventHandle(IntPtr handle);
    void GetService(ref Guid iid, [MarshalAs(UnmanagedType.IUnknown)] out object service);
  }

  [ComImport, Guid("C8ADBD64-E71E-48a0-A4DE-185C395CD317"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IAudioCaptureClient {
    void GetBuffer(out IntPtr data, out uint frames, out uint flags, out ulong devicePosition, out ulong qpcPosition);
    void ReleaseBuffer(uint frames);
    void GetNextPacketSize(out uint frames);
  }

  [ComImport, Guid("77AA99A0-1BD6-484F-8BC7-2C654C9A9B6F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IAudioSessionManager2 {
    void GetAudioSessionControl(IntPtr sessionGuid, int flags, out IntPtr control);
    void GetSimpleAudioVolume(IntPtr sessionGuid, int flags, out IntPtr volume);
    void GetSessionEnumerator(out IAudioSessionEnumerator sessions);
  }

  [ComImport, Guid("E2F5BB11-0570-40CA-ACDD-3AA01277DEE8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IAudioSessionEnumerator {
    void GetCount(out int count);
    void GetSession(int i, out IAudioSessionControl2 session);
  }

  [ComImport, Guid("bfb7ff88-7239-4fc9-8fa2-07c950be9c6d"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IAudioSessionControl2 {
    void GetState(out int state);
    void GetDisplayName([MarshalAs(UnmanagedType.LPWStr)] out string name);
    void SetDisplayName([MarshalAs(UnmanagedType.LPWStr)] string name, IntPtr ctx);
    void GetIconPath([MarshalAs(UnmanagedType.LPWStr)] out string path);
    void SetIconPath([MarshalAs(UnmanagedType.LPWStr)] string path, IntPtr ctx);
    void GetGroupingParam(out Guid group);
    void SetGroupingParam(ref Guid group, IntPtr ctx);
    void RegisterAudioSessionNotification(IntPtr client);
    void UnregisterAudioSessionNotification(IntPtr client);
    void GetSessionIdentifier([MarshalAs(UnmanagedType.LPWStr)] out string id);
    void GetSessionInstanceIdentifier([MarshalAs(UnmanagedType.LPWStr)] out string id);
    void GetProcessId(out uint pid);
    [PreserveSig] int IsSystemSoundsSession(); // S_OK (0) = the system sounds session
  }

  [ComImport, Guid("87CE5498-68D6-44E5-9215-6DA47EF883D8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface ISimpleAudioVolume {
    void SetMasterVolume(float level, IntPtr ctx);
    void GetMasterVolume(out float level);
    void SetMute(bool mute, IntPtr ctx);
    void GetMute(out bool mute);
  }

  [ComImport, Guid("72A22D78-CDE4-431D-B8CC-843A71199B6D"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IActivateAudioInterfaceAsyncOperation {
    void GetActivateResult(out int hr, [MarshalAs(UnmanagedType.IUnknown)] out object iface);
  }

  [ComImport, Guid("41D949AB-9862-444A-80F6-C261334DA5EB"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IActivateAudioInterfaceCompletionHandler {
    void ActivateCompleted(IActivateAudioInterfaceAsyncOperation op);
  }

  // marker: the completion arrives on a worker thread, so the handler must not be marshalled to an apartment
  [ComImport, Guid("94ea2b94-e9cc-49e0-c0ff-ee64ca8f5b90"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IAgileObject { }

  class Activation : IActivateAudioInterfaceCompletionHandler, IAgileObject {
    public readonly ManualResetEvent Done = new ManualResetEvent(false);
    public int Hr = -1;
    public object Iface;
    public void ActivateCompleted(IActivateAudioInterfaceAsyncOperation op) {
      try { op.GetActivateResult(out Hr, out Iface); } catch (COMException e) { Hr = e.ErrorCode; }
      Done.Set();
    }
  }

  // device format -> stereo float 48 kHz (only used when Windows can't convert for us)
  class Converter {
    readonly int ch, rate, bytes; readonly bool isFloat;
    double pos; float lastL, lastR; byte[] raw = new byte[0];
    public Converter(int ch, int rate, bool isFloat, int bits) { this.ch = ch; this.rate = rate; this.isFloat = isFloat; bytes = bits / 8; }
    float At(int frame, int c) {
      int o = (frame * ch + c) * bytes;
      if (isFloat) return BitConverter.ToSingle(raw, o);
      if (bytes == 2) return BitConverter.ToInt16(raw, o) / 32768f;
      if (bytes == 3) return ((raw[o] << 8 | raw[o + 1] << 16 | raw[o + 2] << 24) >> 8) / 8388608f;
      return BitConverter.ToInt32(raw, o) / 2147483648f;
    }
    // returns output frames written into outBuf
    public int Convert(IntPtr data, int frames, bool silent, ref byte[] outBuf) {
      if (ch == 2 && rate == 48000 && isFloat && bytes == 4) { // pass-through
        Grow(ref outBuf, frames * 8);
        if (silent) Array.Clear(outBuf, 0, frames * 8); else Marshal.Copy(data, outBuf, 0, frames * 8);
        return frames;
      }
      int n = frames * ch * bytes;
      if (raw.Length < n) raw = new byte[n];
      if (silent) Array.Clear(raw, 0, n); else Marshal.Copy(data, raw, 0, n);
      double step = rate / 48000.0;
      Grow(ref outBuf, (int)(frames / step + 4) * 8);
      int w = 0;
      while (pos + 1 < frames) {
        int i0 = (int)Math.Floor(pos); double u = pos - i0;
        float l0 = i0 < 0 ? lastL : At(i0, 0), r0 = i0 < 0 ? lastR : At(i0, ch > 1 ? 1 : 0);
        float l1 = At(i0 + 1, 0), r1 = At(i0 + 1, ch > 1 ? 1 : 0);
        Put(outBuf, w++, (float)(l0 + (l1 - l0) * u), (float)(r0 + (r1 - r0) * u));
        pos += step;
      }
      if (frames > 0) { lastL = At(frames - 1, 0); lastR = At(frames - 1, ch > 1 ? 1 : 0); }
      pos -= frames;
      return w;
    }
    static void Put(byte[] b, int f, float l, float r) {
      Buffer.BlockCopy(BitConverter.GetBytes(l), 0, b, f * 8, 4);
      Buffer.BlockCopy(BitConverter.GetBytes(r), 0, b, f * 8 + 4, 4);
    }
    static void Grow(ref byte[] b, int n) { if (b.Length < n) b = new byte[n]; }
  }

  [StructLayout(LayoutKind.Sequential)] struct RECT { public int l, t, r, b; }
  [StructLayout(LayoutKind.Sequential)] struct POINT { public int x, y; }

  static class Program {
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern IntPtr FindWindowW(string cls, string title);
    [DllImport("user32.dll")] static extern IntPtr GetWindowLongPtrW(IntPtr h, int i);
    [DllImport("user32.dll")] static extern IntPtr SetWindowLongPtrW(IntPtr h, int i, IntPtr v);
    [DllImport("user32.dll")] static extern bool SetWindowPos(IntPtr h, IntPtr after, int x, int y, int cx, int cy, uint flags);
    [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr h, out RECT r);
    [DllImport("user32.dll")] static extern bool GetClientRect(IntPtr h, out RECT r);
    [DllImport("user32.dll")] static extern bool ClientToScreen(IntPtr h, ref POINT p);
    [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr h, int cmd);
    [DllImport("user32.dll")] static extern bool IsZoomed(IntPtr h);
    [DllImport("user32.dll")] static extern bool PostMessageW(IntPtr h, uint msg, IntPtr w, IntPtr l);
    [DllImport("user32.dll")] static extern short GetAsyncKeyState(int vk);
    [DllImport("user32.dll")] static extern bool GetCursorPos(out POINT p);
    delegate bool EnumProc(IntPtr h, IntPtr l);
    [DllImport("user32.dll")] static extern bool EnumChildWindows(IntPtr parent, EnumProc cb, IntPtr l);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassNameW(IntPtr h, StringBuilder sb, int n);
    [DllImport("user32.dll")] static extern int SetWindowRgn(IntPtr h, IntPtr rgn, bool redraw);
    [DllImport("user32.dll")] static extern int GetWindowRgnBox(IntPtr h, out RECT r);
    [DllImport("gdi32.dll")] static extern IntPtr CreateRectRgn(int l, int t, int r, int b);
    [DllImport("user32.dll")] static extern bool IsWindow(IntPtr h);
    [DllImport("dwmapi.dll")] static extern int DwmSetWindowAttribute(IntPtr h, int attr, ref int value, int size);
    const long WS_THICKFRAME = 0x00040000;
    [StructLayout(LayoutKind.Sequential)] struct MONITORINFO { public int cb; public RECT mon, work; public int flags; }
    [DllImport("user32.dll")] static extern IntPtr MonitorFromWindow(IntPtr h, int flags);
    [DllImport("user32.dll")] static extern bool GetMonitorInfoW(IntPtr m, ref MONITORINFO mi);
    static string RectFile() { return Path.Combine(Environment.GetEnvironmentVariable("LOCALAPPDATA"), "audio-hud", "winrect.txt"); }
    // our maximize: fill the work area with Edge's hidden bar pushed above it (a real maximize would leave a gap); toggles
    static void Maximize(IntPtr h, bool toggle) {
      RECT w, v; GetWindowRect(h, out w);
      int cut = Viewport(h, out v) ? v.t - w.t : 0;
      if (IsZoomed(h)) { ShowWindow(h, 9); GetWindowRect(h, out w); }
      var mi = new MONITORINFO { cb = Marshal.SizeOf(typeof(MONITORINFO)) };
      GetMonitorInfoW(MonitorFromWindow(h, 2), ref mi);
      RECT a = mi.work;
      bool isMax = w.l == a.l && w.t == a.t - cut && w.r == a.r && w.b == a.b;
      if (isMax && toggle) {
        try {
          var p = File.ReadAllText(RectFile()).Split(',');
          SetWindowPos(h, IntPtr.Zero, int.Parse(p[0]), int.Parse(p[1]), int.Parse(p[2]), int.Parse(p[3]), SWP_NOZORDER | SWP_NOACTIVATE);
        } catch { SetWindowPos(h, IntPtr.Zero, a.l, a.b - 300, a.r - a.l, 300, SWP_NOZORDER | SWP_NOACTIVATE); }
      } else if (!isMax) {
        try { File.WriteAllText(RectFile(), w.l + "," + w.t + "," + (w.r - w.l) + "," + (w.b - w.t)); } catch { }
        SetWindowPos(h, IntPtr.Zero, a.l, a.t - cut, a.r - a.l, a.b - a.t + cut, SWP_NOZORDER | SWP_NOACTIVATE);
      }
    }
    // Windows 11 draws its own 1 px border and shadow around the whole window rect, ignoring the clip region:
    // ask it not to; if that is refused (another process's window), drop the frame styles, which removes both
    static string Unframe(IntPtr h) {
      int off = 1, none = unchecked((int)0xFFFFFFFE), square = 1;
      int a = DwmSetWindowAttribute(h, 2 /* NCRENDERING_POLICY */, ref off, 4);
      int b = DwmSetWindowAttribute(h, 34 /* BORDER_COLOR */, ref none, 4);
      int c = DwmSetWindowAttribute(h, 33 /* CORNER_PREFERENCE */, ref square, 4);
      long st = GetWindowLongPtrW(h, -16).ToInt64();
      if ((st & (WS_CAPTION | WS_THICKFRAME)) != 0) {
        SetWindowLongPtrW(h, -16, new IntPtr(st & ~(WS_CAPTION | WS_THICKFRAME)));
        SetWindowPos(h, IntPtr.Zero, 0, 0, 0, 0, 0x37 /* NOSIZE|NOMOVE|NOZORDER|NOACTIVATE|FRAMECHANGED */);
      }
      return "dwm " + a.ToString("x") + " " + b.ToString("x") + " " + c.ToString("x");
    }
    // the page's own surface inside Edge's window: its top edge is where Edge's drawn title bar ends
    static bool Viewport(IntPtr top, out RECT v) {
      RECT best = new RECT(); long area = 0;
      EnumChildWindows(top, (c, l) => {
        var sb = new StringBuilder(64); GetClassNameW(c, sb, 64);
        if (sb.ToString() == "Chrome_RenderWidgetHostHWND") {
          RECT r; GetWindowRect(c, out r);
          long a = (long)(r.r - r.l) * (r.b - r.t);
          if (a > area) { area = a; best = r; }
        }
        return true;
      }, IntPtr.Zero);
      v = best;
      return area > 0;
    }
    const int GWL_STYLE = -16;
    const long WS_CAPTION = 0x00C00000;
    const uint SWP_NOSIZE = 1, SWP_NOMOVE = 2, SWP_NOZORDER = 4, SWP_FRAMECHANGED = 0x20, SWP_NOACTIVATE = 0x10;

    static int Win(string cmd) {
      IntPtr h = IntPtr.Zero;
      for (int i = 0; i < 100 && h == IntPtr.Zero; i++) { h = FindWindowW(null, "audio-hud"); if (h == IntPtr.Zero) Thread.Sleep(100); }
      if (h == IntPtr.Zero) { Console.Error.WriteLine("hudcap: no audio-hud window"); return 1; }
      long style = GetWindowLongPtrW(h, GWL_STYLE).ToInt64();
      if (cmd == "info") {
        RECT w, c; GetWindowRect(h, out w); GetClientRect(h, out c);
        POINT o = new POINT(); ClientToScreen(h, ref o);
        Console.WriteLine("style 0x" + style.ToString("x") + " caption " + ((style & WS_CAPTION) == WS_CAPTION) +
          " window " + w.l + "," + w.t + " " + (w.r - w.l) + "x" + (w.b - w.t) + " client " + (c.r - c.l) + "x" + (c.b - c.t) +
          " client-origin " + o.x + "," + o.y);
        RECT v, box; bool vp = Viewport(h, out v); int kind = GetWindowRgnBox(h, out box);
        Console.WriteLine("viewport " + (vp ? v.l + "," + v.t + " " + (v.r - v.l) + "x" + (v.b - v.t) : "none") + " · region kind " + kind + " box " + box.l + "," + box.t + "," + box.r + "," + box.b);
        EnumChildWindows(h, (ch, lp) => { var sb = new StringBuilder(64); GetClassNameW(ch, sb, 64); RECT r; GetWindowRect(ch, out r);
          Console.WriteLine("  child " + sb + " " + r.l + "," + r.t + " " + (r.r - r.l) + "x" + (r.b - r.t)); return true; }, IntPtr.Zero);
      } else if (cmd == "unframe") {
        Console.WriteLine(Unframe(h));
      } else if (cmd == "clip") {
        if (IsZoomed(h)) Maximize(h, false); // Edge restored it maximized: make that our gap-free maximize
        Unframe(h);
        while (IsWindow(h)) {
          RECT w, v, box;
          if (GetWindowRect(h, out w) && Viewport(h, out v)) {
            int cut = v.t - w.t, ww = w.r - w.l, wh = w.b - w.t;
            int kind = GetWindowRgnBox(h, out box); // 2 = a simple rectangle is set
            bool ok = kind == 2 && box.l == 0 && box.t == cut && box.r == ww && box.b == wh;
            if (cut > 0 && cut < 200 && !ok) { Unframe(h); SetWindowRgn(h, CreateRectRgn(0, cut, ww, wh), true); }
          }
          Thread.Sleep(300);
        }
      } else if (cmd == "min") ShowWindow(h, 6);
      else if (cmd == "max") Maximize(h, true);
      else if (cmd == "close") PostMessageW(h, 0x10 /* WM_CLOSE */, IntPtr.Zero, IntPtr.Zero);
      else if (cmd == "drag") { // follow the mouse while the left button is held (started from the page's bar)
        if (IsZoomed(h)) ShowWindow(h, 9);
        POINT p0; GetCursorPos(out p0); RECT w0; GetWindowRect(h, out w0);
        while (GetAsyncKeyState(0x01) < 0) {
          POINT p; GetCursorPos(out p);
          SetWindowPos(h, IntPtr.Zero, w0.l + p.x - p0.x, w0.t + p.y - p0.y, 0, 0, SWP_NOSIZE | SWP_NOZORDER | SWP_NOACTIVATE);
          Thread.Sleep(8);
        }
      } else { Console.Error.WriteLine("hudcap win: info|clip|min|max|close|drag"); return 2; }
      return 0;
    }

    const uint LOOPBACK = 0x00020000, EVENTCALLBACK = 0x00040000, AUTOCONVERTPCM = 0x80000000, SRC_DEFAULT_QUALITY = 0x08000000;
    const int CLSCTX_ALL = 23;

    [DllImport("Mmdevapi.dll", ExactSpelling = true, PreserveSig = false)]
    static extern void ActivateAudioInterfaceAsync([MarshalAs(UnmanagedType.LPWStr)] string path,
      [MarshalAs(UnmanagedType.LPStruct)] Guid riid, IntPtr activationParams,
      IActivateAudioInterfaceCompletionHandler handler, out IActivateAudioInterfaceAsyncOperation op);
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern IntPtr CreateEventW(IntPtr attrs, bool manualReset, bool initial, string name);
    [DllImport("kernel32.dll")] static extern uint WaitForSingleObject(IntPtr handle, uint ms);

    [MTAThread]
    static int Main(string[] args) {
      try {
        string mode = args.Length > 0 ? args[0] : "";
        if (mode == "apps") { Apps(); return 0; }
        if (mode == "win" && args.Length == 2) return Win(args[1]);
        if (mode == "capture" && args.Length == 1) { CaptureSystem(); return 0; }
        if (mode == "capture" && args.Length == 3 && (args[1] == "include" || args[1] == "exclude")) {
          CaptureProcess(uint.Parse(args[2], CultureInfo.InvariantCulture), args[1] == "include"); return 0;
        }
        Console.Error.WriteLine("usage: hudcap capture [include|exclude <pid>] | hudcap apps");
        return 2;
      } catch (IOException) { return 0; } // the reader went away: normal end
      catch (Exception e) { Console.Error.WriteLine("hudcap: " + e.Message); return 1; }
    }

    static IMMDevice DefaultOutput() {
      var en = (IMMDeviceEnumerator)new MMDeviceEnumeratorCo();
      IMMDevice dev; en.GetDefaultAudioEndpoint(0 /* render */, 1 /* multimedia */, out dev);
      return dev;
    }

    static IntPtr Float48kStereo() { // WAVEFORMATEX, IEEE float
      IntPtr f = Marshal.AllocHGlobal(18);
      Marshal.WriteInt16(f, 0, 3); Marshal.WriteInt16(f, 2, 2); Marshal.WriteInt32(f, 4, 48000);
      Marshal.WriteInt32(f, 8, 48000 * 8); Marshal.WriteInt16(f, 12, 8); Marshal.WriteInt16(f, 14, 32); Marshal.WriteInt16(f, 16, 0);
      return f;
    }

    static void CaptureSystem() {
      IMMDevice dev = DefaultOutput();
      Guid iid = typeof(IAudioClient).GUID; object o;
      dev.Activate(ref iid, CLSCTX_ALL, IntPtr.Zero, out o);
      var client = (IAudioClient)o;
      try {
        client.Initialize(0, LOOPBACK | AUTOCONVERTPCM | SRC_DEFAULT_QUALITY, 1000000, 0, Float48kStereo(), IntPtr.Zero);
        Pump(client, new Converter(2, 48000, true, 32), IntPtr.Zero);
      } catch (COMException) {
        // Windows would not convert: take the device's own mix format and convert here (needs a fresh client)
        dev.Activate(ref iid, CLSCTX_ALL, IntPtr.Zero, out o);
        client = (IAudioClient)o;
        IntPtr mix; client.GetMixFormat(out mix);
        int tag = Marshal.ReadInt16(mix, 0) & 0xFFFF, ch = Marshal.ReadInt16(mix, 2), rate = Marshal.ReadInt32(mix, 4), bits = Marshal.ReadInt16(mix, 14);
        bool isFloat = tag == 3 || (tag == 0xFFFE && Marshal.ReadInt32(mix, 24) == 3);
        client.Initialize(0, LOOPBACK, 1000000, 0, mix, IntPtr.Zero);
        Pump(client, new Converter(ch, rate, isFloat, bits), IntPtr.Zero);
      }
    }

    static void CaptureProcess(uint pid, bool include) {
      IntPtr p = Marshal.AllocHGlobal(12); // AUDIOCLIENT_ACTIVATION_PARAMS: process loopback, pid, include/exclude tree
      Marshal.WriteInt32(p, 0, 1); Marshal.WriteInt32(p, 4, (int)pid); Marshal.WriteInt32(p, 8, include ? 0 : 1);
      IntPtr pv = Marshal.AllocHGlobal(24); // PROPVARIANT { VT_BLOB, cbSize, pBlobData }
      for (int i = 0; i < 24; i += 4) Marshal.WriteInt32(pv, i, 0);
      Marshal.WriteInt16(pv, 0, 65); Marshal.WriteInt32(pv, 8, 12); Marshal.WriteIntPtr(pv, 16, p);
      var act = new Activation();
      IActivateAudioInterfaceAsyncOperation op;
      ActivateAudioInterfaceAsync("VAD\\Process_Loopback", typeof(IAudioClient).GUID, pv, act, out op);
      if (!act.Done.WaitOne(5000)) throw new Exception("process loopback activation timed out");
      if (act.Hr != 0) throw new COMException("process loopback activation failed", act.Hr);
      var client = (IAudioClient)act.Iface;
      IntPtr evt = CreateEventW(IntPtr.Zero, false, false, null);
      client.Initialize(0, LOOPBACK | EVENTCALLBACK | AUTOCONVERTPCM | SRC_DEFAULT_QUALITY, 200000, 0, Float48kStereo(), IntPtr.Zero);
      client.SetEventHandle(evt);
      Pump(client, new Converter(2, 48000, true, 32), evt);
    }

    static void Pump(IAudioClient client, Converter conv, IntPtr evt) {
      Guid iid = typeof(IAudioCaptureClient).GUID; object o;
      client.GetService(ref iid, out o);
      var cap = (IAudioCaptureClient)o;
      Stream stdout = Console.OpenStandardOutput();
      byte[] buf = new byte[48000 * 8];
      client.Start();
      var clock = Stopwatch.StartNew();
      long written = 0; // output frames at 48 kHz
      while (true) {
        if (evt != IntPtr.Zero) WaitForSingleObject(evt, 20); else Thread.Sleep(5);
        bool got = false; uint n;
        cap.GetNextPacketSize(out n);
        while (n > 0) {
          IntPtr data; uint frames, flags; ulong dp, qp;
          cap.GetBuffer(out data, out frames, out flags, out dp, out qp);
          int w = conv.Convert(data, (int)frames, (flags & 2) != 0, ref buf);
          cap.ReleaseBuffer(frames);
          if (w > 0) { stdout.Write(buf, 0, w * 8); written += w; got = true; }
          cap.GetNextPacketSize(out n);
        }
        long due = (long)(clock.Elapsed.TotalSeconds * 48000) - written;
        if (!got && due > 2400) { // >50 ms with nothing: silence keeps the analysis clock running
          int z = (int)Math.Min(due, 24000);
          if (buf.Length < z * 8) buf = new byte[z * 8];
          Array.Clear(buf, 0, z * 8);
          stdout.Write(buf, 0, z * 8); written += z;
        } else if (due < -48000) { clock.Restart(); written = 0; } // device ran ahead of the wall clock: re-anchor
        stdout.Flush();
      }
    }

    static string Q(string s) {
      var b = new StringBuilder("\"");
      foreach (char c in s ?? "") {
        if (c == '"' || c == '\\') b.Append('\\').Append(c);
        else if (c < 32) b.Append("\\u").Append(((int)c).ToString("x4"));
        else b.Append(c);
      }
      return b.Append('"').ToString();
    }

    static string FriendlyName(IMMDevice dev) {
      try {
        IPropertyStore ps; dev.OpenPropertyStore(0, out ps);
        var key = new PropertyKey { fmtid = new Guid("a45c254e-df1c-4efd-8020-67d146a850e0"), pid = 14 };
        PropVariant v; ps.GetValue(ref key, out v);
        return v.vt == 31 ? Marshal.PtrToStringUni(v.p) : "";
      } catch { return ""; }
    }

    static int MixRate(IMMDevice dev) {
      try {
        Guid iid = typeof(IAudioClient).GUID; object o;
        dev.Activate(ref iid, CLSCTX_ALL, IntPtr.Zero, out o);
        IntPtr mix; ((IAudioClient)o).GetMixFormat(out mix);
        int r = Marshal.ReadInt32(mix, 4);
        Marshal.FreeCoTaskMem(mix); Marshal.ReleaseComObject(o);
        return r;
      } catch { return 0; }
    }

    static void Apps() {
      Console.OutputEncoding = new UTF8Encoding(false);
      var inv = CultureInfo.InvariantCulture;
      while (true) {
        var sb = new StringBuilder("{");
        try {
          IMMDevice dev = DefaultOutput();
          sb.Append("\"device\":").Append(Q(FriendlyName(dev))).Append(",\"rate\":").Append(MixRate(dev)).Append(",\"apps\":[");
          Guid iid = typeof(IAudioSessionManager2).GUID; object o;
          dev.Activate(ref iid, CLSCTX_ALL, IntPtr.Zero, out o);
          IAudioSessionEnumerator se; ((IAudioSessionManager2)o).GetSessionEnumerator(out se);
          int count; se.GetCount(out count);
          bool first = true;
          for (int i = 0; i < count; i++) {
            IAudioSessionControl2 c; se.GetSession(i, out c);
            if (c.IsSystemSoundsSession() == 0) continue;
            uint pid; c.GetProcessId(out pid);
            int state; c.GetState(out state);
            if (state == 2) continue; // expired
            float vol; bool mute;
            var sv = (ISimpleAudioVolume)c; sv.GetMasterVolume(out vol); sv.GetMute(out mute);
            string app;
            try { app = Process.GetProcessById((int)pid).ProcessName; } catch { app = "pid" + pid; }
            if (app == "hudcap") continue; // our own capture helpers are not a source
            if (!first) sb.Append(',');
            first = false;
            sb.Append("{\"app\":").Append(Q(app)).Append(",\"pid\":").Append(pid).Append(",\"active\":").Append(state == 1 ? "true" : "false")
              .Append(",\"volume\":").Append(vol.ToString("0.###", inv)).Append(",\"muted\":").Append(mute ? "true" : "false").Append('}');
          }
          sb.Append(']');
          Marshal.ReleaseComObject(se); Marshal.ReleaseComObject(o);
        } catch (Exception e) {
          sb.Length = 1;
          sb.Append("\"error\":").Append(Q(e.Message)).Append(",\"apps\":[]");
        }
        Console.Out.WriteLine(sb.Append('}').ToString());
        Console.Out.Flush();
        Thread.Sleep(1000);
      }
    }
  }
}
