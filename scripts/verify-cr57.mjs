/*
 * CR-57 G-06 欠账清零验证（真实 Tauri 桌面窗口 CDP）
 * 口径：
 *   1) 静态：组件侧裸色值 0、非刻度间距 0；tokens.css 补齐 --bg-mask 与
 *            --shadow-divider-{bottom,top,right}（浅深各一套）；UI 规范 1.1 表
 *            的 token 值与 tokens.css 定义逐条一致（规范不得与实现漂移）。
 *   2) 动态：文件树 / 大纲去掉 1px 行间隙后相邻行零间距且行高不塌；
 *            状态栏 gap / padding 走 --sp-actions-*；hover 底色取
 *            --bg-sidebar-hover（不再有 --item-hover-bg 兜底 rgba）；
 *            偏好遮罩取 --bg-mask；编辑区内容仍光学居中（CR-55 不回归）。
 * 运行前提：pnpm tauri dev 已以 --remote-debugging-port=9222 启动。
 */
import fs from "fs";
import path from "path";

const PORT = Number(process.env.TAURI_CDP_PORT || 9222);
const OUT_DIR = "docs/benchmarks/ui-contrast";
const SRC = "src";
const TOKEN_FILE = path.resolve("src/styles/tokens.css");
const SCALE = new Set([0, 4, 8, 12, 16, 24, 32, 48, 64]);

const results = [];
let ctx = null;
let pass = 0;
let fail = 0;
let skip = 0;

function ck(name, cond, detail = "") {
  if (cond === null) { skip += 1; results.push({ name, status: "SKIP", detail }); return; }
  if (cond) pass += 1; else fail += 1;
  results.push({ name, status: cond ? "PASS" : "FAIL", detail });
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function walk(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else if (/\.(css|vue)$/.test(e.name)) out.push(p);
  }
  return out;
}

async function connect() {
  for (let i = 0; i < 120; i++) {
    try {
      const targets = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json();
      const page = targets.find((t) => t.type === "page" && t.url.includes("1420"));
      if (page) {
        const ws = new WebSocket(page.webSocketDebuggerUrl);
        await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
        let id = 0; const pend = new Map();
        ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); } };
        const send = (method, params = {}) => new Promise((r) => { const i2 = ++id; pend.set(i2, (m) => r(m.result ?? m.error)); ws.send(JSON.stringify({ id: i2, method, params })); });
        const ev = (exp) => send("Runtime.evaluate", { expression: exp, returnByValue: true }).then((r) => r?.result?.value);
        return { ws, send, ev };
      }
    } catch { /* retry */ }
    await sleep(500);
  }
  throw new Error(`无法连接 CDP :${PORT}`);
}

