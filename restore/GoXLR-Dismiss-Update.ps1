# Detached helper. Finds the official GoXLR App "Update Check Failed" window
# and closes it. Does not touch GoXLRAudioCplApp or the audio driver.
param(
  [string]$LogPath = $(Join-Path $env:APPDATA 'GoXLR-ProX\logs\restore.log')
)

$ErrorActionPreference = 'SilentlyContinue'
$deadline = (Get-Date).AddSeconds(30)

function Write-RestoreLog([string]$line) {
  try {
    $dir = Split-Path -Parent $LogPath
    if ($dir -and -not (Test-Path $dir)) { New-Item -ItemType Directory -Path $dir | Out-Null }
    Add-Content -Path $LogPath -Value ("{0} {1}" -f (Get-Date).ToString('o'), $line)
  } catch {}
}

Add-Type @"
using System;
using System.Text;
using System.Runtime.InteropServices;
using System.Collections.Generic;

public class ProxWinInfo {
  public long Hwnd;
  public long Parent;
  public uint Pid;
  public string ClassName;
  public string Title;
  public string ChildText;
  public int Left;
  public int Top;
  public int Width;
  public int Height;
  public bool Visible;
  public bool Child;
}

public class ProxWindows {
  public delegate bool EnumProc(IntPtr hWnd, IntPtr lParam);
  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc cb, IntPtr lp);
  [DllImport("user32.dll")] public static extern bool EnumChildWindows(IntPtr hWnd, EnumProc cb, IntPtr lp);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint pid);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr hWnd, out RECT r);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetClassName(IntPtr hWnd, StringBuilder s, int n);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetWindowText(IntPtr hWnd, StringBuilder s, int n);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern bool PostMessage(IntPtr hWnd, uint m, IntPtr w, IntPtr l);
  [DllImport("user32.dll")] public static extern IntPtr SendMessage(IntPtr hWnd, uint m, IntPtr w, IntPtr l);
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] public static extern void mouse_event(int flags, int x, int y, int data, int extra);
  [DllImport("user32.dll")] public static extern void keybd_event(byte vk, byte scan, int flags, int extra);
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int Left; public int Top; public int Right; public int Bottom; }

  public static List<ProxWinInfo> ForPids(uint[] pids) {
    var found = new List<ProxWinInfo>();
    EnumWindows((h, lp) => {
      uint pid;
      GetWindowThreadProcessId(h, out pid);
      bool wanted = false;
      for (int i = 0; i < pids.Length; i++) if (pids[i] == pid) wanted = true;
      if (!wanted || !IsWindowVisible(h)) return true;
      var top = Read(h, pid, 0, false);
      found.Add(top);
      EnumChildWindows(h, (ch, clp) => {
        if (!IsWindowVisible(ch)) return true;
        found.Add(Read(ch, pid, h.ToInt64(), true));
        return true;
      }, IntPtr.Zero);
      return true;
    }, IntPtr.Zero);
    return found;
  }

  public static ProxWinInfo Read(IntPtr h, uint pid, long parent, bool child) {
    var cls = new StringBuilder(256);
    var title = new StringBuilder(512);
    GetClassName(h, cls, cls.Capacity);
    GetWindowText(h, title, title.Capacity);
    RECT r;
    GetWindowRect(h, out r);
    var text = new StringBuilder();
    if (!child) {
      EnumChildWindows(h, (ch, lp) => {
        var t = new StringBuilder(512);
        GetWindowText(ch, t, t.Capacity);
        if (t.Length > 0) {
          if (text.Length > 0) text.Append(" | ");
          text.Append(t.ToString());
        }
        return true;
      }, IntPtr.Zero);
    }
    return new ProxWinInfo {
      Hwnd = h.ToInt64(),
      Parent = parent,
      Pid = pid,
      ClassName = cls.ToString(),
      Title = title.ToString(),
      ChildText = text.ToString(),
      Left = r.Left,
      Top = r.Top,
      Width = Math.Max(0, r.Right - r.Left),
      Height = Math.Max(0, r.Bottom - r.Top),
      Visible = IsWindowVisible(h),
      Child = child
    };
  }

  public static bool StillVisible(long hwnd) {
    return IsWindowVisible(new IntPtr(hwnd));
  }

  public static void FocusEnter(long hwnd) {
    IntPtr h = new IntPtr(hwnd);
    SetForegroundWindow(h);
    keybd_event(0x0D, 0, 0, 0);
    keybd_event(0x0D, 0, 2, 0);
    PostMessage(h, 0x0100, new IntPtr(0x0D), IntPtr.Zero);
    PostMessage(h, 0x0101, new IntPtr(0x0D), IntPtr.Zero);
  }

  public static bool ClickOkChild(long hwnd) {
    bool clicked = false;
    EnumChildWindows(new IntPtr(hwnd), (ch, lp) => {
      var t = new StringBuilder(64);
      GetWindowText(ch, t, t.Capacity);
      if (string.Equals(t.ToString().Trim(), "OK", StringComparison.OrdinalIgnoreCase)) {
        SendMessage(ch, 0x00F5, IntPtr.Zero, IntPtr.Zero);
        clicked = true;
        return false;
      }
      return true;
    }, IntPtr.Zero);
    return clicked;
  }

  public static void Click(int x, int y) {
    SetCursorPos(x, y);
    mouse_event(0x0002, 0, 0, 0, 0);
    mouse_event(0x0004, 0, 0, 0, 0);
  }

  public static void Close(long hwnd) {
    PostMessage(new IntPtr(hwnd), 0x0010, IntPtr.Zero, IntPtr.Zero);
  }
}
"@

