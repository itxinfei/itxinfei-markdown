/*
 * P-05 验证：普通 .md 模板存应用配置目录，保存 / 导入 / 导出 / 插入。
 * 真实 Tauri 窗口（CDP :9333）+ 临时工作区。
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const PORT = Number(process.env.TAURI_CDP_PORT || 9333);
const OUT = "docs/benchmarks/ui-contrast/ui-p05-verification.json";
const SHOT = "docs/benchmarks/ui-contrast/ui-p05-templates.png";
const NOW = new Date().toISOString();
const ENV = `Tauri 2 桌面窗口 Windows WebView2, CDP :${PORT}, dev, 1200×780`;
const CMD = "node scripts/verify-p05.mjs";
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const records = [];
const TEMPLATE_NAME = "P05 验证模板";
const TEMPLATE_BODY = "# P05 模板\n\nTEMPLATE-BODY\n\n- [ ] 待办\n";
const IMPORT_BODY = "# Imported\n\nIMPORT-BODY\n";
const TEMPLATE_DIR = path.join(process.env.APPDATA || os.homedir(), "com.xinfeimd.app", "templates");

const rec = (id, verdict, measured, threshold) =>
  records.push({
    gate_id: "G-08", requirement_id: id, verdict, measured, threshold,
    environment: ENV, command: CMD, produced_at: NOW, producer: "ci",
    evidence_files: [OUT, SHOT, "p05-templates.md"], human_signature: null,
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

async function invoke(command, args = {}) {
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

/* 临时工作区 + 清理旧测试模板 */
const base = path.join(os.tmpdir(), `xinfeimd-p05-${Date.now()}`);
const root = path.join(base, "docs");
fs.mkdirSync(root, { recursive: true });
const note = path.join(root, "note.md");
fs.writeFileSync(note, "# P05\n\n原始内容\n", "utf8");
for (const name of [`${TEMPLATE_NAME}.md`, "import.md", "export.md"]) {
  fs.rmSync(path.join(TEMPLATE_DIR, name), { force: true });
}

await ev(`localStorage.setItem("xinfeimd-workspace-root", ${JSON.stringify(root)}); localStorage.setItem("xinfeimd-quick-open-root", ${JSON.stringify(root)}); localStorage.setItem("xinfeimd-sidebar-visible", "1")`);
await send("Page.reload", { ignoreCache: true });
await sleep(700);
await waitFor(async () => ev(`Boolean(window.__TAURI_INTERNALS__ && document.querySelector(".app"))`), "App 就绪", 15000);
await sleep(300);
await ev(`document.querySelector('[data-recovery="later"]')?.click()`);
await ev(`window.dispatchEvent(new CustomEvent("menu-command", { detail: "file-quick-open" }))`);
await sleep(500);
await waitFor(async () => ev(`document.querySelectorAll(".quick-open-item").length > 0`), "快速打开列表");
await ev(`(() => {
  const item = [...document.querySelectorAll(".quick-open-item")].find((n) => n.textContent.includes("note.md"));
  item?.click();
})()`);
await waitFor(async () => ev(`document.querySelector(".editor-content")?.textContent.includes("原始内容")`), "note 打开", 10000);
await sleep(400);

/* 1. 默认模板落在应用配置目录 */
const defaults = await invoke("list_templates");
const defaultFiles = ["会议纪要.md", "周报.md", "技术方案.md"].map((name) => fs.existsSync(path.join(TEMPLATE_DIR, name)));
rec(
  "P-05-DEFAULTS",
  defaults.ok && defaults.value.length >= 3 &&
    ["会议纪要", "周报", "技术方案"].every((name) => defaults.value.some((entry) => entry.name === name)) &&
    defaultFiles.every(Boolean) ? "pass" : "fail",
  JSON.stringify({ templates: defaults.value?.map((t) => t.name), configFiles: defaultFiles, dir: TEMPLATE_DIR }),
  "首次访问写入 3 个默认 .md 模板到应用配置目录"
);

/* 2. 保存模板：正文逐字保留 */
const saved = await invoke("save_template", { name: TEMPLATE_NAME, body: TEMPLATE_BODY });
const savedFile = path.join(TEMPLATE_DIR, `${TEMPLATE_NAME}.md`);
const savedDisk = fs.existsSync(savedFile) ? fs.readFileSync(savedFile, "utf8") : "";
rec(
  "P-05-SAVE",
  saved.ok && saved.value.name === TEMPLATE_NAME && saved.value.body === TEMPLATE_BODY && savedDisk === TEMPLATE_BODY ? "pass" : "fail",
  JSON.stringify({ id: saved.value?.id, bodyExact: saved.value?.body === TEMPLATE_BODY, diskExact: savedDisk === TEMPLATE_BODY }),
  "save_template 返回与磁盘内容均与输入逐字一致"
);

