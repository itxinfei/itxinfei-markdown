/*
 * S-05 可测部分演练（真实 Tauri 桌面窗口 CDP 9222，CR-63）。
 *
 * 用户裁决（CR-63）：S-05 四类注入源中，插件运行时 / AI / 索引在 V1.0 均无实现
 * （PRD 标 F-25～F-31「未开始」），只有图床上传有真实实现（CR-52/T-071）。
 * 本脚本只做「可测部分的真实采集」，不伪造整项 pass：
 *   1) 长任务采样：页面注入 PerformanceObserver('longtask')，采 duration >100 ms 条目；
 *   2) 基线输入：编辑区连续输入，记录长任务数与输入是否被接受；
 *   3) 图床故障注入：用不存在的上传器命令真实调用 upload_image（Rust 真实代码路径），
 *      断言返回 Err、编辑区仍可输入、无 >100 ms 长任务；
 *   4) 静态缺口：插件 / AI / 索引无被测对象，写入 uncovered，不做假设性通过。
 *
 * C-18：只写原始测量，不写 verdict。G-13 的 S-05 仍缺证据，不因此变绿。
 * 运行前提：`pnpm tauri dev`（CDP 9222）在跑。
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const PORT = Number(process.env.TAURI_CDP_PORT || 9222);
const OUT_DIR = path.join(process.cwd(), "docs", "benchmarks", "stability");
const TMP = path.join(os.tmpdir(), "xinfeimd-s05-cr63");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function connect() {
  for (let i = 0; i < 120; i += 1) {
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
          const i2 = ++id;
          pend.set(i2, (m) => r(m.result ?? m.error));
          ws.send(JSON.stringify({ id: i2, method, params }));
        });
        const ev = (exp) => send("Runtime.evaluate", {
          expression: exp, returnByValue: true, awaitPromise: true,
        }).then((r) => r?.result?.value ?? null);
        return { ws, send, ev };
      }
    } catch { /* retry */ }
    await sleep(500);
  }
  throw new Error("CDP 连接失败：请确认 pnpm tauri dev 正在运行且 9222 可访问");
}

/* 1x1 透明 PNG，仅用于让 upload_image 通过「本地图片存在」前置校验。 */
const PNG_B64 = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/nXcAAAAASUVORK5CYII=";

fs.rmSync(TMP, { recursive: true, force: true });
fs.mkdirSync(TMP, { recursive: true });
const imgDir = path.join(TMP, "assets");
fs.mkdirSync(imgDir, { recursive: true });
fs.writeFileSync(path.join(imgDir, "s05.png"), Buffer.from(PNG_B64, "base64"));

const ctx = await connect();
const longTasks = () => ctx.ev(`window.__s05LongTasks ? window.__s05LongTasks.slice() : []`);
const clearLongTasks = () => ctx.ev(`window.__s05LongTasks=[]; 'ok'`);
const editorText = () => ctx.ev(`document.querySelector('.ProseMirror')?.innerText ?? ''`);

