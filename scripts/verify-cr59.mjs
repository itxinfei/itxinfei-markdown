/*
 * CR-59 S-08 泄漏冒烟验证（真实 Tauri 桌面窗口 CDP）
 * 口径：
 *   静态：演练脚本默认 20 轮、四条判据参数齐全、对象 URL 为实测计数（非假设）、
 *         台账经 exportLedger() 实读、证据十字段齐且曲线算术自洽、M-8 接线存在。
 *   动态：台账 API 可用；登记一条文档级资源后关闭文档，disposer 真实执行且
 *         remaining 归零（证明 releaseDoc 真在文档离开路径上被调用，不是空函数）。
 *
 * 运行前提：pnpm tauri dev（CDP 9222）。
 */
import fs from "node:fs";
import path from "node:path";

const PORT = Number(process.env.TAURI_CDP_PORT || 9222);
const OUT_DIR = "docs/benchmarks/ui-contrast";
const CORPUS = path.join(process.cwd(), "docs", "benchmarks", "tree-fixture", "large-corpus");
const results = [];
let pass = 0;
let fail = 0;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const read = (p) => fs.readFileSync(p, "utf8");

function ck(name, cond, detail = "") {
  if (cond) pass += 1; else fail += 1;
  results.push({ name, status: cond ? "PASS" : "FAIL", detail });
}

