/*
 * CR-112 / UI-L08 部分取证：应用缩放 80% / 100% / 150% 下 chrome 是否保持尺寸。
 *
 * 判据（UI-L08）：缩放只作用于内容字号与间距，不改变 chrome 尺寸；
 *   验收要求「应用缩放 80/100/150% × 系统 DPI 100%/150%」组合取样，
 *   chrome 高度误差 ≤1px，边框截图无 2px 模糊。
 *
 * 本脚本只覆盖「应用缩放 × 当前系统 DPI」这一维：把当前 devicePixelRatio 记进
 * 证据，若 DPR=1 则明确写成「系统 DPI 150% 未取样」，不冒充组合全覆盖。
 *
 * 做法：写 localStorage 的 xinfeimd-zoom → 整页 reload → 量 DOM，全部在真实
 * Tauri 窗口（CDP 9222）里跑；不碰磁盘文件、不写磁盘 .md。
 */
import fs from "node:fs";
import path from "node:path";

const PORT = Number(process.env.TAURI_CDP_PORT || 9222);
const OUT = path.join("docs", "benchmarks", "ui-contrast", "ui-l08-zoom-partial.json");
const SHOT_DIR = path.join("docs", "benchmarks", "ui-contrast");
const NOW = new Date().toISOString();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function connect() {
  for (let i = 0; i < 90; i += 1) {
    try {
      const targets = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json();
      const page = targets.find((t) => t.type === "page" && t.url.includes("1420"));
      if (page) {
        const ws = new WebSocket(page.webSocketDebuggerUrl);
        await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
        let id = 0;
        const pend = new Map();
        ws.onmessage = (e) => {
          const m = JSON.parse(e.data);
          if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); }
        };
        const send = (method, params = {}) => new Promise((r) => {
          const n = ++id;
          pend.set(n, r);
          ws.send(JSON.stringify({ id: n, method, params }));
        });
        const ev = async (expression) => (await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true }))?.result?.result?.value;
        await send("Runtime.enable");
        await send("Page.enable");
        return { send, ev };
      }
    } catch { /* retry */ }
    await sleep(500);
  }
  throw new Error("CDP 连接失败");
}

const { send, ev } = await connect();

const ready = () => ev(`(async () => {
  for (let i = 0; i < 160; i += 1) {
    const pm = document.querySelector('.ProseMirror');
    if (pm) return true;
    await new Promise((r) => setTimeout(r, 200));
  }
  return false;
})()`);

const measure = () => ev(`(() => {
  const h = (sel) => {
    const el = document.querySelector(sel);
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { h: Math.round(r.height * 10) / 10, w: Math.round(r.width * 10) / 10 };
  };
  const cs = (sel, prop) => {
    const el = document.querySelector(sel);
    return el ? getComputedStyle(el)[prop] : null;
  };
  return {
    zoom: document.querySelector('.editor-content')?.style.zoom || null,
    dpr: window.devicePixelRatio,
    statusbar: h('.status-bar'),
    sidebar: h('.sidebar'),
    contentFont: cs('.editor-content .ProseMirror p', 'fontSize'),
    contentLineH: cs('.editor-content .ProseMirror p', 'lineHeight'),
    contentW: h('.editor-content'),
    /* CSS zoom 不会改 computed font-size（仍为 16px），实际缩放体现在渲染盒。
       取首段 rect 高度：100% 下 = 行高 25.6px，随 zoom 线性缩放。 */
    firstPara: h('.editor-content .ProseMirror p'),
  };
})()`);

const shot = async (name) => {
  const r = await send("Page.captureScreenshot", { format: "png" });
  if (!r?.result?.data) return false;
  fs.writeFileSync(path.join(SHOT_DIR, name), Buffer.from(r.result.data, "base64"));
  return true;
};

const setZoom = async (z) => {
  await ev(`localStorage.setItem('xinfeimd-zoom', '${z}'); true`);
  await send("Page.reload", { ignoreCache: false });
  await sleep(700);
  await ready();
  await sleep(400);
};

