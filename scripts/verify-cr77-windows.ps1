# CR-77 真实窗口验证：使用文档（F1）与新建窗口（Ctrl+Shift+N）是否真的开出窗口。
# 只做只读观察 + 经 CDP 分发菜单命令（与菜单点击同一 dispatchMenu 路径），不修改任何文件。
# 不用 SendKeys：新窗口抢焦点后键盘注入投递到无前端的窗口，实测 0 新增窗口（假阴性）。
param([string]$ProcName = "xinfeimd", [string]$Mode = "all")

$src = @'
using System;
using System.Text;
using System.Collections.Generic;
using System.Runtime.InteropServices;
public class WinProbe {
  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc cb, IntPtr l);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetClassNameW(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetWindowTextW(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll")] public static extern IntPtr GetMenu(IntPtr h);
  public delegate bool EnumProc(IntPtr h, IntPtr l);
  public static List<IntPtr> TauriWindows(uint pid) {
    var list = new List<IntPtr>();
    EnumWindows((h, l) => {
      if (!IsWindowVisible(h)) return true;
      var sb = new StringBuilder(256); GetClassNameW(h, sb, 256);
      if (sb.ToString().IndexOf("Tauri", StringComparison.OrdinalIgnoreCase) < 0) return true;
      uint p; GetWindowThreadProcessId(h, out p);
      if (p == pid) list.Add(h);
      return true;
    }, IntPtr.Zero);
    return list;
  }
  public static string Title(IntPtr h) { var sb = new StringBuilder(512); GetWindowTextW(h, sb, 512); return sb.ToString(); }
}
'@
Add-Type -TypeDefinition $src -Language CSharp

$proc = Get-Process -Name $ProcName -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne 0 } | Select-Object -First 1
if (-not $proc) { Write-Output "NO_WINDOW"; exit 2 }
$pid32 = [uint32]$proc.Id

$before = [WinProbe]::TauriWindows($pid32)
Write-Output ("before count=" + $before.Count)
foreach ($w in $before) { Write-Output ("  [win] " + [WinProbe]::Title($w)) }

# 经 CDP 在主窗口分发菜单 id：与鼠标点菜单走同一条 dispatchMenu → invoke 路径。
function Invoke-MenuViaCdp([string]$id) {
  & node "E:\MyCode\xinfeimd\scripts\verify-cr77.mjs" "--dispatch=$id"
}

if ($Mode -eq "enumerate") {
  Write-Output "enumerate-only (no dispatch)"
  exit 0
}

Write-Output "--- trigger help-docs (F1) ---"
Invoke-MenuViaCdp "help-docs"
Start-Sleep -Milliseconds 2500

$after = [WinProbe]::TauriWindows($pid32)
Write-Output ("after-help-docs count=" + $after.Count)
foreach ($w in $after) { Write-Output ("  [win] " + [WinProbe]::Title($w)) }

Write-Output "--- trigger file-new-window (Ctrl+Shift+N) ---"
Invoke-MenuViaCdp "file-new-window"
Start-Sleep -Milliseconds 2500

$after2 = [WinProbe]::TauriWindows($pid32)
Write-Output ("after-new-window count=" + $after2.Count)
foreach ($w in $after2) { Write-Output ("  [win] " + [WinProbe]::Title($w)) }
