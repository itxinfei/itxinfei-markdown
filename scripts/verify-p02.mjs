/*
 * P-02 验证：工作区全文检索。
 * 真实 Tauri 桌面窗口（CDP :9333），非浏览器预览。
 * 断言：倒排索引落盘、中文/英文命中、增量更新、UI 正文搜索入口与命中定位。
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const PORT = Number(process.env.TAURI_CDP_PORT || 9333);
const ROOT = process.env.P02_DOCS_ROOT || "E:\\MyCode\\xinfeimd\\docs";
const OUT = "docs/benchmarks/ui-contrast/ui-p02-verification.json";
const SHOT = "docs/benchmarks/ui-contrast/ui-p02-workspace-search.png";
const NOW = new Date().toISOString();
const ENV = `Tauri 2 桌面窗口 Windows WebView2, CDP :${PORT}, dev, 1200×780`;
const CMD = "node scripts/verify-p02.mjs";
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const records = [];

const rec = (id, verdict, measured, threshold) =>
  records.push({
    gate_id: "G-08",
    requirement_id: id,
    verdict,
    measured,
    threshold,
    environment: ENV,
    command: CMD,
    produced_at: NOW,
    producer: "ci",
    evidence_files: [OUT, SHOT, "p02-workspace-search.md"],
    human_signature: null,
  });

async function connect() {
  for (let attempt = 0; attempt < 60; attempt += 1) {
    try {
      const targets = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json();
      const page = targets.find((target) => target.type === "page" && target.url.includes("1420"));
      if (page) {
        const ws = new WebSocket(page.webSocketDebuggerUrl);
        await new Promise((resolve, reject) => {
          ws.onopen = resolve;
          ws.onerror = reject;
        });
        let id = 0;
        const pending = new Map();
        ws.onmessage = (event) => {
          const message = JSON.parse(event.data);
          if (message.id && pending.has(message.id)) {
            pending.get(message.id)(message);
            pending.delete(message.id);
          }
        };
        const send = (method, params = {}) => new Promise((resolve) => {
          const next = ++id;
          pending.set(next, resolve);
          ws.send(JSON.stringify({ id: next, method, params }));
        });
        const ev = async (expression) => {
          const response = await send("Runtime.evaluate", {
            expression,
            returnByValue: true,
            awaitPromise: true,
          });
          if (response?.result?.exceptionDetails) {
            throw new Error(`eval: ${JSON.stringify(response.result.exceptionDetails).slice(0, 400)}`);
          }
          return response?.result?.result?.value;
        };
        return { ws, send, ev };
      }
    } catch {
      /* retry */
    }
    await sleep(500);
  }
  throw new Error(`CDP ${PORT} 连接失败`);
}

const { ws, send, ev } = await connect();

/* 1. Rust 命令直接验证：真实 docs 根目录中文检索。 */
const direct = await ev(`window.__TAURI_INTERNALS__.invoke("workspace_search", ${JSON.stringify({
  root: ROOT,
  query: "工作区全文检索",
  limit: 10,
})})`);
rec(
  "P-02-CMD",
  direct && direct.indexed > 0 && direct.results.length > 0 &&
    direct.results.some((hit) => hit.path.endsWith("PRD.md") || hit.path.endsWith("PRD.md".toLowerCase())) &&
    direct.tookMs >= 0 ? "pass" : "fail",
  JSON.stringify({
    indexed: direct?.indexed,
    changed: direct?.changed,
    removed: direct?.removed,
    tookMs: direct?.tookMs,
    first: direct?.results?.[0],
  }),
  "真实 docs 根目录返回正文命中；命中含 PRD.md；索引篇数与耗时字段可读"
);

/* 2. 增量索引：临时夹具，只重算变化文件。 */
const fixture = path.join(os.tmpdir(), `xinfeimd-p02-fixture-${Date.now()}`);
fs.mkdirSync(fixture, { recursive: true });
fs.writeFileSync(path.join(fixture, "a.md"), "# 夹具\nP02INCREMENTAL 工作区检索夹具\n", "utf8");
fs.writeFileSync(path.join(fixture, "b.md"), "# 其他\n没有关键词\n", "utf8");

const first = await ev(`window.__TAURI_INTERNALS__.invoke("workspace_search", ${JSON.stringify({
  root: fixture,
  query: "P02INCREMENTAL",
  limit: 10,
})})`);
await sleep(60);
fs.writeFileSync(path.join(fixture, "a.md"), "# 夹具\nP02UPDATED 增量命中\n", "utf8");
const second = await ev(`window.__TAURI_INTERNALS__.invoke("workspace_search", ${JSON.stringify({
  root: fixture,
  query: "P02UPDATED",
  limit: 10,
})})`);
const oldGone = await ev(`window.__TAURI_INTERNALS__.invoke("workspace_search", ${JSON.stringify({
  root: fixture,
  query: "P02INCREMENTAL",
  limit: 10,
})})`);
rec(
  "P-02-INCREMENTAL",
  first?.results?.length === 1 && second?.changed === 1 &&
    second?.results?.length === 1 && oldGone?.results?.length === 0 ? "pass" : "fail",
  JSON.stringify({
    first: { indexed: first?.indexed, changed: first?.changed, hits: first?.results?.length },
    second: { indexed: second?.indexed, changed: second?.changed, hits: second?.results?.length },
    staleHits: oldGone?.results?.length,
  }),
  "修改一个文件后 changed=1；新词命中 1 条；旧词不再命中"
);

