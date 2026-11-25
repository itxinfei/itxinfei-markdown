/*
 * S-08 泄漏冒烟演练（真实 Tauri 桌面窗口 CDP + 进程工作集采集）
 *
 * 判据（方案 7.2）：5 万字文档打开/关闭循环 20 次，每次关闭后采集一次工作集；
 *   1) 回落至首次基线 ±10% 以内；
 *   2) 曲线不单调上升；
 *   3) 生命周期台账 remaining = 0；
 *   4) 对象 URL 台账归零。
 *
 * C-18：本脚本只写原始测量，不写 verdict；判定在 gen-stability-evidence.mjs。
 * 采样口径与 collect-memory.mjs 一致（xinfeimd.exe + 其 WebView2 子进程工作集之和）。
 *
 * 「关闭」在当前实现里等价于 file-new（清空编辑器、路径置空）——0.9.98 无单文档
 * 关闭窗口，文档级资源应在该动作上释放；这是本次演练对「关闭」的操作化定义，
 * 写入 evidence 的 environment.closing_semantics，不做隐含假设。
 *
 * 用法（前提：`pnpm tauri dev` 在跑，CDP 9222 可用）：
 *   node scripts/drill-s08.mjs                  # 20 轮
 *   node scripts/drill-s08.mjs --rounds=2       # 冒烟
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";

const PORT = Number(process.env.TAURI_CDP_PORT || 9222);
const OUT_DIR = path.join(process.cwd(), "docs", "benchmarks", "stability");
const CORPUS = path.join(process.cwd(), "docs", "benchmarks", "tree-fixture", "large-corpus");
const TARGET_FILE = "large-doc.md";
const roundsArg = process.argv.find((a) => a.startsWith("--rounds="));
const ROUNDS = Number(roundsArg ? roundsArg.split("=")[1] : process.env.S08_ROUNDS || 20);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* ---- 工作集采样（与 collect-memory.mjs 同口径，不改判定归属） ---- */
const PS = [
  "$ErrorActionPreference='SilentlyContinue';",
  "$roots = @(Get-CimInstance Win32_Process -Filter \"Name='xinfeimd.exe'\" | Select-Object ProcessId,ParentProcessId,Name,WorkingSetSize);",
  "if ($roots.Count -eq 0) { '{\"roots\":0,\"total_mb\":null,\"processes\":[]}' }",
  "else {",
  "  $ids = @($roots.ProcessId);",
  "  $kids = @(Get-CimInstance Win32_Process -Filter \"Name='msedgewebview2.exe'\" | Where-Object { $ids -contains $_.ParentProcessId } | Select-Object ProcessId,ParentProcessId,Name,WorkingSetSize);",
  "  $all = @($roots) + @($kids);",
  "  $sum = ($all | Measure-Object -Property WorkingSetSize -Sum).Sum;",
  "  $obj = @{ roots = $roots.Count; total_mb = [math]::Round($sum/1MB,2); processes = @($all) };",
  "  $obj | ConvertTo-Json -Depth 4 -Compress",
  "}",
].join(" ");

function sampleMemory() {
  let out = execFileSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", PS], {
    encoding: "utf8",
    timeout: 30000,
    windowsHide: true,
  });
  const parsed = JSON.parse(String(out).trim());
  const ok = Number(parsed.roots) > 0 && typeof parsed.total_mb === "number";
  return {
    status: ok ? "ok" : "no_process",
    total_mb: ok ? parsed.total_mb : null,
    webview_procs: Array.isArray(parsed.processes) ? parsed.processes.length : 0,
  };
}

/* ---- CDP ---- */
async function connect() {
  for (let i = 0; i < 60; i += 1) {
    try {
      const targets = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json();
      const page = targets.find((t) => t.type === "page" && t.url.includes("1420"));
      if (page) {
        const ws = new WebSocket(page.webSocketDebuggerUrl);
        await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
        let id = 0;
        const pend = new Map();
        ws.onmessage = (e) => {
          const m = JSON.parse(e.data);
          if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); }
        };
        const send = (method, params = {}) =>
          new Promise((r) => {
            const i2 = ++id;
            pend.set(i2, (m) => r(m.result ?? m.error));
            ws.send(JSON.stringify({ id: i2, method, params }));
          });
        const ev = (exp) =>
          send("Runtime.evaluate", { expression: exp, returnByValue: true, awaitPromise: true })
            .then((r) => r?.result?.value);
        return { ws, send, ev };
      }
    } catch { /* retry */ }
    await sleep(500);
  }
  throw new Error("CDP 连接失败：请确认 pnpm tauri dev 正在运行且 9222 可访问");
}

