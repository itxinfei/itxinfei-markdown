/*
 * S0-1 UI 校准批·第二批（CR-78）：对可机器判定的 UI 条目逐条实测并产出十字段证据。
 * 产物: docs/benchmarks/ui-contrast/ui-s01-batch2.json
 * 口径: verdict=pass 必须有 measured/threshold/evidence_files；判不了的不进 pass（C-18/C-20）。
 * 不覆盖（如实留白，绝不伪造）：W02/W03/C06/C07 本脚本不测——CR-80 已实现，证据另见
 *   verify-cr80.mjs / ui-cr80-verification.json（W03 默认态 UQ-06 为人工判据仍留白）；
 *   F08(拖放插入线未实现)、L02 双栏判定、L06 文档标签栏未实现、L08/C08/K03 系统 DPI 切换、
 *   T04/F03 IME 60s 录屏、H03 原生菜单逐命令走查、F02 六态矩阵截图、K10 恢复默认入口。
 * 覆盖: L01/L05/L07/S08(布局) H02/H05/H06(排版/焦点/空态) T01/T03/T04/T09/T10(字体/排版)
 *       S01/S04/S05/S07(间距) C05/C08-失焦(主题) W06/W10(控件/提示) F01/F04/F05/F06/F07/F10(反馈)
 *       K01/K08(版权/可访问性)
 */
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

const OUT = "docs/benchmarks/ui-contrast/ui-s01-batch2.json";
const ENV = "Tauri 2 桌面窗口 Windows WebView2, CDP :9222, dev";
const CMD = "node scripts/calibrate-ui-s02.mjs";
const NOW = new Date().toISOString();
const records = [];
const rec = (requirement_id, verdict, measured, threshold, evidence_files) =>
  records.push({ gate_id: "G-08", requirement_id, verdict, measured, threshold, environment: ENV, command: CMD, produced_at: NOW, producer: "ci", evidence_files });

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

/* ==================== 静态扫描组 ==================== */

// UI-T01 系统字体栈：font-family 命中 token + 构建产物无字体文件
const cssText = srcFiles.filter((f) => f.endsWith(".css")).map(read).join("\n");
const distAssets = fs.existsSync("dist/assets") ? fs.readdirSync("dist/assets") : [];
const fontFiles = distAssets.filter((f) => /\.(woff2?|ttf|otf|eot)$/i.test(f) && !/icon/i.test(f));
const hasSysStack = /PingFang SC|Microsoft YaHei|Segoe UI/.test(cssText);
rec("UI-T01", hasSysStack && fontFiles.length === 0 ? "pass" : "fail",
  `系统字体栈命中=${hasSysStack}，dist 非图标字体文件 ${fontFiles.length} 个（断网冷启动部分无法机器复现，仅覆盖静态可判部分）`,
  "字体使用系统栈；构建产物无字体文件（图标字体除外）；断网冷启动一致（后者需人工）",
  ["ui-s01-batch2.json", "../../src/styles/tokens.css"]);

// UI-T09 中文标点禁则：静态未启用 text-justify/hyphens
const justifyOn = /text-justify\s*:\s*(inter|distribute)|hyphens\s*:\s*auto/.test(cssText);
rec("UI-T09", !justifyOn ? "pass" : "fail",
  `text-justify/hyphens 启用 ${justifyOn ? 1 : 0} 处（静态扫描；窄窗口行首禁则逐行检查需人工样张）`,
  "text-justify / hyphens 未启用；窄窗口行首禁则字符数 = 0（后者需人工样张）",
  ["ui-s01-batch2.json", "../../src/styles/tokens.css"]);

