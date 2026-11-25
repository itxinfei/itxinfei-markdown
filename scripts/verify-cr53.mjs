/*
 * CR-53 验证（真实 Tauri 桌面窗口 CDP + Rust 编译 mock-pandoc 夹具 + 源码静态断言）：
 * ① T-011 Pandoc 导入：pandoc_available（无 pandoc=false / 注入 mock=true）、pandoc_import
 *    真实往返（中文/表格/公式）、格式白名单与非法路径/非法 bin 拒绝；
 * ② T-015 自定义导出：sync_custom_exports 同步条目、run_custom_export 真实执行
 *    mock 导出命令生成目标文件、非法命令/禁用条目拒绝；
 * ③ 功能清单收口：65 已关闭 / 8 不复制（required=65）；
 * ④ 图床复验证据存在（详见 verify-cr52 23/23）。
 * 运行前提：pnpm tauri dev --remote-debugging-port=9222 已启动，且 Rust 改动已重编译。
 */
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";

const ROOT = path.resolve(import.meta.dirname, "..");
const OUT = path.join(ROOT, "docs", "benchmarks", "ui-contrast", "ui-cr53-verification.json");
const FIXTURE_DIR = path.join(ROOT, "docs", "benchmarks", "tree-fixture");
const MOCK_PANDOC_RS = path.join(ROOT, "scripts", "fixtures", "mock-pandoc.rs");
const MOCK_PANDOC = path.join(ROOT, "scripts", "fixtures", "mock-pandoc.exe");
const MOCK_EXPORT = path.join(ROOT, "scripts", "fixtures", "mock-export.mjs");
const IMPORT_SRC = path.join(FIXTURE_DIR, "cr53-import-source.docx");
const EXPORT_OUT = "cr53-export-out.md";

const results = [];
const ck = (name, ok, detail = "") => {
  results.push({ name, ok: Boolean(ok), detail });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function connect() {
  for (let i = 0; i < 60; i += 1) {
    try {
      const targets = await (await fetch("http://127.0.0.1:9222/json")).json();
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
          const seq = ++id;
          pend.set(seq, (m) => r(m.result ?? m.error));
          ws.send(JSON.stringify({ id: seq, method, params }));
        });
        const evaluate = (expression, awaitPromise) => send("Runtime.evaluate", {
          expression, returnByValue: true, awaitPromise,
        }).then((m) => m?.result?.value);
        return { ws, ev: (e) => evaluate(e, false), evAwait: (e) => evaluate(e, true) };
      }
    } catch { /* retry */ }
    await sleep(1000);
  }
  throw new Error("无法连接 CDP :9222 的 1420 页面");
}

async function invoke(ctx, command, args) {
  return ctx.evAwait(`(async()=>{try{
    return 'OK:'+await window.__TAURI_INTERNALS__.invoke(${JSON.stringify(command)},${JSON.stringify(args)});
  }catch(e){return 'ERR:'+String(e)}})()`);
}

function compileMockPandoc() {
  try {
    execFileSync("rustc", ["-O", MOCK_PANDOC_RS, "-o", MOCK_PANDOC], { stdio: "pipe" });
    return fs.existsSync(MOCK_PANDOC);
  } catch (e) {
    console.error("mock-pandoc 编译失败:", String(e.stderr || e));
    return false;
  }
}

