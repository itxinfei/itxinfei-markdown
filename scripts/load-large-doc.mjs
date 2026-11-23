/* 把 5 万字大文档加载进真实 Tauri 窗口（供 G-15 large_doc 采集） */
import fs from "node:fs";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const CORPUS = "e:\\MyCode\\xinfeimd\\docs\\benchmarks\\tree-fixture\\large-corpus";

const targets = await (await fetch("http://127.0.0.1:9222/json")).json();
const page = targets.find((t) => t.type === "page" && t.url.includes("1420"));
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
let id = 0; const pend = new Map();
ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); } };
const send = (method, params = {}) => new Promise((r) => { const i = ++id; pend.set(i, (m) => r(m.result ?? m.error)); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (exp) => (await send("Runtime.evaluate", { expression: exp, returnByValue: true, awaitPromise: true }))?.result?.value;

/* 用自动化入口加载目录并点开大文档（复用 CR-30 tree-load 口径） */
await ev(`window.dispatchEvent(new CustomEvent('xinfeimd:tree-load',{detail:${JSON.stringify(CORPUS)}}))`);
await sleep(1000);
const clicked = await ev(`(()=>{const e=[...document.querySelectorAll('[data-tree-row]')].find(e=>e.getAttribute('data-tree-row').endsWith('large-doc.md'));if(e){e.click();return true}return false})()`);
await sleep(4000); // 等 32 万字全文解析渲染完成
const stat = await ev(`(()=>{const p=document.querySelector('.ProseMirror');return {clickedLoaded:!!p,chars:p?.textContent?.length??0,h2:p?.querySelectorAll('h2').length??0}})()`);
console.log("加载结果:", JSON.stringify(stat), "点击:", clicked);
ws.close();