try {
  /* ---- 注入 longtask 观察器（dev 页面内，不改生产构建） ---- */
  const obs = await ctx.ev(`(()=>{
    try {
      window.__s05LongTasks=[];
      if (!window.__s05Obs) {
        window.__s05Obs = new PerformanceObserver((list)=>{
          for (const e of list.getEntries()) {
            window.__s05LongTasks.push({ startMs: Math.round(e.startTime), durationMs: Math.round(e.duration) });
          }
        });
        window.__s05Obs.observe({ entryTypes: ['longtask'] });
      }
      return 'observed';
    } catch (e) { return 'unsupported: ' + String(e); }
  })()`);

  /* ---- 基线输入：file-new → 连续输入 → 读长任务 ---- */
  await ctx.ev(`window.dispatchEvent(new CustomEvent('menu-command',{detail:'file-new'})); 'ok'`);
  await sleep(500);
  await ctx.ev(`document.querySelector('.ProseMirror')?.focus(); 'ok'`);
  await clearLongTasks();
  const baseBefore = (await editorText() || "").length;
  const BASE_CHARS = 40;
  for (let i = 0; i < BASE_CHARS; i += 1) {
    await ctx.send("Input.insertText", { text: String.fromCharCode(97 + (i % 26)) });
    if (i % 10 === 0) await sleep(30);
  }
  await sleep(400);
  const baseAfter = (await editorText() || "").length;
  const baseLong = await longTasks();

  /* ---- 图床故障注入：真实调用 upload_image，上传器命令不存在 ---- */
  await clearLongTasks();
  const uploader = "cr63-no-such-uploader";
  const uploadResult = await ctx.ev(`(async()=>{
    try {
      const r = await window.__TAURI_INTERNALS__.invoke('upload_image', {
        docDir: ${JSON.stringify(TMP.replace(/\\/g, "/"))},
        relativePath: 'assets/s05.png',
        provider: 'custom',
        command: ${JSON.stringify(uploader)},
        args: []
      });
      return { ok: true, value: String(r) };
    } catch (e) { return { ok: false, error: String(e) }; }
  })()`);

  /* 故障后编辑区仍可输入（隔离判据的核心） */
  const faultBefore = (await editorText() || "").length;
  await ctx.ev(`document.querySelector('.ProseMirror')?.focus(); 'ok'`);
  const FAULT_CHARS = 12;
  for (let i = 0; i < FAULT_CHARS; i += 1) {
    await ctx.send("Input.insertText", { text: "X" });
  }
  await sleep(400);
  const faultAfter = (await editorText() || "").length;
  const faultLong = await longTasks();

  /* ---- 正向对照：证明 longtask 观察器不是空转（CR-59「空集通过」教训） ----
     故意制造一次 >100 ms 的主线程阻塞，观察器必须捕获；否则前面两处 0 无判别力。 */
  await clearLongTasks();
  /* longtask entry 只在「独立任务」里产生：用 setTimeout 排一个阻塞任务，
     不能在当前 Runtime.evaluate 脚本里同步阻塞（那样不生成 longtask entry）。 */
  await ctx.ev(`setTimeout(()=>{const t=performance.now();while(performance.now()-t<180){};},10); 'scheduled'`);
  await sleep(600);
  const sanityLong = await longTasks();
  const observerSanity = {
    injected_block_ms: 180,
    captured: sanityLong.filter((x) => x.durationMs > 100).length,
    entries: sanityLong,
    valid: sanityLong.some((x) => x.durationMs > 100),
  };

  /* ---- 静态缺口：被测对象是否存在（只读源码事实，不做假设） ---- */
  const srcDir = path.join(process.cwd(), "src");
  const pluginDir = path.join(srcDir, "plugins");
  const pluginFiles = fs.existsSync(pluginDir) ? fs.readdirSync(pluginDir) : [];
  const hasAiDir = fs.existsSync(path.join(srcDir, "ai"));
  const hasEditorDir = fs.existsSync(path.join(srcDir, "editor"));
  const uncovered = [];
  if (!pluginFiles.some((f) => /worker|runtime|sandbox|host/i.test(f))) {
    uncovered.push({ item: "插件死循环 / 超配额", reason: "src/plugins 仅标记扩展，无插件运行时/Worker/配额网关" });
  }
  if (!hasAiDir) {
    uncovered.push({ item: "AI 超时 / 密钥失效", reason: "无 src/ai；App.vue 仅离线提示，无网络/密钥路径" });
  }
  /* 索引：基础搜索有，但倒排索引/索引落盘无实现 */
  uncovered.push({ item: "索引损坏", reason: "无倒排索引与索引持久化；仅有 QuickOpen 文件名模糊搜索与文档内查找" });

  const raw = {
    schema: "cr63-s05-partial-v2",
    generated_at: new Date().toISOString(),
    platform: `${os.platform()} ${os.release()}`,
    mode: "Tauri dev 真实桌面窗口（CDP 9222）",
    longtask_observer: obs,
    longtask_threshold_ms: 100,
    observer_sanity_check: observerSanity,
    baseline: {
      input_chars_attempted: BASE_CHARS,
      input_accepted: baseAfter > baseBefore,
      chars_before: baseBefore,
      chars_after: baseAfter,
      long_tasks_over_100ms: baseLong.filter((x) => x.durationMs > 100),
      long_tasks_total: baseLong.length,
    },
    image_uploader_fault: {
      injection: "provider=custom + 不存在的上传器命令（图床断网类的可测子集：上传器不可达）",
      uploader_command: uploader,
      upload_image_result: uploadResult,
      returned_error: uploadResult.ok === false,
      input_after_fault_accepted: faultAfter > faultBefore,
      chars_before: faultBefore,
      chars_after: faultAfter,
      long_tasks_over_100ms: faultLong.filter((x) => x.durationMs > 100),
      long_tasks_total: faultLong.length,
      note: "本注入覆盖「上传器缺失/不可达」分支；真实网络断开下的上传器超时未覆盖（本机无上传器）。useImageUpload.ts 的 catch→fallback 回退由 CR-52 已验证，本脚本不再复验回退文案。",
    },
    uncovered,
    scope_note: "S-05 判据要求四类注入源（插件/Worker/AI/索引/图床）全覆盖且 ST-04=100%。本批只覆盖图床一种（且为上传器不可达子集）与基线输入，其余三类无被测对象，故不产出 verdict=pass 的 S-05.json。" +
      "长任务 0 的判别力由 observer_sanity_check 背书：注入 180 ms 主线程阻塞后观察器必须捕获 >100 ms 条目，若 valid=false 则本批 0 值不具判别力。",
  };

  fs.mkdirSync(OUT_DIR, { recursive: true });
  const out = path.join(OUT_DIR, "S-05.raw.json");
  fs.writeFileSync(out, JSON.stringify(raw, null, 2));
  console.log("S-05 原始测量已写:", path.relative(process.cwd(), out));
  console.log("longtask observer:", obs);
  console.log("基线输入接受:", raw.baseline.input_accepted, "长任务>100ms:", raw.baseline.long_tasks_over_100ms.length);
  console.log("图床故障返回错误:", raw.image_uploader_fault.returned_error, "故障后输入接受:", raw.image_uploader_fault.input_after_fault_accepted);
  console.log("观察器正向对照（注入 180ms 阻塞）捕获 >100ms 数:", observerSanity.captured, "有效:", observerSanity.valid);
  console.log("未覆盖注入源:", uncovered.map((u) => u.item).join(" / "));
  ctx.ws.close();
  process.exit(0);
} catch (error) {
  console.error("S-05 演练失败:", error);
  try { ctx.ws.close(); } catch { /* ignore */ }
  process.exit(1);
}
