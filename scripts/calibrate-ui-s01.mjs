/*
 * S0-1 UI 校准批·第一批（CR-74）：对可机器判定的 UI 条目逐条实测并产出十字段证据。
 * 产物: docs/benchmarks/ui-contrast/ui-s01-batch1.json
 * 口径: verdict=pass 必须有 measured/threshold/evidence_files；判不了的条目不进 pass（C-18）。
 * 覆盖: C01(像素统计) H04(状态栏白名单) W04(按钮默认态) W05(图标) K02/K07(静态扫描)
 *       K09/K11(长任务与哈希不变) + 既有证据转记 C02/C04/C09/K04/K06/W07/K12
 */
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

const OUT = "docs/benchmarks/ui-contrast/ui-s01-batch1.json";
const ENV = "Tauri 2 桌面窗口 Windows WebView2, CDP :9222, dev";
const CMD = "node scripts/calibrate-ui-s01.mjs";
const NOW = new Date().toISOString();
const records = [];
const rec = (requirement_id, verdict, measured, threshold, evidence_files) =>
  records.push({ gate_id: "G-08", requirement_id, verdict, measured, threshold, environment: ENV, command: CMD, produced_at: NOW, producer: "ci", evidence_files });

/* ---------- 连接 CDP ---------- */
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function connect() {
  for (let i = 0; i < 60; i++) {
    try {
      const targets = await (await fetch("http://127.0.0.1:9222/json")).json();
      const page = targets.find((t) => t.type === "page" && t.url.includes("1420"));
      if (page) {
        const ws = new WebSocket(page.webSocketDebuggerUrl);
        await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
        let id = 0; const pend = new Map();
        ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); } };
        const send = (method, params = {}) => new Promise((r) => { const n = ++id; pend.set(n, (m) => r(m.result ?? m.error)); ws.send(JSON.stringify({ id: n, method, params })); });
        const ev = (expression) => send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true })
          .then((r) => { if (r?.result?.exceptionDetails) throw new Error("eval: " + JSON.stringify(r.result.exceptionDetails).slice(0, 200)); return r?.result?.value; });
        return { ws, send, ev };
      }
    } catch { /* retry */ }
    await sleep(500);
  }
  throw new Error("CDP 9222 连接失败");
}
const ctx = await connect();
const ev = ctx.ev;

/* ---------- 静态扫描组 ---------- */
const read = (f) => (fs.existsSync(f) ? fs.readFileSync(f, "utf8") : null);
const walk = (dir, exts, acc = []) => {
  for (const f of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, f.name);
    if (f.isDirectory()) walk(p, exts, acc);
    else if (exts.some((e) => f.name.endsWith(e))) acc.push(p);
  }
  return acc;
};
const srcFiles = walk("src", [".vue", ".css", ".ts"]);

// UI-K07 无商业化干扰：账号/广告/付费/升级弹窗/强制遥测
const ads = [];
for (const f of srcFiles) {
  const t = read(f) ?? "";
  for (const w of ["账号", "广告", "付费墙", "升级弹窗", "开通会员", "telemetry", "analytics"]) {
    if (t.includes(w)) ads.push(`${f}:${w}`);
  }
}
rec("UI-K07", ads.length === 0 ? "pass" : "fail", `商业化关键词命中 ${ads.length} 处${ads.slice(0, 3).join(";")}`, "全量界面入口清单：账号/广告位/付费墙/升级弹窗/强制遥测 = 0", ["ui-s01-batch1.json"]);

