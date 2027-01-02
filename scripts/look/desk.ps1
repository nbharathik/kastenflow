# The desktop around the app, for look.mjs: one command a line on standard input, one line of answer each.
$ErrorActionPreference = "Stop"
Add-Type -AssemblyName System.Drawing
Add-Type -TypeDefinition @"
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;
public static class Desk {
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int L, T, R, B; }
  [StructLayout(LayoutKind.Sequential)] public struct POINT { public int X, Y; }
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] public struct DEVMODE {
    [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)] public string dmDeviceName;
    public short dmSpecVersion, dmDriverVersion, dmSize, dmDriverExtra; public int dmFields;
    public int dmPositionX, dmPositionY, dmDisplayOrientation, dmDisplayFixedOutput;
    public short dmColor, dmDuplex, dmYResolution, dmTTOption, dmCollate;
    [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)] public string dmFormName;
    public short dmLogPixels; public int dmBitsPerPel, dmPelsWidth, dmPelsHeight, dmDisplayFlags, dmDisplayFrequency;
    public int dmICMMethod, dmICMIntent, dmMediaType, dmDitherType, dmReserved1, dmReserved2, dmPanningWidth, dmPanningHeight;
  }
  delegate bool Each(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] static extern bool SetProcessDPIAware();
  [DllImport("user32.dll")] static extern bool EnumWindows(Each f, IntPtr l);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] static extern bool IsIconic(IntPtr h);
  [DllImport("user32.dll")] static extern bool IsZoomed(IntPtr h);
  [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] static extern bool GetClientRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] static extern bool ClientToScreen(IntPtr h, ref POINT p);
  [DllImport("user32.dll", EntryPoint = "GetWindowLongPtrW")] static extern IntPtr GetWindowLongPtr(IntPtr h, int i);
  [DllImport("user32.dll")] static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] static extern void mouse_event(uint f, int x, int y, uint d, UIntPtr e);
  [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr h, int n);
  [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] static extern bool SystemParametersInfo(uint a, uint b, out RECT r, uint c);
  [DllImport("user32.dll")] static extern int GetSystemMetrics(int i);
  [DllImport("user32.dll", CharSet = CharSet.Unicode, EntryPoint = "EnumDisplaySettingsW")] static extern bool EnumDisplaySettings(string d, int n, ref DEVMODE m);
  [DllImport("user32.dll", CharSet = CharSet.Unicode, EntryPoint = "ChangeDisplaySettingsW")] static extern int ChangeDisplaySettings(ref DEVMODE m, int f);
  [DllImport("user32.dll")] static extern IntPtr WindowFromPoint(POINT p);
  [DllImport("user32.dll")] static extern IntPtr GetAncestor(IntPtr h, uint f);
  [DllImport("user32.dll")] static extern IntPtr SendMessage(IntPtr h, uint m, IntPtr w, IntPtr l);
  [DllImport("user32.dll")] static extern IntPtr GetWindow(IntPtr h, uint c);
  [DllImport("user32.dll")] static extern int GetWindowRgnBox(IntPtr h, out RECT r);
  static Desk() { SetProcessDPIAware(); }
  static string Q(string s) { return "\"" + s.Replace("\\", "\\\\").Replace("\"", "\\\"") + "\""; }
  public static string Windows(uint wanted) {
    var all = new List<string>();
    EnumWindows((h, l) => {
      uint pid; GetWindowThreadProcessId(h, out pid);
      if (pid != wanted) return true;
      var title = new StringBuilder(300); GetWindowText(h, title, 300);
      var kind = new StringBuilder(200); GetClassName(h, kind, 200);
      RECT w, c; GetWindowRect(h, out w); GetClientRect(h, out c);
      var p = new POINT(); ClientToScreen(h, ref p);
      if (!IsWindowVisible(h) && title.Length == 0) return true;
      all.Add("{\"id\":" + h.ToInt64() + ",\"title\":" + Q(title.ToString()) + ",\"kind\":" + Q(kind.ToString()) + ",\"visible\":" + (IsWindowVisible(h) ? "true" : "false")
        + ",\"small\":" + (IsIconic(h) ? "true" : "false") + ",\"large\":" + (IsZoomed(h) ? "true" : "false") + ",\"front\":" + (GetForegroundWindow() == h ? "true" : "false")
        + ",\"window\":[" + w.L + "," + w.T + "," + w.R + "," + w.B + "],\"client\":[" + p.X + "," + p.Y + "," + (p.X + c.R) + "," + (p.Y + c.B) + "]"
        + ",\"style\":\"" + GetWindowLongPtr(h, -16).ToInt64().ToString("x8") + "\"}");
      return true;
    }, IntPtr.Zero);
    return "[" + string.Join(",", all.ToArray()) + "]";
  }
  static string One(IntPtr h, int x, int y) {
    var kind = new StringBuilder(200); GetClassName(h, kind, 200); RECT r, g; GetWindowRect(h, out r); var has = GetWindowRgnBox(h, out g);
    return "{\"kind\":" + Q(kind.ToString()) + ",\"visible\":" + (IsWindowVisible(h) ? "true" : "false") + ",\"at\":[" + r.L + "," + r.T + "," + r.R + "," + r.B + "],\"region\":" + (has == 0 ? "null" : "[" + has + "," + g.L + "," + g.T + "," + g.R + "," + g.B + "]")
      + (x < -9999 ? "" : ",\"hit\":" + SendMessage(h, 0x84, IntPtr.Zero, new IntPtr((y << 16) | (x & 0xffff))).ToInt64()) + "}";
  }
  /** What lies at a point, and what that lies in. */
  public static string At(int x, int y) {
    var p = new POINT(); p.X = x; p.Y = y; var said = new List<string>();
    for (var h = WindowFromPoint(p); h != IntPtr.Zero && said.Count < 7; h = GetAncestor(h, 1)) said.Add(One(h, x, y));
    return "[" + string.Join(",", said.ToArray()) + "]";
  }
  /** What lies in a window, the one on top first. */
  public static string Kids(long id) {
    var said = new List<string>();
    for (var h = GetWindow(new IntPtr(id), 5); h != IntPtr.Zero && said.Count < 12; h = GetWindow(h, 2)) said.Add(One(h, -99999, 0));
    return "[" + string.Join(",", said.ToArray()) + "]";
  }
  public static string Screen() {
    RECT r; SystemParametersInfo(0x30, 0, out r, 0);
    return "{\"screen\":[" + GetSystemMetrics(0) + "," + GetSystemMetrics(1) + "],\"work\":[" + r.L + "," + r.T + "," + r.R + "," + r.B + "]}";
  }
  public static string Modes() {
    var m = new DEVMODE(); m.dmSize = (short)Marshal.SizeOf(typeof(DEVMODE)); var all = new List<string>();
    for (int i = 0; EnumDisplaySettings(null, i, ref m); i++) { var one = m.dmPelsWidth + "x" + m.dmPelsHeight; if (!all.Contains(one)) all.Add(one); }
    return string.Join(" ", all.ToArray());
  }
  public static int Resize(int w, int h) {
    var m = new DEVMODE(); m.dmSize = (short)Marshal.SizeOf(typeof(DEVMODE)); EnumDisplaySettings(null, -1, ref m);
    m.dmPelsWidth = w; m.dmPelsHeight = h; m.dmFields = 0x180000;
    return ChangeDisplaySettings(ref m, 0);
  }
  public static void Move(int x, int y) { SetCursorPos(x, y); mouse_event(0x0001, 0, 0, 0, UIntPtr.Zero); }
  public static void Down() { mouse_event(0x0002, 0, 0, 0, UIntPtr.Zero); }
  public static void Up() { mouse_event(0x0004, 0, 0, 0, UIntPtr.Zero); }
  public static void Show(long h, int how) { ShowWindow(new IntPtr(h), how); SetForegroundWindow(new IntPtr(h)); }
}
"@ | Out-Null