/* 3. 删除文件后索引同步摘除。 */
fs.rmSync(path.join(fixture, "b.md"));
const removed = await ev(`window.__TAURI_INTERNALS__.invoke("workspace_search", ${JSON.stringify({
  root: fixture,
  query: "没有关键词",
  limit: 10,
})})`);
rec(
  "P-02-DELETE",
  removed?.removed === 1 && removed?.results?.length === 0 ? "pass" : "fail",
  JSON.stringify({ indexed: removed?.indexed, removed: removed?.removed, hits: removed?.results?.length }),
  "删除文件后 removed=1；被删正文不再命中"
);

/* 4. UI：从快速打开切到「正文」，搜索真实 docs 并截图。 */
await ev(`localStorage.setItem("xinfeimd-quick-open-root", ${JSON.stringify(ROOT)})`);
await send("Page.reload", { ignoreCache: true });
await sleep(500);
for (let attempt = 0; attempt < 40; attempt += 1) {
  const ready = await ev(`Boolean(window.__TAURI_INTERNALS__ && document.querySelector(".app"))`);
  if (ready) break;
  await sleep(250);
}
await sleep(500);
await ev(`document.querySelector('[data-recovery="later"]')?.click()`);
await sleep(300);
await ev(`window.dispatchEvent(new CustomEvent("menu-command", { detail: "file-quick-open" }))`);
await sleep(500);
const tabs = await ev(`(() => {
  const box = document.querySelector(".quick-open");
  return box ? {
    visible: true,
    tabs: [...document.querySelectorAll(".quick-open-tab")].map((node) => node.textContent.trim()),
  } : { visible: false, tabs: [] };
})()`);
await ev(`document.querySelectorAll(".quick-open-tab")[1]?.click()`);
await sleep(300);
await ev(`(() => {
  const input = document.querySelector(".quick-open-input");
  if (!input) return false;
  input.value = "工作区全文检索";
  input.dispatchEvent(new Event("input", { bubbles: true }));
  return true;
})()`);
await sleep(3000);
const ui = await ev(`(() => {
  const box = document.querySelector(".quick-open");
  if (!box) return null;
  return {
    visible: true,
    activeTab: document.querySelector(".quick-open-tab.active")?.textContent.trim() || "",
    inputValue: document.querySelector(".quick-open-input")?.value || "",
    items: [...document.querySelectorAll(".quick-open-item")].map((node) => node.textContent.replace(/\\s+/g, " ").trim()),
    meta: document.querySelector(".quick-open-meta")?.textContent.trim() || "",
    notice: document.querySelector(".quick-open-notice")?.textContent.trim() || "",
  };
})()`);
rec(
  "P-02-UI",
  tabs.visible && tabs.tabs.join("/") === "文件/正文" &&
    ui && ui.activeTab === "正文" && ui.inputValue === "工作区全文检索" &&
    ui.items.length > 0 && ui.items.some((item) => item.includes("PRD.md")) &&
    ui.meta.includes("索引") ? "pass" : "fail",
  JSON.stringify({ tabs, first: ui?.items?.[0], count: ui?.items?.length, meta: ui?.meta, notice: ui?.notice, activeTab: ui?.activeTab, inputValue: ui?.inputValue }),
  "快速打开显示「文件/正文」；正文页命中 PRD.md；显示索引篇数与耗时"
);

const shot = await send("Page.captureScreenshot", { format: "png", captureBeyondViewport: false });
fs.writeFileSync(SHOT, Buffer.from(shot.result.data, "base64"));

/* 5. 点击命中后打开文档并定位到匹配文本。 */
await ev(`(() => {
  const items = [...document.querySelectorAll(".quick-open-item")];
  const target = items.find((node) => node.textContent.includes("PRD.md")) || items[0];
  target?.click();
})()`);
await sleep(700);
const opened = await ev(`(() => ({
  active: document.querySelector(".doc-tab.active")?.getAttribute("data-tab-path") || "",
  selected: window.getSelection()?.toString() || "",
}))()`);
rec(
  "P-02-OPEN",
  opened.selected.includes("工作区全文检索") ? "pass" : "fail",
  JSON.stringify(opened),
  "点击命中后编辑器选区包含查询词；单标签时标签栏按 UI-L06 隐藏，活动标签路径可为空"
);

fs.rmSync(fixture, { recursive: true, force: true });
const passed = records.filter((record) => record.verdict === "pass").length;
const report = {
  meta: {
    cr: "P-02",
    environment: ENV,
    command: CMD,
    produced_at: NOW,
    passed,
    total: records.length,
  },
  records,
};
fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, `${JSON.stringify(report, null, 2)}\n`, "utf8");
console.log(JSON.stringify(report.meta, null, 2));
ws.close();
process.exit(passed === records.length ? 0 : 1);