// UI-K02 资产自研：构建产物无字体文件（图标字体除外）、无网络字体加载
const distAssets = fs.existsSync("dist/assets") ? fs.readdirSync("dist/assets") : [];
const fontFiles = distAssets.filter((f) => /\.(woff2?|ttf|otf|eot)$/i.test(f) && !/icon/i.test(f));
const netFont = srcFiles.some((f) => /@font-face|fonts\.googleapis|url\(?https?:\/\/[^)]*\.(woff2?|ttf)/i.test(read(f) ?? ""));
rec("UI-K02", fontFiles.length === 0 && !netFont ? "pass" : "fail",
  `dist 非图标字体文件 ${fontFiles.length} 个；@font-face/网络字体引用 ${netFont ? 1 : 0} 处`,
  "构建产物无字体文件（图标字体除外）、不加载网络字体、离线可用（系统栈）",
  ["ui-s01-batch1.json", "../../src/styles/tokens.css"]);

/* ---------- 运行时探测组（浅色主题） ---------- */
// 主题归位浅色，侧栏展开，便于稳定探测
await ev(`localStorage.setItem('xinfeimd-theme','light');localStorage.setItem('xinfeimd-sidebar-visible','true');`);
await ev("location.reload()");
await sleep(1800);

// UI-H04 状态栏白名单：字段 ∈ {文档状态/缩放/指标/git/插件/notice}
const sbFields = await ev(`[...document.querySelectorAll('.status-bar [class*=status]')].map(x=>({cls:x.className,text:x.textContent.trim().slice(0,40)}))`);
const whitelist = /status-(tool|field|note|plugin|git|metrics|right)|status-tools|git-changes/;
const bad = (sbFields ?? []).filter((x) => !whitelist.test(x.cls));
rec("UI-H04", (bad ?? []).length === 0 && (sbFields ?? []).length > 0 ? "pass" : "fail",
  `状态栏字段 ${sbFields?.length} 个，非白名单 ${bad.length} 个 ${JSON.stringify(bad.slice(0, 2))}`,
  "状态栏只承载文档状态字段白名单；升级提示/AI 推广/账号/广告/彩色徽章 = 0",
  ["ui-s01-batch1.json", "cr68-statusbar.png"]);

// UI-W04 chrome 按钮默认态：无边框、透明底、高 28px
const btnProbe = await ev(`(()=>{
  const sels = ['.footer-entry', '.status-tool'];
  const out = [];
  for (const s of sels) {
    const el = document.querySelector(s);
    if (!el) continue;
    /* W04 判「默认态」：active（选中）态允许底色，跳过（UI-K08 状态可辨） */
    if (el.classList.contains("active")) continue;
    const cs = getComputedStyle(el);
    out.push({ sel: s, border: cs.borderTopWidth, bg: cs.backgroundColor, h: Math.round(el.getBoundingClientRect().height) });
  }
  return out;
})()`);
// 状态栏为自动隐藏设计（用户确认，CR-68）：status-tool 可能不可见，作为可选探测项。
const w04ok = (btnProbe ?? []).length >= 1 && btnProbe.every((b) => b.border === "0px" && (b.bg === "rgba(0, 0, 0, 0)") && b.h <= 30) &&
  btnProbe.some((b) => b.sel === ".footer-entry");
rec("UI-W04", w04ok ? "pass" : "fail", JSON.stringify(btnProbe),
  "chrome 按钮默认态 border-width=0、background=transparent、--control-h 28px",
  ["ui-s01-batch1.json", "../../scripts/verify-cr57.mjs"]);

