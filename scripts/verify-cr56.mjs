/*
 * CR-56 偏好设置面板重做验证（真实 Tauri 桌面窗口 CDP）
 * 口径：
 *   1) 静态：左分类 + 右内容结构、控件稳定属性 data-pref、无动态状态文案残留、
 *            G-03 判定不再以 ☐ 行计数（与 G-08 的 ☑ 计数互斥的缺陷已修）。
 *   2) 动态：760×460 两列布局、四页各自可见分组正确、无横纵向溢出、
 *            药丸不换行、开关旋钮右对齐、键盘换页与焦点跟随、Escape/遮罩关闭、
 *            深浅主题下正文对比度 ≥ 4.5。
 * 运行前提：pnpm tauri dev 已以 --remote-debugging-port=9222 启动。
 */
import fs from "fs";
import path from "path";

const PORT = Number(process.env.TAURI_CDP_PORT || 9222);
const OUT_DIR = "docs/benchmarks/ui-contrast";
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
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`无法连接 CDP :${PORT}`);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const readSrc = (p) => (fs.existsSync(p) ? fs.readFileSync(p, "utf8") : "");

/* 页面内 WCAG 对比度计算（按有效背景回溯）。 */
const CONTRAST_FN = `
  const lum = (c) => { const s = c.map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }); return 0.2126 * s[0] + 0.7152 * s[1] + 0.0722 * s[2]; };
  const parse = (str) => { const m = str.match(/rgba?\\(([^)]+)\\)/); if (!m) return null; const p = m[1].split(',').map(Number); return { rgb: p.slice(0, 3), a: p.length > 3 ? p[3] : 1 }; };
  const effBg = (el) => { let n = el; while (n && n !== document.documentElement) { const c = parse(getComputedStyle(n).backgroundColor); if (c && c.a > 0.5) return c.rgb; n = n.parentElement; } const c = parse(getComputedStyle(document.body).backgroundColor); return c ? c.rgb : [255, 255, 255]; };
  const ratio = (fg, bg) => { const a = lum(fg), b = lum(bg); const hi = Math.max(a, b), lo = Math.min(a, b); return (hi + 0.05) / (lo + 0.05); };
`;

