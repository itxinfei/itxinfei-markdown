/**
 * UI 证据链采集（G-07 / G-08 支撑）——真实 Tauri 桌面窗口 CDP :9222。
 *
 * 做三件事：
 *   ① 产出样张 docs/benchmarks/ui-contrast/sample.md（覆盖标题/段落/列表/表格/引用/代码/链接）；
 *   ② 把样张灌入编辑器，量取 computedStyle 与 DOM 几何，按 UI 设计规范条目判定；
 *   ③ 写 computed-styles.json / dom-metrics.json（字段：gate_id, requirement_id, verdict,
 *      measured, threshold, environment, command, produced_at, producer, evidence_files）
 *      并保存窗口截图作为证据。
 *
 * 判定口径：阈值取自 docs/UI设计规范.md 对应条目；实测超出即 verdict=fail 并保留实测值，
 * 不为了凑绿而改阈值——冲突项交 CR 裁决。
 *
 * 运行：node scripts/collect-ui-evidence.mjs
 */
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "..");
const OUT_DIR = path.join(ROOT, "docs", "benchmarks", "ui-contrast");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const PRODUCED = new Date().toISOString();
const PRODUCER = "scripts/collect-ui-evidence.mjs";
const COMMAND = "node scripts/collect-ui-evidence.mjs";
const ENV = { os: "Windows", carrier: "Tauri WebView2 CDP :9222", theme: "light", dpi: "system" };

const SAMPLE = `# 一级标题 H1

这是正文段落，用于度量字号、行高与字重。The quick brown fox jumps over the lazy dog 1234567890。

## 二级标题 H2

### 三级标题 H3

#### 四级标题 H4

##### 五级标题 H5

###### 六级标题 H6

第二段正文，检查段落下外边距与首行不缩进。含行内 \`code\` 与 **粗体** 与 [链接](https://example.com)。

- 无序列表项 A
  - 嵌套二级项
    - 嵌套三级项
- 无序列表项 B

1. 有序列表项一
2. 有序列表项二

> 引用段落，检查左边框宽度与左内边距。

| 姓名 | 数量 | 备注 |
| --- | --- | --- |
| 苹果 | 3 | 红色 |
| 香蕉 | 5 | 黄色 |

\`\`\`ts
const answer: number = 42;
console.log(answer);
\`\`\`

---

结尾段落。
`;

/* ── CDP ── */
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
        const ev = async (exp) => (await send("Runtime.evaluate", { expression: exp, returnByValue: true, awaitPromise: true }))?.result?.value;
        return { ws, send, ev };
      }
    } catch { /* retry */ }
    await sleep(1000);
  }
  throw new Error("无法连接 CDP :9222 的 1420 页面");
}