/* 3. 导出：普通 .md，内容无损 */
const exportPath = path.join(base, "export.md");
const exported = await invoke("export_template", { id: `${TEMPLATE_NAME}.md`, path: exportPath });
const exportDisk = fs.existsSync(exportPath) ? fs.readFileSync(exportPath, "utf8") : "";
rec(
  "P-05-EXPORT",
  exported.ok && exportDisk === TEMPLATE_BODY ? "pass" : "fail",
  JSON.stringify({ path: exported.value, exact: exportDisk === TEMPLATE_BODY }),
  "export_template 写出的 .md 与模板正文逐字一致"
);

/* 4. 导入：从 .md 读取并进入模板列表；再导出验证往返 */
const importPath = path.join(base, "import.md");
fs.writeFileSync(importPath, IMPORT_BODY, "utf8");
const imported = await invoke("import_template", { path: importPath });
const afterImport = await invoke("list_templates");
const reExport = path.join(base, "re-export.md");
const reExported = await invoke("export_template", { id: "import.md", path: reExport });
const reDisk = fs.existsSync(reExport) ? fs.readFileSync(reExport, "utf8") : "";
rec(
  "P-05-IMPORT",
  imported.ok && imported.value?.body === IMPORT_BODY &&
    afterImport.value?.some((entry) => entry.id === "import.md") &&
    reExported.ok && reDisk === IMPORT_BODY ? "pass" : "fail",
  JSON.stringify({ imported: imported.value?.name, listed: afterImport.value?.some((entry) => entry.id === "import.md"), roundTrip: reDisk === IMPORT_BODY }),
  "import_template 读入 .md；列表可见；再导出内容不变"
);

/* 5. UI 打开模板面板，选中模板，插入当前文档 */
await ev(`window.dispatchEvent(new CustomEvent("menu-command", { detail: "edit-insert-template" }))`);
await waitFor(async () => ev(`Boolean(document.querySelector("[data-template-panel]"))`), "模板面板");
await sleep(500);
const rowCount = await ev(`document.querySelectorAll("[data-template-list] [data-template-id]").length`);
await ev(`(() => {
  const row = [...document.querySelectorAll("[data-template-list] [data-template-id]")]
    .find((node) => node.textContent.includes(${JSON.stringify(TEMPLATE_NAME)}));
  row?.click();
})()`);
await sleep(300);
const loadedBody = await ev(`document.querySelector("[data-template-body]")?.value || ""`);
const shot = await send("Page.captureScreenshot", { format: "png", captureBeyondViewport: false });
fs.writeFileSync(SHOT, Buffer.from(shot.result.data, "base64"));
await ev(`(() => {
  const row = [...document.querySelectorAll("[data-template-list] [data-template-id]")]
    .find((node) => node.textContent.includes(${JSON.stringify(TEMPLATE_NAME)}));
  row?.querySelector(".template-mini")?.click();
})()`);
await waitFor(async () => ev(`document.querySelector(".editor-content")?.textContent.includes("TEMPLATE-BODY")`), "模板插入编辑器", 10000);
const insertedText = await ev(`document.querySelector(".editor-content")?.textContent || ""`);
rec(
  "P-05-INSERT",
  rowCount >= 4 && loadedBody === TEMPLATE_BODY && insertedText.includes("TEMPLATE-BODY") ? "pass" : "fail",
  JSON.stringify({ rows: rowCount, loadedExact: loadedBody === TEMPLATE_BODY, inserted: insertedText.includes("TEMPLATE-BODY") }),
  "面板列出 ≥4 模板；选中后正文逐字载入；点击插入后编辑器含模板内容"
);

/* 清理测试模板；默认模板保留 */
for (const name of [`${TEMPLATE_NAME}.md`, "import.md", "export.md"]) {
  fs.rmSync(path.join(TEMPLATE_DIR, name), { force: true });
}
fs.rmSync(base, { recursive: true, force: true });

const passed = records.filter((record) => record.verdict === "pass").length;
const report = { meta: { cr: "P-05", environment: ENV, command: CMD, produced_at: NOW, passed, total: records.length }, records };
fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, `${JSON.stringify(report, null, 2)}\n`, "utf8");
console.log(JSON.stringify(report.meta, null, 2));
ws.close();
process.exit(passed === records.length ? 0 : 1);
