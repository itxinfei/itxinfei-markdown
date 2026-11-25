/*
 * CR-66 / F-25 插件运行时·真实桌面窗口演练（CDP 9222）。
 *
 * 三条路径（PRD 4.10 F-25 验收）：
 *  A 正常：sample-statusbar 授权 statusbar 后激活，状态栏出现贡献文本；
 *           sample-command 授权 command 后激活，命令列表出现 greet；执行后 notice 出现。
 *  B 权限拒绝：sample-write 未授权 filesystem.write 时激活，网关记「拒绝」审计，
 *           无写入副作用。
 *  C 崩溃隔离：sample-loop 激活后忙等，watchdog 隔离该 Worker（isolated 含 id），
 *            期间真实按键仍被编辑器接受（编辑区不受影响）。
 *
 * 观察器有效性：状态栏贡献/命令存在性均直接读运行时 state（非空转）；
 * watchdog 隔离前后各采一次 activeWorkerCount 与 isolated 列表。
 *
 * 前提：pnpm tauri dev 已带 WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--remote-debugging-port=9222 启动。
 * 输出：docs/benchmarks/stability/F-25.raw.json（原始数据，脚本机械判定，不手填 pass）。
 */
import fs from "node:fs";
import path from "node:path";

const PORT = Number(process.env.TAURI_CDP_PORT || 9222);
const OUT = "docs/benchmarks/stability/F-25.raw.json";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function connect() {
  for (let i = 0; i < 120; i += 1) {
    try {
      const targets = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json();
      const page = targets.find((t) => t.type === "page" && t.url.includes("1420"));
      if (page) {
        const ws = new WebSocket(page.webSocketDebuggerUrl);
        await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
        let id = 0;
        const pend = new Map();
        ws.onmessage = (e) => {
          const m = JSON.parse(e.data);
          if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); }
        };
        const send = (method, params = {}) => new Promise((res) => {
          const n = ++id;
          pend.set(n, (m) => res(m.result ?? m.error));
          ws.send(JSON.stringify({ id: n, method, params }));
        });
        const ev = (expression) => send("Runtime.evaluate", {
          expression, returnByValue: true, awaitPromise: true,
        }).then((r) => r?.result?.value ?? null);
        return { ws, ev, send };
      }
    } catch { /* 重试 */ }
    await sleep(500);
  }
  throw new Error("无法连接 CDP，请确认真实 Tauri 窗口已启动且 9222 可访问");
}