function Test-NamedPopup($win) {
  $text = ("{0} {1}" -f $win.Title, $win.ChildText)
  return ($text -match 'Update Check Failed' -or $text -match 'Status Code:\s*404')
}

function Test-DialogSize($win) {
  return ($win.Width -ge 180 -and $win.Width -le 980 -and $win.Height -ge 80 -and $win.Height -le 520)
}

function Test-UpdatePopup($win, $windows) {
  $named = Test-NamedPopup $win
  if (-not $named -and -not (Test-DialogSize $win)) { return $false }
  $area = $win.Width * $win.Height
  $largest = 0
  foreach ($item in $windows) {
    if ($item.Child) { continue }
    $itemArea = $item.Width * $item.Height
    if ($itemArea -gt $largest) { $largest = $itemArea }
  }
  if ($largest -gt 0 -and $area -ge ($largest * 0.45) -and -not $named) { return $false }
  if ($win.Child -and -not $named -and -not (Test-DialogSize $win)) { return $false }
  return $true
}

Write-RestoreLog 'update-dismiss helper start'
$seen = ''
$dismissed = $false

while ((Get-Date) -lt $deadline) {
  $procs = @(Get-Process -Name 'GoXLR App' -ErrorAction SilentlyContinue)
  if ($procs.Count -eq 0) {
    Start-Sleep -Milliseconds 400
    continue
  }
  $pids = [uint32[]]@($procs | ForEach-Object { [uint32]$_.Id })
  $windows = [ProxWindows]::ForPids($pids)
  $signature = ($windows | ForEach-Object { "{0}:{1}:{2}:{3}x{4}:{5}" -f $_.Hwnd, $_.ClassName, $_.Title, $_.Width, $_.Height, $_.Child }) -join ';'
  if ($signature -ne $seen) {
    $seen = $signature
    foreach ($win in $windows) {
      if ($win.Child) {
        Write-RestoreLog ("update-child hwnd={0} parent={1} pid={2} class={3} title={4} size={5}x{6}" -f $win.Hwnd, $win.Parent, $win.Pid, $win.ClassName, $win.Title, $win.Width, $win.Height)
      } else {
        Write-RestoreLog ("update-window hwnd={0} pid={1} class={2} title={3} size={4}x{5} child={6}" -f $win.Hwnd, $win.Pid, $win.ClassName, $win.Title, $win.Width, $win.Height, $win.ChildText)
      }
    }
  }
  $tops = @($windows | Where-Object { -not $_.Child })
  $popup = $windows | Where-Object { Test-UpdatePopup $_ $tops } | Sort-Object { if ($_.Child) { 1 } else { 0 } }, { $_.Width * $_.Height } | Select-Object -First 1
  if ($popup) {
    Write-RestoreLog ("update-popup found hwnd={0} class={1} title={2} size={3}x{4} child={5}" -f $popup.Hwnd, $popup.ClassName, $popup.Title, $popup.Width, $popup.Height, $popup.Child)
    [ProxWindows]::FocusEnter($popup.Hwnd)
    Write-RestoreLog ("update-popup sent Enter hwnd={0}" -f $popup.Hwnd)
    Start-Sleep -Milliseconds 250
    if ([ProxWindows]::StillVisible($popup.Hwnd)) {
      $clickedOk = [ProxWindows]::ClickOkChild($popup.Hwnd)
      if ($clickedOk) {
        Write-RestoreLog ("update-popup clicked OK button hwnd={0}" -f $popup.Hwnd)
      } else {
        $x = [int]($popup.Left + ($popup.Width / 2))
        $y = [int]($popup.Top + $popup.Height - [Math]::Max(24, $popup.Height * 0.18))
        [void][ProxWindows]::SetForegroundWindow([IntPtr]$popup.Hwnd)
        [ProxWindows]::Click($x, $y)
        Write-RestoreLog ("update-popup clicked OK hwnd={0} x={1} y={2}" -f $popup.Hwnd, $x, $y)
      }
      Start-Sleep -Milliseconds 250
    }
    if ([ProxWindows]::StillVisible($popup.Hwnd)) {
      [ProxWindows]::Close($popup.Hwnd)
      Write-RestoreLog ("update-popup WM_CLOSE hwnd={0}" -f $popup.Hwnd)
      Start-Sleep -Milliseconds 250
    }
    if (-not [ProxWindows]::StillVisible($popup.Hwnd)) {
      Write-RestoreLog ("update-popup dismissed hwnd={0}" -f $popup.Hwnd)
      $dismissed = $true
    } else {
      Write-RestoreLog ("update-popup still open hwnd={0}" -f $popup.Hwnd)
    }
  }
  Start-Sleep -Milliseconds 400
}

if (-not $dismissed) { Write-RestoreLog 'update-dismiss helper finished without a closed popup' }
else { Write-RestoreLog 'update-dismiss helper done' }