const levels = [0.8, 1.0, 1.5];
const samples = {};
for (const z of levels) {
  await setZoom(z);
  samples[z] = await measure();
  await shot(`ui-l08-zoom-${Math.round(z * 100)}.png`);
  console.log(`zoom ${z}:`, JSON.stringify(samples[z]));
}

/* 恢复 100%，避免留下被改状态 */
await setZoom(1.0);

const dpr = samples[1.0]?.dpr ?? null;
const statusH = levels.map((z) => samples[z]?.statusbar?.h);
const spread = Math.max(...statusH) - Math.min(...statusH);
/* 基准：100% 下首段渲染高（= 行高 25.6px），按 zoom 线性期望 */
const basePara = samples[1.0]?.firstPara?.h ?? 0;
const paraH = levels.map((z) => samples[z]?.firstPara?.h ?? 0);
const expected = levels.map((z) => Math.round(basePara * z * 10) / 10);
const fontErr = levels.map((z, i) => Math.round(Math.abs(paraH[i] - expected[i]) * 100) / 100);

const records = [
  {
    gate_id: "G-08",
    requirement_id: "L08-CHROME-STABLE",
    verdict: spread <= 1 ? "pass" : "fail",
    measured: JSON.stringify({ statusbarH: statusH, spread, dpr }),
    threshold: "应用缩放 80/100/150% 下 chrome（状态栏）高度误差 ≤1px",
    environment: `Tauri 2 桌面窗口 Windows WebView2, CDP :${PORT}, dev, devicePixelRatio=${dpr}`,
    command: "node scripts/verify-l08-zoom.mjs",
    produced_at: NOW,
    producer: "ci",
    evidence_files: [OUT, "ui-l08-zoom-80.png", "ui-l08-zoom-100.png", "ui-l08-zoom-150.png"],
  },
  {
    gate_id: "G-08",
    requirement_id: "L08-CONTENT-SCALE",
    verdict: fontErr.every((e) => e <= 1) ? "pass" : "fail",
    measured: JSON.stringify({ firstParaH: paraH, expected: expected, err: fontErr, baseParaAt100: basePara }),
    threshold: "缩放只作用于内容：首段渲染高度 ≈ 100% 基准 × 缩放倍数，误差 ≤1px（computed font-size 恒定属 CSS zoom 语义，不作判据）",
    environment: `Tauri 2 桌面窗口 Windows WebView2, CDP :${PORT}, dev, devicePixelRatio=${dpr}`,
    command: "node scripts/verify-l08-zoom.mjs",
    produced_at: NOW,
    producer: "ci",
    evidence_files: [OUT, "ui-l08-zoom-80.png", "ui-l08-zoom-100.png", "ui-l08-zoom-150.png"],
  },
  {
    gate_id: "G-08",
    requirement_id: "L08-DPI-150",
    verdict: "pending",
    measured: JSON.stringify({ dpr, note: dpr === 1 ? "当前系统缩放 100%，150% DPI 组合未取样" : "设备像素比非 1，按实际采样" }),
    threshold: "系统 DPI 150% 下 chrome 高度误差 ≤1px、1px 边框无虚边",
    environment: `Tauri 2 桌面窗口 Windows WebView2, CDP :${PORT}, dev`,
    command: "node scripts/verify-l08-zoom.mjs",
    produced_at: NOW,
    producer: "ci",
    evidence_files: [OUT],
  },
];

const summary = {
  total: records.length,
  pass: records.filter((r) => r.verdict === "pass").length,
  fail: records.filter((r) => r.verdict === "fail").length,
  pending: records.filter((r) => r.verdict === "pending").length,
};
fs.writeFileSync(OUT, JSON.stringify({ meta: { cr: "CR-112", requirement: "UI-L08", scope: "仅应用缩放 × 当前系统 DPI；DPI 150% 未取样", produced_at: NOW, producer: "ci", command: "node scripts/verify-l08-zoom.mjs", summary }, records }, null, 2));
console.log(`UI-L08 部分取证: pass ${summary.pass}/${summary.total}，pending ${summary.pending} -> ${OUT}`);