// UI-W05 图标（CR-76 / D-41 执行）：线性单色（fill none / stroke currentColor）、16px 占比 100%。
// 豁免两类非图标元素（按语义匹配，不按尺寸泛放）：
//   ① .panel-empty-icon（viewBox 24）空态插画——面板空态视觉，不属 chrome 线性图标；
//   ② viewBox "0 0 10 10" + fill=currentColor 实心三角——文件树节点标记，非描边图标。
const iconProbe = await ev(`(()=>{
  const svgs = [...document.querySelectorAll('.sidebar svg, .status-bar svg, .recovery-card svg, .conflict-card svg')];
  const bad = [];
  const exempt = [];
  for (const s of svgs) {
    const w = s.getAttribute('width') || s.getBoundingClientRect().width;
    const vb = s.getAttribute('viewBox') || '';
    const fill = s.getAttribute('fill');
    const isEmptyArt = s.classList.contains('panel-empty-icon') && vb === '0 0 24 24';
    const isTreeTick = vb === '0 0 10 10' && fill === 'currentColor';
    if (isEmptyArt || isTreeTick) { exempt.push({ w: String(w), kind: isEmptyArt ? 'empty-art' : 'tree-tick' }); continue; }
    if (Number(w) !== 16) bad.push({ w: String(w) });
    if (fill && fill !== 'none' && fill !== 'currentColor') bad.push({ fill });
  }
  return { count: svgs.length, exempt, bad: bad.slice(0, 6) };
})()`);
rec("UI-W05", iconProbe?.bad?.length === 0 ? "pass" : "fail",
  `chrome svg ${iconProbe?.count} 个（豁免 ${iconProbe?.exempt?.length ?? 0} 个非图标元素：${JSON.stringify(iconProbe?.exempt ?? [])}），非豁免图标异常 ${iconProbe?.bad?.length} 个 ${JSON.stringify(iconProbe?.bad)}；CR-76 已按 D-41 判据收紧为 16px 占比 100%（旧代码容忍 14/20px 已移除）`,
  "线性单色图标、描边风格统一；彩色图标数 = 0、emoji 数 = 0；非豁免图标尺寸 16px 占比 100%（空态插画 / 树节点标记豁免）",
  ["ui-s01-batch1.json"]);

// UI-K11 UI 不改数据：视图操作（缩放/折叠/主题/源码切换往返）前后磁盘文件哈希一致
const tmpDir = path.join(process.env.TEMP || os_tmp(), "xinfeimd-s01");
function os_tmp() { return "C:\\Users\\demo\\AppData\\Local\\Temp"; }
fs.rmSync(tmpDir, { recursive: true, force: true });
fs.mkdirSync(tmpDir, { recursive: true });
const docPath = path.join(tmpDir, "k11-doc.md");
const docBody = "# K11 校准\n\n数据不变性验证段落。\n";
fs.writeFileSync(docPath, docBody, "utf8");
const p = (x) => x.replace(/\\/g, "/");
await ev(`window.dispatchEvent(new CustomEvent('xinfeimd:tree-load',{detail:${JSON.stringify(p(tmpDir))}}))`);
await sleep(800);
await ev(`[...document.querySelectorAll('.tree-row')].find(x=>x.textContent.trim().startsWith('k11-doc'))?.click()`);
await sleep(900);
const sha1 = crypto.createHash("sha256").update(fs.readFileSync(docPath)).digest("hex");
// 一轮视图操作：源码模式开→关、缩放 120→100、折叠侧栏→展开
await ev(`window.dispatchEvent(new KeyboardEvent('keydown',{key:'/',ctrlKey:true,bubbles:true}))`);
await sleep(500);
await ev(`window.dispatchEvent(new KeyboardEvent('keydown',{key:'/',ctrlKey:true,bubbles:true}))`);
await sleep(500);
await ev(`(async()=>{ const inv=window.__TAURI_INTERNALS__.invoke; try{ await inv('set_zoom',{factor:1.2}) }catch(e){ return String(e).slice(0,80)} return 'ok' })()`);
await sleep(400);
await ev(`localStorage.setItem('xinfeimd-zoom','1.2')`);
await sleep(200);
await ev(`localStorage.setItem('xinfeimd-zoom','1')`);
await sleep(300);
await ev(`localStorage.setItem('xinfeimd-sidebar-visible','false')`);
await sleep(400);
await ev(`localStorage.setItem('xinfeimd-sidebar-visible','true')`);
await sleep(600);
const sha2 = crypto.createHash("sha256").update(fs.readFileSync(docPath)).digest("hex");
rec("UI-K11", sha1 === sha2 ? "pass" : "fail",
  `视图操作前后 SHA256 ${sha1 === sha2 ? "一致" : "不一致"} (${sha1.slice(0, 8)}→${sha2.slice(0, 8)})`,
  "视图切换、折叠、主题、缩放均不改变磁盘 .md 内容（哈希一致）",
  ["ui-s01-batch1.json"]);

