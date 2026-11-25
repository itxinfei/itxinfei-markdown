/*
 * S-06 WebView2 渲染进程崩溃恢复演练（真实桌面窗口 CDP 9222）
 *
 * 判据（方案 5.4）：ST-05 ≤3 s `[目标]`（从崩溃被检测到编辑区重新可输入），
 *   且「草稿内容完整」——恢复后正文必须包含崩溃前输入的内容。
 *
 * 每轮：
 *   1) 打开大文档 → 用 CDP 真实按键输入 600 字（触发 500 字阈值的草稿写入）
 *   2) 等草稿落盘（<appData>/drafts/*.draft 出现）
 *   3) taskkill 杀 --type=renderer → 由 Rust 侧 ProcessFailed 触发重载
 *   4) 等编辑区重新可用、恢复面板出现 → 点「恢复草稿」
 *   5) 断言正文含本轮标记文本；再断言草稿已被删除
 *
 * 时间轴：t_kill（脚本）、检测（recovery.log 里 `webview process failed` 行的 epoch）、
 *   t_editor（编辑区重新可打字）、t_panel（面板出现）、t_restored（内容对上）。
 *
 * C-18：只写原始测量，不写 verdict；判定在 gen-stability-evidence.mjs。
 * 前提：窗口带 XINFEIMD_DRILL_APP_DATA 与 --remote-debugging-port=9222 启动。
 *   node scripts/drill-s06.mjs --rounds=3
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";

const PORT = Number(process.env.TAURI_CDP_PORT || 9222);
const OUT_DIR = path.join(process.cwd(), "docs", "benchmarks", "stability");
const CORPUS = path.join(process.cwd(), "docs", "benchmarks", "tree-fixture", "large-corpus");
const TARGET_FILE = "large-doc.md";
const APP_DATA = process.env.XINFEIMD_DRILL_APP_DATA || "";
const DRAFTS = APP_DATA ? path.join(APP_DATA, "drafts") : "";
const RECOVERY_LOG = APP_DATA ? path.join(APP_DATA, "recovery.log") : "";

const arg = (name, dflt) => {
  const hit = process.argv.find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.split("=")[1] : dflt;
};
const ROUNDS = Number(arg("rounds", 3));
const MARK_CHARS = 600;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function connect(openMs = 4000, evalMs = 6000) {
  const r = await fetch(`http://127.0.0.1:${PORT}/json`, { signal: AbortSignal.timeout(1200) });
  const targets = await r.json();
  const page = targets.find((t) => t.type === "page" && t.url.includes("1420"));
  if (!page) throw new Error("找不到 1420 页面目标");
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((res, rej) => {
    ws.onopen = res;
    ws.onerror = () => rej(new Error("WS 打开失败"));
    setTimeout(() => rej(new Error("WS 打开超时")), openMs);
  });
  let id = 0;
  const pend = new Map();
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.id && pend.has(m.id)) {
      pend.get(m.id)(m);
      pend.delete(m.id);
    }
  };
  const send = (method, params = {}) =>
    new Promise((resolve) => {
      const i2 = ++id;
      const timer = setTimeout(() => {
        pend.delete(i2);
        resolve({ __timeout: true });
      }, evalMs);
      pend.set(i2, (m) => {
        clearTimeout(timer);
        resolve(m.result ?? m.error ?? {});
      });
      ws.send(JSON.stringify({ id: i2, method, params }));
    });
  const ev = (exp) =>
    send("Runtime.evaluate", { expression: exp, returnByValue: true, awaitPromise: true }).then((r) =>
      r && !r.__timeout ? r.result?.value : undefined
    );
  return { ws, send, ev };
}

const PS_RENDERER = [
  "Get-CimInstance Win32_Process -Filter \"Name='msedgewebview2.exe'\"",
  "| Where-Object { $_.CommandLine -match '--type=renderer' }",
  "| Select-Object -ExpandProperty ProcessId",
].join(" ");

function rendererPid() {
  const out = execFileSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", PS_RENDERER], {
    encoding: "utf8",
    timeout: 20000,
    windowsHide: true,
  });
  return Number(String(out).trim().split(/\r?\n/)[0] || 0);
}

function listDrafts() {
  if (!DRAFTS) return [];
  try {
    return fs.readdirSync(DRAFTS).filter((f) => f.endsWith(".draft"));
  } catch {
    return [];
  }
}

function recoveryEvents() {
  if (!RECOVERY_LOG) return [];
  try {
    return fs
      .readFileSync(RECOVERY_LOG, "utf8")
      .split("\n")
      .filter(Boolean)
      .map((line) => {
        const m = line.match(/^(\d+) \[(\w+)\] (.*)$/);
        return m ? { epoch: Number(m[1]), level: m[2], message: m[3] } : null;
      })
      .filter(Boolean);
  } catch {
    return [];
  }
}

async function waitFor(fn, timeoutMs, pollMs = 50) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const hit = await fn();
    if (hit) return hit;
    await sleep(pollMs);
  }
  return null;
}

/** 真实点击进入编辑区，再真实按键输入。CDP Input.insertText 只有在编辑器
    真正获得焦点后才落进 ProseMirror —— 只调 focus() 不可靠（本脚本踩过）。 */