async function connect() {
  for (let i = 0; i < 120; i += 1) {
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
  throw new Error(`无法连接 CDP :${PORT}`);
}

/* ------------------------------------------------------------ 静态：演练脚本 */
const drill = read("scripts/drill-s08.mjs");
ck("drill-s08 默认 20 轮", /S08_ROUNDS\s*\|\|\s*20/.test(drill));
ck(
  "drill-s08 采集关闭后工作集（同 collect-memory 口径）",
  drill.includes("WorkingSetSize") && drill.includes("msedgewebview2.exe") && drill.includes("rest_mb")
);
ck(
  "drill-s08 对象 URL 为实测计数（包 createObjectURL/revokeObjectURL）",
  drill.includes("URL.createObjectURL") && drill.includes("URL.revokeObjectURL") &&
    drill.includes("url_created") && drill.includes("object_url_remaining")
);
ck(
  "drill-s08 台账经 exportLedger() 实读而非写死 0",
  drill.includes("exportLedger()") && drill.includes("ledger_remaining")
);
ck(
  "drill-s08 关闭语义显式记录（file-new），不做隐含假设",
  drill.includes("closing_semantics") && drill.includes("file-new")
);

/* ------------------------------------------------------------ 静态：判定规格 */
const gen = read("scripts/gen-stability-evidence.mjs");
const s08Block = gen.slice(gen.indexOf('"S-08"'), gen.indexOf("};", gen.indexOf('"S-08"')));
ck("gen 含 S-08 规格", s08Block.length > 200);
ck(
  "S-08 判据覆盖四条（回落 ±10% / 不单调 / 台账 / 对象 URL）",
  s08Block.includes("Math.abs(facts.delta_pct) <= 10") &&
    s08Block.includes("facts.max_after_warmup_mb <= facts.baseline_rest_mb * 1.1") &&
    s08Block.includes("facts.monotonic_lis < facts.rounds_total") &&
    s08Block.includes("facts.ledger_remaining === 0") &&
    s08Block.includes("facts.object_url_remaining === 0")
);
ck(
  "S-08 判据要求 20 轮且全部真实打开/关闭",
  s08Block.includes("facts.rounds_total >= 20") &&
    s08Block.includes("facts.all_opened === true") && s08Block.includes("facts.all_closed === true")
);

/* ------------------------------------------------------------ 静态：证据 */
const evid = JSON.parse(read("docs/evidence/stability/S-08.json"));
const FIELDS = ["gate_id", "requirement_id", "verdict", "measured", "threshold", "environment", "command", "produced_at", "producer", "evidence_files"];
ck("S-08.json 十字段齐备", FIELDS.every((k) => k in evid && evid[k] !== null && evid[k] !== ""));
ck("S-08 verdict=pass 且 producer=ci", evid.verdict === "pass" && evid.producer === "ci");
ck("S-08 证据文件全部存在", evid.evidence_files.every((f) => fs.existsSync(f)));
ck(
  "S-08 测量含 20 点曲线与基线/终值",
  evid.measured.curve_rest_mb.length === 20 &&
    typeof evid.measured.baseline_rest_mb === "number" &&
    typeof evid.measured.final_rest_mb === "number"
);
ck("S-08 实测文档严于 5 万字判据", evid.measured.doc_chars > 50000, `${evid.measured.doc_chars} 字`);

/* 曲线算术自洽：delta 与 LIS 由曲线复算，防止证据被手改 */
const curve = evid.measured.curve_rest_mb;
const recomputedDelta = Math.round((curve[19] - curve[0]) / curve[0] * 10000) / 100;
ck("S-08 delta_pct 与曲线复算一致", Math.abs(recomputedDelta - evid.measured.delta_pct) < 0.011,
  `复算 ${recomputedDelta}% / 记录 ${evid.measured.delta_pct}%`);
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
ck("S-08 monotonic_lis 与曲线复算一致", lisLen(curve) === evid.measured.monotonic_lis,
  `复算 ${lisLen(curve)} / 记录 ${evid.measured.monotonic_lis}`);
ck("S-08 曲线非单调上升", lisLen(curve) < curve.length, `LIS ${lisLen(curve)}/${curve.length}`);

/* ------------------------------------------------------------ 静态：M-8 接线 */
const useDoc = read("src/composables/useDocument.ts");
ck("useDocument 引入 lifecycle.dispose", /import\s*\{\s*dispose\s*\}\s*from\s*"\.\.\/core\/lifecycle"/.test(useDoc));
const releaseCalls = (useDoc.match(/releaseDoc\(filePath\.value\)/g) || []).length;
ck("文档离开路径四处均调用 releaseDoc（新建/导入/侧栏打开/对话框打开）", releaseCalls === 4, `${releaseCalls} 处`);
const lifecycle = read("src/core/lifecycle.ts");
ck(
  "台账导出入口仅开发构建暴露（生产包无用户入口）",
  lifecycle.includes("import.meta.env.DEV") && lifecycle.includes("__xinfeiLifecycle")
);
ck("演练脚本与证据 md 均已入库", fs.existsSync("docs/evidence/cr59-leak-smoke.md"));

/* ------------------------------------------------------------ 动态 */
let ctx = null;
try {
  ctx = await connect();
  /* CR-66 后 F-25 插件 Worker 启动即登记台账（scope 以 plugin: 开头），其生命周期归 F-25；
     本脚本判别力收窄为「文档/定时器类资源无泄漏」，故口径改为非插件条目数（CR-53 惯例同步）。 */
  const countNonPlugin = `(exports)=>{
    const e = (exports && exports.entries) || [];
    return e.filter(x => !String(x.scope || '').startsWith('plugin:')).length;
  }`;
  const api = await ctx.ev(
    `(()=>{const lc=window.__xinfeiLifecycle;return lc&&typeof lc.exportLedger==='function'?{ok:true,remaining:lc.exportLedger().remaining,nonPlugin:(${countNonPlugin})(lc.exportLedger())}:{ok:false}})()`
  );
  ck("动态：台账 API 可导出且非插件条目为 0", api?.ok === true && api.nonPlugin === 0, JSON.stringify(api));

  await ctx.ev(`window.dispatchEvent(new CustomEvent('xinfeimd:tree-load',{detail:${JSON.stringify(CORPUS)}}))`);
  await sleep(900);
  const docPath = await ctx.ev(`(()=>{
    const row=[...document.querySelectorAll('[data-tree-row], .tree-row')]
      .find(e=>(e.getAttribute('data-tree-row')||'').includes('large-doc.md'));
    if(!row) return '';
    row.click();
    return row.getAttribute('data-tree-row')||'';
  })()`);
  await sleep(2500);

  /* 登记一条文档级资源：docId 用真实文档路径，关闭文档时它必须被 dispose */
  await ctx.ev(`(()=>{
    window.__cr59Disposed = false;
    window.__xinfeiLifecycle.register(${JSON.stringify(docPath)}, 'cr59-probe', 'timer', () => { window.__cr59Disposed = true; });
  })()`);
  const before = await ctx.ev(`(()=>{const e=window.__xinfeiLifecycle.exportLedger().entries;return e.filter(x=>!String(x.scope||'').startsWith('plugin:')).length})()`);
  ck("动态：登记后非插件条目 =1", before === 1, `nonPlugin=${before}`);

  await ctx.ev(`window.dispatchEvent(new CustomEvent('menu-command',{detail:'file-new'}))`);
  await sleep(1200);
  const after = await ctx.ev(
    `(()=>{const e=window.__xinfeiLifecycle.exportLedger().entries;return {disposed:window.__cr59Disposed===true,nonPlugin:e.filter(x=>!String(x.scope||'').startsWith('plugin:')).length,chars:document.querySelector('.ProseMirror')?.textContent?.length??-1}})()`
  );
  ck("动态：关闭文档触发 disposer 执行", after?.disposed === true, JSON.stringify(after));
  ck("动态：关闭后非插件条目归零", after?.nonPlugin === 0, `nonPlugin=${after?.nonPlugin}`);
  ck("动态：关闭后编辑器内容清空", after?.chars === 0, `chars=${after?.chars}`);
} catch (err) {
  fail += 1;
  results.push({ name: "运行时", status: "FAIL", detail: String(err?.message || err) });
} finally {
  try { ctx?.ws.close(); } catch { /* ignore */ }
}

fs.mkdirSync(OUT_DIR, { recursive: true });
fs.writeFileSync(
  path.join(OUT_DIR, "ui-cr59-verification.json"),
  JSON.stringify({ cr: "CR-59", total: pass + fail, pass, fail, results, generated_at: new Date().toISOString() }, null, 2)
);
console.log(`\n=== CR-59 泄漏冒烟验证 ${pass}/${pass + fail} PASS ===`);
results.forEach((r) => console.log(`${r.status.padEnd(4)} ${r.name}  ${r.detail}`));
process.exit(fail > 0 ? 1 : 0);