async function main() {
  /* ---- 静态断言 ---- */
  const libRs = fs.readFileSync(path.join(ROOT, "src-tauri", "src", "lib.rs"), "utf8");
  const importSrc = fs.readFileSync(path.join(ROOT, "src", "composables", "useImport.ts"), "utf8");
  const customSrc = fs.readFileSync(path.join(ROOT, "src", "composables", "useCustomExports.ts"), "utf8");
  const docSrc = fs.readFileSync(path.join(ROOT, "src", "composables", "useDocument.ts"), "utf8");
  const appSrc = fs.readFileSync(path.join(ROOT, "src", "App.vue"), "utf8");
  const prefsSrc = fs.readFileSync(path.join(ROOT, "src", "components", "PreferencesModal.vue"), "utf8");
  const list = fs.readFileSync(path.join(ROOT, "docs", "Typora功能清单.md"), "utf8");

  ck("Rust 注册 T-011/T-015 命令",
    ["pandoc_available", "pandoc_import", "pick_import_path", "sync_custom_exports", "run_custom_export"]
      .every((c) => libRs.includes(c)));
  ck("Pandoc 格式白名单完整",
    ["docx", "latex", "tex", "ltx", "rst", "org", "wiki", "dokuwiki", "textile", "opml", "epub"]
      .every((f) => libRs.includes(`"${f}"`)));
  ck("Pandoc/导出命令无 shell 且 20s 超时",
    libRs.includes(".args(args)") && libRs.includes("run_external_capture") && libRs.includes("Duration::from_secs(20)"));
  ck("自定义导出条目默认空（无预置备用入口）",
    customSrc.includes("if (!raw) return []") && prefsSrc.includes("默认空；命令/参数无 shell"));
  ck("前端导入经原生对话框 + 不覆盖源文件",
    importSrc.includes('"pick_import_path"') && docSrc.includes("loadImported") && appSrc.includes("doImport"));
  ck("导入后作为新文档（路径留空）",
    docSrc.includes("filePath.value = \"\"") && docSrc.includes("markDirty()"));
  ck("自定义导出同步到原生子菜单 + 无 shell argv",
    appSrc.includes("syncCustomExports(readCustomExports())") && customSrc.includes('invoke<string>("run_custom_export"'));

  const tRows = list.match(/^\| T-\d{3} \|.*$/gm) || [];
  const statusOf = (r) => (r.match(/\|([^|]*)\|\s*$/) || [, ""])[1];
  const closedCount = tRows.filter((r) => /(已关闭|☑)/.test(statusOf(r))).length;
  const exemptCount = tRows.filter((r) => /不复制/.test(statusOf(r))).length;
  ck("功能清单收口：65 已关闭 / 8 不复制（required=65）",
    tRows.length === 73 && closedCount === 65 && exemptCount === 8,
    `total=${tRows.length} closed=${closedCount} exempt=${exemptCount}`);
  ck("T-046/T-056 历史缺列已补（6 列）",
    ["T-046", "T-056"].every((id) => {
      const row = tRows.find((r) => r.includes(`| ${id} |`));
      return row && row.split("|").length - 2 === 6;
    }));
  ck("图床复验证据存在",
    fs.existsSync(path.join(ROOT, "docs", "evidence", "cr53-image-upload-recheck.md")));

  /* ---- 动态断言（真实 Tauri 窗口）---- */
  const ctx = await connect();
  const pandocCheck = await invoke(ctx, "pandoc_available", { pandocBin: null });
  ck("本机无 Pandoc 时 pandoc_available=false（不捆绑）", pandocCheck === "OK:false", String(pandocCheck));

  ck("mock-pandoc 夹具编译成功", compileMockPandoc());
  if (!fs.existsSync(MOCK_PANDOC)) throw new Error("mock-pandoc 编译失败，终止动态验证");

  const mockAvail = await invoke(ctx, "pandoc_available", { pandocBin: MOCK_PANDOC });
  ck("注入 mock 后 pandoc_available=true（探测真实执行）", mockAvail === "OK:true", String(mockAvail));

  fs.writeFileSync(IMPORT_SRC, "源文件首行：CR-53 测试输入\n第二行内容\n", "utf8");
  const imported = await invoke(ctx, "pandoc_import", {
    path: IMPORT_SRC, format: "docx", pandocBin: MOCK_PANDOC,
  });
  ck("Pandoc 导入真实往返（mock 转换出 UTF-8 干净 md）",
    typeof imported === "string" && imported.startsWith("OK:") &&
    imported.includes("导入自 docx") && imported.includes("中文") &&
    imported.includes("E=mc^2"), String(imported).slice(0, 180));

  const badFormat = await invoke(ctx, "pandoc_import", {
    path: IMPORT_SRC, format: "exe", pandocBin: MOCK_PANDOC,
  });
  ck("非法导入格式被拒绝", String(badFormat).startsWith("ERR:"), String(badFormat));

  const badBin = await invoke(ctx, "pandoc_import", {
    path: IMPORT_SRC, format: "docx", pandocBin: "pandoc.exe;calc",
  });
  ck("非法 pandoc 可执行路径被拒绝（无 shell 注入）", String(badBin).startsWith("ERR:"), String(badBin));

  const missingFile = await invoke(ctx, "pandoc_import", {
    path: path.join(FIXTURE_DIR, "no-such-file.docx"), format: "docx", pandocBin: MOCK_PANDOC,
  });
  ck("不存在的导入文件被拒绝", String(missingFile).startsWith("ERR:"), String(missingFile));

  /* 自定义导出：先同步一条启用条目，再真实执行导出命令。 */
  const entries = [{
    id: "cr53-probe", name: "CR53 导出探针", command: "node",
    args: [MOCK_EXPORT, "--out", "{out}"], outName: EXPORT_OUT, enabled: true,
  }];
  const synced = await invoke(ctx, "sync_custom_exports", { entries });
  ck("sync_custom_exports 同步条目并重建原生子菜单", String(synced).endsWith("OK:1"), String(synced));

  const outFile = path.join(FIXTURE_DIR, EXPORT_OUT);
  if (fs.existsSync(outFile)) fs.unlinkSync(outFile);
  const exported = await invoke(ctx, "run_custom_export", {
    entry: entries[0], filePath: IMPORT_SRC,
  });
  ck("run_custom_export 真实执行并生成目标文件",
    String(exported).startsWith("OK:") && fs.existsSync(outFile) &&
    fs.readFileSync(outFile, "utf8").includes("mock export"),
    String(exported));

  const disabled = { ...entries[0], enabled: false };
  const disabledResult = await invoke(ctx, "run_custom_export", { entry: disabled, filePath: IMPORT_SRC });
  ck("禁用条目被拒绝执行", String(disabledResult).startsWith("ERR:"), String(disabledResult));

  const badCmd = await invoke(ctx, "run_custom_export", {
    entry: { ...entries[0], command: "node & calc" }, filePath: IMPORT_SRC,
  });
  ck("自定义导出非法命令被拒绝（无 shell）", String(badCmd).startsWith("ERR:"), String(badCmd));

  /* 还原：清空条目，避免污染后续会话。 */
  await invoke(ctx, "sync_custom_exports", { entries: [] });
  ctx.ws.close();
}

main().then(() => {
  const pass = results.filter((r) => r.ok).length;
  const fail = results.length - pass;
  console.log(`\n总计 ${pass}/${results.length} PASS，${fail} FAIL`);
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, JSON.stringify({
    cr: "CR-53", pass, fail, results, generated_at: new Date().toISOString(),
  }, null, 2) + "\n", "utf8");
  process.exit(fail ? 1 : 0);
}).catch((e) => {
  console.error("CR-53 验证异常:", e);
  process.exit(2);
});