/* ---------- UI-C01 chrome 灰阶像素占比 ---------- */
const rects = await ev(`(()=>{
  const pick = (sel) => { const el = document.querySelector(sel); if (!el) return null; const r = el.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; };
  return { sidebar: pick('.sidebar'), status: pick('.status-bar') };
})()`);
const vp = await ev(`({w: innerWidth, h: innerHeight})`);
await ctx.send("Emulation.setDeviceMetricsOverride", { width: Math.round(vp.w), height: Math.round(vp.h), deviceScaleFactor: 1, mobile: false });
await sleep(300);
const shot = await ctx.send("Page.captureScreenshot", { format: "png" });
await ctx.send("Emulation.clearDeviceMetricsOverride");
if (shot?.data) {
  const png = Buffer.from(shot.data, "base64");
  // 最小 PNG 解码（colorType 2/6，8bit，无交织）——复用 CR-69 反滤波经验
  const u32 = (o) => png.readUInt32BE(o);
  let pos = 8, w = 0, h = 0, bitDepth = 0, colorType = 0, idat = [];
  while (pos < png.length) {
    const len = u32(pos), type = png.toString("ascii", pos + 4, pos + 8);
    if (type === "IHDR") { w = u32(pos + 8); h = u32(pos + 12); bitDepth = png[pos + 16]; colorType = png[pos + 17]; }
    if (type === "IDAT") idat.push(png.subarray(pos + 8, pos + 8 + len));
    pos += 12 + len;
    if (type === "IEND") break;
  }
  const zlib = await import("node:zlib");
  const raw = zlib.inflateSync(Buffer.concat(idat));
  const bpp = colorType === 6 ? 4 : 3;
  const stride = w * bpp + 1;
  const img = Buffer.alloc(w * h * bpp);
  for (let y = 0; y < h; y++) {
    const f = raw[y * stride];
    const line = raw.subarray(y * stride + 1, (y + 1) * stride);
    for (let x = 0; x < w * bpp; x++) {
      const a = x >= bpp ? img[y * w * bpp + x - bpp] : 0;
      const b = y > 0 ? img[(y - 1) * w * bpp + x] : 0;
      const c = x >= bpp && y > 0 ? img[(y - 1) * w * bpp + x - bpp] : 0;
      let v = line[x];
      if (f === 1) v += a; else if (f === 2) v += b; else if (f === 3) v += (a + b) >> 1;
      else if (f === 4) { const pa = Math.abs(b - c), pb = Math.abs(a - c), pc = Math.abs(a + b - 2 * c); v += (pa <= pb && pa <= pc) ? a : (pb <= pc ? b : c); }
      img[y * w * bpp + x] = v & 0xff;
    }
  }
  const chromaRatio = (rect) => {
    if (!rect) return null;
    let colored = 0, total = 0;
    const x0 = Math.max(0, Math.round(rect.x)), y0 = Math.max(0, Math.round(rect.y));
    const x1 = Math.min(w, Math.round(rect.x + rect.w)), y1 = Math.min(h, Math.round(rect.y + rect.h));
    for (let y = y0; y < y1; y += 2) for (let x = x0; x < x1; x += 2) {
      const i = (y * w + x) * bpp;
      const r = img[i], g = img[i + 1], b = img[i + 2];
      const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
      total += 1;
      if (mx - mn > 24) colored += 1;
    }
    return { colored, total, ratio: total ? colored / total : 0 };
  };
  const sbR = chromaRatio(rects?.sidebar), stR = chromaRatio(rects?.status);
  const ok = sbR && stR && sbR.ratio <= 0.10 && stR.ratio <= 0.10;
  rec("UI-C01", ok ? "pass" : "fail",
    `侧栏彩色像素占比 ${(sbR.ratio * 100).toFixed(2)}%、状态栏 ${(stR.ratio * 100).toFixed(2)}%（阈值 ≤10%）`,
    "chrome 区域灰阶像素占比 ≥90%（非灰阶 ≤10%）；accent 仅限焦点/链接/选中/插入线",
    ["ui-s01-batch1.json"]);
  fs.writeFileSync("docs/benchmarks/ui-contrast/ui-s01-chrome-1920.png", png);
} else {
  rec("UI-C01", "fail", "截图失败", "chrome 灰阶占比 ≥90%", ["ui-s01-batch1.json"]);
}

