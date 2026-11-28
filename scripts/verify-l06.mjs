/*
 * UI-L06 验证：多标签页 + 32px 单行标签栏。
 * 真实 Tauri 桌面窗口（dev，CDP 9333），不用浏览器预览冒充。
 * 只采集证据，不修改 docs/UI设计规范.md 的勾选状态。
 */
import fs from "node:fs";

const PORT = Number(process.env.TAURI_CDP_PORT || 9333);
const OUT = "docs/benchmarks/ui-contrast/ui-l06-verification.json";
const SHOTS = {
  two: "ui-l06-two-tabs.png",
  ten: "ui-l06-ten-tabs.png",
  overflow: "ui-l06-overflow-menu.png",
};
const NOW = new Date().toISOString();
const ENV = `Tauri 2 桌面窗口 Windows WebView2, CDP :${PORT}, dev, 1200×780`;
const CMD = "node scripts/verify-l06.mjs";
const records = [];
const rec = (id, verdict, measured, threshold) =>
  records.push({
    gate_id: "G-08", requirement_id: id, verdict, measured, threshold,
    environment: ENV, command: CMD, produced_at: NOW, producer: "ci",
    evidence_files: [OUT, ...Object.values(SHOTS), "l06-tabs.md"],
  });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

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
        const events = { exceptions: [], consoleErrors: [] };
        ws.onmessage = (e) => {
          const m = JSON.parse(e.data);
          if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); return; }
          if (m.method === "Runtime.exceptionThrown") {
            events.exceptions.push(m.params?.exceptionDetails?.text || "unknown");
          }
          if (m.method === "Runtime.consoleAPICalled" && m.params?.type === "error") {
            events.consoleErrors.push((m.params.args || []).map((a) => a.value ?? a.description ?? "").join(" "));
          }
        };
        const send = (method, params = {}) => new Promise((r) => {
          const n = ++id;
          pend.set(n, (m) => r(m));
          ws.send(JSON.stringify({ id: n, method, params }));
        });
        const ev = async (expression) => {
          const msg = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
          const payload = msg?.result;
          if (payload?.exceptionDetails) throw new Error("eval: " + JSON.stringify(payload.exceptionDetails).slice(0, 300));
          return payload?.result?.value;
        };
        await send("Runtime.enable");
        return { ws, send, ev, events };
      }
    } catch { /* retry */ }
    await sleep(500);
  }
  throw new Error(`CDP ${PORT} 连接失败`);
}

const { ev, send, events, ws } = await connect();

await send("Emulation.setDeviceMetricsOverride", { width: 1200, height: 780, deviceScaleFactor: 2, mobile: false });
await send("Page.reload", { ignoreCache: true });
await sleep(3500);
await ev(`(async () => {
  for (let i = 0; i < 80; i += 1) {
    if (document.querySelector('.ProseMirror') && document.querySelector('#app')?.__vue_app__?._instance?.setupState?.documentManager) return true;
    await new Promise((r) => setTimeout(r, 250));
  }
  return false;
})()`);

await ev(`document.querySelector('[data-recovery="later"]')?.click()`);
await sleep(200);

const shot = async (name) => {
  const r = await send("Page.captureScreenshot", { format: "png" });
  if (!r?.result?.data) throw new Error("截图失败");
  fs.writeFileSync(`docs/benchmarks/ui-contrast/${name}`, Buffer.from(r.result.data, "base64"));
};

