// Trình kiểm tra bàn phím tương tác.
// Trên Windows dùng low-level keyboard hook để bắt cả phím numpad, media, phím mở rộng...
// Nếu không khởi động được hook, tự chuyển sang chế độ đọc keypress của terminal.

import { spawn } from 'node:child_process';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';

import {
  c,
  drawFrame,
  terminalSize,
} from '../ui.js';
import { errorMessage } from '../util.js';
import { detectKeyboards } from './detect.js';
import {
  buildKeyboardLines,
  buildKeyboardMessageLines,
  mapHookKey,
  mapKeypress,
  totalTestableKeys,
} from './layout.js';

const HOOK_SCRIPT = fileURLToPath(new URL('./win-key-hook.ps1', import.meta.url));
const TITLE = 'KIỂM TRA BÀN PHÍM';

function loadingLines(message, frame = 0) {
  const dots = '.'.repeat((frame % 4) + 1).padEnd(4, ' ');
  return [
    c.boldCyan(TITLE),
    '',
    c.cyan(`${message}${dots}`),
    '',
    c.gray('Vui lòng chờ trong giây lát…'),
  ];
}

async function withSpinner(task, message) {
  let frame = 0;
  const draw = () => drawFrame(loadingLines(message, frame++).map((line) => `  ${line}`));
  draw();
  const timer = setInterval(draw, 180);
  try {
    return await task();
  } finally {
    clearInterval(timer);
  }
}

/**
 * Khởi động tiến trình PowerShell chứa low-level keyboard hook.
 * Promise resolve khi nhận {"t":"ready"}; reject nếu lỗi/timeout.
 */
function startWindowsHook() {
  return new Promise((resolve, reject) => {
    let child;
    try {
      child = spawn(
        'powershell.exe',
        [
          '-NoLogo', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass',
          '-File', HOOK_SCRIPT, String(process.pid),
        ],
        { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true },
      );
    } catch (error) {
      reject(error);
      return;
    }

    let settled = false;
    let ready = false;
    let stopped = false;
    let stderrText = '';
    let runtimeHandler = null;
    let exitCallback = null;

    const rl = readline.createInterface({ input: child.stdout, crlfDelay: Infinity });

    const startupTimer = setTimeout(() => {
      failStartup(new Error('Hết thời gian chờ khởi động bộ bắt phím.'));
    }, 20000);

    function cleanupStartup() {
      clearTimeout(startupTimer);
    }

    function failStartup(error) {
      if (settled) return;
      settled = true;
      cleanupStartup();
      try { rl.close(); } catch { /* bỏ qua */ }
      try { child.kill(); } catch { /* bỏ qua */ }
      reject(error);
    }

    const controller = {
      setHandler(fn) { runtimeHandler = fn; },
      setExitHandler(fn) { exitCallback = fn; },
      stop() {
        stopped = true;
        cleanupStartup();
        try { rl.close(); } catch { /* bỏ qua */ }
        try { child.kill(); } catch { /* bỏ qua */ }
      },
    };

    child.stderr.on('data', (chunk) => {
      if (stderrText.length < 1500) stderrText += String(chunk);
    });

    rl.on('line', (line) => {
      const text = line.trim();
      if (!text.startsWith('{')) return;
      let msg;
      try { msg = JSON.parse(text); } catch { return; }
      if (msg.t === 'ready') {
        if (settled) return;
        settled = true;
        ready = true;
        cleanupStartup();
        resolve(controller);
        return;
      }
      if (msg.t === 'error') {
        if (!ready) {
          failStartup(new Error(msg.message || 'Bộ bắt phím báo lỗi.'));
        }
        return;
      }
      if (ready && runtimeHandler) runtimeHandler(msg);
    });

    child.on('error', (error) => {
      if (!settled) failStartup(error);
    });

    child.on('exit', (code) => {
      if (!settled) {
        const detail = stderrText.trim().split(/\r?\n/).filter(Boolean).slice(-1)[0];
        failStartup(new Error(detail || `Bộ bắt phím dừng sớm (mã ${code}).`));
        return;
      }
      if (!stopped && exitCallback) exitCallback(code);
    });
  });
}

function attachRawTerminal(stdin, onKey) {
  readline.emitKeypressEvents(stdin);
  const wasRaw = Boolean(stdin.isRaw);
  stdin.setRawMode(true);
  stdin.resume();
  const listener = (sequence, key) => onKey(sequence, key || {});
  stdin.on('keypress', listener);
  return () => {
    stdin.off('keypress', listener);
    try { stdin.setRawMode(wasRaw); } catch { /* bỏ qua */ }
    if (typeof stdin.pause === 'function') stdin.pause();
  };
}

/**
 * Chạy màn hình kiểm tra bàn phím cho tới khi người dùng nhấn Esc.
 * Yêu cầu đang ở chế độ toàn màn hình (hoặc ít nhất stdout là TTY).
 * @param {{ detectionLoader?: () => Promise<object>, forceCompat?: boolean }} options
 */
