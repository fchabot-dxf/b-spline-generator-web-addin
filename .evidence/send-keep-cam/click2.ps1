param([long]$Handle, [int]$X, [int]$Y)
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
Add-Type @"
using System; using System.Runtime.InteropServices;
public class U { [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
[DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
[DllImport("user32.dll")] public static extern IntPtr WindowFromPoint(POINT p);
[DllImport("user32.dll")] public static extern IntPtr GetAncestor(IntPtr h, uint f);
[DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
[DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
[DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
[DllImport("user32.dll")] public static extern void mouse_event(uint f, uint x, uint y, uint d, IntPtr e);
[DllImport("user32.dll")] public static extern void keybd_event(byte k, byte s, uint f, IntPtr e);
public struct RECT { public int L, T, R, B; } public struct POINT { public int X, Y; } }
"@
[U]::SetProcessDPIAware() | Out-Null
$h = [IntPtr]$Handle
$w = [System.Windows.Automation.AutomationElement]::FromHandle($h)
$first = $w.FindFirst([System.Windows.Automation.TreeScope]::Children, [System.Windows.Automation.Condition]::TrueCondition)
if ($w.Current.ProcessId -ne 62460 -or $first.Current.AutomationId -notlike 'QTApplication.QTToolFrame:Browser*') { "not the Browser palette"; exit 1 }
$main = [IntPtr]6623710
[U]::keybd_event(0x12,0,0,[IntPtr]::Zero); [U]::keybd_event(0x12,0,2,[IntPtr]::Zero)
[U]::SetForegroundWindow($main) | Out-Null; Start-Sleep -Milliseconds 300
if ([U]::GetForegroundWindow() -ne $main) { "main not foreground"; exit 1 }
$r = New-Object U+RECT; [U]::GetWindowRect($h, [ref]$r) | Out-Null
$pt = New-Object U+POINT; $pt.X = $r.L + $X; $pt.Y = $r.T + $Y
$hit = [U]::GetAncestor([U]::WindowFromPoint($pt), 2)
if ($hit -ne $h) { "point is over another window: $hit"; exit 1 }
[U]::SetCursorPos($pt.X, $pt.Y) | Out-Null; Start-Sleep -Milliseconds 100
[U]::mouse_event(2,0,0,0,[IntPtr]::Zero); [U]::mouse_event(4,0,0,0,[IntPtr]::Zero)
"clicked palette at $X,$Y (screen $($pt.X),$($pt.Y))"
