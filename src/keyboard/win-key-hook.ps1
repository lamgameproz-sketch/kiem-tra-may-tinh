param(
  [int]$ParentPid = 0
)

# Bộ bắt phím toàn cục (low-level keyboard hook) cho Windows.
# - Ghi từng sự kiện keydown/keyup ra stdout dưới dạng JSON (mỗi dòng một sự kiện).
# - Tạm chặn phím để không gõ ra ứng dụng khác trong lúc kiểm tra.
# - Tự gỡ hook và thoát nếu tiến trình cha (Node) không còn tồn tại.
# Lưu ý: hook không thể chặn Ctrl+Alt+Del (do Windows xử lý) và không thấy phím Fn
# hoặc phím nguồn nếu firmware của bàn phím không gửi tín hiệu bàn phím chuẩn.

$ErrorActionPreference = 'Stop'

$source = @'
using System;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Threading;

public static class KiemTraKeyHook
{
    private const int WH_KEYBOARD_LL = 13;
    private const int WM_KEYDOWN = 0x0100;
    private const int WM_KEYUP = 0x0101;
    private const int WM_SYSKEYDOWN = 0x0104;
    private const int WM_SYSKEYUP = 0x0105;
    private const int WM_QUIT = 0x0012;
    private const uint LLKHF_EXTENDED = 0x01;
    private const uint LLKHF_INJECTED = 0x10;

    private delegate IntPtr LowLevelKeyboardProc(int nCode, IntPtr wParam, IntPtr lParam);

    [StructLayout(LayoutKind.Sequential)]
    private struct KBDLLHOOKSTRUCT
    {
        public uint vkCode;
        public uint scanCode;
        public uint flags;
        public uint time;
        public UIntPtr dwExtraInfo;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct MSG
    {
        public IntPtr hwnd;
        public uint message;
        public UIntPtr wParam;
        public IntPtr lParam;
        public uint time;
        public int ptX;
        public int ptY;
    }

    [DllImport("user32.dll", SetLastError = true)]
    private static extern IntPtr SetWindowsHookEx(int idHook, LowLevelKeyboardProc lpfn, IntPtr hMod, uint dwThreadId);

    [DllImport("user32.dll", SetLastError = true)]
    private static extern bool UnhookWindowsHookEx(IntPtr hhk);

    [DllImport("user32.dll")]
    private static extern IntPtr CallNextHookEx(IntPtr hhk, int nCode, IntPtr wParam, IntPtr lParam);

    [DllImport("kernel32.dll", CharSet = CharSet.Auto, SetLastError = true)]
    private static extern IntPtr GetModuleHandle(string lpModuleName);

    [DllImport("kernel32.dll")]
    private static extern uint GetCurrentThreadId();

    [DllImport("user32.dll")]
    private static extern int GetMessage(out MSG lpMsg, IntPtr hWnd, uint wMsgFilterMin, uint wMsgFilterMax);

    [DllImport("user32.dll", SetLastError = true)]
    private static extern bool PostThreadMessage(uint idThread, uint Msg, UIntPtr wParam, IntPtr lParam);

    private static LowLevelKeyboardProc _proc = HookCallback;
    private static IntPtr _hookID = IntPtr.Zero;
    private static uint _mainThreadId = 0;
    private static int _parentPid = 0;
    private static volatile bool _parentGone = false;
    private static Timer _timer = null;

    public static void Run(int parentPid)
    {
        _parentPid = parentPid;
        _mainThreadId = GetCurrentThreadId();
        IntPtr moduleHandle = GetModuleHandle(null);
        _hookID = SetWindowsHookEx(WH_KEYBOARD_LL, _proc, moduleHandle, 0);
        if (_hookID == IntPtr.Zero)
        {
            int err = Marshal.GetLastWin32Error();
            throw new System.ComponentModel.Win32Exception(err);
        }

        Console.WriteLine("{\"t\":\"ready\"}");
        Console.Out.Flush();

        if (_parentPid > 0)
        {
            _timer = new Timer(CheckParent, null, 500, 300);
        }

        MSG msg;
        while (GetMessage(out msg, IntPtr.Zero, 0, 0) > 0)
        {
            // Không cần dispatch: chỉ cần bơm message queue để hook callbacks chạy.
        }

        if (_hookID != IntPtr.Zero)
        {
            UnhookWindowsHookEx(_hookID);
            _hookID = IntPtr.Zero;
        }
    }

    private static void CheckParent(object state)
    {
        if (_parentGone || _parentPid <= 0) return;
        bool alive = true;
        try
        {
            Process.GetProcessById(_parentPid);
        }
        catch
        {
            alive = false;
        }
        if (!alive)
        {
            _parentGone = true;
            try { UnhookWindowsHookEx(_hookID); } catch { }
            _hookID = IntPtr.Zero;
            try { PostThreadMessage(_mainThreadId, WM_QUIT, UIntPtr.Zero, IntPtr.Zero); } catch { }
        }
    }

    private static IntPtr HookCallback(int nCode, IntPtr wParam, IntPtr lParam)
    {
        if (nCode < 0) return CallNextHookEx(_hookID, nCode, wParam, lParam);
        if (_parentGone) return CallNextHookEx(_hookID, nCode, wParam, lParam);

        KBDLLHOOKSTRUCT info = (KBDLLHOOKSTRUCT)Marshal.PtrToStructure(lParam, typeof(KBDLLHOOKSTRUCT));
        uint msg = (uint)wParam.ToInt32();
        bool isDown = (msg == WM_KEYDOWN || msg == WM_SYSKEYDOWN);
        bool isUp = (msg == WM_KEYUP || msg == WM_SYSKEYUP);

        // Bỏ qua và chặn cả sự kiện do phần mềm giả lập (macro, remote...) khi đang kiểm tra.
        if (isDown || isUp)
        {
            if ((info.flags & LLKHF_INJECTED) == 0)
            {
                string type = isDown ? "d" : "u";
                int ext = ((info.flags & LLKHF_EXTENDED) != 0) ? 1 : 0;
                Console.WriteLine("{\"t\":\"" + type + "\",\"vk\":" + info.vkCode + ",\"sc\":" + info.scanCode + ",\"ext\":" + ext + "}");
                Console.Out.Flush();
            }
            return (IntPtr)1;
        }
        return CallNextHookEx(_hookID, nCode, wParam, lParam);
    }
}
'@

try {
  Add-Type -TypeDefinition $source -Language CSharp
  [KiemTraKeyHook]::Run($ParentPid)
}
catch {
  $msg = $_.Exception.Message
  if ($null -eq $msg) { $msg = 'Không khởi động được bộ bắt phím.' }
  if ($msg.Length -gt 300) { $msg = $msg.Substring(0, 300) }
  $msg = $msg.Replace('\', '\\').Replace('"', '\"').Replace("`r", ' ').Replace("`n", ' ')
  [Console]::Out.WriteLine('{"t":"error","message":"' + $msg + '"}')
  exit 1
}