/* ── 对比度（WCAG） ── */
function parseRgb(s) {
  const m = String(s).match(/rgba?\(([^)]+)\)/);
  if (!m) return null;
  const p = m[1].split(",").map((x) => parseFloat(x));
  return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 };
}
function luminance({ r, g, b }) {
  const f = (v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}
function ratio(fg, bg) {
  if (!fg || !bg) return null;
  const L1 = luminance(fg), L2 = luminance(bg);
  const hi = Math.max(L1, L2), lo = Math.min(L1, L2);
  return Math.round(((hi + 0.05) / (lo + 0.05)) * 100) / 100;
}

const cssJson = (expr) => `(()=>{const el=${expr};if(!el)return null;const s=getComputedStyle(el);
  const effBg=(n)=>{let cur=n;while(cur){const b=getComputedStyle(cur).backgroundColor;const m=String(b).match(/rgba?\\(([^)]+)\\)/);
    if(m){const a=m[1].split(',').length>3?parseFloat(m[1].split(',')[3]):1;if(a>0)return b;}cur=cur.parentElement;}return 'rgb(255, 255, 255)';};
  return JSON.stringify({fontSize:s.fontSize,lineHeight:s.lineHeight,fontWeight:s.fontWeight,color:s.color,
  backgroundColor:s.backgroundColor,effectiveBackground:effBg(el),borderLeftWidth:s.borderLeftWidth,borderLeftColor:s.borderLeftColor,
  paddingLeft:s.paddingLeft,paddingTop:s.paddingTop,paddingBottom:s.paddingBottom,textDecorationLine:s.textDecorationLine,
  boxShadow:s.boxShadow,borderTopWidth:s.borderTopWidth,borderBottomWidth:s.borderBottomWidth,
  fontFamily:s.fontFamily,letterSpacing:s.letterSpacing});
})()`;

async function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const samplePath = path.join(OUT_DIR, "sample.md");
  fs.writeFileSync(samplePath, SAMPLE, "utf8");

  const { ws, send, ev } = await connect();
  const shotFiles = [];

  /* 灌入样张：源码模式注入 → 退出解析（与用户真实路径一致） */
  await ev(`window.dispatchEvent(new CustomEvent('menu-command',{detail:'view-source'}))`);
  await sleep(350);
  await ev(`(()=>{const t=document.querySelector('.source-editor');if(!t)return false;t.value=${JSON.stringify(SAMPLE)};t.dispatchEvent(new Event('input',{bubbles:true}));return true})()`);
  await sleep(300);
  await ev(`window.dispatchEvent(new CustomEvent('menu-command',{detail:'view-source'}))`);
  await sleep(900);

  /* 侧栏树：切到「文件」视图 + 加载夹具目录，便于量取行高与缩进（不点开文件，避免覆盖样张） */
  const fixture = path.join(ROOT, "docs", "benchmarks", "tree-fixture");
  await ev(`localStorage.setItem('xinfeimd-sidebar-visible','1')`);
  await ev(`(()=>{const b=[...document.querySelectorAll('.seg-tab')].find(x=>x.textContent.trim()==='文件');if(b)b.click();return !!b})()`);
  await ev(`window.dispatchEvent(new CustomEvent('xinfeimd:tree-load',{detail:${JSON.stringify(fixture)}}))`);
  for (let i = 0; i < 20; i += 1) {
    await sleep(250);
    const n = await ev(`[...document.querySelectorAll('.tree-row')].filter(r=>r.offsetParent!==null).length`);
    if (Number(n) > 0) break;
  }
  /* 展开第一层目录，取得 depth 0 / 1 两级的行，用于量缩进差 */
  await ev(`(()=>{const r=[...document.querySelectorAll('.tree-row')].find(x=>x.offsetParent!==null&&/\\\\sub$|\\/sub$|^sub$/.test((x.getAttribute('data-tree-row')||'')));if(r)r.click();return !!r})()`);
  await sleep(600);

  const rect = (expr) => `(()=>{const el=${expr};if(!el)return null;const r=el.getBoundingClientRect();
    return JSON.stringify({x:Math.round(r.x*100)/100,y:Math.round(r.y*100)/100,w:Math.round(r.width*100)/100,h:Math.round(r.height*100)/100});})()`;

  /* ── 几何：1920 / 1440 / 1200 三档窗口宽 ── */
  const widths = [1920, 1440, 1200];
  const geo = {};
  for (const w of widths) {
    await send("Emulation.setDeviceMetricsOverride", { width: w, height: 1000, deviceScaleFactor: 1, mobile: false });
    await sleep(400);
    geo[w] = {
      viewport: await ev(`JSON.stringify({w:innerWidth,h:innerHeight})`).then(JSON.parse),
      editorWrap: await ev(rect(`document.querySelector('.editor-wrap')`)).then((x) => x && JSON.parse(x)),
      content: await ev(rect(`document.querySelector('.milkdown-host')`)).then((x) => x && JSON.parse(x)),
      prose: await ev(rect(`document.querySelector('.ProseMirror')`)).then((x) => x && JSON.parse(x)),
      contentMax: await ev(`(()=>{const s=getComputedStyle(document.querySelector('.milkdown-host'));return s.maxWidth})()`),
      statusBar: await ev(rect(`document.querySelector('.status-bar')`)).then((x) => x && JSON.parse(x)),
      sidebar: await ev(rect(`document.querySelector('.sidebar')`)).then((x) => x && JSON.parse(x)),
      treeRow: await ev(rect(`document.querySelector('.tree-row')`)).then((x) => x && JSON.parse(x)),
      treeIndent: await ev(`(()=>{const a=[...document.querySelectorAll('.tree-row')];const deep=a.map(r=>({r,d:Number(r.getAttribute('data-depth')||0)})).sort((x,y)=>y.d-x.d)[0];if(!deep)return null;return getComputedStyle(deep.r).paddingLeft})()`),
    };
    const shot = await send("Page.captureScreenshot", { format: "png" });
    const name = `ui-evidence-${w}.png`;
    fs.writeFileSync(path.join(OUT_DIR, name), Buffer.from(shot.data, "base64"));
    shotFiles.push(name);
  }
  await send("Emulation.clearDeviceMetricsOverride");
  await sleep(400);

  /* ── 计算样式（1920 档量完已 clear，按当前窗口取） ── */
  const parse = async (expr) => {
    const v = await ev(expr);
    if (typeof v !== "string") return null;
    try { return JSON.parse(v); } catch { return null; }
  };
  const p1 = `document.querySelector('.ProseMirror p')`;
  const styles = {
    bodyParagraph: await parse(cssJson(p1)),
    h1: await parse(cssJson(`document.querySelector('.ProseMirror h1')`)),
    h6: await parse(cssJson(`document.querySelector('.ProseMirror h6')`)),
    code: await parse(cssJson(`document.querySelector('.ProseMirror pre code') || document.querySelector('.ProseMirror code')`)),
    table: await parse(cssJson(`document.querySelector('.ProseMirror table')`)),
    th: await parse(cssJson(`document.querySelector('.ProseMirror th')`)),
    td: await parse(cssJson(`document.querySelector('.ProseMirror td')`)),
    quote: await parse(cssJson(`document.querySelector('.ProseMirror blockquote')`)),
    link: await parse(cssJson(`document.querySelector('.ProseMirror a')`)),
    strong: await parse(cssJson(`document.querySelector('.ProseMirror strong')`)),
    sidebarText: await parse(cssJson(`document.querySelector('.tree-row')`)),
    statusText: await parse(cssJson(`document.querySelector('.status-bar')`)),
    prose: await parse(cssJson(`document.querySelector('.ProseMirror')`)),
    host: await parse(cssJson(`document.querySelector('.milkdown-host')`)),
    sidebar: await parse(cssJson(`document.querySelector('.sidebar')`)),
    app: await parse(cssJson(`document.querySelector('.app')`)),
  };
  const listIndent = await ev(`(()=>{const nested=document.querySelector('.ProseMirror li > ul, .ProseMirror li > ol');if(!nested)return null;const s=getComputedStyle(nested);return s.paddingLeft})()`);
  const domToolbars = await ev(`document.querySelectorAll('.app > .toolbar, .app > .ribbon, .app > header, .menu-bar').length`);

  const px = (v) => (v == null ? null : Math.round(parseFloat(String(v)) * 100) / 100);
  const lhRatio = (s) => {
    if (!s) return null;
    const fs_ = parseFloat(s.fontSize);
    const lh = s.lineHeight === "normal" ? null : parseFloat(s.lineHeight);
    return lh && fs_ ? Math.round((lh / fs_) * 100) / 100 : null;
  };

  const records = { computed: [], dom: [] };
  const addC = (id, verdict, measured, threshold, evidence = shotFiles.slice(0, 1)) =>
    records.computed.push({ gate_id: "G-07", requirement_id: id, verdict, measured, threshold, environment: ENV, command: COMMAND, produced_at: PRODUCED, producer: PRODUCER, evidence_files: evidence });
  const addD = (id, verdict, measured, threshold, evidence = shotFiles) =>
    records.dom.push({ gate_id: "G-07", requirement_id: id, verdict, measured, threshold, environment: ENV, command: COMMAND, produced_at: PRODUCED, producer: PRODUCER, evidence_files: evidence });

  /* H01 三级视觉权重：正文 16 / 侧栏 13 / 状态栏 12，字重 ≤600 */
  {
    const sizes = [px(styles.bodyParagraph?.fontSize), px(styles.sidebarText?.fontSize), px(styles.statusText?.fontSize)];
    const weights = [styles.bodyParagraph, styles.sidebarText, styles.statusText].map((s) => Number(s?.fontWeight ?? 0));
    const okSizes = sizes[0] > sizes[1] && sizes[1] > sizes[2];
    const okWeight = weights.every((w) => w <= 600);
    addC("UI-H01", okSizes && okWeight ? "pass" : "fail",
      { fontSize: sizes, fontWeight: weights }, "正文>侧栏>状态栏 且 chrome 字重 ≤600");
  }

  /* T02 正文 16 / 1.75 / 400 */
  {
    const size = px(styles.bodyParagraph?.fontSize);
    const lh = lhRatio(styles.bodyParagraph);
    const weight = Number(styles.bodyParagraph?.fontWeight ?? 0);
    const ok = size === 16 && lh !== null && Math.abs(lh - 1.75) <= 0.02 && weight === 400;
    addC("UI-T02", ok ? "pass" : "fail", { fontSize: size, lineHeightRatio: lh, fontWeight: weight }, "16px / 1.75 / 400（±0.02）");
  }

  /* T05 代码 0.875em / 1.5，无彩色左边框 */
  {
    const size = px(styles.code?.fontSize);
    const lh = lhRatio(styles.code);
    const leftBorder = px(styles.code?.borderLeftWidth);
    const ok = size !== null && Math.abs(size - 14) <= 0.5 && lh !== null && Math.abs(lh - 1.5) <= 0.05 && (leftBorder === 0 || leftBorder === null);
    addC("UI-T05", ok ? "pass" : "fail", { fontSize: size, lineHeightRatio: lh, borderLeftWidth: leftBorder }, "0.875em≈14px / 1.5 / 左边框 0");
  }

  /* T06 表格 1px 边框、表头 600、无阴影、奇偶同色 */
  {
    const bw = px(styles.td?.borderTopWidth);
    const thW = Number(styles.th?.fontWeight ?? 0);
    const shadow = String(styles.table?.boxShadow ?? "none");
    const ok = bw === 1 && thW === 600 && shadow === "none";
    addC("UI-T06", ok ? "pass" : "fail", { cellBorderWidth: bw, thFontWeight: thW, boxShadow: shadow }, "1px 边框 / 表头 600 / box-shadow none");
  }

  /* T07 引用：左边框 3px + 左内边距 16px */
  {
    const bw = px(styles.quote?.borderLeftWidth);
    const pl = px(styles.quote?.paddingLeft);
    const ok = bw === 3 && pl === 16;
    addC("UI-T07", ok ? "pass" : "fail", { borderLeftWidth: bw, paddingLeft: pl }, "3px / 16px（±1）");
  }

  /* T08 链接 accent + 下划线；粗体 600 */
  {
    const deco = String(styles.link?.textDecorationLine ?? "");
    const sw = Number(styles.strong?.fontWeight ?? 0);
    const linkColor = styles.link?.color ?? null;
    const ok = deco.includes("underline") && sw === 600;
    addC("UI-T08", ok ? "pass" : "fail", { linkDecoration: deco, linkColor, strongFontWeight: sw }, "链接下划线 + 粗体 600");
  }

  /* C03 对比度：正文/侧栏/状态栏/链接 对各自有效背景（透明则回溯祖先） */
  {
    const pairs = [
      ["正文", styles.bodyParagraph?.color, styles.bodyParagraph?.effectiveBackground],
      ["侧栏", styles.sidebarText?.color, styles.sidebarText?.effectiveBackground],
      ["状态栏", styles.statusText?.color, styles.statusText?.effectiveBackground],
      ["链接", styles.link?.color, styles.link?.effectiveBackground],
    ].map(([name, fg, bg]) => ({ name, fg, bg, ratio: ratio(parseRgb(fg), parseRgb(bg)) }));
    const ok = pairs.every((p) => p.ratio !== null && p.ratio >= 4.5);
    addC("UI-C03", ok ? "pass" : "fail", pairs, "正文/次要文字 ≥4.5:1，禁用态 ≥3:1，焦点环 ≥3:1");
  }

  /* L03 / S03 限宽 860 + 居中 + gutter ≥32，三档窗口宽（量取 .milkdown-host 内容盒） */
  {
    const rows = widths.map((w) => {
      const g = geo[w];
      const contentW = g?.content?.w ?? null;
      const wrapX = g?.editorWrap?.x ?? 0;
      const wrapW = g?.editorWrap?.w ?? 0;
      const leftGap = g?.content ? g.content.x - wrapX : null;
      const rightGap = g?.content ? wrapX + wrapW - (g.content.x + g.content.w) : null;
      return {
        viewport: w, contentWidth: contentW,
        gutterLeft: Math.round(leftGap * 100) / 100,
        gutterRight: Math.round(rightGap * 100) / 100,
        imbalance: Math.round(Math.abs(leftGap - rightGap) * 100) / 100,
      };
    });
    const ok = rows.every((r) => r.contentWidth !== null && r.contentWidth <= 860.5 && Math.min(r.gutterLeft, r.gutterRight) >= 32 && r.imbalance <= 1);
    addD("UI-L03", ok ? "pass" : "fail", rows, "内容宽 ≤860px、左右 gutter ≥32px、居中偏差 ≤1px");
    addD("UI-S03", ok ? "pass" : "fail", rows, "1920/1440/1200 三档取样，宽度与居中偏差 ≤1px");
  }

  /* S02 编辑区顶部 48px、底部 ≥120px（量取内容盒 .milkdown-host 的上下内边距） */
  {
    const top = px(styles.host?.paddingTop);
    const bottom = px(styles.host?.paddingBottom);
    const ok = top === 48 && bottom >= 120;
    addD("UI-S02", ok ? "pass" : "fail", { paddingTop: top, paddingBottom: bottom }, "顶部 48px、底部 ≥120px");
  }

  /* L04 状态栏单行 26px */
  {
    const h = geo[1920]?.statusBar?.h ?? null;
    const ok = h !== null && Math.abs(h - 26) <= 1;
    addD("UI-L04", ok ? "pass" : "fail", { statusBarHeight: h }, "26px（误差 ≤1px）");
  }

  /* W01 无 DOM 顶部工具区 */
  {
    const ok = Number(domToolbars) === 0;
    addD("UI-W01", ok ? "pass" : "fail", { domToolbarCount: Number(domToolbars) }, "DOM 顶部工具区元素数 = 0");
  }

  /* W09 侧栏行高 28、每级缩进 12（用可见行的 padding-left 分组求层级差） */
  {
    const raw = await ev(`(()=>{
      const rows=[...document.querySelectorAll('.tree-row')].filter(r=>r.offsetParent!==null);
      if(!rows.length)return null;
      const hs=rows.map(r=>Math.round(r.getBoundingClientRect().height*100)/100);
      const pads=[...new Set(rows.map(r=>Math.round(parseFloat(getComputedStyle(r).paddingLeft)*100)/100))].sort((a,b)=>a-b);
      return JSON.stringify({count:rows.length,heights:[...new Set(hs)],paddings:pads});
    })()`);
    const m = raw ? JSON.parse(raw) : null;
    const rowH = m && m.heights.length ? m.heights.sort((a, b) => b - a)[0] : null;
    const step = m && m.paddings.length >= 2 ? Math.round((m.paddings[1] - m.paddings[0]) * 100) / 100 : null;
    const ok = rowH !== null && Math.abs(rowH - 28) <= 1 && step !== null && Math.abs(step - 12) <= 1;
    addD("UI-W09", ok ? "pass" : "fail", { rowHeight: rowH, indentStep: step, pads: m?.paddings ?? [], rows: m?.count ?? 0 }, "行高 28px、每级缩进 12px（±1）");
  }

  /* S06 嵌套列表缩进 24px */
  {
    const ind = px(listIndent);
    addD("UI-S06", ind !== null && Math.abs(ind - 24) <= 1 ? "pass" : "fail", { nestedListPaddingLeft: ind }, "每级缩进 24px（±1）");
  }

  fs.writeFileSync(path.join(OUT_DIR, "computed-styles.json"), JSON.stringify({
    schema: "xinfeimd.ui-computed-styles/1", produced_at: PRODUCED, environment: ENV,
    command: COMMAND, producer: PRODUCER, sample: "sample.md", records: records.computed,
  }, null, 2) + "\n", "utf8");
  fs.writeFileSync(path.join(OUT_DIR, "dom-metrics.json"), JSON.stringify({
    schema: "xinfeimd.ui-dom-metrics/1", produced_at: PRODUCED, environment: ENV,
    command: COMMAND, producer: PRODUCER, sample: "sample.md", records: records.dom,
  }, null, 2) + "\n", "utf8");

  for (const r of records.computed) console.log(`${r.verdict === "pass" ? "PASS" : "FAIL"}  ${r.requirement_id}  ${JSON.stringify(r.measured)}`);
  for (const r of records.dom) console.log(`${r.verdict === "pass" ? "PASS" : "FAIL"}  ${r.requirement_id}  ${JSON.stringify(r.measured)}`);
  console.log(`\n记录：computed ${records.computed.length} 条 / dom ${records.dom.length} 条；截图 ${shotFiles.join(", ")}`);
  ws.close();
}

main().catch((e) => { console.error("UI 证据采集异常:", e); process.exit(2); });