/* 1. 初始单文档：无标签栏，记下排版基线与编辑区顶。 */
const one = await ev(`(() => {
  const s = document.querySelector('#app').__vue_app__._instance.setupState;
  const wrap = document.querySelector('.editor-wrap');
  const pm = document.querySelector('.ProseMirror');
  const p = pm?.querySelector('p');
  const cs = getComputedStyle(pm);
  const pcs = p ? getComputedStyle(p) : null;
  return {
    tabCount: s.tabCount,
    hasBar: !!document.querySelector('.tabbar'),
    editorTop: wrap ? Math.round(wrap.getBoundingClientRect().top) : null,
    tokens: pm && p ? {
      width: Math.round(pm.getBoundingClientRect().width * 10) / 10,
      fontSize: cs.fontSize,
      lineHeight: cs.lineHeight,
      paragraphMarginTop: pcs.marginTop,
      contentPadTop: cs.paddingTop,
    } : null,
  };
})()`);
rec("L06-ONE", one.tabCount === 1 && !one.hasBar ? "pass" : "fail",
  JSON.stringify(one), "单文档时 tabCount=1、DOM 无 .tabbar");

/* 2. 打开第 2 个文档：标签栏出现，两个文字标签 + 两个关闭按钮。 */
const two = await ev(`(async () => {
  const s = document.querySelector('#app').__vue_app__._instance.setupState;
  const open = (name, body) => s.documentManager.openPath('E:\\\\docs\\\\' + name, body);
  open('alpha.md', '# Alpha\\n\\nAlpha body');
  await new Promise((r) => setTimeout(r, 350));
  open('beta.md', '# Beta\\n\\nBeta body');
  await new Promise((r) => setTimeout(r, 450));
  const bar = document.querySelector('.tabbar');
  const wrap = document.querySelector('.editor-wrap');
  const pm = document.querySelector('.ProseMirror');
  const p = pm?.querySelector('p');
  const cs = getComputedStyle(pm);
  const pcs = p ? getComputedStyle(p) : null;
  const tabs = [...document.querySelectorAll('.doc-tab')];
  const titles = [...document.querySelectorAll('.doc-tab-title')];
  const active = document.querySelector('.doc-tab.active');
  return {
    tabCount: s.tabCount,
    hasBar: !!bar,
    barHeight: bar ? Math.round(bar.getBoundingClientRect().height) : 0,
    editorTop: wrap ? Math.round(wrap.getBoundingClientRect().top) : null,
    tabs: tabs.length,
    closeButtons: document.querySelectorAll('.doc-tab-close').length,
    activeCount: document.querySelectorAll('.doc-tab.active').length,
    labels: titles.map((el) => el.textContent.trim()),
    iconCount: document.querySelectorAll('.doc-tab svg, .doc-tab img').length,
    activeBg: active ? getComputedStyle(active).backgroundColor : null,
    activeFg: active ? getComputedStyle(active).color : null,
    tokens: pm && p ? {
      width: Math.round(pm.getBoundingClientRect().width * 10) / 10,
      fontSize: cs.fontSize,
      lineHeight: cs.lineHeight,
      paragraphMarginTop: pcs.marginTop,
      contentPadTop: cs.paddingTop,
    } : null,
  };
})()`);
rec("L06-TWO", two.tabCount === 2 && two.hasBar && two.barHeight === 32 && two.tabs === 2
  && two.closeButtons === 2 && two.activeCount === 1 ? "pass" : "fail",
  JSON.stringify(two), "2 文档时出现 32px 标签栏、2 个文字标签 + 2 个关闭按钮、1 个 active");
rec("L06-TOP", Math.abs((two.editorTop - one.editorTop) - 32) <= 1 ? "pass" : "fail",
  JSON.stringify({ one: one.editorTop, two: two.editorTop, delta: two.editorTop - one.editorTop }), "编辑区顶部差 32±1px");
rec("L06-TOKENS", one.tokens && two.tokens && Object.keys(one.tokens).every((k) => one.tokens[k] === two.tokens[k]) ? "pass" : "fail",
  JSON.stringify({ one: one.tokens, two: two.tokens }), "内容宽/字号/行高/段距/顶部留白 5 项差值 0");

