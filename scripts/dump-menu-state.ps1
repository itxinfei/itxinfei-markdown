param([string]$ProcName = "xinfeimd", [switch]$Raw)
# CR-81: dump native menu labels + checked/disabled state (Win32 GetMenuItemInfoW fState).
# Usage: powershell -ExecutionPolicy Bypass -File scripts/dump-menu-state.ps1 [-Raw]
# [\u9009\u4E2D] = checked, [\u7981\u7528] = disabled, produced from C# escapes so the
# label stays correct even when Windows PowerShell reads this file as ANSI.

$src = @'
using System;
using System.Text;
using System.Runtime.InteropServices;
public class MenuStateProbe {
  [StructLayout(LayoutKind.Sequential, CharSet=CharSet.Unicode)]
  struct MENUITEMINFO {
    public uint cbSize; public uint fMask; public uint fType; public uint fState;
    public uint wID; public IntPtr hSubMenu; public IntPtr hbmpChecked; public IntPtr hbmpUnchecked;
    public IntPtr dwItemData; public IntPtr dwTypeData; public uint cch; public IntPtr hbmpItem;
  }
  [DllImport("user32.dll")] public static extern IntPtr GetMenu(IntPtr h);
  [DllImport("user32.dll")] public static extern int GetMenuItemCount(IntPtr m);
  [DllImport("user32.dll")] public static extern IntPtr GetSubMenu(IntPtr m, int pos);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetMenuStringW(IntPtr m, uint item, StringBuilder s, int n, uint flags);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] static extern bool GetMenuItemInfoW(IntPtr m, uint item, bool byPos, ref MENUITEMINFO info);
  public const uint MF_BYPOSITION = 0x400;
  static string Text(IntPtr m, uint i) {
    var sb = new StringBuilder(512);
    return GetMenuStringW(m, i, sb, sb.Capacity, MF_BYPOSITION) > 0 ? sb.ToString() : "";
  }
  static uint State(IntPtr m, uint i) {
    var info = new MENUITEMINFO();
    info.cbSize = (uint)Marshal.SizeOf(typeof(MENUITEMINFO));
    info.fMask = 0x1;  /* MIIM_STATE */
    if (!GetMenuItemInfoW(m, i, true, ref info)) return 0;
    return info.fState;
  }
  static string Flags(uint st) {
    string f = ((st & 0x8) == 0x8) ? "  [\u9009\u4E2D]" : "";
    if (((st & 0x2) == 0x2)) f += "  [\u7981\u7528]";
    return f;
  }
  public static string Dump(IntPtr m, int depth, bool raw) {
    var o = new StringBuilder();
    int n = GetMenuItemCount(m);
    for (int i = 0; i < n; i++) {
      string t = Text(m, (uint)i);
      uint st = State(m, (uint)i);
      if (t.Length == 0) continue;
      string pad = new string(' ', depth * 4);
      o.AppendLine(pad + t + Flags(st) + (raw ? "  <0x" + st.ToString("X") + ">" : ""));
      IntPtr sub = GetSubMenu(m, i);
      if (sub != IntPtr.Zero) o.Append(Dump(sub, depth + 1, raw));
    }
    return o.ToString();
  }
}
'@
Add-Type -TypeDefinition $src -Language CSharp

$p = Get-Process -Name $ProcName -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne 0 } | Select-Object -First 1
if (-not $p) { Write-Output "NO_WINDOW"; exit 2 }
Write-Output ("PID=" + $p.Id)
$h = [MenuStateProbe]::GetMenu($p.MainWindowHandle)
if ($h -eq [IntPtr]::Zero) { Write-Output "NO_NATIVE_MENU"; exit 3 }
Write-Output ([MenuStateProbe]::Dump($h, 0, [bool]$Raw))