const ctx = await connect();
const ev = ctx.ev;

/* 对象 URL 探针：S-08 判据 4 要求「对象 URL 台账归零」。项目里没有测量入口，
   在测量期包一层计数（不改功能语义），created/revoked/live 都是实测值——
   不假设「没写过 createObjectURL 所以一定为 0」。 */
async function installUrlProbe() {
  return ev(`(()=>{
    if (window.__s08UrlProbe) return 'exists';
    const live = new Set();
    const origCreate = URL.createObjectURL.bind(URL);
    const origRevoke = URL.revokeObjectURL.bind(URL);
    window.__s08UrlProbe = { created: 0, revoked: 0, live };
    URL.createObjectURL = (b) => { const u = origCreate(b); window.__s08UrlProbe.created += 1; live.add(u); return u; };
    URL.revokeObjectURL = (u) => { window.__s08UrlProbe.revoked += 1; live.delete(u); return origRevoke(u); };
    return 'installed';
  })()`);
}

/* M-8 台账快照：仅开发构建暴露 window.__xinfeiLifecycle（生产包无此入口）。 */
const ledgerSnapshot = () => ev(`(()=>{
  const lc = window.__xinfeiLifecycle;
  if (!lc || typeof lc.exportLedger !== 'function') return null;
  const s = lc.exportLedger();
  return { entries: s.entries.length, remaining: s.remaining };
})()`);

const urlSnapshot = () => ev(`(()=>{
  const p = window.__s08UrlProbe;
  return p ? { created: p.created, revoked: p.revoked, live: p.live.size } : null;
})()`);

/* 打开大文档：tree-load 目录 → 点行 → 轮询正文渲染完成 */
async function openLargeDoc() {
  const t0 = Date.now();
  await ev(`window.dispatchEvent(new CustomEvent('xinfeimd:tree-load',{detail:${JSON.stringify(CORPUS)}}))`);
  await sleep(900);
  const clicked = await ev(`(()=>{
    const rows=[...document.querySelectorAll('[data-tree-row], .tree-row')];
    const hit=rows.find(e=>{
      const key=e.getAttribute('data-tree-row')||'';
      const text=(e.textContent||'').trim();
      return key.endsWith(${JSON.stringify(TARGET_FILE)}) || text.startsWith(${JSON.stringify(TARGET_FILE)});
    });
    if(!hit) return false;
    hit.click();
    return true;
  })()`);
  const deadline = Date.now() + 30000;
  let chars = 0;
  while (Date.now() < deadline) {
    chars = (await ev(`document.querySelector('.ProseMirror')?.textContent?.length ?? 0`)) || 0;
    if (chars > 1000) break;
    await sleep(250);
  }
  return { clicked, chars, open_ms: Date.now() - t0 };
}

/* 关闭：file-new（清空编辑器 + 路径置空），等自动保存/观察器定时器静默 */
async function closeDocument() {
  await ev(`window.dispatchEvent(new CustomEvent('menu-command',{detail:'file-new'}))`);
  await sleep(1200);
  const state = await ev(`(()=>{
    const p=document.querySelector('.ProseMirror');
    return {
      chars: p?.textContent?.length ?? -1,
      title: document.querySelector('.status-file-name')?.textContent?.trim() ?? '',
    };
  })()`);
  return state;
}

const jsHeap = () => ev(`(()=>{const m=performance.memory;return m?Math.round(m.usedJSHeapSize/1048576*100)/100:null})()`);

const rounds = [];
let setup = null;