try {
  // ---------------------------------------------------------------- 静态
  const files = walk(SRC).filter((f) => path.resolve(f) !== TOKEN_FILE);
  const naked = [];
  const offScale = [];
  for (const f of files) {
    const rel = path.relative(process.cwd(), f).replace(/\\/g, "/");
    fs.readFileSync(f, "utf8").split("\n").forEach((line, i) => {
      if (/^\s*(\/\*|\*|\/\/)/.test(line)) return;
      if (/#[0-9a-fA-F]{3,8}\b|\b(?:rgb|rgba|hsl|hsla)\s*\(/.test(line)) naked.push(`${rel}:${i + 1}`);
      for (const m of line.matchAll(/(?:padding|margin|gap)(?:-[\w-]+)?\s*:\s*([^;]*)/g))
        for (const px of m[1].matchAll(/(\d+(?:\.\d+)?)px/g))
          if (!SCALE.has(Number(px[1]))) offScale.push(`${rel}:${i + 1} ${px[0]}`);
    });
  }
  ck("静态：组件侧裸色值 0 处", naked.length === 0, naked.slice(0, 5).join(" "));
  ck("静态：组件侧非刻度间距 0 处", offScale.length === 0, offScale.slice(0, 5).join(" "));

  const tokenSrc = fs.readFileSync(TOKEN_FILE, "utf8");
  ck("静态：--bg-mask 已定义（遮罩不再写裸 rgba）", /--bg-mask\s*:\s*rgba\(/.test(tokenSrc), "");
  const divider = ["bottom", "top", "right"].map((d) => (tokenSrc.match(new RegExp(`--shadow-divider-${d}\\s*:`, "g")) || []).length);
  ck("静态：--shadow-divider-bottom/top/right 浅深各一套（共 6 处）",
    divider.every((n) => n === 2), JSON.stringify(divider));

  // 规范 1.1 表与 tokens.css 值逐条比对（规范不得登记实现没有的值）
  const spec = fs.readFileSync("docs/UI设计规范.md", "utf8");
  const sec11 = (spec.split("### 1.1 布局与尺寸")[1] || "").split("### 1.2")[0];
  const specPairs = [...sec11.matchAll(/^\| `(--[\w-]+)` \| ([^|]+?) \|/gm)]
    .map((m) => [m[1], m[2].trim()])
    .filter(([, v]) => /^\d+(\.\d+)?px$/.test(v));
  const implVal = new Map([...tokenSrc.matchAll(/--([\w-]+)\s*:\s*([^;]+);/g)].map((m) => ["--" + m[1], m[2].trim()]));
  const drift = specPairs.filter(([k, v]) => implVal.has(k) && implVal.get(k) !== v);
  ck("静态：规范 1.1 表 token 值与 tokens.css 一致（零漂移）",
    drift.length === 0, drift.map(([k, v]) => `${k} 规范=${v} 实现=${implVal.get(k)}`).join("；"));
  ck("静态：规范不再登记已废弃的 titlebar 高度 token",
    !/`--ui-titlebar-h`/.test(sec11), "");
  ck("静态：状态栏按钮无 --item-hover-bg 兜底写法",
    !/--item-hover-bg/.test(fs.readFileSync("src/components/StatusBar.vue", "utf8")), "");

  // ---------------------------------------------------------------- 动态
  ctx = await connect();
  /* 侧栏状态与视图存在 localStorage，改完须 reload 才生效（否则刚重启的窗口
     可能停在大纲或收起态，树不渲染）。 */
  await ctx.ev(`localStorage.setItem('xinfeimd-sidebar-visible','1');localStorage.setItem('xinfeimd-sidebar-view','files');location.reload()`);
  ctx.ws.close();
  ctx = await connect();
  await sleep(2200);
  const fixture = path.resolve("docs/benchmarks/tree-fixture").replace(/\\/g, "/");
  await ctx.ev(`window.dispatchEvent(new CustomEvent('xinfeimd:tree-load',{detail:${JSON.stringify(fixture)}}))`);
  await sleep(1200);

  const tree = await ctx.ev(`(()=>{
    const rows=[...document.querySelectorAll('.tree-row')].filter(r=>r.offsetParent!==null);
    if(rows.length<3) return {count:rows.length};
    const rects=rows.map(r=>r.getBoundingClientRect());
    const gaps=[];for(let i=1;i<rects.length;i++)gaps.push(Math.round((rects[i].top-rects[i-1].bottom)*100)/100);
    const hs=rects.map(r=>Math.round(r.height*10)/10);
    const cs=getComputedStyle(rows[0]);
    return {count:rows.length,maxGap:Math.max(...gaps.map(Math.abs)),minH:Math.min(...hs),maxH:Math.max(...hs),margin:cs.margin};
  })()`);
  ck("动态：文件树相邻行零间隙（1px margin 已移除）",
    tree && tree.count >= 3 && tree.maxGap === 0, JSON.stringify(tree));
  ck("动态：文件树行高不塌（≥22px 且各行等高）",
    tree && tree.count >= 3 && tree.minH >= 22 && tree.maxH - tree.minH <= 0.5,
    JSON.stringify(tree && { minH: tree.minH, maxH: tree.maxH }));

  // 大纲行（先打开 long-doc.md：151 个标题、601 行，足以量行间距）
  await ctx.ev(`[...document.querySelectorAll('.tree-row')].find(r=>r.textContent.trim().startsWith('long-doc'))?.click()`);
  await sleep(1200);
  await ctx.ev(`[...document.querySelectorAll('.seg-tab')].find(b=>b.textContent.includes('大纲'))?.click()`);
  await sleep(400);
  const outline = await ctx.ev(`(()=>{
    const rows=[...document.querySelectorAll('.outline-item')].filter(r=>r.offsetParent!==null);
    if(rows.length<3) return {count:rows.length};
    const rects=rows.map(r=>r.getBoundingClientRect());
    const gaps=[];for(let i=1;i<rects.length;i++)gaps.push(Math.round((rects[i].top-rects[i-1].bottom)*100)/100);
    const cs=getComputedStyle(rows[0]);
    const list=getComputedStyle(document.querySelector('.outline-list'));
    return {count:rows.length,maxGap:Math.max(...gaps.map(Math.abs)),margin:cs.margin,listGap:list.rowGap};
  })()`);
  ck("动态：大纲相邻行零间隙（1px gap + 1px margin 已移除）",
    outline && outline.count >= 3 && outline.maxGap === 0, JSON.stringify(outline));
  await ctx.ev(`[...document.querySelectorAll('.seg-tab')].find(b=>b.textContent.includes('文件'))?.click()`);
  await sleep(300);

  // 状态栏：gap / padding / hover 底色
  /* 当前大文档 git_head_text 会 timeout（既有行为，非本批引入），
     改点开同目录小文件 alpha.md，让 Git 字段正常出现后再量。 */
  await ctx.ev(`[...document.querySelectorAll('.tree-row')].find(r=>r.textContent.trim().startsWith('alpha'))?.click()`);
  await sleep(1500);
  for (let i = 0; i < 24; i++) {
    if (await ctx.ev(`!!document.querySelector('.status-git')`)) break;
    await sleep(250);
  }
  const gapPx = await ctx.ev(`getComputedStyle(document.querySelector('.status-tools')).columnGap`);
  ck("动态：状态栏工具栏 gap = 2px（token 生效）", gapPx === "2px", String(gapPx));
  const gitPad = await ctx.ev(`(()=>{const g=document.querySelector('.status-git');if(!g)return 'absent';const s=getComputedStyle(g);return [s.paddingTop,s.paddingRight,s.paddingBottom,s.paddingLeft].join(' ')})()`);
  ck("动态：状态栏 Git 按钮 padding = 2px 6px（token 生效）",
    gitPad === "2px 6px 2px 6px", String(gitPad));

  // hover 底色：真实鼠标移入（Tauri CDP 的 DOM.forcePseudoState 不返回，改用 Input 派发）
  let hoverBg = null;
  const toolRect = await ctx.ev(`(()=>{
    document.querySelector('.app')?.classList.add('status-hover');
    const el=document.querySelector('.status-tool');
    if(!el) return null;
    const r=el.getBoundingClientRect();
    return {x:Math.round(r.left+r.width/2),y:Math.round(r.top+r.height/2),w:Math.round(r.width),h:Math.round(r.height)};
  })()`);
  if (toolRect) {
    await ctx.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: toolRect.x, y: toolRect.y, button: "none" });
    await sleep(250);
    hoverBg = await ctx.ev(`getComputedStyle(document.querySelector('.status-tool')).backgroundColor`);
    await ctx.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: 5, y: 5, button: "none" });
    await sleep(150);
  }
  const expectedBg = await ctx.ev(`(()=>{const p=document.createElement('div');p.style.background='var(--bg-sidebar-hover)';document.body.appendChild(p);const v=getComputedStyle(p).backgroundColor;p.remove();return v})()`);
  ck("动态：状态栏按钮 hover 底色 = --bg-sidebar-hover",
    hoverBg === null ? null : hoverBg === expectedBg, `hover=${hoverBg} 期望=${expectedBg}`);

  // 偏好遮罩
  await ctx.ev(`[...document.querySelectorAll('.footer-entry')].find(b=>b.title.includes('偏好设置'))?.click()`);
  await sleep(500);
  const mask = await ctx.ev(`(()=>{const m=document.querySelector('.prefs-mask');return m?getComputedStyle(m).backgroundColor:null})()`);
  // CR-71 同步（CR-53 惯例）：CR-67 方案 B 有意将 --bg-mask 浅色值 0.25→0.4（聚焦），断言跟随 token 现值，判据「取 --bg-mask」不变。
  ck("动态：偏好遮罩底色 = rgba(0, 0, 0, 0.4)（--bg-mask，CR-67 调值后）", mask === "rgba(0, 0, 0, 0.4)", String(mask));
  await ctx.ev(`document.querySelector('.prefs-mask')?.dispatchEvent(new MouseEvent('click',{bubbles:true}))`);
  await sleep(300);

  // CR-55 不回归：编辑区内容光学居中
  const center = await ctx.ev(`(()=>{const h=document.querySelector('.milkdown-host');if(!h)return null;const r=h.getBoundingClientRect();const wrap=document.querySelector('.editor-wrap').getBoundingClientRect();
    const left=r.left-wrap.left,right=wrap.right-r.right;return {left:Math.round(left),right:Math.round(right),diff:Math.round(Math.abs(left-right))}})()`);
  ck("动态：编辑区内容仍光学居中（CR-55 不回归）",
    center === null ? null : center.diff <= 1, JSON.stringify(center));

  const shot = await ctx.send("Page.captureScreenshot", { format: "png" });
  fs.mkdirSync(OUT_DIR, { recursive: true });
  fs.writeFileSync(path.join(OUT_DIR, "ui-cr57-sidebar-rows.png"), Buffer.from(shot.data, "base64"));
} catch (err) {
  fail += 1;
  results.push({ name: "运行时", status: "FAIL", detail: String(err?.message || err) });
} finally {
  try { ctx?.ws.close(); } catch { /* ignore */ }
}

const summary = { cr: "CR-57", total: pass + fail + skip, pass, fail, skip, results, generated_at: new Date().toISOString() };
fs.mkdirSync(OUT_DIR, { recursive: true });
fs.writeFileSync(path.join(OUT_DIR, "ui-cr57-verification.json"), JSON.stringify(summary, null, 2));
console.log(`\n=== CR-57 真实桌面窗口验证 ${pass}/${pass + fail} PASS（SKIP ${skip}）===`);
for (const r of results) console.log(`${r.status.padEnd(4)} ${r.name}  ${r.detail}`);
process.exit(fail > 0 ? 1 : 0);
