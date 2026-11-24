/*
 * S-06 恢复时延 spike（ST-05 / SQ-02 前置验证，CR-61）
 *
 * 量的是「WebView2 渲染进程崩溃 → 编辑区重新可输入」的真实墙钟时间，两条候选路径：
 *   A 依赖 runtime 崩溃后自动重载（无任何检测代码）
 *   B 前端 500 ms 心跳 + Rust watchdog 2 s 超时 → 主动 reload()
 *
 * 时间轴取三源对齐（都以 epoch ms 记）：
 *   - 脚本侧：t_kill（taskkill 发出）、t_input（CDP 真实按键被接受）
 *   - Rust 侧：watchdog_fire / reload_call_ok（spike.rs，debug 构建）
 *   - 前端侧：boot（JS 装载）、editor_ready（.ProseMirror 挂载）
 *
 * C-18：只写原始测量，不写 verdict；判定在 gen-stability-evidence.mjs。
 * 用法（前提：desktop 窗口在跑，且带 XINFEIMD_SPIKE_LOG；B 还需 XINFEIMD_SPIKE_WATCHDOG=1）：
 *   node scripts/drill-s06-spike.mjs --path=b --rounds=10
 *   node scripts/drill-s06-spike.mjs --path=a --rounds=3 --recover-timeout=20000
 *   node scripts/drill-s06-spike.mjs --path=force --rounds=3    # 健康页强制 reload 的机械成本
 */
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";

const PORT = Number(process.env.TAURI_CDP_PORT || 9222);
const OUT_DIR = path.join(process.cwd(), "docs", "benchmarks", "stability");
const CORPUS = path.join(process.cwd(), "docs", "benchmarks", "tree-fixture", "large-corpus");
const TARGET_FILE = "large-doc.md";
const LOG = process.env.XINFEIMD_SPIKE_LOG || path.join(OUT_DIR, "S-06-spike.log");

const arg = (name, dflt) => {
  const hit = process.argv.find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.split("=")[1] : dflt;
};
const PATH_MODE = arg("path", "b");
const ROUNDS = Number(arg("rounds", PATH_MODE === "a" ? 3 : 10));
const RECOVER_TIMEOUT = Number(arg("recover-timeout", PATH_MODE === "a" ? 20000 : 10000));

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* ---------- 日志（Rust + 前端共写一行：进程内 ms \t epoch ms \t event \t detail） ---------- */
function readEvents() {
  let raw = "";
  try { raw = fs.readFileSync(LOG, "utf8"); } catch { return []; }
  return raw
    .split("\n")
    .filter(Boolean)
    .map((line) => {
      const [el, ep, ev, ...rest] = line.split("\t");
      return { el: Number(el), epoch: Number(ep), ev, detail: rest.join("\t") };
    })
    .filter((e) => Number.isFinite(e.epoch));
}

async function waitEvent(pred, timeoutMs, pollMs = 20) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const hit = readEvents().find(pred);
    if (hit) return hit;
    await sleep(pollMs);
  }
  return null;
}

/* ---------- CDP ---------- */
async function tryConnect(openMs = 1200, evalMs = 1500) {
  let page = null;
  try {
    const r = await fetch(`http://127.0.0.1:${PORT}/json`, { signal: AbortSignal.timeout(800) });
    const targets = await r.json();
    page = targets.find((t) => t.type === "page" && t.url.includes("1420"));
  } catch { return null; }
  if (!page) return null;

  const ws = new WebSocket(page.webSocketDebuggerUrl);
  const opened = await Promise.race([
    new Promise((r) => { ws.onopen = () => r(true); ws.onerror = () => r(false); }),
    sleep(openMs).then(() => false),
  ]);
  if (!opened) { try { ws.close(); } catch { /* ignore */ } return null; }

  let id = 0;
  const pend = new Map();
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); }
  };
  const send = (method, params = {}) =>
    new Promise((resolve) => {
      const i2 = ++id;
      const timer = setTimeout(() => { pend.delete(i2); resolve({ __timeout: true }); }, evalMs);
      pend.set(i2, (m) => { clearTimeout(timer); resolve(m.result ?? m.error ?? {}); });
      try { ws.send(JSON.stringify({ id: i2, method, params })); } catch { clearTimeout(timer); resolve({ __timeout: true }); }
    });
  const ev = (exp) =>
    send("Runtime.evaluate", { expression: exp, returnByValue: true, awaitPromise: true })
      .then((r) => (r && !r.__timeout ? r.result?.value : undefined));
  return { ws, send, ev };
}

/* 渲染进程 PID：WebView2 的 --type=renderer 子进程（本项目只有一个）。 */
const PS_RENDERER = [
  "Get-CimInstance Win32_Process -Filter \"Name='msedgewebview2.exe'\"",
  "| Where-Object { $_.CommandLine -match '--type=renderer' }",
  "| Select-Object -ExpandProperty ProcessId",
].join(" ");