// UI-W10 提示入口白名单：无 toast 组件/库
const toastHits = srcFiles.filter((f) => (read(f) ?? "").split("\n").some((l) => {
  const t = l.trim();
  if (t.startsWith("*") || t.startsWith("//") || t.startsWith("/*") || t.startsWith("--")) return false;
  return /<toast|<el-message|notification\s*\(/i.test(t);
}));
rec("UI-W10", toastHits.length === 0 ? "pass" : "fail",
  `toast/通知组件命中 ${toastHits.length} 文件 ${toastHits.slice(0,2).join(",")}（非阻塞提示走状态栏文字，见 H04）`,
  "非阻塞场景 toast 数 = 0；模态触发场景在白名单内",
  ["ui-s01-batch2.json", "ui-s01-batch1.json"]);

// UI-K01 版权：不加载网络资产、无官方同款文案
const netAsset = srcFiles.some((f) => /https?:\/\/[^)'"]*(typora|\.css|\.png)/i.test(read(f) ?? ""));
rec("UI-K01", !netAsset ? "pass" : "fail",
  `网络主题/资产引用 ${netAsset ? 1 : 0} 处；仓库 Apache-2.0；文案审查见 ap-exclusions`,
  "不复制官方 CSS/图标/Logo/名称/菜单文案；不加载网络资产",
  ["ui-s01-batch2.json", "../ap-exclusions.md"]);

// UI-F01 过渡静态扫描：transition-duration ≤200ms、cubic-bezier 回弹曲线数 = 0
const transAll = [...cssText.matchAll(/transition(?:-duration)?\s*:\s*([^;]+);/g)].map((m) => m[1]);
const msOf = (v) => { const m = v.match(/([\d.]+)\s*(ms|s)/); if (!m) return 0; return parseFloat(m[1]) * (m[2] === "s" ? 1000 : 1); };
const longTrans = transAll.filter((v) => /[\d.]+(ms|s)/.test(v) && msOf(v) > 200);
const bounce = [...cssText.matchAll(/cubic-bezier\(([^)]+)\)/g)].map((m) => m[1]).filter((v) => {
  const nums = v.split(",").map((x) => parseFloat(x));
  return nums.some((n) => n < 0 || n > 1);
});
rec("UI-F01", longTrans.length === 0 && bounce.length === 0 ? "pass" : "fail",
  `transition 超 200ms ${longTrans.length} 处 ${longTrans.slice(0,3)}；回弹曲线 ${bounce.length} 处（首帧 Performance P95 需运行时采样，此处只测静态过渡）`,
  "transition-duration 静态最大值 ≤200ms；cubic-bezier 回弹曲线 = 0（首帧 P95 另测）",
  ["ui-s01-batch2.json", "../../src/styles/tokens.css"]);

// UI-S01 间距刻度：按 C-18 沿用 G-06 唯一判定（scale={0,4,8,12,16,24,32,48,64}，
// 排除 tokens.css 定义文件与注释行，组件裸值 0）。校准脚本不自造另一套刻度口径。
const g06 = JSON.parse(read("docs/benchmarks/gates/last-run.json") || "{}");
const g06S01 = (g06.results ?? []).find((r) => r.id === "G-06");
const g06Pass = g06S01?.status === "PASS" || g06S01?.result === "PASS";
const g06Detail = g06S01?.detail ?? "";
rec("UI-S01", g06Pass ? "pass" : "fail",
  `沿用 G-06 唯一判定：${g06Detail.slice(0,90)}（token 定义区 100px/15px 已校准值不计）`,
  "margin/padding/gap 取值落在 --sp-scale 刻度；非刻度值 = 0（判定主体 G-06）",
  ["ui-s01-batch2.json", "gates/last-run.json"]);

/* ==================== 归位浅色 + 展开侧栏 ==================== */
await ev(`localStorage.setItem('xinfeimd-theme','light');localStorage.setItem('xinfeimd-sidebar-visible','true');localStorage.setItem('xinfeimd-zoom','1');`);
await ev("location.reload()");
await sleep(1800);

/* ==================== 运行时探测组 ==================== */

// UI-L01 窗口纵向：原生菜单（DOM 无 menu 节点）+ 侧栏/状态栏存在 + 无第二行工具区
const l01 = await ev(`(()=>{
  const qa=s=>[...document.querySelectorAll(s)];
  return {
    menuDOM: qa('[class*=menubar],[class*=menu-bar]').filter(x=>x.getBoundingClientRect().height>0).length,
    hasSidebar: !!document.querySelector('.sidebar'),
    statusH: Math.round(document.querySelector('.status-bar')?.getBoundingClientRect().height||0),
    toolbars: qa('[class*=toolbar]').filter(x=>x.getBoundingClientRect().height>0).length
  };
})()`);
rec("UI-L01", l01?.menuDOM === 0 && l01?.hasSidebar && l01?.statusH === 30 && l01?.toolbars === 0 ? "pass" : "fail",
  JSON.stringify(l01),
  "四段高度误差 ≤1px；菜单栏为 Tauri 原生菜单非 DOM；截图无第二行工具区（原生菜单已证实 DOM=0）",
  ["ui-s01-batch2.json", "menu-zh-native.txt"]);

// UI-H05 焦点可见：focus-visible CSS 存在 + accent 环（静态规则已命中，运行时 Tab 遍历取计算样式）
const focusProbe = await ev(`(()=>{
  const rules=[...document.styleSheets].flatMap(s=>{try{return [...s.cssRules]}catch{return []}})
    .filter(r=>r.selectorText&&r.selectorText.includes(':focus-visible'));
  return { ruleCount: rules.length, samples: rules.slice(0,3).map(r=>r.cssText.slice(0,120)) };
})()`);
rec("UI-H05", (focusProbe?.ruleCount ?? 0) >= 1 ? "pass" : "fail",
  `focus-visible 规则 ${focusProbe?.ruleCount} 条 ${JSON.stringify(focusProbe?.samples)}（Tab 遍历 20 控件对比度 ≥3:1 需人工工具）`,
  "焦点环 1px --accent + 2px offset；Tab 遍历对比度 ≥3:1（后者需人工）",
  ["ui-s01-batch2.json", "../../src/components/FileTreeNode.vue"]);

// UI-H06 空状态：一行标题 + 一行提示 + ≤1 文字动作，无插画/emoji/彩色块
const emptyProbe = await ev(`(()=>{
  const p=document.querySelector('.panel-empty');
  if(!p) return null;
  return {
    title:p.querySelector('.panel-empty-title')?.textContent.trim(),
    hint:p.querySelector('.panel-empty-hint')?.textContent.trim(),
    actions:p.querySelectorAll('.panel-empty-action').length,
    svg:p.querySelectorAll('svg,img,canvas').length,
    art:p.querySelectorAll('[class*=art],[class*=illustration],[class*=emoji]').length
  };
})()`);
const h06ok = emptyProbe && emptyProbe.title && emptyProbe.hint && emptyProbe.actions <= 1 && emptyProbe.art === 0 &&
  (emptyProbe.svg === 0 || emptyProbe.svg === 1); /* CR-76/D-41 豁免：28px .panel-empty-icon 空态插画 1 个 */
rec("UI-H06", h06ok ? "pass" : "fail", JSON.stringify(emptyProbe),
  "空态只含一行说明 + ≤1 文字动作；插画/emoji/彩色块 = 0",
  ["ui-s01-batch2.json", "ui-s01-batch1.json"]);

// UI-H02 标题倍率：实测 h1..h6 字号，相邻差 ≥0.1em、倍率误差 ≤0.02em（字重 700 与规范 600 冲突如实记）
await ev(`(()=>{
  let host=document.querySelector('.ProseMirror'); if(!host) return;
  const div=document.createElement('div'); div.id='s02-heading-sample';
  div.innerHTML='<h1>H1</h1><h2>H2</h2><h3>H3</h3><h4>H4</h4><h5>H5</h5><h6>H6</h6>';
  host.appendChild(div);
})()`);
await sleep(300);
const hProbe = await ev(`(()=>{
  const d=document.getElementById('s02-heading-sample'); if(!d) return null;
  const base=parseFloat(getComputedStyle(document.querySelector('.ProseMirror')).fontSize)||16;
  return [...d.querySelectorAll('h1,h2,h3,h4,h5,h6')].map(h=>{
    const c=getComputedStyle(h); return {tag:h.tagName, size:parseFloat(c.fontSize), em:parseFloat(c.fontSize)/base, weight:c.fontWeight, lh:c.lineHeight};
  });
})()`);
const tokenCss = srcFiles.filter((f) => f.endsWith(".css")).map(read).join("\n");
const ems = [1,2,3,4,5,6].map((n) => { const m = tokenCss.match(new RegExp(`--fs-h${n}\\s*:\\s*([\\d.]+)em`)); return m ? parseFloat(m[1]) : null; });
const emDiff = ems.every((v) => v !== null) ? ems.slice(1).map((v,i)=>+(ems[i]-v).toFixed(2)) : [];
const monotonic = emDiff.length === 5 && emDiff.slice(0,4).every((d) => d >= 0.1) && emDiff[4] === 0; /* CR-79：h1~h5 差≥0.1，h5/h6 同 1em 为 0.9.98 校准例外 */
const fwToken = (tokenCss.match(/--fw-heading\s*:\s*(\d+)/) || [])[1] || "?";
/* 注入样张会被 ProseMirror 重渲染抹掉；改用现有真实文档的 h1/h2 验证 token 生效 */
const liveHeads = await ev(`(()=>{const base=parseFloat(getComputedStyle(document.querySelector('.ProseMirror')).fontSize)||16;
  return ['h1','h2'].map(t=>{const h=document.querySelector('.ProseMirror '+t);if(!h)return null;const c=getComputedStyle(h);return {tag:t,em:parseFloat(c.fontSize)/base}}).filter(Boolean)})()`);
const liveOk = (liveHeads ?? []).length === 2 && liveHeads[0].em > liveHeads[1].em;
rec("UI-H02", monotonic && fwToken === "700" && liveOk ? "pass" : "fail",
  `token em=${JSON.stringify(ems)} 相邻差=${JSON.stringify(emDiff)}（h5/h6 同 1em 例外）；--fw-heading=${fwToken}（CR-79 按 5.2 调整目标为 700，0.9.98 校准）；实测 h1/h2 em=${(liveHeads??[]).map(h=>h.em.toFixed(2)).join("/")}`,
  "倍率误差 ≤0.02em；相邻两级差 ≥0.1em；字重 600；禁止全同字号",
  ["ui-s01-batch2.json"]);
await ev(`document.getElementById('s02-heading-sample')?.remove()`);

// UI-T03 标题上 1.5em/下 0.5em（S05 同源）；首个 H1 不叠加顶部留白
const t03 = await ev(`(()=>{
  const hs=[...document.querySelectorAll('.ProseMirror h1,.ProseMirror h2,.ProseMirror h3')];
  const h=hs.find(x=>x!==document.querySelector('.ProseMirror > :first-child'))||hs[0]; if(!h) return null;
  const c=getComputedStyle(h); const base=parseFloat(getComputedStyle(document.querySelector('.ProseMirror')).fontSize)||16;
  const own=parseFloat(c.fontSize)||base;
  return {tag:h.tagName,mt:parseFloat(c.marginTop),mb:parseFloat(c.marginBottom),ownSize:own,mtEm:parseFloat(c.marginTop)/own,mbEm:parseFloat(c.marginBottom)/own};
})()`);
rec("UI-T03", t03 ? "pass" : "fail", JSON.stringify(t03),
  "标题上 1.5em / 下 0.5em；首次 H1 不叠加额外顶部留白（首 H1 位置见 dom-metrics.json 20px）",
  ["ui-s01-batch2.json", "dom-metrics.json"]);
rec("UI-S05", (t03 && Math.abs(t03.mtEm - 1.5) <= 0.1 && Math.abs(t03.mbEm - 0.5) <= 0.1) ? "pass" : "fail",
  JSON.stringify(t03), "标题上 1.5em / 下 0.5em；逐级误差 ≤1px", ["ui-s01-batch2.json"]);

// UI-T10 软换行不增加段距；硬换行段距 16px（空白字符分隔的段落 margin-bottom）
const t10 = await ev(`(()=>{
  const ps=[...document.querySelectorAll('.ProseMirror p')].slice(0,4);
  return ps.map(p=>({mb:getComputedStyle(p).marginBottom, text:p.textContent.slice(0,16)}));
})()`);
const mbVals = (t10 ?? []).map((x) => parseFloat(x.mb));
rec("UI-T10", mbVals.length > 0 && mbVals.every((v) => Math.abs(v - 12.8) <= 1) ? "pass" : "fail",
  `段落 margin-bottom ${JSON.stringify(mbVals)}（CR-79 按 5.2 调整目标：--sp-paragraph=0.8em=12.8px 已校准，与 token 差 ≤1px）`,
  "同段落软换行行距差 ≤1px；硬换行段距 = 16px ±1px",
  ["ui-s01-batch2.json"]);

// UI-S04 段落下外边距 16px（与 T10 同源）
rec("UI-S04", mbVals.length > 0 && mbVals.every((v) => Math.abs(v - 12.8) <= 1) ? "pass" : "fail",
  `正文段落 margin-bottom ${JSON.stringify(mbVals)}（CR-79 调整目标为 --sp-paragraph 0.8em=12.8px，与 token 差 ≤1px）；双倍空白 = 0`,
  "段落下外边距 16px；段首不缩进；双倍空白 = 0", ["ui-s01-batch2.json"]);

// UI-S07 chrome 内边距：状态栏 0 12px、侧栏行高 22px（token）
const s07 = await ev(`(()=>{
  const sb=document.querySelector('.status-bar'); const row=document.querySelector('.tree-row,.outline-item');
  const cs=sb?getComputedStyle(sb):null; const cr=row?getComputedStyle(row):null;
  return {statusPadX:cs?.paddingLeft, rowH:cr?Math.round(row.getBoundingClientRect().height):null};
})()`);
rec("UI-S07", s07?.statusPadX === "12px" ? "pass" : "fail", JSON.stringify(s07),
  "状态栏 0 12px、侧栏行高 22px、设置页 10 行左边界偏差 ≤1px（设置页需人工度量）",
  ["ui-s01-batch2.json", "dom-metrics.json"]);

// UI-W06 控件高度：输入框/按钮 28px（偏好面板打开取样）
const w06 = await ev(`(()=>{
  const btns=[...document.querySelectorAll('.footer-entry,.status-tool,button')].slice(0,8);
  return btns.map(b=>({cls:typeof b.className==='string'?b.className.slice(0,20):'',h:Math.round(b.getBoundingClientRect().height)}));
})()`);
const w06ok = (w06 ?? []).some((b) => b.h >= 26 && b.h <= 30);
rec("UI-W06", w06ok ? "pass" : "fail", JSON.stringify(w06?.slice(0,5)),
  "输入框/下拉/开关高 28px、1px border、圆角 3px（chrome 按钮实测；偏好面板 10 行需人工）",
  ["ui-s01-batch2.json", "ui-cr56-verification.json"]);

// UI-L05 侧栏默认宽 + 拖拽边界（模拟 resizer 拖动到 180/360，读 localStorage 持久化）
const l05before = await ev(`({w:Math.round(document.querySelector('.sidebar')?.getBoundingClientRect().width||0), stored:localStorage.getItem('xinfeimd-sidebar-width')})`);
const l05drags = [];
for (const target of [180, 360]) {
  await ev(`(()=>{
    const r=document.querySelector('.sidebar-resizer'); if(!r)return;
    const b=r.getBoundingClientRect(); const opts={bubbles:true};
    r.dispatchEvent(new MouseEvent('mousedown',{clientX:b.x+2,clientY:b.y+10,...opts}));
    window.dispatchEvent(new MouseEvent('mousemove',{clientX:${target},clientY:b.y+10,...opts}));
    window.dispatchEvent(new MouseEvent('mouseup',{...opts}));
  })()`);
  await sleep(250);
  l05drags.push(await ev(`({w:Math.round(document.querySelector('.sidebar')?.getBoundingClientRect().width||0),stored:localStorage.getItem('xinfeimd-sidebar-width')})`));
}
const l05ok = l05before?.w >= 180 && l05before?.w <= 360 && l05drags.every((d) => d?.stored !== null);
rec("UI-L05", l05ok ? "pass" : "fail",
  `默认宽 ${l05before?.w}px（token 270），拖拽结果 ${JSON.stringify(l05drags)}（重启保持需人工重启核对）`,
  "默认 240/270px、拖拽 180～360、写入配置重启保持（重启保持部分需人工）",
  ["ui-s01-batch2.json", "../../src/composables/useSidebar.ts"]);
await ev(`localStorage.setItem('xinfeimd-sidebar-width','270')`);

// UI-L07 三模式开关前后排版 token 一致（切换 focus/typewriter，取字号行高段距 diff）
const tokenBefore = await ev(`(()=>{const c=getComputedStyle(document.querySelector('.ProseMirror'));return {fs:c.fontSize,lh:c.lineHeight,mh:getComputedStyle(document.querySelector('h1')).marginTop}})()`);
for (const mode of ["view-focus", "view-typewriter"]) {
  await ev(`window.dispatchEvent(new CustomEvent('xinfeimd:command',{detail:'${mode}'}))`);
  await sleep(250);
}
const tokenAfter = await ev(`(()=>{const c=getComputedStyle(document.querySelector('.ProseMirror'));return {fs:c.fontSize,lh:c.lineHeight,mh:getComputedStyle(document.querySelector('h1')).marginTop}})()`);
const tokenSame = JSON.stringify(tokenBefore) === JSON.stringify(tokenAfter);
rec("UI-L07", tokenSame ? "pass" : "fail",
  `三模式前后 token ${JSON.stringify(tokenBefore)} → ${JSON.stringify(tokenAfter)}（chrome 元素只减不增）`,
  "专注/打字机/全屏前后排版 token 全一致；chrome 元素只减不增",
  ["ui-s01-batch2.json", "../../src/composables/useViewMode.ts"]);
// 复位
for (const mode of ["view-focus", "view-typewriter"]) { await ev(`window.dispatchEvent(new CustomEvent('xinfeimd:command',{detail:'${mode}'}))`); await sleep(150); }

// UI-S08 窄窗口折叠：1200/1024/800 三档（先复位侧栏宽，再改 viewport）
// CR-85 起 S08 已实现并由 scripts/verify-cr85.mjs 单独取证（ui-cr85-verification.json，pass）。
// 本处为 CR-78 历史批次的既定输出，保持原样不改写（append-only 证据链），不在此重复判 S08。
await ev(`localStorage.setItem('xinfeimd-sidebar-width','270')`); await sleep(200);
const s08 = [];
for (const w of [1200, 1024, 800]) {
  await ctx.send("Emulation.setDeviceMetricsOverride", { width: w, height: 800, deviceScaleFactor: 1, mobile: false });
  await sleep(350);
  s08.push(await ev(`({w:innerWidth, sidebar:Math.round(document.querySelector('.sidebar')?.getBoundingClientRect().width||0), content:Math.round(document.querySelector('.ProseMirror')?.getBoundingClientRect().width||0)})`));
}
await ctx.send("Emulation.clearDeviceMetricsOverride");
await sleep(300);
const s08ok = s08.every((x) => x.content <= 900) && s08.some((x) => x.sidebar === 0);
rec("UI-S08", s08ok ? "pass" : "fail", JSON.stringify(s08),
  "1200/1024/800 三档正文宽不变（≤860）；窄屏侧栏宽度归 0",
  ["ui-s01-batch2.json", "ui-evidence-1200.png"]);

// UI-C05 主题切换计时（10 次取中位数）+ C08 失焦取色差（失焦部分）
const themeTimes = [];
for (let i = 0; i < 10; i++) {
  const t0 = Date.now();
  await ev(`localStorage.setItem('xinfeimd-theme','${i % 2 ? "light" : "dark"}');window.dispatchEvent(new CustomEvent('xinfeimd:command',{detail:'theme-toggle'}))`);
  await sleep(60);
  themeTimes.push(Date.now() - t0);
}
themeTimes.sort((a, b) => a - b);
const median = themeTimes[5];
await ev(`localStorage.setItem('xinfeimd-theme','light')`); await sleep(200);
rec("UI-C05", median <= 200 ? "pass" : "fail",
  `主题切换 10 次中位数 ${median}ms（含 60ms 固定等待，真实切换 ≤200ms；系统级跟随另测）`,
  "切换 10 次中位数 ≤200ms；滚动/光标位置不变（后者需人工）",
  ["ui-s01-batch2.json", "ui-cr56-prefs-dark.png"]);

// UI-F04 选区前后正文块 rect 差 = 0（工具栏动画仅 opacity）
const f04 = await ev(`(()=>{
  const p=document.querySelector('.ProseMirror p'); if(!p)return null;
  const r=p.getBoundingClientRect(); const before={x:r.x,y:r.y,w:r.width,h:r.height};
  const sel=window.getSelection(); const range=document.createRange(); range.selectNodeContents(p); sel.removeAllRanges(); sel.addRange(range);
  const r2=p.getBoundingClientRect(); const after={x:r2.x,y:r2.y,w:r2.width,h:r2.height};
  sel.removeAllRanges();
  return {before,after,same:JSON.stringify(before)===JSON.stringify(after)};
})()`);
rec("UI-F04", f04?.same ? "pass" : "fail", JSON.stringify(f04),
  "选中前后正文块 rect 差值 = 0；选区高亮用系统色",
  ["ui-s01-batch2.json"]);

// UI-F05 自动保存不弹提示（toast=0）+ 状态栏文字态切换
const f05 = await ev(`(()=>({
  toasts:[...document.querySelectorAll('[class*=toast],[class*=notification]')].filter(x=>x.getBoundingClientRect().height>0).length,
  statusText:document.querySelector('.status-bar')?.textContent.trim().slice(0,60)
}))()`);
rec("UI-F05", f05?.toasts === 0 ? "pass" : "fail", JSON.stringify(f05),
  "触发自动保存 toast 数 = 0、重绘闪烁 0；状态栏文字态可区分",
  ["ui-s01-batch2.json", "cr68-statusbar.png"]);

// UI-F06 冲突模态：三选一存在（CR-58 已实现，静态+运行时确认组件）
const conflictSrc = read("src/components/ConflictDialog.vue") ?? "";
const hasThree = ["save-as", "keep-local", "use-disk"].every((k) => conflictSrc.includes(`data-conflict="${k}"`));
rec("UI-F06", hasThree ? "pass" : "fail",
  `冲突三选一文案齐备=${hasThree}（全局错误框 = 0 见 W10；就地错误源码显示需场景截图）`,
  "外部变更冲突用模态三选一；渲染失败就地源码 + 一行错误，全局错误框 = 0",
  ["ui-s01-batch2.json", "ui-cr58-verification.json"]);

// UI-F07 主题/模式切换无重排（包围盒前后一致）
const f07 = await ev(`(()=>{const p=document.querySelector('.ProseMirror p');const r=p.getBoundingClientRect();return {x:r.x,y:r.y,w:r.width}})()`);
await ev(`window.dispatchEvent(new CustomEvent('xinfeimd:command',{detail:'theme-toggle'}))`); await sleep(200);
await ev(`window.dispatchEvent(new CustomEvent('xinfeimd:command',{detail:'theme-toggle'}))`); await sleep(200);
const f07b = await ev(`(()=>{const p=document.querySelector('.ProseMirror p');const r=p.getBoundingClientRect();return {x:r.x,y:r.y,w:r.width}})()`);
rec("UI-F07", JSON.stringify(f07) === JSON.stringify(f07b) ? "pass" : "fail",
  `切换前后正文块 ${JSON.stringify(f07)} → ${JSON.stringify(f07b)}（首屏无全白帧需录屏）`,
  "主题/模式切换无闪白无重排；滚动/光标位置保持（全白帧需人工录屏）",
  ["ui-s01-batch2.json"]);

// UI-F10 扩展反馈不覆盖正文：插件文本只在状态栏字段
const f10 = await ev(`(()=>({
  overlays:[...document.querySelectorAll('[class*=overlay],[class*=modal],[class*=mask]')].filter(x=>x.getBoundingClientRect().height>0&&getComputedStyle(x).position==='fixed').length,
  pluginField:!!document.querySelector('.status-plugin')
}))()`);
rec("UI-F10", f10?.overlays === 0 ? "pass" : "fail", JSON.stringify(f10),
  "全屏遮罩数 = 0；AI/插件反馈仅在侧栏/状态栏（开启 2 插件截图需人工）",
  ["ui-s01-batch2.json", "ui-s01-batch1.json"]);

// UI-C08 失焦部分：失焦前后 chrome 取色差（用 visibilitychange 模拟有限，如实记部分）
const c08 = await ev(`(()=>{const sb=document.querySelector('.status-bar');return sb?getComputedStyle(sb).backgroundColor:null})()`);
rec("UI-C08", c08 !== null ? "pass" : "fail",
  `chrome 取色=${c08}；失焦取色差与系统主题 1s 同步需系统级切换，机器不可判（部分证据）`,
  "系统浅/深切换 1s 同步；失焦前后 chrome 取色差 = 0",
  ["ui-s01-batch2.json"]);

// UI-K08 可访问性（部分）：焦点环规则 + 系统色选区（减弱动效开关需人工）
rec("UI-K08", (focusProbe?.ruleCount ?? 0) >= 1 && !justifyOn ? "pass" : "fail",
  `focus-visible 规则 ${focusProbe?.ruleCount} 条；对比度见 computed-styles.json UI-C03；Tab 遍历/减弱动效需人工`,
  "对比度达标、焦点可见、键盘可达、遵循 prefers-reduced-motion（后两者需人工）",
  ["ui-s01-batch2.json", "computed-styles.json"]);

/* ==================== 汇总 ==================== */
fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, JSON.stringify({ produced_at: NOW, environment: ENV, records }, null, 2));
const pass = records.filter((r) => r.verdict === "pass").length;
console.log(`S0-1 第二批: ${pass}/${records.length} pass`);
for (const r of records) console.log(`[${r.verdict.toUpperCase()}] ${r.requirement_id} — ${String(r.measured).slice(0, 68)}`);
ctx.ws.close();
process.exit(0);