async function typeIntoEditor(ctx, text) {
  const rect = await ctx.ev(`(()=>{const pm=document.querySelector('.ProseMirror');if(!pm)return null;pm.focus();const r=pm.getBoundingClientRect();return [r.x,r.y,r.width,r.height]})()`);
  if (!rect) return false;
  const x = Math.round(rect[0] + 40);
  const y = Math.round(rect[1] + 20);
  await ctx.send("Input.dispatchMouseEvent", { type: "mousePressed", x, y, button: "left", clickCount: 1 });
  await ctx.send("Input.dispatchMouseEvent", { type: "mouseReleased", x, y, button: "left", clickCount: 1 });
  await sleep(120);
  const before = await ctx.ev(`document.querySelector('.ProseMirror')?.textContent?.length ?? -1`);
  await ctx.send("Input.insertText", { text });
  await sleep(120);
  const after = await ctx.ev(`document.querySelector('.ProseMirror')?.textContent?.length ?? -2`);
  return { ok: after === before + text.length, before, after };
}

/* 磁盘 md 字符数 ≠ 编辑器纯文本字符数：Markdown 语法标记经 Milkdown 渲染后会被吃掉
   （本夹具 329074 → 约 25 万）。期望值取「稳定且 >1000 的编辑器文本长度」，不拿磁盘
   字符数硬比，否则每轮 chars_before 都记成 0，证据里出现自相矛盾的规模。 */
async function openDoc(ctx) {
  /* 先 file-new 清空编辑器：对「已打开的那个文件」再点一次行不会重载内容，
     不先清空就会把上一轮恢复出来的内容当成磁盘版本。 */
  await ctx.ev(`window.dispatchEvent(new CustomEvent('menu-command',{detail:'file-new'}))`);
  await sleep(400);
  await clearDrafts(ctx);
  await ctx.ev(`window.dispatchEvent(new CustomEvent('xinfeimd:tree-load',{detail:${JSON.stringify(CORPUS)}}))`);
  await sleep(900);
  for (let attempt = 0; attempt < 3; attempt += 1) {
    await ctx.ev(`(()=>{
      const rows=[...document.querySelectorAll('[data-tree-row], .tree-row')];
      const hit=rows.find(e=>{
        const key=e.getAttribute('data-tree-row')||'';
        return key.endsWith(${JSON.stringify(TARGET_FILE)}) || (e.textContent||'').trim().startsWith(${JSON.stringify(TARGET_FILE)});
      });
      if(hit) hit.click();
      return !!hit;
    })()`);
    const ok = await waitFor(async () => {
      const n = await ctx.ev(`document.querySelector('.ProseMirror')?.textContent?.length ?? 0`);
      return typeof n === "number" && n > 1000 ? n : null;
    }, 12000, 250);
    if (ok) {
      await sleep(300);
      const stable = await ctx.ev(`document.querySelector('.ProseMirror')?.textContent?.length ?? 0`);
      if (Math.abs(stable - ok) <= 2) return stable;
    }
  }
  return 0;
}