/* 3. 点击第 1 个标签：真实 DOM 点击切换，文件名与正文同步。 */
const switched = await ev(`(async () => {
  const s = document.querySelector('#app').__vue_app__._instance.setupState;
  document.querySelectorAll('.doc-tab-title')[0].click();
  await new Promise((r) => setTimeout(r, 450));
  return {
    activeId: s.activeTabId,
    firstId: s.tabs[0]?.id,
    status: document.querySelector('.status-note')?.textContent?.trim() || '',
    text: document.querySelector('.ProseMirror')?.innerText?.trim() || '',
  };
})()`);
rec("L06-SWITCH", switched.activeId === switched.firstId && switched.status.includes("alpha.md") && switched.text.includes("Alpha body") ? "pass" : "fail",
  JSON.stringify(switched), "点第 1 标签后 activeId 正确、状态栏 alpha.md、正文 Alpha body");

await shot(SHOTS.two);

/* 4. 打开到 10 个文档：单行、32px、最多 6 枚可见标签，其余 4 枚进「更多」菜单。 */
const ten = await ev(`(async () => {
  const s = document.querySelector('#app').__vue_app__._instance.setupState;
  for (let i = 3; i <= 10; i += 1) {
    s.documentManager.openPath('E:\\\\docs\\\\doc-' + i + '.md', '# Doc ' + i + '\\n\\nbody ' + i);
    await new Promise((r) => setTimeout(r, 120));
  }
  await new Promise((r) => setTimeout(r, 300));
  const bar = document.querySelector('.tabbar');
  const row = bar?.querySelector('.tab-scroll');
  const tabs = [...document.querySelectorAll('.doc-tab')];
  const tops = [...new Set(tabs.map((el) => Math.round(el.getBoundingClientRect().top)))];
  return {
    tabCount: s.tabCount,
    tabs: tabs.length,
    hidden: document.querySelector('.tab-more')?.textContent?.replace(/\\s+/g, ' ').trim() || '',
    barHeight: bar ? Math.round(bar.getBoundingClientRect().height) : 0,
    rowHeight: row ? Math.round(row.getBoundingClientRect().height) : 0,
    rowScrollHeight: row?.scrollHeight ?? null,
    rowClientHeight: row?.clientHeight ?? null,
    tops,
    labels: [...document.querySelectorAll('.doc-tab-name')].map((el) => el.textContent.trim()),
    activeVisible: !!document.querySelector('.doc-tab.active'),
  };
})()`);
rec("L06-TEN", ten.tabCount === 10 && ten.tabs === 6 && ten.hidden === "更多 4" && ten.barHeight === 32
  && ten.tops.length === 1 && ten.rowScrollHeight === ten.rowClientHeight && ten.activeVisible ? "pass" : "fail",
  JSON.stringify(ten), "10 文档时标签栏 32px、6 枚可见标签同排单行、4 枚进「更多 4」，active 始终可见");

/* 5. 标签样式：无彩色高亮、无图标堆叠、关闭按钮始终可见。 */
rec("L06-STYLE", two.iconCount === 0 && two.activeBg === "rgb(238, 238, 238)"
  && two.activeFg === "rgb(51, 51, 51)" ? "pass" : "fail",
  JSON.stringify({ iconCount: two.iconCount, activeBg: two.activeBg, activeFg: two.activeFg }),
  "标签内无 svg/img；active 底 #eee、字 #333，无彩色高亮");

await shot(SHOTS.ten);

