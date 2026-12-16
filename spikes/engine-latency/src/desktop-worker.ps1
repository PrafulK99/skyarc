# P0.8 spike: Windows desktop worker for the Notepad-only MCP tools.
#
# Reads one JSON request per line on stdin, writes one JSON reply per line on
# stdout. Every action is confined to a single visible Notepad window:
#   - if SPIKE_NOTEPAD_TITLE is set, the window title (the active tab) must
#     contain it, so nothing happens in any other tab;
#   - screenshot captures the window from its menu bar down: the tab bar and
#     title bar (other files' names, the close button) are never shown;
#   - click maps the 0..1000 grid onto that same area and refuses a point
#     whose top-level window does not belong to Notepad;
#   - type and key refuse unless Notepad is the foreground window.
# Throwaway code: the product's desktop layer is crates/core.

$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)

Add-Type -ReferencedAssemblies System.Drawing, UIAutomationClient, UIAutomationTypes, WindowsBase -TypeDefinition @'
using System;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Windows.Automation;

public static class SpikeDesktop
{
    [StructLayout(LayoutKind.Sequential)] public struct RECT { public int Left, Top, Right, Bottom; }
    [StructLayout(LayoutKind.Sequential)] public struct POINT { public int X, Y; }
    [StructLayout(LayoutKind.Sequential)] public struct MOUSEINPUT { public int dx, dy; public uint mouseData, dwFlags, time; public IntPtr dwExtraInfo; }
    [StructLayout(LayoutKind.Sequential)] public struct KEYBDINPUT { public ushort wVk, wScan; public uint dwFlags, time; public IntPtr dwExtraInfo; }
    [StructLayout(LayoutKind.Explicit)] public struct InputUnion { [FieldOffset(0)] public MOUSEINPUT mi; [FieldOffset(0)] public KEYBDINPUT ki; }
    [StructLayout(LayoutKind.Sequential)] public struct INPUT { public uint type; public InputUnion u; }
    public delegate bool EnumProc(IntPtr hwnd, IntPtr lParam);

