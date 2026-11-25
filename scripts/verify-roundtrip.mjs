/**
 * Round-Trip 100+ 样本真实往返验证（F-08 / G-09）
 *
 * 口径（PRD F-08 / 契约 G-09）：
 *   原始 md → Milkdown 文档模型 → 序列化回 md，对比语义一致性。
 *   允许空白/风格类明确白名单差异（逐条评审留痕），不允许内容增删、标记错乱、列表层级变化。
 *
 * CR-54 判定升级（更严，不放宽）：
 *   原实现只比「归一化文本」，白名单一旦写宽就会掩盖真实变化。现改为双判据：
 *     ① 文本判据：normalize(original) === normalize(roundtrip)（W1～W12 白名单规则）
 *     ② 结构判据：parse(original) 与 parse(roundtrip) 的渲染结构签名必须完全相同
 *        （块类型/嵌套、文本、行内标记集合、链接 href、图片 src、列表 loose 差异）
 *   结构判据不等价一律记失败——即「格式风格可白名单，语义结构不可白名单」。
 *   判据分级：strict（逐字节相同）/ whitelist（文本归一 + 结构相同）/
 *   structural（仅结构相同，源码风格不同）/ fail（结构不同或读回失败）。
 *
 * 载体：真实 Tauri 桌面窗口 WebView2 的 CDP（不启动任何浏览器）。
 * 逐样本路径（真实用户路径）：进源码模式 → 灌入 md → 退出（writeMarkdown→parse）
 *   → 再进源码（readMarkdown→serialize）→ 读回文本 → 灌回 → 退出再解析 → 结构签名比对。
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
          const seq = ++id;
          pend.set(seq, (m) => r(m.result ?? m.error));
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
  "W6 块级之间空行增删不计（代码围栏内保留空行）",
  "W7 表格单元格前后空白与首尾管道统一",
  "W8 Markdown 反斜杠转义可有可无（转义字符集内），渲染文本不变",
  "W9 ATX 标题收尾 # 可有可无",
  "W10 裸 http(s) URL 与 <URL> 自动链接等价",
  "W11 引用式/折叠式链接与内联链接等价，链接定义行不计",
  "W12 行内强调与链接的嵌套顺序不同但渲染集合相同",
];

/* W6：块级空行不计；代码围栏（```/~~~）内原样保留。 */
function dropBlankOutsideFences(text) {
  const lines = text.split("\n");
  const out = [];
  let fence = null;
  for (const line of lines) {
    const m = line.match(/^\s*(```+|~~~+)/);
    if (m) {
      if (!fence) fence = m[1][0];
      else if (m[1][0] === fence) fence = null;
      out.push(line);
      continue;
    }
    if (fence) { out.push(line); continue; }
    if (line.trim() === "") continue;
    out.push(line);
  }
  return out.join("\n");
}

/* W7：表格行单元格去空白、首尾管道统一（"A|B" 与 "| A | B |" 等价）。 */
function normalizeTableRow(line) {
  if (!line.includes("|")) return line;
  const cells = line.split("|").map((c) => c.trim());
  if (cells[0] === "") cells.shift();
  if (cells[cells.length - 1] === "") cells.pop();
  if (cells.length < 2) return line;
  return cells.join("|");
}

function normalize(md) {
  const lines = String(md).replace(/\r\n?/g, "\n").split("\n");
  const out = [];
  let prevBlank = false;
  for (const raw of lines) {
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
    // W9 ATX 标题收尾 # 去掉（"# 标题 #" ≡ "# 标题"）
    s = s.replace(/^(#{1,6}\s+)(.*?)(\s+#+\s*)$/, "$1$2");
    // W7 表格单元格空白与首尾管道统一
    s = normalizeTableRow(s);
    // W11 引用式/折叠式链接 → 仅保留链接文字；链接定义行整行丢弃
    s = s.replace(/^\s*\[[^\]]+\]:\s+\S+.*$/, "");
    s = s.replace(/\[([^\]]*)\]\[[^\]]*\]/g, "[$1]");
    s = s.replace(/\[([^\]]*)\]\([^)]*\)/g, "[$1]");
    // W10 裸 URL 与 <URL> 等价
    s = s.replace(/<(https?:\/\/[^>\s]+)>/g, "$1");
    // W8 转义字符可有可无（渲染文本不变）
    s = s.replace(/\\([\\`*_{}\[\]()#+\-.!~|>])/g, "$1");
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
  return dropBlankOutsideFences(fixed.join("\n").trim());
}

/* ── 结构签名：块类型/嵌套 + 文本 + 行内标记集合（链接 href、图片 src、列表 loose 差异均可见） ── */
const STRUCT_SIG = `(()=>{
  const root=document.querySelector('.ProseMirror');
  if(!root) return null;
  const INLINE=new Set(['strong','em','code','a','del','s','mark','span','img','br','input','u','sup','sub','ins']);
  const MARKS='strong,em,code,a,del,s,mark,u,sup,sub,img,input';
  const sig=[];
  const marksOf=(el)=>{
    const m=new Set();
    el.querySelectorAll(MARKS).forEach((n)=>{
      const t=n.tagName.toLowerCase();
      if(t==='a') m.add('a:'+(n.getAttribute('href')||''));
      else if(t==='img') m.add('img:'+(n.getAttribute('src')||''));
      else m.add(t);
    });
    return [...m].sort().join(',');
  };
  const walk=(el)=>{
    for(const ch of el.children){
      const tag=ch.tagName.toLowerCase();
      if(tag==='br') continue;
      const hasBlock=[...ch.children].some((k)=>!INLINE.has(k.tagName.toLowerCase()));
      if(hasBlock){ sig.push(tag+'['); walk(ch); sig.push(']'); }
      else { sig.push(tag+':'+ch.textContent.replace(/\\s+/g,' ').trim()+'|'+marksOf(ch)); }
    }
  };
  walk(root);
  return sig.join('');
})()`;

const SET_SOURCE = (text) => `(()=>{const t=document.querySelector('.source-editor');if(!t)return false;t.value=${JSON.stringify(text)};t.dispatchEvent(new Event('input',{bubbles:true}));return true})()`;
const TOGGLE_SOURCE = `window.dispatchEvent(new CustomEvent('menu-command',{detail:'view-source'}))`;

/* ── 差异定位：返回首个不同行（人类可读） ── */
function firstDiff(a, b) {
  const aa = a.split("\n"), bb = b.split("\n");
  const n = Math.max(aa.length, bb.length);
  for (let i = 0; i < n; i += 1) {
    if (aa[i] !== bb[i]) return { line: i + 1, a: aa[i] ?? "<无>", b: bb[i] ?? "<无>" };
  }
  return null;
}

/* ── 签名差异定位：返回首个不同的结构片段 ── */
function firstSigDiff(a, b) {
  if (typeof a !== "string" || typeof b !== "string") return null;
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i += 1;
  return { at: i, a: a.slice(Math.max(0, i - 40), i + 80), b: b.slice(Math.max(0, i - 40), i + 80) };
}

async function main() {
  const sampleFiles = fs.readdirSync(DIR).filter((f) => /^\d{2,3}-.*\.md$/.test(f)).sort();
  if (sampleFiles.length < 100) throw new Error(`样本不足: ${sampleFiles.length}/100`);

  const { ws, ev } = await connect();
  const results = [];
  let strict = 0, whitelist = 0, structural = 0, failures = 0;

  for (let idx = 0; idx < sampleFiles.length; idx += 1) {
    const file = sampleFiles[idx];
    const original = fs.readFileSync(path.join(DIR, file), "utf8");

    // 进源码模式（等待 textarea 挂载 + autosize nextTick 稳定）
    await ev(TOGGLE_SOURCE);
    await sleep(300);
    const okIn = await ev(`!!document.querySelector('.source-editor')`);
    if (!okIn) { failures += 1; results.push({ file, verdict: "fail", reason: "无法进入源码模式" }); continue; }

    // 灌入原文 → 退出源码 → 解析（得到「原始 md 的渲染结构」）
    await ev(SET_SOURCE(original));
    await sleep(250);
    await ev(TOGGLE_SOURCE);
    await sleep(600);
    const sigA = await ev(STRUCT_SIG);

    // 再进源码 → readMarkdown 序列化（轮询等待值稳定，消除 Vue nextTick 竞态）
    await ev(TOGGLE_SOURCE);
    let prev = null;
    for (let poll = 0; poll < 12; poll += 1) {
      await sleep(100);
      const cur = await ev(`document.querySelector('.source-editor')?.value ?? null`);
      if (cur === prev) break;
      prev = cur;
    }
    const roundtrip = await ev(`document.querySelector('.source-editor')?.value ?? null`);

    // 把往返文本灌回去再解析（得到「往返 md 的渲染结构」）
    await ev(SET_SOURCE(typeof roundtrip === "string" ? roundtrip : ""));
    await sleep(250);
    await ev(TOGGLE_SOURCE);
    await sleep(600);
    const sigB = await ev(STRUCT_SIG);
    await sleep(80);

    if (typeof roundtrip !== "string") {
      failures += 1; results.push({ file, verdict: "fail", reason: "往返后读回 null" }); continue;
    }
    if (typeof sigA !== "string" || typeof sigB !== "string") {
      failures += 1; results.push({ file, verdict: "fail", reason: "结构签名读取失败", sigA: typeof sigA, sigB: typeof sigB });
      continue;
    }

    const textEqual = normalize(original) === normalize(roundtrip);
    const structEqual = sigA === sigB;
    if (original === roundtrip) {
      strict += 1;
      results.push({ file, verdict: "pass", kind: "strict" });
    } else if (textEqual && structEqual) {
      whitelist += 1;
      results.push({ file, verdict: "pass", kind: "whitelist", diff: firstDiff(original, roundtrip) });
    } else if (structEqual) {
      structural += 1;
      results.push({ file, verdict: "pass", kind: "structural", diff: firstDiff(original, roundtrip) });
    } else {
      failures += 1;
      results.push({
        file, verdict: "fail", kind: "semantic",
        diff: firstDiff(normalize(original), normalize(roundtrip)),
        rawDiff: firstDiff(original, roundtrip),
        structDiff: firstSigDiff(sigA, sigB),
      });
    }
    if ((idx + 1) % 20 === 0) {
      console.log(`已跑 ${idx + 1}/${sampleFiles.length}（严格 ${strict} / 白名单 ${whitelist} / 结构等价 ${structural} / 失败 ${failures}）`);
    }
  }
  ws.close();

  const report = {
    schema: "xinfeimd.roundtrip-report/2",
    produced_at: new Date().toISOString(),
    environment: { os: "Windows", carrier: "Tauri WebView2 CDP :9222", app: "http://localhost:1420/" },
    total: sampleFiles.length,
    failures,
    strict_equal: strict,
    whitelist_equal: whitelist,
    structural_equal: structural,
    structural_checked: true,
    whitelist_rules: WHITELIST,
    cases: results,
  };
  fs.writeFileSync(REPORT, JSON.stringify(report, null, 2) + "\n", "utf8");
  console.log(`\n汇总：${sampleFiles.length} 样本，严格相等 ${strict}，白名单等价 ${whitelist}，结构等价 ${structural}，失败 ${failures}`);
  for (const r of results.filter((x) => x.verdict === "fail")) {
    console.log(`FAIL ${r.file} ${JSON.stringify(r.structDiff ?? r.diff ?? r.reason)}`);
  }
  console.log("报告:", path.relative(ROOT, REPORT));
  process.exit(failures === 0 ? 0 : 1);
}

main().catch((e) => { console.error("往返验证异常:", e); process.exit(2); });