try {
  setup = { corpus: CORPUS, target: TARGET_FILE, file_chars: fs.readFileSync(path.join(CORPUS, TARGET_FILE), "utf8").length };
  setup.url_probe = await installUrlProbe();
  setup.ledger_api = (await ledgerSnapshot()) === null ? "not_exposed" : "exposed";

  /* 预热：先把窗口从空闲态带到「打开过大文档」的温度，再开始计数，
     避免首轮把冷启动解析成本算成基线。 */
  const warm = await openLargeDoc();
  await closeDocument();
  await sleep(800);

  for (let i = 1; i <= ROUNDS; i += 1) {
    const open = await openLargeDoc();
    const peak = sampleMemory();
    const peakHeap = await jsHeap();
    const closed = await closeDocument();
    const rest = sampleMemory();
    const restHeap = await jsHeap();
    const ledger = await ledgerSnapshot();
    const urls = await urlSnapshot();
    rounds.push({
      round: i,
      open_ms: open.open_ms,
      opened_chars: open.chars,
      clicked: open.clicked,
      peak_mb: peak.total_mb,
      peak_js_heap_mb: peakHeap,
      closed_chars_after: closed.chars,
      rest_mb: rest.total_mb,
      rest_js_heap_mb: restHeap,
      webview_procs: rest.webview_procs,
      sample_status: rest.status,
      ledger_remaining: ledger ? ledger.remaining : null,
      ledger_entries: ledger ? ledger.entries : null,
      url_created: urls ? urls.created : null,
      url_revoked: urls ? urls.revoked : null,
      url_live: urls ? urls.live : null,
    });
    console.log(
      `轮 ${String(i).padStart(2)}  打开 ${open.chars} 字/${open.open_ms}ms  峰值 ${peak.total_mb} MB  ` +
      `关闭后 ${rest.total_mb} MB  JS堆 ${restHeap} MB`
    );
  }
} finally {
  try { ctx.ws.close(); } catch { /* ignore */ }
}

/* ---- 机械事实（判定口径的计算只做算术，不做结论） ---- */
const rest = rounds.map((r) => r.rest_mb);
const lastRound = rounds[rounds.length - 1] ?? {};
const baseline = rest[0] ?? null;
const finalMb = rest[rest.length - 1] ?? null;
const deltaPct = baseline && finalMb !== null ? Math.round((finalMb - baseline) / baseline * 10000) / 100 : null;
const postWarm = rest.slice(1);
const maxAfterWarmup = postWarm.length ? Math.max(...postWarm) : null;

/* 最长严格递增子序列：长度 == 采样点数即「全程单调上升」 */
function lisLen(arr) {
  const tails = [];
  for (const v of arr) {
    let lo = 0;
    let hi = tails.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (tails[mid] < v) lo = mid + 1; else hi = mid;
    }
    tails[lo] = v;
  }
  return tails.length;
}

const raw = {
  schema: "xinfeimd.stability-drill/1",
  drill: "S-08",
  generated_at: new Date().toISOString(),
  platform: `${process.platform}-${process.arch}`,
  environment: {
    mode: "Tauri dev 真实桌面窗口（CDP 9222）",
    closing_semantics: "file-new（清空编辑器并把路径置空）——当前实现无单文档关闭动作",
    sampling: "xinfeimd.exe 与其直接子 msedgewebview2.exe 工作集之和（同 collect-memory.mjs 口径）",
    isolation: "dev 窗口真实应用数据目录（本演练不写盘，只读大文档）",
  },
  setup,
  rounds_total: rounds.length,
  rounds,
  facts: {
    baseline_rest_mb: baseline,
    final_rest_mb: finalMb,
    delta_pct: deltaPct,
    max_after_warmup_mb: maxAfterWarmup,
    monotonic_lis: lisLen(rest),
    rounds_total: rounds.length,
    all_opened: rounds.every((r) => r.clicked && r.opened_chars > 1000),
    all_closed: rounds.every((r) => r.closed_chars_after === 0),
    /* 判据 3：M-8 台账。逐轮关闭后读 exportLedger()，取最后一轮与全程最大值。 */
    ledger_remaining: lastRound.ledger_remaining ?? null,
    ledger_remaining_max: rounds.reduce(
      (m, r) => (r.ledger_remaining === null ? m : Math.max(m, r.ledger_remaining)), 0),
    ledger_entries_total: rounds.reduce(
      (a, r) => (r.ledger_entries === null ? a : a + r.ledger_entries), 0),
    ledger_status: setup.ledger_api,
    /* 判据 4：对象 URL 台账。created/revoked/live 均为实测计数。 */
    object_url_created: lastRound.url_created ?? null,
    object_url_revoked: lastRound.url_revoked ?? null,
    object_url_remaining: lastRound.url_live ?? null,
  },
};

fs.mkdirSync(OUT_DIR, { recursive: true });
const outFile = path.join(OUT_DIR, "S-08.raw.json");
fs.writeFileSync(outFile, JSON.stringify(raw, null, 2) + "\n", "utf8");
console.log("\n原始测量: " + path.relative(process.cwd(), outFile).replace(/\\/g, "/"));
console.log("baseline=" + baseline + " MB  final=" + finalMb + " MB  delta=" + deltaPct + "%  LIS=" + raw.facts.monotonic_lis + "/" + rounds.length);