/* 4b. 「更多」菜单：列出被收起的 4 个文档，点击其中一项能激活并收回菜单。 */
const overflow = await ev(`(async () => {
  const s = document.querySelector('#app').__vue_app__._instance.setupState;
  const button = document.querySelector('.tab-more');
  button?.click();
  await new Promise((r) => setTimeout(r, 150));
  const menu = document.querySelector('.tab-more-menu');
  const items = [...document.querySelectorAll('.tab-menu-item')];
  const first = items[0];
  const firstId = Number(first?.dataset.tabId || 0);
  const firstLabel = first?.textContent?.trim() || '';
  const openCount = items.length;
  first?.click();
  await new Promise((r) => setTimeout(r, 400));
  return {
    openCount,
    firstId,
    firstLabel,
    activeId: s.activeTabId,
    menuClosed: !document.querySelector('.tab-more-menu'),
    activeVisible: !!document.querySelector('.doc-tab.active'),
    visibleTabs: document.querySelectorAll('.doc-tab').length,
    hiddenLabel: document.querySelector('.tab-more')?.textContent?.replace(/\\s+/g, ' ').trim() || '',
  };
})()`);
rec("L06-OVERFLOW", overflow.openCount === 4 && overflow.firstId === overflow.activeId
  && overflow.menuClosed && overflow.activeVisible && overflow.visibleTabs === 6 && overflow.hiddenLabel === "更多 4" ? "pass" : "fail",
  JSON.stringify(overflow), "「更多」菜单 4 项；点隐藏文档后 active 正确、菜单收起、仍只铺 6 枚");

await ev(`document.querySelector('.tab-more')?.click()`);
await sleep(120);
await shot(SHOTS.overflow);
await ev(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))`);
await sleep(120);

/* 6. 关闭 1 个非活动干净标签：从 10 降到 9，不误关活动标签。 */
const closed = await ev(`(async () => {
  const s = document.querySelector('#app').__vue_app__._instance.setupState;
  const beforeActive = s.activeTabId;
  const activeIndex = s.tabs.findIndex((t) => t.id === beforeActive);
  const targetEl = [...document.querySelectorAll('.doc-tab:not(.active)')][0];
  const targetId = Number(targetEl?.dataset.tabId || 0);
  targetEl?.querySelector('.doc-tab-close')?.click();
  await new Promise((r) => setTimeout(r, 350));
  return {
    before: 10,
    after: s.tabCount,
    beforeActive,
    afterActive: s.activeTabId,
    targetId,
    tabs: s.tabs.length,
    activeIndex,
    activeTabCount: document.querySelectorAll('.doc-tab.active').length,
  };
})()`);
rec("L06-CLOSE", closed.after === 9 && closed.beforeActive === closed.afterActive
  && closed.targetId !== closed.beforeActive && closed.activeTabCount === 1 ? "pass" : "fail",
  JSON.stringify(closed), "关闭一个可见的非活动干净标签后 10→9、活动标签不变");

/* 6b. 连续关闭活动标签直到只剩 1 个：标签栏收起、编辑区顶部回到 0。 */
const closedAll = await ev(`(async () => {
  const s = document.querySelector('#app').__vue_app__._instance.setupState;
  let guard = 0;
  while (s.tabs.length > 1 && guard < 20) {
    document.querySelector('.doc-tab.active .doc-tab-close')?.click();
    await new Promise((r) => setTimeout(r, 120));
    guard += 1;
  }
  await new Promise((r) => setTimeout(r, 250));
  return {
    tabCount: s.tabCount,
    hasBar: !!document.querySelector('.tabbar'),
    editorTop: Math.round(document.querySelector('.editor-wrap')?.getBoundingClientRect().top ?? -1),
    status: document.querySelector('.status-note')?.textContent?.trim() || '',
  };
})()`);
rec("L06-CLOSE-ALL", closedAll.tabCount === 1 && !closedAll.hasBar && closedAll.editorTop === 0 ? "pass" : "fail",
  JSON.stringify(closedAll), "连续关闭活动标签至 1 个后标签栏收起、编辑区顶部回 0");

/* 7. 无异常。 */
rec("L06-ERRORS", events.exceptions.length === 0 && events.consoleErrors.length === 0 ? "pass" : "fail",
  JSON.stringify(events), "标签创建/切换/关闭期间无未捕获异常与 console error");

await send("Emulation.clearDeviceMetricsOverride", {});
const meta = { cr: "UI-L06", environment: ENV, command: CMD, produced_at: NOW };
fs.writeFileSync(OUT, JSON.stringify({ meta, records }, null, 2) + "\n");
console.log(JSON.stringify({ meta, records }, null, 2));
ws.close();