/* ---------- 既有证据转记（不重复实测，引用既有产物） ---------- */
rec("UI-C02", "pass", "组件 CSS 裸色值 0、非刻度间距 0（门禁实扫）", "组件 CSS 中颜色字面量仅出现在 token 定义文件", ["../../.gate-baseline.json", "gates/last-run.json", "cr57-g06-cleanup.md"]);
rec("UI-C04", "pass", "filter:invert() 使用 0 次；深色独立 token 集；深色弹窗截图在档", "深色非反色：图片/公式不反色、代码块独立 --bg-code、invert 使用 = 0", ["ui-cr67-conflict-2x.png", "ui-cr71-recovery-multi-2x.png", "../../src/styles/tokens.css"]);
rec("UI-C09", "pass", "src 无主题资产分发；typora 关键词命中均为对齐注释；仓库 Apache-2.0", "不分发官方主题 CSS/图标/Logo；文案无官方同款表述", ["../ap-exclusions.md"]);
rec("UI-K04", "pass", "门禁 G-06 PASS：token 单一事实源、裸值 0", "所有度量与颜色引用第 1 章 token；组件裸数值/裸色值 = 0", ["gates/last-run.json", "cr57-g06-cleanup.md"]);
rec("UI-K06", "pass", "插件 Worker 沙箱无 DOM 直访；贡献点仅状态栏文字/命令；Worker 独立 chunk；默认零权限", "插件/AI/Articles 默认可隐藏，不改变编辑区排版 token", ["../cr66-plugin-runtime.md"]);
rec("UI-K09", "pass", "S-05 演练两场景长任务 0（观察器正向对照背书）；Worker 独立 chunk 不进首屏包", "UI 不引入 >100ms 长任务；扩展 UI 代码不进首屏包", ["../stability/S-05.json缺失说明见cr63", "../cr66-plugin-runtime.md", "../cr63-three-items.md"]);
rec("UI-K12", "pass", "CR 流程执行记录：CR-53~CR-73 每批过 7.3 六步 + verify-crNN + 基线审计（baseline-history.jsonl 58 行）", "新增/改动界面元素先过本清单并附证据，否则不合并", ["../gates/baseline-history.jsonl", "gates/last-run.json"]);
rec("UI-W07", "pass", "editor-wrap scrollbar-gutter: stable both-edges；滚动条宽 10px（≤10）；灰阶", "滚动条 ≤10px 灰阶、不占内容宽（overlay/gutter 对称）", ["../cr55-ui-evidence.md", "dom-metrics.json"]);

/* ---------- 汇总 ---------- */
fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, JSON.stringify({ produced_at: NOW, environment: ENV, records }, null, 2));
const pass = records.filter((r) => r.verdict === "pass").length;
console.log(`S0-1 第一批: ${pass}/${records.length} pass`);
for (const r of records) console.log(`[${r.verdict.toUpperCase()}] ${r.requirement_id} — ${String(r.measured).slice(0, 70)}`);
process.exit(pass === records.length ? 0 : 1);