try {
  ctx = await connect();
  /* 复位：确保面板关闭、浅色主题、无自定义导出条目干扰。 */
  await ctx.ev(`document.querySelector('.prefs-dialog')&&document.querySelector('.prefs-close')?.click()`);
  await ctx.ev(`localStorage.setItem('xinfeimd-theme','light');document.documentElement.setAttribute('data-theme','light')`);

  // ---------------------------------------------------------------- 静态断言
  const panel = readSrc("src/components/PreferencesModal.vue");
  ck("静态：左右两列结构（prefs-nav role=tablist + prefs-body）",
    /class="prefs-nav"[\s\S]{0,200}role="tablist"/.test(panel) && /class="prefs-body"/.test(panel),
    `nav=${/class="prefs-nav"/.test(panel)} body=${/class="prefs-body"/.test(panel)}`);
  ck("静态：四个分类页签定义完整", (panel.match(/id: "(appearance|editor|export|assets)"/g) || []).length === 4,
    String((panel.match(/id: "(appearance|editor|export|assets)"/g) || []).length));
  ck("静态：控件带稳定属性 data-pref（≥18 个）", (panel.match(/data-pref="/g) || []).length >= 18,
    String((panel.match(/data-pref="/g) || []).length));
  /* 只扫模板区：样式区注释里说明「不再把已开启（…）写进文案」属文档性文字。 */
  const tpl = panel.split("<template>")[1]?.split("</template>")[0] || "";
  ck("静态：开关文案不再内嵌「已开启（…）/已关闭」动态状态",
    !/已开启（|已关闭（/.test(tpl) && !/prefs-switch-text">\{\{/.test(tpl),
    `模板内动态文案=${/已开启（|已关闭（/.test(tpl)}`);
  const gateSrc = readSrc("scripts/check-gates.mjs");
  ck("静态：G-03 条目计数不再以 ☐ 为条件（改用行尾状态单元格，兼容 ☑）",
    /\(☐\|☑\)/.test(gateSrc) && !/\.\*☐\/gm/.test(gateSrc),
    `新正则=${/\(☐\|☑\)/.test(gateSrc)} 旧正则残留=${/\.\*☐\/gm/.test(gateSrc)}`);

  // ---------------------------------------------------------------- 打开面板
  await ctx.ev(`document.querySelector('.prefs-dialog')||[...document.querySelectorAll('.footer-entry')].find(b=>b.title.includes('偏好设置'))?.click()`);
  await sleep(500);

  const geo = await ctx.ev(`(()=>{const d=document.querySelector('.prefs-dialog');if(!d)return null;const r=d.getBoundingClientRect();const nav=document.querySelector('.prefs-nav');const body=document.querySelector('.prefs-body');
    return {w:Math.round(r.width),h:Math.round(r.height),
      cx:Math.round(r.left+r.width/2-innerWidth/2),cy:Math.round(r.top+r.height/2-innerHeight/2),
      navW:Math.round(nav.getBoundingClientRect().width),
      overflowX:document.documentElement.scrollWidth>document.documentElement.clientWidth,
      tabs:[...document.querySelectorAll('.prefs-nav-item')].map(t=>t.textContent.trim()),
      selected:[...document.querySelectorAll('.prefs-nav-item')].filter(t=>t.getAttribute('aria-selected')==='true').length}})()`);
  ck("对话框 760×460（宽 ≥700、高 ≤461）", geo && geo.w === 760 && geo.h > 0 && geo.h <= 461,
    JSON.stringify({ w: geo?.w, h: geo?.h }));
  ck("对话框光学居中（偏差 ≤1px）", geo && Math.abs(geo.cx) <= 1 && Math.abs(geo.cy) <= 1,
    `cx=${geo?.cx} cy=${geo?.cy}`);
  /* CR-66 同步旧断言：偏好面板新增第五页「插件」（F-25 开关与授权），
     原四页文案必须保留且顺序不变；仅要求末页为新增项，允许后续继续扩展（同 CR-53 惯例）。 */
  ck("左分类导航含原四页 + 插件页且仅 1 项选中", geo?.tabs?.length >= 5 && geo?.selected === 1,
    JSON.stringify(geo?.tabs) + ` selected=${geo?.selected}`);
  ck("分类项文案正确（含新增插件页）",
    JSON.stringify(geo?.tabs?.slice(0, 4)) === JSON.stringify(["外观", "编辑", "导出", "图片与安全"]) &&
    geo?.tabs?.[4] === "插件",
    JSON.stringify(geo?.tabs));

  // ---------------------------------------------------------------- 四页逐页断言
  const expect = {
    外观: ["主题", "侧栏默认视图"],
    编辑: ["自动保存", "编辑区"],
    导出: ["默认导出目录", "导出后动作", "导出高级", "自定义导出"],
    图片与安全: ["图片", "嵌入内容安全"],
  };
  const shots = [];
  for (const tabName of Object.keys(expect)) {
    await ctx.ev(`[...document.querySelectorAll('.prefs-nav-item')].find(b=>b.textContent.trim()==='${tabName}')?.click()`);
    await sleep(220);
    const m = await ctx.ev(`(()=>{const body=document.querySelector('.prefs-body');
      const groups=[...document.querySelectorAll('.prefs-group')].filter(g=>g.offsetParent!==null);
      const labels=groups.map(g=>g.querySelector('.prefs-label')?.textContent?.trim());
      const bodyRect=body.getBoundingClientRect();
      const opts=[...body.querySelectorAll('.prefs-option')].filter(o=>o.offsetParent!==null).map(o=>{const r=o.getBoundingClientRect();return {h:Math.round(r.height),text:o.textContent.trim(),right:Math.round(r.right)}});
      const knobs=[...body.querySelectorAll('.prefs-group > .prefs-switch')].filter(s=>s.offsetParent!==null).map(s=>{const k=s.querySelector('.prefs-knob').getBoundingClientRect();const r=s.getBoundingClientRect();return {gap:Math.round(r.right-k.right),rowRight:Math.round(r.right)}});
      const controls=groups.map(g=>g.querySelectorAll('button,input').length);
      return {labels,vScroll:body.scrollHeight-body.clientHeight,hScroll:body.scrollWidth-body.clientWidth,
        bodyRight:Math.round(bodyRect.right),opts,knobs,controls,
        groupCount:groups.length}})()`);
    ck(`「${tabName}」页可见分组正确`, JSON.stringify(m?.labels) === JSON.stringify(expect[tabName]),
      `${JSON.stringify(m?.labels)}`);
    ck(`「${tabName}」页无纵向溢出`, m && m.vScroll <= 1, `scrollHeight-clientHeight=${m?.vScroll}`);
    ck(`「${tabName}」页无横向溢出`, m && m.hScroll <= 1, `scrollWidth-clientWidth=${m?.hScroll}`);
    const optBad = (m?.opts || []).filter((o) => o.h > 34 || o.right > m.bodyRight);
    ck(`「${tabName}」页药丸单行不溢出`, optBad.length === 0, JSON.stringify(optBad));
    const knobBad = (m?.knobs || []).filter((k) => k.gap !== 0);
    ck(`「${tabName}」页开关旋钮贴行右边界`, knobBad.length === 0,
      `旋钮右侧间隙=${JSON.stringify(knobBad)}`);
    ck(`「${tabName}」页无空分组`, (m?.controls || []).every((c) => c > 0), JSON.stringify(m?.controls));

    const shot = await ctx.send("Page.captureScreenshot", { format: "png" });
    fs.mkdirSync(OUT_DIR, { recursive: true });
    const file = path.join(OUT_DIR, `ui-cr56-prefs-${tabName}.png`);
    fs.writeFileSync(file, Buffer.from(shot.data, "base64"));
    shots.push(file);
  }

  // ---------------------------------------------------------------- 键盘可达
  await ctx.ev(`[...document.querySelectorAll('.prefs-nav-item')].find(b=>b.textContent.trim()==='外观')?.click()`);
  await sleep(150);
  await ctx.ev(`document.querySelector('.prefs-nav [role="tab"][aria-selected="true"]').focus()`);
  await ctx.ev(`document.querySelector('.prefs-nav').dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowDown',bubbles:true}))`);
  await sleep(180);
  const kb = await ctx.ev(`({tab:document.querySelector('.prefs-nav-item.active')?.textContent?.trim(),focus:document.activeElement?.textContent?.trim()})`);
  ck("键盘 ↓ 换页且焦点跟随", kb?.tab === "编辑" && kb?.focus === "编辑",
    JSON.stringify(kb));
  await ctx.ev(`document.querySelector('.prefs-nav').dispatchEvent(new KeyboardEvent('keydown',{key:'End',bubbles:true}))`);
  await sleep(180);
  const kbEnd = await ctx.ev(`document.querySelector('.prefs-nav-item.active')?.textContent?.trim()`);
  ck("键盘 End 跳到末页（现为插件页）", kbEnd === "插件", String(kbEnd));

  // ---------------------------------------------------------------- 对比度（浅 / 深）
  const contrastLight = await ctx.ev(`(()=>{${CONTRAST_FN}
    const label=document.querySelector('.prefs-group:not([style*="none"]) .prefs-label')||document.querySelector('.prefs-label');
    const hint=document.querySelector('.prefs-hint');
    const navItem=[...document.querySelectorAll('.prefs-nav-item')].find(n=>n.getAttribute('aria-selected')!=='true');
    const bg=effBg(document.querySelector('.prefs-body'));
    return {label:ratio(parse(getComputedStyle(label).color).rgb,bg),
      nav:ratio(parse(getComputedStyle(navItem).color).rgb,effBg(navItem)),
      hint:hint?ratio(parse(getComputedStyle(hint).color).rgb,bg):null}})()`);
  ck("浅色：标题/未选分类/说明文字对比度 ≥4.5",
    contrastLight && contrastLight.label >= 4.5 && contrastLight.nav >= 4.5 && (contrastLight.hint === null || contrastLight.hint >= 4.5),
    JSON.stringify(contrastLight && { label: +contrastLight.label.toFixed(2), nav: +contrastLight.nav.toFixed(2), hint: contrastLight.hint && +contrastLight.hint.toFixed(2) }));

  await ctx.ev(`document.documentElement.setAttribute('data-theme','dark')`);
  await sleep(200);
  const contrastDark = await ctx.ev(`(()=>{${CONTRAST_FN}
    const label=document.querySelector('.prefs-group:not([style*="none"]) .prefs-label')||document.querySelector('.prefs-label');
    const navItem=[...document.querySelectorAll('.prefs-nav-item')].find(n=>n.getAttribute('aria-selected')!=='true');
    const bg=effBg(document.querySelector('.prefs-body'));
    return {label:ratio(parse(getComputedStyle(label).color).rgb,bg),nav:ratio(parse(getComputedStyle(navItem).color).rgb,effBg(navItem))}})()`);
  ck("深色：标题/未选分类对比度 ≥4.5",
    contrastDark && contrastDark.label >= 4.5 && contrastDark.nav >= 4.5,
    JSON.stringify(contrastDark && { label: +contrastDark.label.toFixed(2), nav: +contrastDark.nav.toFixed(2) }));
  const darkShot = await ctx.send("Page.captureScreenshot", { format: "png" });
  fs.writeFileSync(path.join(OUT_DIR, "ui-cr56-prefs-dark.png"), Buffer.from(darkShot.data, "base64"));
  await ctx.ev(`document.documentElement.setAttribute('data-theme','light')`);

  // ---------------------------------------------------------------- 关闭与复位
  await ctx.send("Input.dispatchKeyEvent", { type: "keyDown", key: "Escape", windowsVirtualKeyCode: 27 });
  await ctx.send("Input.dispatchKeyEvent", { type: "keyUp", key: "Escape", windowsVirtualKeyCode: 27 });
  await sleep(300);
  const closedByEsc = await ctx.ev(`!document.querySelector('.prefs-dialog')`);
  ck("Escape 关闭面板", closedByEsc === true, `closed=${closedByEsc}`);

  // 重开后回到首屏（tab 复位）
  await ctx.ev(`[...document.querySelectorAll('.footer-entry')].find(b=>b.title.includes('偏好设置'))?.click()`);
  await sleep(400);
  const reopened = await ctx.ev(`document.querySelector('.prefs-nav-item.active')?.textContent?.trim()`);
  ck("重开面板复位到「外观」页", reopened === "外观", String(reopened));

  await ctx.ev(`document.querySelector('.prefs-mask').dispatchEvent(new MouseEvent('click',{bubbles:true}))`);
  await sleep(300);
  const closedByMask = await ctx.ev(`!document.querySelector('.prefs-dialog')`);
  ck("点击遮罩关闭面板", closedByMask === true, `closed=${closedByMask}`);
} catch (err) {
  fail += 1;
  results.push({ name: "运行时", status: "FAIL", detail: String(err?.message || err) });
} finally {
  try { ctx?.ws.close(); } catch { /* ignore */ }
}

const summary = { cr: "CR-56", total: pass + fail + skip, pass, fail, skip, results, generated_at: new Date().toISOString() };
fs.mkdirSync(OUT_DIR, { recursive: true });
fs.writeFileSync(path.join(OUT_DIR, "ui-cr56-verification.json"), JSON.stringify(summary, null, 2));
console.log(`\n=== CR-56 真实桌面窗口验证 ${pass}/${pass + fail} PASS（SKIP ${skip}）===`);
for (const r of results) console.log(`${r.status.padEnd(4)} ${r.name}  ${r.detail}`);
process.exit(fail > 0 ? 1 : 0);