export async function runKeyboardTest({ detectionLoader = detectKeyboards, forceCompat = false } = {}) {
  const stdin = process.stdin;
  const stdout = process.stdout;

  let detection;
  try {
    detection = await withSpinner(() => detectionLoader(), 'Đang nhận diện bàn phím đang kết nối');
  } catch (error) {
    detection = {
      gaming: false,
      brand: null,
      gamingDevices: [],
      standardDevices: [],
      allDevices: [],
      error: errorMessage(error),
    };
  }
  if (!detection || typeof detection !== 'object') detection = { gaming: false };

  const state = {
    tested: new Set(),
    pressed: new Set(),
    lastId: null,
    unknown: null,
  };
  let hookMode = false;
  let finished = false;
  let hookController = null;
  let stopRaw = null;
  let flashTimer = null;

  let resolveDone;
  const donePromise = new Promise((resolve) => { resolveDone = resolve; });

  const render = () => {
    if (finished) return;
    const size = terminalSize(stdout);
    const lines = buildKeyboardLines(state, {
      width: Math.max(40, size.cols - 4),
      rows: size.rows,
      detection,
      hookMode,
    });
    drawFrame(lines.map((line) => `  ${line}`));
  };

  const finish = () => {
    if (finished) return;
    finished = true;
    if (flashTimer) clearTimeout(flashTimer);
    resolveDone();
  };

  const onResize = () => render();

  const stopAux = () => {
    stdout.off('resize', onResize);
    if (hookController) {
      try { hookController.stop(); } catch { /* bỏ qua */ }
      hookController = null;
    }
    if (stopRaw) {
      try { stopRaw(); } catch { /* bỏ qua */ }
      stopRaw = null;
    }
    if (flashTimer) {
      clearTimeout(flashTimer);
      flashTimer = null;
    }
  };

  function showFatal(message) {
    const lines = buildKeyboardMessageLines(
      TITLE,
      `${message} Nhấn Esc để quay lại.`,
      'Esc: quay lại',
    );
    drawFrame(lines.map((line) => `  ${line}`));
  }

  function fallbackToRaw(reason) {
    if (finished) return false;
    hookMode = false;
    state.pressed.clear();
    try {
      stopRaw = attachRawTerminal(stdin, rawKeyHandler);
      render();
      return true;
    } catch (error) {
      showFatal(`Không thể đọc phím từ terminal (${errorMessage(error)}).`);
      return false;
    }
  }

  function markTested(id) {
    if (!id) return;
    if (id === 'esc') return;
    state.tested.add(id);
    state.lastId = id;
  }

  function hookKeyHandler(msg) {
    if (finished) return;
    if (msg.t === 'd') {
      const id = mapHookKey(msg);
      if (id === 'esc') {
        finish();
        return;
      }
      if (id) {
        state.pressed.add(id);
        state.tested.add(id);
        state.lastId = id;
        state.unknown = null;
        render();
      } else {
        state.unknown = { vk: msg.vk, sc: msg.sc };
        render();
      }
    } else if (msg.t === 'u') {
      const id = mapHookKey(msg);
      if (id && state.pressed.delete(id)) render();
    }
  }

  function rawKeyHandler(sequence, key) {
    if (finished) return;
    if (key && key.ctrl && (key.name === 'c' || key.name === 'C')) {
      finish();
      return;
    }
    if (key && key.name === 'escape') {
      finish();
      return;
    }
    const mapped = mapKeypress(key);
    if (!mapped) return;
    state.unknown = null;
    const pressedNow = [];
    if (mapped.shift) { markTested('lshift'); pressedNow.push('lshift'); }
    if (mapped.ctrl) { markTested('lctrl'); pressedNow.push('lctrl'); }
    if (mapped.alt) { markTested('lalt'); pressedNow.push('lalt'); }
    if (mapped.id && mapped.id !== 'esc') {
      markTested(mapped.id);
      pressedNow.push(mapped.id);
    }
    if (!pressedNow.length) return;
    for (const id of pressedNow) state.pressed.add(id);
    render();
    if (flashTimer) clearTimeout(flashTimer);
    flashTimer = setTimeout(() => {
      flashTimer = null;
      for (const id of pressedNow) state.pressed.delete(id);
      render();
    }, 160);
  }

  try {
    stdout.on('resize', onResize);

    if (process.platform === 'win32' && !forceCompat) {
      try {
        const controller = await withSpinner(() => startWindowsHook(), 'Đang khởi động bộ bắt phím Windows');
        if (finished) {
          controller.stop();
        } else {
          hookController = controller;
          hookMode = true;
          controller.setHandler(hookKeyHandler);
          controller.setExitHandler(() => {
            if (finished) return;
            // Bộ bắt phím dừng đột ngột: thử chuyển sang chế độ terminal.
            const old = hookController;
            hookController = null;
            if (old) { try { old.stop(); } catch { /* bỏ qua */ } }
            if (!fallbackToRaw('hook-exit')) finish();
          });
        }
      } catch {
        hookMode = false;
      }
    }

    if (!hookMode && !finished) {
      if (!stdin.isTTY) {
        throw new Error('Cần chạy trong terminal tương tác (TTY) để kiểm tra bàn phím.');
      }
      if (!fallbackToRaw('start')) {
        // Không đọc được bàn phím: chờ Esc/Enter nếu có thể, nếu không thì kết thúc.
        if (!stdin.isTTY) throw new Error('Không thể đọc phím từ terminal.');
        await new Promise((resolve) => {
          const stop = attachRawTerminal(stdin, (seq, key) => {
            if (key && (key.name === 'escape' || key.name === 'return' || key.name === 'enter')) {
              stop();
              resolve();
            }
          });
        });
      }
    }

    if (!finished) render();
    await donePromise;
  } finally {
    stopAux();
  }
}

/** Số phím có thể kiểm tra (dùng cho thông báo/kiểm thử). */
export { totalTestableKeys };