function Shot($file) {
  $size = ([Desk]::Screen() | ConvertFrom-Json).screen
  $all = New-Object System.Drawing.Bitmap $size[0], $size[1]
  $on = [System.Drawing.Graphics]::FromImage($all)
  $on.CopyFromScreen(0, 0, 0, 0, $all.Size)
  $jpg = [System.Drawing.Imaging.ImageCodecInfo]::GetImageEncoders() | Where-Object { $_.MimeType -eq "image/jpeg" }
  $how = New-Object System.Drawing.Imaging.EncoderParameters 1
  $how.Param[0] = New-Object System.Drawing.Imaging.EncoderParameter ([System.Drawing.Imaging.Encoder]::Quality), ([long]62)
  $all.Save($file, $jpg, $how)
  $on.Dispose(); $all.Dispose()
}

while ($null -ne ($line = [Console]::In.ReadLine())) {
  try {
    $w = $line.Split("|")
    $answer = switch ($w[0]) {
      "windows" { [Desk]::Windows([uint32]$w[1]) }
      "screen" { [Desk]::Screen() }
      "modes" { [Desk]::Modes() }
      "at" { [Desk]::At([int]$w[1], [int]$w[2]) }
      "kids" { [Desk]::Kids([long]$w[1]) }
      "resize" { [Desk]::Resize([int]$w[1], [int]$w[2]) }
      "move" { [Desk]::Move([int]$w[1], [int]$w[2]); "ok" }
      "down" { [Desk]::Down(); "ok" }
      "up" { [Desk]::Up(); "ok" }
      "show" { [Desk]::Show([long]$w[1], [int]$w[2]); "ok" }
      "shot" { Shot $w[1]; "ok" }
      "views" { (Get-CimInstance Win32_Process -Filter "name='msedgewebview2.exe'" | Where-Object { $_.CommandLine -notmatch "--type=" } | ForEach-Object { $_.CommandLine }) -join " ## " -replace "\s+", " " }
      default { "unknown" }
    }
    [Console]::Out.WriteLine("" + $answer)
  } catch {
    [Console]::Out.WriteLine("failed: " + ($_.Exception.Message -replace "\s+", " "))
  }
  [Console]::Out.Flush()
}
