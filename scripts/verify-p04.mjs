/*
 * P-04 验证：纯文件双链扫描 + 侧栏反链 / 出链 / 未解析 / 关系图 + 重命名告警数据。
 * 真实 Tauri 窗口（CDP :9333）+ 临时 Markdown 工作区。
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";

const PORT = Number(process.env.TAURI_CDP_PORT || 9333);
const OUT = "docs/benchmarks/ui-contrast/ui-p04-verification.json";
const SHOT = "docs/benchmarks/ui-contrast/ui-p04-backlinks.png";
const NOW = new Date().toISOString();
const ENV = `Tauri 2 桌面窗口 Windows WebView2, CDP :${PORT}, dev, 1200×780`;
const CMD = "node scripts/verify-p04.mjs";
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const records = [];

const rec = (id, verdict, measured, threshold) =>
  records.push({
    gate_id: "G-08", requirement_id: id, verdict, measured, threshold,
    environment: ENV, command: CMD, produced_at: NOW, producer: "ci",
    evidence_files: [OUT, SHOT, "p04-wikilinks.md"], human_signature: null,
  });

async function connect() {
  for (let attempt = 0; attempt < 60; attempt += 1) {
    try {
      const targets = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json();
      const page = targets.find((target) => target.type === "page" && target.url.includes("1420"));
      if (page) {
        const ws = new WebSocket(page.webSocketDebuggerUrl);
        await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
        let id = 0;
        const pending = new Map();
        ws.onmessage = (event) => {
          const message = JSON.parse(event.data);
          if (message.id && pending.has(message.id)) { pending.get(message.id)(message); pending.delete(message.id); }
        };
        const send = (method, params = {}) => new Promise((resolve) => {
          const next = ++id; pending.set(next, resolve);
          ws.send(JSON.stringify({ id: next, method, params }));
        });
        const ev = async (expression) => {
          const response = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
          if (response?.result?.exceptionDetails) throw new Error(`eval: ${JSON.stringify(response.result.exceptionDetails).slice(0, 400)}`);
          return response?.result?.result?.value;
        };
        return { ws, send, ev };
      }
    } catch { /* retry */ }
    await sleep(500);
  }
  throw new Error(`CDP ${PORT} 连接失败`);
}
const { ws, send, ev } = await connect();

async function invoke(command, args) {
  return ev(`window.__TAURI_INTERNALS__.invoke(${JSON.stringify(command)}, ${JSON.stringify(args)})
    .then((value) => ({ ok: true, value })).catch((error) => ({ ok: false, error: String(error) }))`);
}
async function waitFor(check, label, timeout = 10000) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    const value = await check();
    if (value) return value;
    await sleep(250);
  }
  throw new Error(`等待超时：${label}`);
}

/* 临时工作区 */
const base = path.join(os.tmpdir(), `xinfeimd-p04-${Date.now()}`);
const root = path.join(base, "docs");
const alpha = path.join(root, "alpha.md");
const beta = path.join(root, "beta.md");
fs.mkdirSync(path.join(root, "dir"), { recursive: true });
fs.mkdirSync(path.join(root, "other"), { recursive: true });
fs.writeFileSync(alpha, "# Alpha\n\n[[beta]]\n\n[[beta#Section|B alias]]\n\n[[missing]]\n\n[[dup]]\n", "utf8");
fs.writeFileSync(beta, "# Beta\n\n[[alpha]]\n", "utf8");
fs.writeFileSync(path.join(root, "code.md"), "# Code\n\n`[[alpha]]`\n\n```\n[[beta]]\n```\n", "utf8");
fs.writeFileSync(path.join(root, "dir", "dup.md"), "# Dup 1\n", "utf8");
fs.writeFileSync(path.join(root, "other", "dup.md"), "# Dup 2\n", "utf8");

/* UI 打开 alpha */
await ev(`localStorage.setItem("xinfeimd-workspace-root", ${JSON.stringify(root)}); localStorage.setItem("xinfeimd-quick-open-root", ${JSON.stringify(root)}); localStorage.setItem("xinfeimd-sidebar-visible", "1")`);
await send("Page.reload", { ignoreCache: true });
await sleep(700);
await waitFor(async () => ev(`Boolean(window.__TAURI_INTERNALS__ && document.querySelector(".app"))`), "App 就绪", 15000);
await sleep(400);
await ev(`document.querySelector('[data-recovery="later"]')?.click()`);
await sleep(300);
await ev(`window.dispatchEvent(new CustomEvent("menu-command", { detail: "file-quick-open" }))`);
await sleep(500);
await waitFor(async () => ev(`document.querySelectorAll(".quick-open-item").length > 0`), "快速打开列表");
await ev(`(() => {
  const item = [...document.querySelectorAll(".quick-open-item")].find((node) => node.textContent.includes("alpha.md"));
  item?.click();
})()`);
await waitFor(async () => ev(`document.querySelector(".editor-content")?.textContent.includes("Alpha")`), "alpha 打开", 10000);
await sleep(500);

