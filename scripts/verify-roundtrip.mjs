/**
 * Round-Trip 100+ 样本真实往返验证（F-08 / G-09）
 *
 * 口径（PRD F-08 / 契约 G-09）：
 *   原始 md → Milkdown 文档模型 → 序列化回 md，对比语义一致性。
 *   允许空白/风格类明确白名单差异（逐条留痕），不允许内容增删、标记错乱、列表层级变化。
 *
 * 载体：真实 Tauri 桌面窗口 WebView2 的 CDP（不启动任何浏览器）。
 * 逐样本路径（真实用户路径）：进源码模式 → 灌入 md → 退出（writeMarkdown→parse）
 *   → 再进源码（readMarkdown→serialize）→ 读回文本 → 语义归一化比较。
 *
 * 输出：tests/roundtrip/report.json（G-09 判定读 failures 字段）
 * 运行前提：pnpm tauri dev 已以 --remote-debugging-port=9222 启动。
 */
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "..");
const DIR = path.join(ROOT, "tests", "roundtrip");
const REPORT = path.join(DIR, "report.json");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* ── CDP 连接（带重试，等桌面窗口就绪） ── */
async function connect() {
  for (let i = 0; i < 60; i += 1) {
    try {
      const targets = await (await fetch("http://127.0.0.1:9222/json")).json();
      const page = targets.find((t) => t.type === "page" && t.url.includes("1420"));
      if (page) {
        const ws = new WebSocket(page.webSocketDebuggerUrl);
        await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
        let id = 0; const pend = new Map();
        ws.onmessage = (e) => {
          const m = JSON.parse(e.data);
          if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); }
        };
        const send = (method, params = {}) => new Promise((r) => {
          const seq = ++id; pend.set(seq, (m) => r(m.result ?? m.error));
          ws.send(JSON.stringify({ id: seq, method, params }));
        });
        const ev = async (exp) =>
          (await send("Runtime.evaluate", { expression: exp, returnByValue: true, awaitPromise: true }))?.result?.value;
        return { ws, ev };
      }
    } catch { /* retry */ }
    await sleep(1000);
  }
  throw new Error("无法连接 CDP :9222 的 1420 页面");
}

/* ── 语义归一化：只折叠明确白名单的风格差异，保留内容与层级 ── */
const WHITELIST = [
  "W1 无序列表标记 -/*/+ 统一",
  "W2 表格分隔行 -/---/:--- 统一",
  "W3 有序列表编号归一化（列表层级保留）",
  "W4 Setext 标题→ATX、行尾空格、连续空行折叠",
  "W5 引用行 > 后空格数统一",
];
function normalize(md) {
  const lines = String(md).replace(/\r\n?/g, "\n").split("\n");
  const out = [];
  let prevBlank = false;
  for (let raw of lines) {
    const line = raw.replace(/[ \t]+$/, ""); // W4 行尾空格
    const blank = line.trim() === "";
    if (blank) {
      if (!prevBlank) out.push(""); // W4 连续空行折叠
      prevBlank = true;
      continue;
    }
    prevBlank = false;
    let s = line;
    // W5 引用行 > 后空格数统一（保留 > 层数）
    const qm = s.match(/^((?:>\s?)+)\s*(.*)$/);
    let quotePrefix = "";
    if (qm) {
      const depth = (qm[1].match(/>/g) || []).length;
      quotePrefix = "> ".repeat(depth);
      s = qm[2];
    }
    // W1 无序列表标记统一（保留缩进层级）
    const um = s.match(/^(\s*)[-*+]\s+(.*)$/);
    if (um) s = um[1] + "- " + um[2];
    else {
      // W3 有序列表编号统一
      const om = s.match(/^(\s*)\d+[.)]\s+(.*)$/);
      if (om) s = om[1] + "1. " + om[2];
    }
    // W2 表格分隔行统一：| --- | / | - | / :---: 等
    if (/^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)+\|?\s*$/.test(s)) {
      const cells = (s.match(/:?-+:?/g) || []).length;
      s = "|" + Array(cells).fill("---").join("|") + "|";
    }
    out.push(quotePrefix + s);
  }
  // W4 Setext 标题 → ATX（相邻两行：文本 + ===/---）
  const fixed = [];
  for (let i = 0; i < out.length; i += 1) {
    if (i + 1 < out.length && /^[=-]{3,}$/.test(out[i + 1].trim()) && out[i].trim() && !/^\s*[-*+]\s/.test(out[i])) {
      fixed.push((out[i + 1].trim()[0] === "=" ? "# " : "## ") + out[i].trim());
      i += 1;
    } else fixed.push(out[i]);
  }
  return fixed.join("\n").trim();
}

