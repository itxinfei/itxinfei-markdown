# 触发「帮助 → 关于」菜单项，并读取弹出的对话框文字（标题 + 正文）。
# 用途：验证 about 预置项在 metadata 为空时是否残留英文；读取为纯 Win32，不依赖 CDP。
param([string]$ProcName = "xinfeimd")

$src = @'
using System;
using System.Text;
using System.Collections.Generic;
using System.Runtime.InteropServices;
public class DlgProbe {
  [DllImport("user32.dll")] public static extern int GetMenuItemCount(IntPtr hMenu);
  [DllImport("user32.dll")] public static extern IntPtr GetMenu(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern IntPtr GetSubMenu(IntPtr hMenu, int nPos);
  [DllImport("user32.dll")] public static extern int GetMenuItemID(IntPtr hMenu, int nPos);
  [DllImport("user32.dll")] public static extern bool PostMessage(IntPtr hWnd, uint msg, IntPtr w, IntPtr l);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetWindowTextW(IntPtr hWnd, StringBuilder s, int n);
  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc cb, IntPtr p);
  [DllImport("user32.dll")] public static extern bool EnumChildWindows(IntPtr parent, EnumProc cb, IntPtr p);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint pid);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr hWnd);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetClassNameW(IntPtr hWnd, StringBuilder s, int n);
  public delegate bool EnumProc(IntPtr hWnd, IntPtr l);

  public static string TextOf(IntPtr h) {
    var sb = new StringBuilder(1024);
    GetWindowTextW(h, sb, sb.Capacity);
    return sb.ToString();
  }
  public static string ClassOf(IntPtr h) {
    var sb = new StringBuilder(256);
    GetClassNameW(h, sb, sb.Capacity);
    return sb.ToString();
  }
  public static List<IntPtr> WindowsOf(uint pid) {
    var list = new List<IntPtr>();
    EnumWindows((h, l) => {
      uint p; GetWindowThreadProcessId(h, out p);
      if (p == pid && IsWindowVisible(h)) list.Add(h);
      return true;
    }, IntPtr.Zero);
    return list;
  }
  public static List<IntPtr> ChildrenOf(IntPtr parent) {
    var list = new List<IntPtr>();
    EnumChildWindows(parent, (h, l) => { list.Add(h); return true; }, IntPtr.Zero);
    return list;
  }
}
'@
Add-Type -TypeDefinition $src -Language CSharp

$p = Get-Process -Name $ProcName -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne 0 } | Select-Object -First 1
if (-not $p) { Write-Output "NO_WINDOW"; exit 2 }
$hwnd = $p.MainWindowHandle
$top = [DlgProbe]::GetMenu($hwnd)
if ($top -eq [IntPtr]::Zero) { Write-Output "NO_NATIVE_MENU"; exit 3 }

$count = [DlgProbe]::GetMenuItemCount($top)
$helpIdx = $count - 1
$help = [DlgProbe]::GetSubMenu($top, $helpIdx)
$aboutId = [DlgProbe]::GetMenuItemID($help, 0)
Write-Output ("helpMenuIndex=" + $helpIdx + " aboutId=" + $aboutId)

[void][DlgProbe]::PostMessage($hwnd, 0x0111, [IntPtr]$aboutId, [IntPtr]::Zero)
Start-Sleep -Milliseconds 800

$found = $false
$pid32 = [uint32]$p.Id
foreach ($w in [DlgProbe]::WindowsOf($pid32)) {
  if ([DlgProbe]::ClassOf($w) -eq "#32770") { $found = $true }
}

# muda 不响应外部 WM_COMMAND，改用键盘路径：Alt+H 展开帮助菜单后回车第一项。
if (-not $found) {
  Write-Output "WM_COMMAND 无效，改用键盘触发"
  $sh = New-Object -ComObject wscript.shell
  [void]$sh.AppActivate($p.Id)
  Start-Sleep -Milliseconds 400
  $sh.SendKeys("%h")
  Start-Sleep -Milliseconds 500
  $sh.SendKeys("{ENTER}")
  Start-Sleep -Milliseconds 1200
}

foreach ($w in [DlgProbe]::WindowsOf([uint32]$p.Id)) {
  $t = [DlgProbe]::TextOf($w)
  $c = [DlgProbe]::ClassOf($w)
  Write-Output ("WINDOW class=" + $c + " text=" + $t)
  if ($c -eq "#32770" -or $c -like "*Dialog*") {
    foreach ($ch in [DlgProbe]::ChildrenOf($w)) {
      $ct = ([DlgProbe]::TextOf($ch)).Trim()
      if ($ct.Length -gt 0) { Write-Output ("   CHILD class=" + [DlgProbe]::ClassOf($ch) + " text=" + $ct) }
    }
  }
}