    [DllImport("user32.dll")] static extern bool SetProcessDpiAwarenessContext(IntPtr value);
    [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr hwnd, out uint pid);
    [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr hwnd);
    [DllImport("user32.dll")] static extern bool IsIconic(IntPtr hwnd);
    [DllImport("user32.dll")] static extern bool EnumWindows(EnumProc callback, IntPtr lParam);
    [DllImport("user32.dll")] static extern IntPtr WindowFromPoint(POINT point);
    [DllImport("user32.dll")] static extern IntPtr GetAncestor(IntPtr hwnd, uint flags);
    [DllImport("user32.dll")] static extern bool SetCursorPos(int x, int y);
    [DllImport("user32.dll", SetLastError = true)] static extern uint SendInput(uint count, INPUT[] inputs, int size);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr hwnd, StringBuilder text, int max);
    [DllImport("user32.dll")] static extern IntPtr GetWindow(IntPtr hwnd, uint command);
    [DllImport("dwmapi.dll")] static extern int DwmGetWindowAttribute(IntPtr hwnd, int attribute, out RECT rect, int size);

    const uint GA_ROOT = 2;
    const uint GW_OWNER = 4;
    const int DWMWA_EXTENDED_FRAME_BOUNDS = 9;
    const uint INPUT_MOUSE = 0, INPUT_KEYBOARD = 1;
    const uint MOUSEEVENTF_LEFTDOWN = 0x02, MOUSEEVENTF_LEFTUP = 0x04;
    const uint KEYEVENTF_EXTENDEDKEY = 0x01, KEYEVENTF_KEYUP = 0x02, KEYEVENTF_UNICODE = 0x04;
    const int MAX_SHOT_WIDTH = 1280;
    // Windows 11 Notepad garbles a burst of injected characters, so type one at a time.
    const int TYPE_DELAY_MS = 12;
    static string requiredTitle = "";
    static IntPtr cachedWindow = IntPtr.Zero;
    static RECT cachedBounds;
    static int cachedMenuTop;
    // Tags every injected event, as the product does, so hooks can tell ours apart.
    static readonly IntPtr Tag = new IntPtr(0x534B5941);

    public static void Init(string titleMustContain)
    {
        requiredTitle = titleMustContain ?? "";
        // Per-monitor DPI awareness v2, so rectangles and cursor positions are physical pixels.
        SetProcessDpiAwarenessContext(new IntPtr(-4));
    }

    static bool IsNotepad(IntPtr hwnd)
    {
        if (hwnd == IntPtr.Zero) return false;
        uint pid;
        GetWindowThreadProcessId(hwnd, out pid);
        try { return Process.GetProcessById((int)pid).ProcessName.Equals("notepad", StringComparison.OrdinalIgnoreCase); }
        catch (ArgumentException) { return false; }
    }

    static bool HasTitle(IntPtr hwnd)
    {
        var title = new StringBuilder(8);
        return GetWindowText(hwnd, title, title.Capacity) > 0;
    }

    static IntPtr FindNotepad()
    {
        IntPtr found = IntPtr.Zero;
        int count = 0;
        EnumWindows((hwnd, _) =>
        {
            // Only Notepad's main window: its menus and flyouts are separate,
            // owned, untitled pop-up windows and must not count as a second Notepad.
            if (IsWindowVisible(hwnd) && !IsIconic(hwnd) && GetWindow(hwnd, GW_OWNER) == IntPtr.Zero
                && HasTitle(hwnd) && IsNotepad(hwnd))
            {
                RECT r;
                if (DwmGetWindowAttribute(hwnd, DWMWA_EXTENDED_FRAME_BOUNDS, out r, Marshal.SizeOf(typeof(RECT))) == 0
                    && r.Right - r.Left > 100 && r.Bottom - r.Top > 100)
                {
                    if (found == IntPtr.Zero) found = hwnd;
                    count++;
                }
            }
            return true;
        }, IntPtr.Zero);
        if (found == IntPtr.Zero) throw new InvalidOperationException("No visible Notepad window. Open Notepad and keep it on screen, not minimised.");
        if (count > 1) throw new InvalidOperationException("More than one Notepad window is open. Keep exactly one.");
        if (requiredTitle.Length > 0)
        {
            var title = new StringBuilder(512);
            GetWindowText(found, title, title.Capacity);
            if (title.ToString().IndexOf(requiredTitle, StringComparison.OrdinalIgnoreCase) < 0)
                throw new InvalidOperationException("Refused: Notepad's active tab is not the spike file (" + requiredTitle + ").");
        }
        return found;
    }

    static RECT Bounds(IntPtr hwnd)
    {
        RECT r;
        if (DwmGetWindowAttribute(hwnd, DWMWA_EXTENDED_FRAME_BOUNDS, out r, Marshal.SizeOf(typeof(RECT))) != 0)
            throw new InvalidOperationException("Could not read the Notepad window bounds.");
        return r;
    }

    /// Read-only: null if exactly one usable Notepad window exists, else the reason.
    public static string Probe()
    {
        try { FindNotepad(); return null; }
        catch (InvalidOperationException e) { return e.Message; }
    }

    /// The window from the top of its menu bar down. Fails closed if the menu
    /// bar cannot be found or a tab would still show.
    static RECT ContentBounds(IntPtr hwnd)
    {
        RECT r = Bounds(hwnd);
        if (hwnd == cachedWindow && r.Left == cachedBounds.Left && r.Top == cachedBounds.Top
            && r.Right == cachedBounds.Right && r.Bottom == cachedBounds.Bottom)
        {
            r.Top = cachedMenuTop;
            return r;
        }
        AutomationElement root = AutomationElement.FromHandle(hwnd);
        AutomationElement bar = root.FindFirst(TreeScope.Descendants,
            new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.MenuBar));
        if (bar == null)
            bar = root.FindFirst(TreeScope.Descendants, new AndCondition(
                new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.MenuItem),
                new PropertyCondition(AutomationElement.NameProperty, "File")));
        if (bar == null) throw new InvalidOperationException("Refused: could not find Notepad's menu bar, so the tab bar cannot be hidden.");
        int top = (int)Math.Floor(bar.Current.BoundingRectangle.Top);
        if (top <= r.Top || top >= r.Bottom - 100) throw new InvalidOperationException("Refused: Notepad's menu bar is not where expected.");
        foreach (AutomationElement tab in root.FindAll(TreeScope.Descendants,
            new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.TabItem)))
        {
            System.Windows.Rect t = tab.Current.BoundingRectangle;
            if (!t.IsEmpty && t.Bottom > top + 1) throw new InvalidOperationException("Refused: a Notepad tab lies below the menu bar.");
        }
        cachedWindow = hwnd; cachedBounds = r; cachedMenuTop = top;
        r.Top = top;
        return r;
    }

    /// Title of the Notepad window, so the worker can bring it to the front.
    public static string NotepadTitle()
    {
        var title = new StringBuilder(512);
        GetWindowText(FindNotepad(), title, title.Capacity);
        return title.ToString();
    }

    public static bool NotepadInFront()
    {
        return IsNotepad(GetForegroundWindow());
    }

    /// Read-only: the text of Notepad's active tab, through UI Automation.
    public static string ReadText()
    {
        AutomationElement root = AutomationElement.FromHandle(FindNotepad());
        AutomationElement doc = root.FindFirst(TreeScope.Descendants,
            new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.Document));
        if (doc == null) throw new InvalidOperationException("Could not find Notepad's text area.");
        object pattern;
        if (doc.TryGetCurrentPattern(TextPattern.Pattern, out pattern)) return ((TextPattern)pattern).DocumentRange.GetText(-1);
        if (doc.TryGetCurrentPattern(ValuePattern.Pattern, out pattern)) return ((ValuePattern)pattern).Current.Value;
        throw new InvalidOperationException("Notepad's text area cannot be read.");
    }

    public static string Screenshot(out int width, out int height)
    {
        RECT r = ContentBounds(FindNotepad());
        int w = r.Right - r.Left, h = r.Bottom - r.Top;
        using (var full = new Bitmap(w, h, PixelFormat.Format32bppArgb))
        {
            using (var g = Graphics.FromImage(full)) g.CopyFromScreen(r.Left, r.Top, 0, 0, new Size(w, h));
            double scale = w > MAX_SHOT_WIDTH ? (double)MAX_SHOT_WIDTH / w : 1.0;
            width = (int)Math.Round(w * scale);
            height = (int)Math.Round(h * scale);
            using (var shot = new Bitmap(width, height, PixelFormat.Format24bppRgb))
            using (var ms = new MemoryStream())
            {
                using (var g = Graphics.FromImage(shot))
                {
                    g.InterpolationMode = InterpolationMode.HighQualityBicubic;
                    g.DrawImage(full, 0, 0, width, height);
                }
                shot.Save(ms, ImageFormat.Png);
                return Convert.ToBase64String(ms.ToArray());
            }
        }
    }

    // Controls the spike must never press: they reach the clipboard, files,
    // other windows, the web or settings. Matched against the UI Automation
    // name of the clicked element and of its parents.
    static readonly string[] DeniedNames = {
        "paste", "search with bing", "open", "new window", "new tab", "save", "print", "page setup",
        "close tab", "close window", "exit", "settings", "copilot", "rewrite", "summarize", "recent",
    };

    /// The element under a screen point. WinUI pop-ups (Notepad's menus) answer
    /// FromPoint with their host pane, so search inside it for the smallest
    /// element that contains the point. Null if nothing can be identified.
    static AutomationElement ElementAt(int x, int y)
    {
        var point = new System.Windows.Point(x, y);
        AutomationElement element;
        try { element = AutomationElement.FromPoint(point); }
        catch (Exception) { return null; }
        if (element == null || element.Current.ControlType != ControlType.Pane) return element;
        AutomationElement best = null;
        double bestArea = double.MaxValue;
        foreach (AutomationElement inner in element.FindAll(TreeScope.Descendants, Condition.TrueCondition))
        {
            System.Windows.Rect b = inner.Current.BoundingRectangle;
            if (!b.IsEmpty && b.Contains(point) && b.Width * b.Height < bestArea) { best = inner; bestArea = b.Width * b.Height; }
        }
        // A pop-up point with nothing identifiable under it is refused by the caller.
        if (best == null && element.Current.Name.IndexOf("pop", StringComparison.OrdinalIgnoreCase) >= 0) return null;
        return best ?? element;
    }

    static string DeniedTarget(int x, int y)
    {
        AutomationElement element = ElementAt(x, y);
        if (element == null) return "an element UI Automation cannot identify";
        TreeWalker walker = TreeWalker.ControlViewWalker;
        for (int depth = 0; element != null && depth < 4; depth++)
        {
            string name = (element.Current.Name ?? "").Trim().ToLowerInvariant();
            foreach (string denied in DeniedNames)
                if (name == denied || name.StartsWith(denied + " ") || name.StartsWith(denied + "\t") || name.StartsWith(denied + "."))
                    return "\"" + element.Current.Name + "\"";
            element = walker.GetParent(element);
        }
        return null;
    }

    /// Read-only, for debugging the deny list: what UI Automation reports at a grid point.
    public static string Describe(int gx, int gy)
    {
        RECT r = ContentBounds(FindNotepad());
        int x = r.Left + (int)Math.Round(gx * (r.Right - r.Left - 1) / 1000.0);
        int y = r.Top + (int)Math.Round(gy * (r.Bottom - r.Top - 1) / 1000.0);
        var parts = new System.Collections.Generic.List<string>();
        parts.Add("point " + x + "," + y + " in " + r.Left + "," + r.Top + "-" + r.Right + "," + r.Bottom);
        AutomationElement element = ElementAt(x, y);
        TreeWalker walker = TreeWalker.ControlViewWalker;
        for (int depth = 0; element != null && depth < 6; depth++)
        {
            System.Windows.Rect b = element.Current.BoundingRectangle;
            parts.Add(element.Current.ControlType.ProgrammaticName + " '" + element.Current.Name + "' [" + b.Left + "," + b.Top + " " + b.Width + "x" + b.Height + "]");
            element = walker.GetParent(element);
        }
        return string.Join(" < ", parts.ToArray());
    }

    public static void Click(int gx, int gy)
    {
        if (gx < 0 || gx > 1000 || gy < 0 || gy > 1000) throw new ArgumentOutOfRangeException("grid point outside 0..1000");
        RECT r = ContentBounds(FindNotepad());
        int x = r.Left + (int)Math.Round(gx * (r.Right - r.Left - 1) / 1000.0);
        int y = r.Top + (int)Math.Round(gy * (r.Bottom - r.Top - 1) / 1000.0);
        POINT p; p.X = x; p.Y = y;
        IntPtr root = GetAncestor(WindowFromPoint(p), GA_ROOT);
        if (!IsNotepad(root)) throw new InvalidOperationException("Refused: another window covers that point of Notepad.");
        string denied = DeniedTarget(x, y);
        if (denied != null) throw new InvalidOperationException("Refused: clicking " + denied + " is not allowed in this spike.");
        if (!SetCursorPos(x, y)) throw new InvalidOperationException("SetCursorPos failed.");
        var inputs = new INPUT[2];
        inputs[0].type = INPUT_MOUSE; inputs[0].u.mi.dwFlags = MOUSEEVENTF_LEFTDOWN; inputs[0].u.mi.dwExtraInfo = Tag;
        inputs[1].type = INPUT_MOUSE; inputs[1].u.mi.dwFlags = MOUSEEVENTF_LEFTUP; inputs[1].u.mi.dwExtraInfo = Tag;
        Send(inputs);
    }

    static void RequireNotepadInFront()
    {
        if (!IsNotepad(GetForegroundWindow())) throw new InvalidOperationException("Refused: Notepad is not the active window. Click inside Notepad first.");
    }

    static INPUT Key(ushort vk, ushort scan, uint flags)
    {
        var i = new INPUT();
        i.type = INPUT_KEYBOARD;
        i.u.ki.wVk = vk; i.u.ki.wScan = scan; i.u.ki.dwFlags = flags; i.u.ki.dwExtraInfo = Tag;
        return i;
    }

    public static void TypeText(string text)
    {
        RequireNotepadInFront();
        IntPtr front = GetForegroundWindow();
        string normalised = text.Replace("\r\n", "\n").Replace("\r", "\n");
        foreach (char c in normalised)
        {
            // Re-check before every character (a cheap handle compare): clicking
            // another window stops typing at once.
            if (GetForegroundWindow() != front) throw new InvalidOperationException("Refused: Notepad stopped being the active window.");
            if (c == '\n') Send(new[] { Key(0x0D, 0, 0), Key(0x0D, 0, KEYEVENTF_KEYUP) });
            else if (c == '\t') Send(new[] { Key(0x09, 0, 0), Key(0x09, 0, KEYEVENTF_KEYUP) });
            else Send(new[] { Key(0, c, KEYEVENTF_UNICODE), Key(0, c, KEYEVENTF_UNICODE | KEYEVENTF_KEYUP) });
            Thread.Sleep(TYPE_DELAY_MS);
        }
    }

    public static void PressKeys(string chord)
    {
        RequireNotepadInFront();
        bool ctrl = chord.StartsWith("ctrl+");
        string key = ctrl ? chord.Substring(5) : chord;
        ushort vk; bool extended = false;
        switch (key)
        {
            case "enter": vk = 0x0D; break;
            case "tab": vk = 0x09; break;
            case "escape": vk = 0x1B; break;
            case "backspace": vk = 0x08; break;
            case "delete": vk = 0x2E; extended = true; break;
            case "up": vk = 0x26; extended = true; break;
            case "down": vk = 0x28; extended = true; break;
            case "left": vk = 0x25; extended = true; break;
            case "right": vk = 0x27; extended = true; break;
            case "home": vk = 0x24; extended = true; break;
            case "end": vk = 0x23; extended = true; break;
            case "a": vk = 0x41; break;
            case "z": vk = 0x5A; break;
            default: throw new ArgumentException("key not allowed: " + chord);
        }
        if (ctrl && !(key == "a" || key == "z" || key == "home" || key == "end")) throw new ArgumentException("chord not allowed: " + chord);
        if (!ctrl && (key == "a" || key == "z")) throw new ArgumentException("key not allowed: " + chord);
        uint ext = extended ? KEYEVENTF_EXTENDEDKEY : 0;
        var list = new System.Collections.Generic.List<INPUT>();
        if (ctrl) list.Add(Key(0x11, 0, 0));
        list.Add(Key(vk, 0, ext));
        list.Add(Key(vk, 0, ext | KEYEVENTF_KEYUP));
        if (ctrl) list.Add(Key(0x11, 0, KEYEVENTF_KEYUP));
        Send(list.ToArray());
    }

    static void Send(INPUT[] inputs)
    {
        uint sent = SendInput((uint)inputs.Length, inputs, Marshal.SizeOf(typeof(INPUT)));
        if (sent != inputs.Length) throw new InvalidOperationException("SendInput was blocked (error " + Marshal.GetLastWin32Error() + ").");
    }
}
'@