/* ── 差异定位：返回首个不同行（人类可读） ── */
function firstDiff(a, b) {
  const aa = a.split("\n"), bb = b.split("\n");
  const n = Math.max(aa.length, bb.length);
  for (let i = 0; i < n; i += 1) {
    if (aa[i] !== bb[i]) return { line: i + 1, a: aa[i] ?? "<无>", b: bb[i] ?? "<无>" };
  }
  return null;
}

async function main() {
  const sampleFiles = fs.readdirSync(DIR).filter((f) => /^\d{2,3}-.*\.md$/.test(f)).sort();
  if (sampleFiles.length < 100) throw new Error(`样本不足: ${sampleFiles.length}/100`);

  const { ws, ev } = await connect();
  const results = [];
  let strict = 0, whitelist = 0, failures = 0;

  for (let idx = 0; idx < sampleFiles.length; idx += 1) {
    const file = sampleFiles[idx];
    const original = fs.readFileSync(path.join(DIR, file), "utf8");

    // 进源码模式（等待 textarea 挂载 + autosize nextTick 稳定）
    await ev(`window.dispatchEvent(new CustomEvent('menu-command',{detail:'view-source'}))`);
    await sleep(300);
    const okIn = await ev(`!!document.querySelector('.source-editor')`);
    if (!okIn) { failures += 1; results.push({ file, verdict: "fail", reason: "无法进入源码模式" }); continue; }

    // 灌入原文（JSON.stringify 安全转义），等 v-model 与 autosize 稳定
    await ev(`(()=>{const t=document.querySelector('.source-editor');if(!t)return false;t.value=${JSON.stringify(original)};t.dispatchEvent(new Event('input',{bubbles:true}));return true})()`);
    await sleep(250);
    // 退出源码 → writeMarkdown → Milkdown 解析（大样本需要更长）
    await ev(`window.dispatchEvent(new CustomEvent('menu-command',{detail:'view-source'}))`);
    await sleep(600);
    // 再进源码 → readMarkdown → 序列化（轮询等待 textarea 值稳定，消除 Vue nextTick 竞态）
    await ev(`window.dispatchEvent(new CustomEvent('menu-command',{detail:'view-source'}))`);
    let prev = null;
    for (let poll = 0; poll < 12; poll += 1) {
      await sleep(100);
      const cur = await ev(`document.querySelector('.source-editor')?.value ?? null`);
      if (cur === prev) break;
      prev = cur;
    }
    const roundtrip = await ev(`document.querySelector('.source-editor')?.value ?? null`);
    // 退出源码，恢复初始态
    await ev(`window.dispatchEvent(new CustomEvent('menu-command',{detail:'view-source'}))`);
    await sleep(80);

    if (typeof roundtrip !== "string") {
      failures += 1; results.push({ file, verdict: "fail", reason: "往返后读回 null" }); continue;
    }
    const a = normalize(original), b = normalize(roundtrip);
    if (original === roundtrip) {
      strict += 1;
      results.push({ file, verdict: "pass", kind: "strict" });
    } else if (a === b) {
      whitelist += 1;
      results.push({ file, verdict: "pass", kind: "whitelist",
        diff: firstDiff(original, roundtrip) });
    } else {
      failures += 1;
      results.push({ file, verdict: "fail", kind: "semantic",
        diff: firstDiff(a, b), rawDiff: firstDiff(original, roundtrip) });
    }
    if ((idx + 1) % 20 === 0) console.log(`已跑 ${idx + 1}/${sampleFiles.length}（严格 ${strict} / 白名单 ${whitelist} / 失败 ${failures}）`);
  }
  ws.close();

  const report = {
    schema: "xinfeimd.roundtrip-report/1",
    produced_at: new Date().toISOString(),
    environment: { os: "Windows", carrier: "Tauri WebView2 CDP :9222", app: "http://localhost:1420/" },
    total: sampleFiles.length,
    failures,
    strict_equal: strict,
    whitelist_equal: whitelist,
    whitelist_rules: WHITELIST,
    cases: results,
  };
  fs.writeFileSync(REPORT, JSON.stringify(report, null, 2) + "\n", "utf8");
  console.log(`\n汇总：${sampleFiles.length} 样本，严格相等 ${strict}，白名单等价 ${whitelist}，失败 ${failures}`);
  for (const r of results.filter((x) => x.verdict === "fail")) {
    console.log(`FAIL ${r.file} ${JSON.stringify(r.diff ?? r.reason)}`);
  }
  console.log("报告:", path.relative(ROOT, REPORT));
  process.exit(failures === 0 ? 0 : 1);
}

main().catch((e) => { console.error("往返验证异常:", e); process.exit(2); });