/* 1. 后端扫描：5 篇、5 条链接、3 条可解析、2 条未解析；code 不参与 */
const scan = await invoke("workspace_links", { root, docPath: alpha });
rec(
  "P-04-SCAN",
  scan.ok && scan.value.files.length === 5 && scan.value.links.length === 5 &&
    scan.value.backlinks.length === 1 && scan.value.outgoing.length === 4 &&
    scan.value.unresolved.length === 2 && scan.value.ambiguous.length === 1 ? "pass" : "fail",
  JSON.stringify({ files: scan.value?.files?.length, links: scan.value?.links?.length, backlinks: scan.value?.backlinks?.length, outgoing: scan.value?.outgoing?.length, unresolved: scan.value?.unresolved?.length, ambiguous: scan.value?.ambiguous }),
  "5 篇；5 条 [[链接]]；反链 1；出链 4；未解析 2；同名歧义 1；反引号/围栏内不计"
);

/* 2. code.md 单独无链接 */
const codeScan = await invoke("workspace_links", { root, docPath: path.join(root, "code.md") });
rec(
  "P-04-CODE",
  codeScan.ok && codeScan.value.outgoing.length === 0 ? "pass" : "fail",
  JSON.stringify({ codeLinks: codeScan.value?.outgoing?.length }),
  "code.md 行内 code 与 fenced code 中的 [[...]] 均被忽略"
);

/* 3. 侧栏链接 tab + 反链/出链/未解析计数 */
await ev(`document.querySelector('.seg-tab[aria-label="链接"]')?.click()`);
await waitFor(async () => ev(`document.querySelector('.seg-tab[aria-label="链接"]')?.classList.contains('active')`), "链接视图激活");
await sleep(700);
const panel = await ev(`(() => {
  const p = document.querySelector("[data-link-panel]");
  return p ? {
    backlinks: p.querySelectorAll("[data-link-backlinks] .link-item").length,
    outgoing: p.querySelectorAll("[data-link-outgoing] .link-item").length,
    unresolved: p.querySelectorAll("[data-link-unresolved] .link-item").length,
    error: p.querySelector("[data-link-error]")?.textContent.trim() || "",
  } : null;
})()`);
rec(
  "P-04-UI",
  panel && panel.backlinks === 1 && panel.outgoing === 4 && panel.unresolved === 2 && panel.error === "" ? "pass" : "fail",
  JSON.stringify(panel),
  "侧栏链接 view 显示反链 1、出链 4、未解析 2，无错误"
);

/* 4. 关系图展开：节点与边存在 */
await ev(`document.querySelector("[data-link-graph-toggle]")?.click()`);
await waitFor(async () => ev(`Boolean(document.querySelector("[data-link-graph] svg"))`), "关系图 SVG");
const graph = await ev(`(() => ({
  nodes: document.querySelectorAll("[data-link-graph] .graph-node").length,
  edges: document.querySelectorAll("[data-link-graph] .graph-edge").length,
}))()`);
await sleep(300);
const shot = await send("Page.captureScreenshot", { format: "png", captureBeyondViewport: false });
fs.writeFileSync(SHOT, Buffer.from(shot.result.data, "base64"));
rec(
  "P-04-GRAPH",
  graph.nodes === 2 && graph.edges === 2 ? "pass" : "fail",
  JSON.stringify(graph),
  "关系图含 alpha/beta 2 节点、2 条双向边"
);

/* 5. 点击反链打开 beta */
await ev(`document.querySelector("[data-link-backlinks] .link-open")?.click()`);
await waitFor(async () => ev(`document.querySelector(".editor-content")?.textContent.includes("Beta")`), "反链打开 beta");
rec(
  "P-04-OPEN",
  "pass",
  "click backlink beta -> editor contains Beta",
  "点击反链列表可打开来源文档"
);

/* 6. 重命名后旧 [[alpha]] 变为未解析（前端据此显示告警） */
const rename = await invoke("rename_file_entry", { root, oldPath: alpha, newName: "renamed.md" });
const afterRename = await invoke("workspace_links", { root, docPath: path.join(root, "renamed.md") });
const staleAlpha = afterRename.value?.unresolved?.filter((link) => link.target.toLowerCase() === "alpha") ?? [];
rec(
  "P-04-RENAME",
  rename.ok && staleAlpha.length === 1 ? "pass" : "fail",
  JSON.stringify({ renamed: rename.value, unresolved: staleAlpha.map((link) => `${link.sourceName}:${link.line}`) }),
  "alpha.md 改名后，beta.md 的 [[alpha]] 进入未解析；FileTreePanel 据此展示警告"
);

fs.rmSync(base, { recursive: true, force: true });
const passed = records.filter((record) => record.verdict === "pass").length;
const report = { meta: { cr: "P-04", environment: ENV, command: CMD, produced_at: NOW, passed, total: records.length }, records };
fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, `${JSON.stringify(report, null, 2)}\n`, "utf8");
console.log(JSON.stringify(report.meta, null, 2));
ws.close();
process.exit(passed === records.length ? 0 : 1);