/** 清场：把上一轮遗留的草稿全部丢弃，避免面板里混入旧条目影响判定。 */
async function clearDrafts(ctx) {
  await ctx.ev(`(async()=>{
    const inv = window.__TAURI_INTERNALS__.invoke;
    const list = await inv('list_drafts');
    for (const d of list) await inv('discard_draft', { docId: d.docId });
    return list.length;
  })()`);
}

const rounds = [];
let ctx = await connect();
/* 等前端真正挂载完（文件树监听器/编辑器都在），否则首个 tree-load 事件会丢。 */
await waitFor(
  async () => (await ctx.ev(`!!(document.querySelector('.ProseMirror') && document.querySelector('[data-tree-row], .tree-row, .file-panel'))`)) === true,
  30000,
  200
);
const diskChars = fs.readFileSync(path.join(CORPUS, TARGET_FILE), "utf8").length;
const setup = {
  corpus: CORPUS,
  target: TARGET_FILE,
  disk_chars: diskChars,
  disk_chars_note: "磁盘 md 字符数（含 Markdown 语法标记），非编辑器纯文本字符数；后者见各轮 chars_before",
  app_data: APP_DATA,
  drafts_dir: DRAFTS,
  rounds: ROUNDS,
  mark_chars: MARK_CHARS,
  started_at: new Date().toISOString(),
};