const main = async () => {
  const ctx = await connect();
  const { ev, send } = ctx;

  const raw = {
    schema: "cr66-f25-runtime-v1",
    generated_at: new Date().toISOString(),
    mode: "Tauri dev 真实桌面窗口（CDP 9222）",
    host: `${process.platform} ${process.release?.name ?? ""}`,
    note: "dev-only window.__xinfeiPlugins 受控入口；生产包无此入口。",
  };

  /* 确保运行时已启动，先清干净初始态（停用全部 + 撤销全部权限）。 */
  await ev(`(()=>{const p=window.__xinfeiPlugins;if(!p)return 'NO_PLUGIN_API';
    p.stop();
    const s=p.state();
    for(const m of s.manifests){
      if(p.state().enabled.includes(m.id)) p.deactivate(m.id);
      for(const perm of (p.state().granted[m.id]||[])) p.revoke(m.id,perm);
    }
    p.start();
    return 'READY';
  })()`);

  /* ---- 路径 A：正常激活与贡献点 ---- */
  await ev(`window.__xinfeiPlugins.grant('sample-statusbar','statusbar')`);
  await ev(`window.__xinfeiPlugins.activate('sample-statusbar')`);
  await sleep(400);
  const a1 = await ev(`(()=>{const s=window.__xinfeiPlugins.state();
    return {enabled:s.enabled.includes('sample-statusbar'),status:s.statusContributions['sample-statusbar']||''};})()`);

  await ev(`window.__xinfeiPlugins.grant('sample-command','command')`);
  /* 命令执行后回执 notice 经 statusbar 权限点，故一并授予（manifest 已声明）。 */
  await ev(`window.__xinfeiPlugins.grant('sample-command','statusbar')`);
  await ev(`window.__xinfeiPlugins.activate('sample-command')`);
  await sleep(400);
  const a2 = await ev(`(()=>{const s=window.__xinfeiPlugins.state();
    return {enabled:s.enabled.includes('sample-command'),commands:s.commands.map(c=>c.fullId)};})()`);
  /* 执行命令（走 dispatchMenu 的插件前缀分支，从窗口事件注入而非直接调 runtime，验证接线）。 */
  await ev(`(()=>{const s=window.__xinfeiPlugins.state();
    const c=s.commands.find(c=>c.fullId.startsWith('plugin-cmd-'));
    if(!c)return 'NO_CMD';
    window.dispatchEvent(new CustomEvent('menu-command',{detail:c.fullId}));
    return c.fullId;})()`);
  await sleep(300);
  const a3 = await ev(`(()=>{const logs=window.__xinfeiPlugins.state().logs;
    return logs.some(l=>l.message.includes('已放行 notice')&&l.message.includes('插件命令'));})()`);

  raw.pathA_normal = {
    statusbar_enabled: a1?.enabled === true,
    statusbar_text: a1?.status ?? "",
    statusbar_contributed: String(a1?.status ?? "").includes("示例·状态栏"),
    command_enabled: a2?.enabled === true,
    command_registered: (a2?.commands ?? []).some((c) => c.startsWith("plugin-cmd-sample-command.")),
    command_dispatch_notice: a3 === true,
  };

  /* ---- 路径 B：权限拒绝 ---- */
  await ev(`window.__xinfeiPlugins.activate('sample-write')`);
  await sleep(400);
  const b1 = await ev(`(()=>{const s=window.__xinfeiPlugins.state();
    return {
      enabled:s.enabled.includes('sample-write'),
      granted:s.granted['sample-write']||[],
      denied:s.logs.some(l=>l.pluginId==='sample-write'&&l.message.includes('越权请求被拒')),
      noWriteAudit:s.logs.some(l=>l.pluginId==='sample-write'&&l.message.includes('已放行')),
    };})()`);
  raw.pathB_permission_denied = {
    plugin_activated: b1?.enabled === true,
    no_grant: (b1?.granted ?? []).length === 0,
    gateway_denied: b1?.denied === true,
    no_write_side_effect_audit: b1?.noWriteAudit === false,
  };

  /* ---- 路径 C：死循环隔离 + 编辑区仍可输入 ---- */
  /* 先记录编辑器当前文本长度（通过 ProseMirror DOM）。 */
  const beforeLen = await ev(`(()=>{const ed=document.querySelector('.ProseMirror');return ed?ed.textContent.length:-1;})()`);
  const workersBefore = await ev(`window.__xinfeiPlugins.activeWorkerCount()`);
  await ev(`window.__xinfeiPlugins.activate('sample-loop')`);
  /* 忙等 4s；watchdog 1s 内应隔离。等待隔离发生。 */
  let isolated = false;
  for (let i = 0; i < 12; i += 1) {
    await sleep(400);
    isolated = await ev(`window.__xinfeiPlugins.state().isolated.includes('sample-loop')`);
    if (isolated) break;
  }
  const workersAfter = await ev(`window.__xinfeiPlugins.activeWorkerCount()`);
  /* 隔离后真实按键：先 focus 编辑区，再 CDP Input.insertText，验证编辑区仍接受输入。 */
  await ev(`document.querySelector('.ProseMirror')?.focus(); 'ok'`);
  await sleep(100);
  await send("Input.insertText", { text: "F25-ALIVE" });
  await sleep(300);
  const afterLen = await ev(`(()=>{const ed=document.querySelector('.ProseMirror');return ed?ed.textContent.length:-1;})()`);
  const textHasMarker = await ev(`(()=>{const ed=document.querySelector('.ProseMirror');return ed?ed.textContent.includes('F25-ALIVE'):false;})()`);
  raw.pathC_crash_isolation = {
    isolated,
    workers_before: workersBefore,
    workers_after: workersAfter,
    worker_removed: Number(workersAfter) === Number(workersBefore),
    editor_len_before: beforeLen,
    editor_len_after: afterLen,
    editor_accepted_input: textHasMarker === true && Number(afterLen) > Number(beforeLen),
  };

  /* ---- 观察器/通道有效性背书：非死循环插件能正常回 pong（未被误隔离） ---- */
  await sleep(1200);
  const falsePositive = await ev(`(()=>{return window.__xinfeiPlugins.state().isolated.filter(x=>x!=='sample-loop');})()`);
  raw.observer_sanity = {
    other_plugins_not_isolated: Array.isArray(falsePositive) && falsePositive.length === 0,
    detail: falsePositive,
  };

  /* 机械判定：三条路径全部满足才算 overall pass。 */
  const A = raw.pathA_normal;
  const B = raw.pathB_permission_denied;
  const C = raw.pathC_crash_isolation;
  raw.overall_pass =
    A.statusbar_enabled && A.statusbar_contributed && A.command_enabled &&
    A.command_registered && A.command_dispatch_notice &&
    B.plugin_activated && B.no_grant && B.gateway_denied && B.no_write_side_effect_audit &&
    C.isolated && C.worker_removed && C.editor_accepted_input &&
    raw.observer_sanity.other_plugins_not_isolated;

  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, JSON.stringify(raw, null, 2));
  ctx.ws.close();

  console.log("=== F-25 真实窗口演练 ===");
  console.log("A 正常:", JSON.stringify(A));
  console.log("B 权限拒绝:", JSON.stringify(B));
  console.log("C 崩溃隔离:", JSON.stringify(C));
  console.log("观察器背书:", JSON.stringify(raw.observer_sanity));
  console.log("总判定:", raw.overall_pass ? "PASS" : "FAIL", "→", OUT);
  process.exit(raw.overall_pass ? 0 : 1);
};

main().catch((e) => { console.error(e); process.exit(2); });