function rendererPids() {
  const out = execFileSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", PS_RENDERER], {
    encoding: "utf8", timeout: 20000, windowsHide: true,
  });
  return String(out).split(/\r?\n/).map((s) => Number(s.trim())).filter((n) => n > 0);
}

function killPid(pid) {
  try {
    execFileSync("taskkill", ["/F", "/PID", String(pid)], { encoding: "utf8", windowsHide: true });
    return true;
  } catch { return false; }
}

function rustAlive() {
  try {
    const out = execFileSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command",
      "(Get-Process xinfeimd -ErrorAction SilentlyContinue | Measure-Object).Count"], {
      encoding: "utf8", timeout: 15000, windowsHide: true,
    });
    return Number(String(out).trim()) > 0;
  } catch { return false; }
}

/* 打开大文档（与 drill-s08 同口径：tree-load 目录 → 点行 → 轮询正文） */
async function openDoc(ctx) {
  await ctx.ev(`window.dispatchEvent(new CustomEvent('xinfeimd:tree-load',{detail:${JSON.stringify(CORPUS)}}))`);
  await sleep(900);
  await ctx.ev(`(()=>{
    const rows=[...document.querySelectorAll('[data-tree-row], .tree-row')];
    const hit=rows.find(e=>{
      const key=e.getAttribute('data-tree-row')||'';
      return key.endsWith(${JSON.stringify(TARGET_FILE)}) || (e.textContent||'').trim().startsWith(${JSON.stringify(TARGET_FILE)});
    });
    if(hit) hit.click();
    return !!hit;
  })()`);
  const deadline = Date.now() + 30000;
  let chars = 0;
  while (Date.now() < deadline) {
    chars = (await ctx.ev(`document.querySelector('.ProseMirror')?.textContent?.length ?? 0`)) || 0;
    if (chars > 1000) break;
    await sleep(250);
  }
  return chars;
}

/* 真实按键验证「可输入」：CDP Input.insertText 走 beforeinput 路径，PM 必须接受。
   接受判据 = 正文长度 +1；此后不再撤销（下一轮从磁盘重开覆盖）。 */
async function verifyInput() {
  const ctx = await tryConnect();
  if (!ctx) return { ok: false, why: "no-ctx" };
  const before = await ctx.ev(`document.querySelector('.ProseMirror')?.textContent?.length ?? -1`);
  if (typeof before !== "number" || before < 0) {
    try { ctx.ws.close(); } catch { /* ignore */ }
    return { ok: false, why: "no-editor" };
  }
  await ctx.ev(`document.querySelector('.ProseMirror')?.focus()`);
  await ctx.send("Input.insertText", { text: "x" });
  await sleep(80);
  const after = await ctx.ev(`document.querySelector('.ProseMirror')?.textContent?.length ?? -1`);
  const ready = await ctx.ev(`!!document.querySelector('.ProseMirror')`);
  try { ctx.ws.close(); } catch { /* ignore */ }
  return { ok: after === before + 1, before, after, editor_present: ready };
}

/* ---------- 主流程 ---------- */
const rounds = [];
const setup = { mode: PATH_MODE, log: LOG, rounds: ROUNDS, recover_timeout_ms: RECOVER_TIMEOUT, started_at: new Date().toISOString() };
let ctx = await tryConnect(4000, 6000);
if (!ctx) {
  console.error(`CDP 连接失败：确认桌面窗口在跑且 9222 可访问；日志 ${LOG}`);
  process.exit(2);
}
setup.log_events_before = readEvents().length;
setup.initial_boots = readEvents().filter((e) => e.ev === "boot").length;
setup.renderer_pids = rendererPids();
setup.watchdog = readEvents().some((e) => e.ev === "watchdog_start");