try {
  /* 语料只读：关掉自动保存，避免恢复后的未保存内容被写回夹具文件。 */
  await ctx.ev(`localStorage.setItem('xinfeimd-autosave','0')`);
  for (let i = 1; i <= ROUNDS; i += 1) {
    const before = await openDoc(ctx);

    /* 真实按键输入 600 字：命中 500 字阈值 → 立即写草稿（不依赖 30 s 定时器）。
       标记前缀长度逐轮固定为 14，补齐到恰好 600，不用写死的 16（会得到 598）。 */
    const prefix = `DRAFT-MARK-${String(i).padStart(2, "0")}-`;
    const mark = prefix + "x".repeat(Math.max(8, MARK_CHARS - prefix.length));
    let typed = await typeIntoEditor(ctx, mark);
    if (!typed || !typed.ok) {
      await sleep(300);
      typed = await typeIntoEditor(ctx, mark);
    }
    const typedChars = typed ? typed.after : -1;

    const draftAppeared = await waitFor(() => (listDrafts().length ? listDrafts() : null), 12000);

    const pid = rendererPid();
    const tKill = Date.now();
    let killed = false;
    if (pid) {
      try {
        execFileSync("taskkill", ["/F", "/PID", String(pid)], { encoding: "utf8", windowsHide: true });
        killed = true;
      } catch {
        killed = false;
      }
    }

    /* 检测时刻取 recovery.log 里的 ProcessFailed 事件（Rust 侧 epoch ms）。 */
    const failed = await waitFor(() => {
      const hits = recoveryEvents().filter(
        (e) => e.epoch >= tKill - 1000 && e.message.includes("webview process failed")
      );
      return hits.length ? hits[hits.length - 1] : null;
    }, 15000);
    const reloaded = await waitFor(() => {
      const hits = recoveryEvents().filter((e) => e.epoch >= tKill && e.message.includes("已发起重载"));
      return hits.length ? hits[hits.length - 1] : null;
    }, 15000);

    /* 编辑区重新可打字：CDP 重连 + 真实按键被接受。 */
    let tEditor = null;
    let inputOk = false;
    const editorCtx = await waitFor(async () => {
      try {
        const c = await connect(1500, 2500);
        const ok = await c.ev(`!!document.querySelector('.ProseMirror')`);
        if (ok) return c;
        c.ws.close();
        return null;
      } catch {
        return null;
      }
    }, 20000, 300);
    if (editorCtx) {
      const beforeLen = await editorCtx.ev(`document.querySelector('.ProseMirror')?.textContent?.length ?? -1`);
      await editorCtx.ev(`document.querySelector('.ProseMirror')?.focus()`);
      await editorCtx.send("Input.insertText", { text: "z" });
      await sleep(60);
      const afterLen = await editorCtx.ev(`document.querySelector('.ProseMirror')?.textContent?.length ?? -2`);
      inputOk = afterLen === beforeLen + 1;
      if (inputOk) tEditor = Date.now();
      ctx = editorCtx;
    }

    const panel = await waitFor(
      async () => (await ctx.ev(`!!document.querySelector('[data-recovery-panel]')`)) === true,
      15000,
      100
    );
    const tPanel = panel ? Date.now() : null;

    /* 点「恢复草稿」，等正文出现本轮标记。 */
    let restored = false;
    let tRestored = null;
    if (panel) {
      await ctx.ev(`document.querySelector('[data-recovery="restore"]')?.click()`);
      const hit = await waitFor(async () => {
        const text = await ctx.ev(`document.querySelector('.ProseMirror')?.textContent || ''`);
        return typeof text === "string" && text.includes(`DRAFT-MARK-${String(i).padStart(2, "0")}`) ? text.length : null;
      }, 15000, 100);
      restored = typeof hit === "number";
      if (restored) tRestored = Date.now();
    }
    const draftsLeft = listDrafts().length;

    rounds.push({
      round: i,
      chars_before: before,
      chars_after_typing: typedChars,
      typed_ok: !!(typed && typed.ok),
      mark_chars: mark.length,
      draft_appeared: !!draftAppeared,
      draft_files_before_kill: draftAppeared ? draftAppeared.length : 0,
      renderer_pid: pid,
      killed,
      t_kill: tKill,
      detect_at: failed ? failed.epoch : null,
      detect_ms: failed ? failed.epoch - tKill : null,
      reload_at: reloaded ? reloaded.epoch : null,
      editor_at: tEditor,
      editor_ms_from_detect: failed && tEditor ? tEditor - failed.epoch : null,
      panel_at: tPanel,
      panel_ms_from_detect: failed && tPanel ? tPanel - failed.epoch : null,
      restored,
      restored_at: tRestored,
      restore_ms_from_panel: tPanel && tRestored ? tRestored - tPanel : null,
      input_accepted_after_reload: inputOk,
      drafts_left_after_restore: draftsLeft,
      total_ms_from_detect: failed && tRestored ? tRestored - failed.epoch : null,
    });
    console.log(
      `轮 ${String(i).padStart(2)}  ${killed ? "已杀" : "杀失败"}  草稿 ${draftAppeared ? "有" : "无"}  ` +
      `检测 ${failed ? `${failed.epoch - tKill}ms` : "无"}  可输入 ${inputOk ? `${tEditor - failed.epoch}ms` : "无"}  ` +
      `面板 ${panel ? "有" : "无"}  恢复 ${restored ? "成功" : "失败"}  残留草稿 ${draftsLeft}`
    );
  }
} finally {
  try {
    ctx?.ws.close();
  } catch {
    /* ignore */
  }
}

fs.mkdirSync(OUT_DIR, { recursive: true });
/* 5.1 第 8 步：把隔离 appData 里的逐事件流水归档进库，供 gen 脚本合并成
   docs/evidence/stability/recovery.log；没归档的日志等于证据不可追溯。 */
if (RECOVERY_LOG && fs.existsSync(RECOVERY_LOG)) {
  fs.copyFileSync(RECOVERY_LOG, path.join(OUT_DIR, "recovery-s06.log"));
}
const file = path.join(OUT_DIR, "S-06.raw.json");
fs.writeFileSync(
  file,
  JSON.stringify(
    {
      setup,
      platform: `${process.platform} ${os.release()}`,
      environment: { closing_semantics: "WebView2 renderer process killed via taskkill /F" },
      rounds,
      generated_at: new Date().toISOString(),
    },
    null,
    2
  ),
  "utf8"
);
console.log(`\n写入 ${path.relative(process.cwd(), file)}（${rounds.length} 轮）`);
process.exit(0);