[SpikeDesktop]::Init($env:SPIKE_NOTEPAD_TITLE)
$shell = New-Object -ComObject WScript.Shell

function Write-Reply($reply) {
    [Console]::Out.WriteLine(($reply | ConvertTo-Json -Compress -Depth 3))
    [Console]::Out.Flush()
}

Write-Reply @{ ready = $true }

while ($null -ne ($line = [Console]::In.ReadLine())) {
    if ($line.Trim().Length -eq 0) { continue }
    try {
        $request = $line | ConvertFrom-Json
        switch ($request.op) {
            'screenshot' {
                $w = 0; $h = 0
                $png = [SpikeDesktop]::Screenshot([ref]$w, [ref]$h)
                Write-Reply @{ ok = $true; png = $png; width = $w; height = $h }
            }
            'click' {
                [SpikeDesktop]::Click([int]$request.x, [int]$request.y)
                Write-Reply @{ ok = $true }
            }
            'type' {
                $text = [System.Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($request.text))
                [SpikeDesktop]::TypeText($text)
                Write-Reply @{ ok = $true }
            }
            'key' {
                [SpikeDesktop]::PressKeys([string]$request.chord)
                Write-Reply @{ ok = $true }
            }
            'focus' {
                # Bring Notepad to the front: needed before a run, as other windows may cover it.
                # By title: activating by process id fails for Windows 11 Notepad.
                $title = [SpikeDesktop]::NotepadTitle()
                for ($i = 0; $i -lt 5 -and -not [SpikeDesktop]::NotepadInFront(); $i++) {
                    $null = $shell.AppActivate($title)
                    Start-Sleep -Milliseconds 200
                }
                if (-not [SpikeDesktop]::NotepadInFront()) { throw 'Could not bring Notepad to the front.' }
                Write-Reply @{ ok = $true }
            }
            'describe' {
                Write-Reply @{ ok = $true; text = [SpikeDesktop]::Describe([int]$request.x, [int]$request.y) }
            }
            'read_text' {
                Write-Reply @{ ok = $true; text = [SpikeDesktop]::ReadText() }
            }
            'probe' {
                # Read-only: finds the Notepad window without capturing or touching anything.
                $reason = [SpikeDesktop]::Probe()
                Write-Reply @{ ok = $true; notepad = ($null -eq $reason); reason = $reason }
            }
            default { Write-Reply @{ ok = $false; error = "unknown op: $($request.op)" } }
        }
    }
    catch {
        $inner = $_.Exception
        while ($null -ne $inner.InnerException) { $inner = $inner.InnerException }
        Write-Reply @{ ok = $false; error = $inner.Message }
    }
}
