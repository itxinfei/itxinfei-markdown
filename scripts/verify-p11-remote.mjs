/* P-11 真机链路：菜单打开远程拉取 → 拒绝 file:// 与内嵌账号密码 →
   真实克隆 Gitee 仓库 → 文件树直接加载 → 只读、无本地改动。 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";

const PORT = Number(process.env.TAURI_CDP_PORT || 9333);
const OUT = "docs/benchmarks/ui-contrast/ui-p11-remote.json";
const SHOT = "docs/benchmarks/ui-contrast/ui-p11-remote.png";
const URL = "https://gitee.com/itxinfei/itxinfei-markdown.git";
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const root = fs.mkdtempSync(path.join(os.tmpdir(), "xinfeimd-p11-"));
const target = path.join(root, "itxinfei-markdown");

async function connect() {
  for (let i = 0; i < 100; i += 1) {
    try {
      const targets = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json();
      const page = targets.find((t) => t.type === "page" && t.url.includes("1420"));
      if (page) {
        const ws = new WebSocket(page.webSocketDebuggerUrl);
        await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
        let id = 0;
        const pending = new Map();
        ws.onmessage = (e) => {
          const message = JSON.parse(e.data);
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
          const message = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
          if (message?.result?.exceptionDetails) throw new Error(`eval: ${JSON.stringify(message.result.exceptionDetails).slice(0, 400)}`);
          return message?.result?.result?.value;
        };
        return { send, ev };
      }
    } catch { /* retry */ }
    await sleep(500);
  }
  throw new Error(`CDP ${PORT} 连接失败`);
}

const { send, ev } = await connect();
const saved = await ev(`(() => ({
  workspace: localStorage.getItem('xinfeimd-workspace-root'),
  quick: localStorage.getItem('xinfeimd-quick-open-root'),
  sidebar: localStorage.getItem('xinfeimd-sidebar-visible'),
  view: localStorage.getItem('xinfeimd-sidebar-view'),
  theme: localStorage.getItem('xinfeimd-theme'),
}))()`);
await ev(`(() => {
  localStorage.setItem('xinfeimd-sidebar-visible', '1');
  localStorage.setItem('xinfeimd-sidebar-view', 'files');
  localStorage.setItem('xinfeimd-theme', 'light');
  return true;
})()`);

const records = [];
function rec(name, pass, detail) {
  records.push({ name, pass, detail });
  console.log(`${pass ? "PASS" : "FAIL"} ${name} ${detail ?? ""}`);
}
async function setInput(value) {
  await ev(`(() => {
    const input = document.querySelector('.clone-dialog input:not([readonly])');
    if (!input) return false;
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
    setter.call(input, ${JSON.stringify(value)});
    input.dispatchEvent(new Event('input', { bubbles: true }));
    return true;
  })()`);
}

await ev(`window.__TAURI_INTERNALS__.invoke('plugin:event|emit', { event: 'menu-command', payload: 'file-clone-remote' })`);
let opened = false;
for (let i = 0; i < 30; i += 1) {
  if (await ev(`Boolean(document.querySelector('.clone-dialog'))`)) {
    opened = true;
    break;
  }
  await sleep(200);
}
const title = await ev(`document.querySelector('.clone-title')?.textContent || ''`);
rec("P11-DIALOG-OPEN", opened && title.includes("远程仓库"), JSON.stringify({ opened, title }));

await ev(`(() => {
  const input = [...document.querySelectorAll('.clone-dialog input')].find((item) => item.readOnly);
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
  setter.call(input, ${JSON.stringify(root)});
  input.dispatchEvent(new Event('input', { bubbles: true }));
  return true;
})()`);
await sleep(200);

await setInput("file:///C:/Windows");
await ev(`document.querySelector('.clone-primary')?.click()`);
await sleep(400);
const fileError = await ev(`document.querySelector('.clone-message')?.textContent || ''`);
rec("P11-REJECT-FILE-URL", fileError.includes("仅支持"), fileError);

await setInput("https://user:secret@gitee.com/itxinfei/itxinfei-markdown.git");
await ev(`document.querySelector('.clone-primary')?.click()`);
await sleep(400);
const credError = await ev(`document.querySelector('.clone-message')?.textContent || ''`);
rec("P11-REJECT-CREDENTIALS", credError.includes("账号密码"), credError);

await setInput(URL);
await ev(`document.querySelector('.clone-primary')?.click()`);
let cloned = false;
for (let i = 0; i < 360; i += 1) {
  if (fs.existsSync(path.join(target, "README.md")) && !(await ev(`Boolean(document.querySelector('.clone-dialog'))`))) {
    cloned = true;
    break;
  }
  await sleep(500);
}
await sleep(1200);
const tree = await ev(`(() => ({
  root: document.querySelector('.file-tree .tree-root-name, .file-tree')?.textContent?.slice(0, 200) || '',
  dialog: Boolean(document.querySelector('.clone-dialog')),
  workspace: localStorage.getItem('xinfeimd-workspace-root'),
  view: localStorage.getItem('xinfeimd-sidebar-view'),
}))()`);
rec("P11-CLONE-REAL", cloned && fs.existsSync(path.join(target, "README.md")), JSON.stringify({ cloned, target }));
rec(
  "P11-TREE-LOADED",
  !tree.dialog && tree.workspace === target && tree.root.includes("itxinfei-markdown"),
  JSON.stringify(tree),
);

let clean = "";
let origin = "";
try {
  origin = execFileSync("git", ["-C", target, "remote", "get-url", "origin"], { encoding: "utf8" }).trim();
  clean = execFileSync("git", ["-C", target, "status", "--short"], { encoding: "utf8" }).trim();
} catch (error) {
  origin = String(error);
}
rec("P11-READONLY-CLEAN", origin === URL && clean === "", JSON.stringify({ origin, clean }));

await ev(`document.querySelector('[data-recovery="later"]')?.click()`);
await sleep(500);
await ev(`document.querySelector('.app')?.dispatchEvent(new MouseEvent('mousemove', { clientY: window.innerHeight - 8, bubbles: true }))`);
await sleep(300);
const shot = await send("Page.captureScreenshot", { format: "png" });
fs.writeFileSync(SHOT, Buffer.from(shot.result.data, "base64"));

await ev(`(() => {
  localStorage.setItem('xinfeimd-workspace-root', ${JSON.stringify(saved.workspace)});
  localStorage.setItem('xinfeimd-quick-open-root', ${JSON.stringify(saved.quick)});
  localStorage.setItem('xinfeimd-theme', ${JSON.stringify(saved.theme || "light")});
  if (${JSON.stringify(saved.sidebar)} === null) localStorage.removeItem('xinfeimd-sidebar-visible');
  else localStorage.setItem('xinfeimd-sidebar-visible', ${JSON.stringify(saved.sidebar)});
  if (${JSON.stringify(saved.view)} === null) localStorage.removeItem('xinfeimd-sidebar-view');
  else localStorage.setItem('xinfeimd-sidebar-view', ${JSON.stringify(saved.view)});
  return true;
})()`);

const pass = records.filter((item) => item.pass).length;
const report = {
  meta: { source: "Tauri 2 桌面窗口 Windows WebView2，CDP :9333，dev", command: "node scripts/verify-p11-remote.mjs", at: new Date().toISOString(), root, url: URL },
  pass,
  total: records.length,
  records,
  tree,
};
fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, `${JSON.stringify(report, null, 2)}\n`);
fs.rmSync(root, { recursive: true, force: true });
console.log(JSON.stringify({ pass, total: records.length, report: OUT, shot: SHOT }));
process.exit(pass === records.length ? 0 : 1);
