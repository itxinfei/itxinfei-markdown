# 读取 xinfeimd 真实桌面窗口的原生菜单栏文字（Win32 GetMenu / GetMenuStringW）。
# 原生菜单不在 webview DOM 内，CDP 截图拍不到，只能走 user32 枚举。
# 用法：powershell -ExecutionPolicy Bypass -File scripts/dump-native-menu.ps1 [-ProcName xinfeimd]
param([string]$ProcName = "xinfeimd")

$src = @'
using System;
using System.Text;
using System.Runtime.InteropServices;
public class NativeMenu {
  [DllImport("user32.dll")] public static extern IntPtr GetMenu(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern int GetMenuItemCount(IntPtr hMenu);
  [DllImport("user32.dll")] public static extern IntPtr GetSubMenu(IntPtr hMenu, int nPos);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetMenuStringW(IntPtr hMenu, uint uIDItem, StringBuilder lpString, int nMaxCount, uint uFlag);
  [DllImport("user32.dll")] public static extern uint GetMenuState(IntPtr hMenu, uint uId, uint uFlags);
  [DllImport("user32.dll")] public static extern uint GetMenuDefaultItem(IntPtr hMenu, uint fByPos, uint gmdiFlags);
  public const uint MF_BYPOSITION = 0x400;
  public const uint MF_GRAYED = 0x1;
  public const uint MF_DISABLED = 0x2;
  public const uint MF_SEPARATOR = 0x800;

  static string Text(IntPtr h, uint i) {
    var sb = new StringBuilder(512);
    int n = GetMenuStringW(h, i, sb, sb.Capacity, MF_BYPOSITION);
    return n > 0 ? sb.ToString() : "";
  }
  static string StateSuffix(IntPtr h, uint i) {
    uint st = GetMenuState(h, i, MF_BYPOSITION);
    if ((st & MF_SEPARATOR) == MF_SEPARATOR) return "  [分隔线]";
    bool dis = ((st & MF_GRAYED) == MF_GRAYED) || ((st & MF_DISABLED) == MF_DISABLED);
    return dis ? "  [禁用]" : "";
  }
  public static string Dump(IntPtr top) {
    var o = new StringBuilder();
    int n = GetMenuItemCount(top);
    for (int i = 0; i < n; i++) {
      IntPtr sub = GetSubMenu(top, i);
      string title = Text(top, (uint)i);
      if (sub == IntPtr.Zero) { o.AppendLine("[" + title + "] (无子菜单)"); continue; }
      o.AppendLine("[" + title + "]");
      int m = GetMenuItemCount(sub);
      for (int j = 0; j < m; j++) {
        string t = Text(sub, (uint)j);
        if (t.Length == 0) { o.AppendLine("    ----"); continue; }
        o.AppendLine("    " + t + StateSuffix(sub, (uint)j));
        IntPtr sub2 = GetSubMenu(sub, j);
        if (sub2 != IntPtr.Zero) {
          int k = GetMenuItemCount(sub2);
          for (int q = 0; q < k; q++) {
            string t2 = Text(sub2, (uint)q);
            if (t2.Length == 0) { o.AppendLine("        ----"); continue; }
            o.AppendLine("        " + t2 + StateSuffix(sub2, (uint)q));
          }
        }
      }
    }
    return o.ToString();
  }
}
'@
Add-Type -TypeDefinition $src -Language CSharp

$p = Get-Process -Name $ProcName -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne 0 } | Select-Object -First 1
if (-not $p) { Write-Output "NO_WINDOW"; exit 2 }
Write-Output ("PID=" + $p.Id + " TITLE=" + $p.MainWindowTitle)
$h = [NativeMenu]::GetMenu($p.MainWindowHandle)
if ($h -eq [IntPtr]::Zero) { Write-Output "NO_NATIVE_MENU"; exit 3 }
Write-Output ([NativeMenu]::Dump($h))