try {
  for (let i = 1; i <= ROUNDS; i += 1) {
    const chars = await openDoc(ctx);

    /* force 模式：不发崩溃，只在健康页上调 reload()，量 B 的机械成本 */
    if (PATH_MODE === "force") {
      const t0 = Date.now();
      await ctx.ev(`window.__TAURI_INTERNALS__.invoke('spike_force_reload',{})`);
      const call = await waitEvent((e) => e.ev === "reload_call_ok" && e.epoch >= t0, 3000);
      const boot = await waitEvent((e) => e.ev === "boot" && e.epoch >= t0, RECOVER_TIMEOUT);
      const ready = await waitEvent((e) => e.ev === "editor_ready" && e.epoch >= t0, RECOVER_TIMEOUT);
      const input = boot ? await verifyInput() : { ok: false, why: "no-boot" };
      ctx = await tryConnect(4000, 6000);
      rounds.push({
        round: i, chars_before: chars,
        t_kill: t0, reload_call_at: call ? call.epoch : null,
      boot_at: boot ? boot.epoch : null, editor_ready_at: ready ? ready.epoch : null,
      boot_perf_ms: boot ? Number((boot.detail.match(/perf_ms=(\d+)/) || [])[1] ?? null) : null,
      command_to_boot_ms: boot ? boot.epoch - t0 : null,
      boot_to_editor_ms: boot && ready ? ready.epoch - boot.epoch : null,
        command_to_input_ms: input.ok ? Date.now() - t0 : null,
        input_ok: input.ok, recovered: !!boot,
      });
      console.log(`轮 ${i}  force reload：命令→boot ${boot ? boot.epoch - t0 : "-"}ms  可输入 ${input.ok}`);
      continue;
    }

    const pids = rendererPids();
    if (!pids.length) throw new Error("未找到 --type=renderer 进程，无法注入崩溃");
    const pid = pids[0];
    const t_kill = Date.now();
    const killed = killPid(pid);

    let boot = null;
    let detect = null;
    let reloadCall = null;
    if (PATH_MODE === "b") {
      detect = await waitEvent((e) => e.ev === "watchdog_fire" && e.epoch >= t_kill, RECOVER_TIMEOUT);
      reloadCall = await waitEvent((e) => e.ev === "reload_call_ok" && e.epoch >= t_kill, RECOVER_TIMEOUT);
    }
    boot = await waitEvent(
      /* 只看「崩溃之后是否出现新的 boot 事件」。不用 boots 计数判断：
         日志跨多次进程启动累积，计数与行数不是同一序列（本脚本踩过）。 */
      (e) => e.ev === "boot" && e.epoch >= t_kill,
      RECOVER_TIMEOUT
    );
    let ready = null;
    let input = { ok: false, why: "no-boot" };
    let t_input = null;
    if (boot) {
      ready = await waitEvent((e) => e.ev === "editor_ready" && e.epoch >= boot.epoch, 8000);
      input = await verifyInput();
      t_input = input.ok ? Date.now() : null;
      ctx = await tryConnect(4000, 6000);
    }

    /* ST-05 口径：从「崩溃被检测到」起算。A 无检测点，用 t_kill 作保守起点并标注。 */
    const detectAt = detect ? detect.epoch : reloadCall ? reloadCall.epoch : null;
    rounds.push({
      round: i,
      chars_before: chars,
      renderer_pid: pid,
      killed,
      t_kill,
      watchdog_fire_at: detect ? detect.epoch : null,
      reload_call_at: reloadCall ? reloadCall.epoch : null,
      boot_at: boot ? boot.epoch : null,
      editor_ready_at: ready ? ready.epoch : null,
      input_ok: input.ok,
      input_detail: input,
      recovered: !!boot,
      detect_ms: detect ? detect.epoch - t_kill : null,
      /* ST-05：检测 → 可输入；无检测点时退化为崩溃 → 可输入 */
      detect_to_input_ms: input.ok && detectAt ? t_input - detectAt : null,
      outage_ms: input.ok ? t_input - t_kill : null,
      reload_to_boot_ms: boot && reloadCall ? boot.epoch - reloadCall.epoch : null,
      /* 拆解 reload→boot：navigationStart 之前的渲染进程重建 vs 之后的 JS 加载。
         boot_perf_ms = 前端 boot 时 performance.now()（相对 navigationStart）。 */
      boot_perf_ms: boot ? Number((boot.detail.match(/perf_ms=(\d+)/) || [])[1] ?? NaN) || null : null,
      renderer_spawn_ms:
        boot && reloadCall && /perf_ms=(\d+)/.test(boot.detail)
          ? boot.epoch - reloadCall.epoch - Number(boot.detail.match(/perf_ms=(\d+)/)[1])
          : null,
      boot_to_editor_ms: boot && ready ? ready.epoch - boot.epoch : null,
      rust_shell_alive: rustAlive(),
    });
    console.log(
      `轮 ${String(i).padStart(2)}  ${killed ? "已杀" : "杀失败"} pid=${pid}  ` +
      `检测 ${detect ? `${detect.epoch - t_kill}ms` : "无"}  ` +
      `恢复 ${boot ? "有" : "无"}  可输入 ${input.ok}  ` +
      `中断 ${input.ok ? `${t_input - t_kill}ms` : "-"}` +
      `${input.ok ? "" : `  (${input.why})`}`
    );
  }
} finally {
  try { ctx?.ws.close(); } catch { /* ignore */ }
}

const file = path.join(OUT_DIR, `S-06-spike-${PATH_MODE}.json`);
fs.writeFileSync(file, JSON.stringify({ setup, rounds }, null, 2), "utf8");
console.log(`\n写入 ${path.relative(process.cwd(), file)}  （${rounds.length} 轮）`);
/* CDP/WS 句柄会让事件循环不退出，测量结束即结束进程。 */
process.exit(0);
