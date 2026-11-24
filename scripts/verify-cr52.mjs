/*
 * CR-52 验证（真实 Tauri 桌面窗口 CDP + 真实外部上传器夹具 + 源码静态断言）：
 * T-071 图床上传——默认关闭；显式配置后才调用 PicGo/PicList 兼容上传器或自定义命令。
 * 口径：先本地落盘，上传成功插入 http(s) URL；上传器失败/无 URL/非法配置一律回退本地引用并提示。
 * 运行前提：pnpm tauri dev 已以 --remote-debugging-port=9222 启动。
 */
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "..");
const OUT = path.join(ROOT, "docs", "benchmarks", "ui-contrast", "ui-cr52-verification.json");
const SHOT = path.join(ROOT, "docs", "benchmarks", "ui-contrast", "ui-cr52.png");
const FIXTURE_DIR = path.join(ROOT, "docs", "benchmarks", "tree-fixture");
const PROBE = path.join(FIXTURE_DIR, "cr52-upload-probe.png");
const RECORD = path.join(FIXTURE_DIR, "cr52-uploader-record.json");
const MOCK = path.join(ROOT, "scripts", "fixtures", "mock-uploader.mjs");
const PNG_1PX_BASE64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
const KEYS = [
  "xinfeimd-image-upload",
  "xinfeimd-image-upload-cmd",
  "xinfeimd-image-upload-args",
  "xinfeimd-image-root",
  "xinfeimd-image-width",
];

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
        return {
          ws,
          send,
          ev: (exp) => evaluate(exp, false),
          evAwait: (exp) => evaluate(exp, true),
        };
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

function setUploadPrefs(ctx, provider, command, args) {
  return ctx.ev(`(()=>{
    localStorage.setItem('xinfeimd-image-upload',${JSON.stringify(provider)});
    ${command === null ? "" : `localStorage.setItem('xinfeimd-image-upload-cmd',${JSON.stringify(command)});`}
    ${args === null ? "" : `localStorage.setItem('xinfeimd-image-upload-args',${JSON.stringify(args)});`}
    return true;
  })()`);
}

async function main() {
  const ctx = await connect();
  await ctx.ev(`(()=>{${KEYS.map((k) => `localStorage.removeItem(${JSON.stringify(k)});`).join("")} return true})()`);
  await ctx.ev(`location.reload()`);
  ctx.ws.close();
  const fresh = await connect();
  Object.assign(ctx, fresh);
  await sleep(1500);

  const libRs = fs.readFileSync(path.join(ROOT, "src-tauri", "src", "lib.rs"), "utf8");
  const uploadSrc = fs.readFileSync(path.join(ROOT, "src", "composables", "useImageUpload.ts"), "utf8");
  const appSrc = fs.readFileSync(path.join(ROOT, "src", "App.vue"), "utf8");
  const innerSrc = fs.readFileSync(path.join(ROOT, "src", "components", "MilkdownInner.vue"), "utf8");
  const prefsSrc = fs.readFileSync(path.join(ROOT, "src", "components", "PreferencesModal.vue"), "utf8");

  /* ── 静态：后端契约与安全硬规则 ── */
  ck("Rust 注册 upload_image 命令",
    libRs.includes("upload_image,") && libRs.includes("fn upload_image("));
  ck("provider 只接受 picgo / custom",
    libRs.includes('"picgo" =>') && libRs.includes('"custom" =>') &&
    libRs.includes('return Err("未知图床上传器".into())'));
  ck("无 shell：独立 argv + 命令/参数控制字符拒绝",
    libRs.includes("Command::new(&program)") && libRs.includes(".args(&final_args)") &&
    libRs.includes("fn is_safe_uploader_command") && libRs.includes("c.is_control()") &&
    libRs.includes("matches!(c, '&'"));
  ck("相对路径白名单 + canonicalize 防符号链接越界",
    libRs.includes("fn is_safe_relative_file") && libRs.includes("fs::canonicalize") &&
    libRs.includes("!target.starts_with(&base)"));
  ck("20 秒超时 + 仅提取 http(s) URL",
    libRs.includes("Duration::from_secs(20)") && libRs.includes("fn extract_upload_url") &&
    libRs.includes('"https://"') && libRs.includes('"http://"'));

  /* ── 静态：前端统一入口与默认关闭 ── */
  ck("统一入口：本地落盘 → 可选上传 → 远程/本地引用",
    uploadSrc.includes("insertImageBlob") && uploadSrc.includes('invoke<string>("save_image_file"') &&
    uploadSrc.includes('invoke<string>("upload_image"') &&
    uploadSrc.includes("if (/^https?:\\/\\//i.test(uploaded)) src = uploaded;"));
  ck("上传失败回退本地并经状态栏提示",
    uploadSrc.includes("fallback = String(error)") &&
    uploadSrc.includes("IMAGE_UPLOAD_NOTICE_EVENT") &&
    uploadSrc.includes("已回退本地图片"));
  ck("默认关闭：非法/缺失配置一律按 off 处理",
    uploadSrc.includes('return value === "picgo" || value === "custom" ? value : "off"'));
  ck("右键插入与粘贴/拖入共用统一入口",
    appSrc.includes("insertImageBlob(") && innerSrc.includes("insertImageBlob(") &&
    appSrc.includes("IMAGE_UPLOAD_NOTICE_EVENT") && innerSrc.includes("IMAGE_UPLOAD_NOTICE_EVENT"));
  ck("偏好三档 + 自定义命令/参数入口",
    prefsSrc.includes("pickImageUploadProvider('off')") &&
    prefsSrc.includes("pickImageUploadProvider('picgo')") &&
    prefsSrc.includes("pickImageUploadProvider('custom')") &&
    prefsSrc.includes("onImageUploadCommandInput") && prefsSrc.includes("onImageUploadArgsInput"));

  /* ── 动态：偏好面板真实切换 ── */
  await ctx.ev(`window.dispatchEvent(new CustomEvent('menu-command',{detail:'file-preferences'}))`);
  await sleep(400);
  const imageGroup = await ctx.evAwait(`(()=>{
    const g=[...document.querySelectorAll('.prefs-dialog .prefs-group')]
      .find(x=>x.querySelector('.prefs-label')?.textContent==='图片');
    if(!g) return null;
    return [...g.querySelectorAll('.prefs-option')].map(b=>b.textContent);
  })()`);
  ck("偏好面板图片组含三档图床选项",
    Array.isArray(imageGroup) && ["关闭", "PicGo/PicList", "自定义命令"].every((x) => imageGroup.includes(x)),
    JSON.stringify(imageGroup));
  const picgoClick = await ctx.ev(`(()=>{const b=[...document.querySelectorAll('.prefs-option')].find(x=>x.textContent==='PicGo/PicList');if(b){b.click();return true}return false})()`);
  await sleep(120);
  const providerVal = await ctx.ev(`localStorage.getItem('xinfeimd-image-upload')`);
  ck("选择 PicGo/PicList 写 localStorage", picgoClick && providerVal === "picgo", String(providerVal));
  const customClick = await ctx.ev(`(()=>{const b=[...document.querySelectorAll('.prefs-option')].find(x=>x.textContent==='自定义命令');if(b){b.click();return true}return false})()`);
  await sleep(200);
  const customInputs = await ctx.ev(`[...document.querySelectorAll('.prefs-dialog .prefs-field input')].filter(i=>i.placeholder.includes('上传')||i.placeholder.includes('{file}')).length`);
  ck("自定义命令暴露可执行文件与参数两个输入", customClick && customInputs >= 2, `inputs=${customInputs}`);
  const cmdWritten = await ctx.evAwait(`(()=>{
    const i=[...document.querySelectorAll('.prefs-dialog input')].find(x=>x.placeholder.includes('上传器路径'));
    if(!i) return null;
    i.value='mock-uploader'; i.dispatchEvent(new Event('change',{bubbles:true}));
    return localStorage.getItem('xinfeimd-image-upload-cmd');
  })()`);
  ck("自定义命令输入即时落盘", cmdWritten === "mock-uploader", String(cmdWritten));
  await ctx.ev(`[...document.querySelectorAll('.prefs-close')][0]?.click()`);
  await setUploadPrefs(ctx, "off", null, null);

  /* ── 动态：真实上传器往返（无网络） ── */
  fs.writeFileSync(PROBE, Buffer.from(PNG_1PX_BASE64, "base64"));
  if (fs.existsSync(RECORD)) fs.rmSync(RECORD);
  const ok = await invoke(ctx, "upload_image", {
    docDir: FIXTURE_DIR,
    relativePath: "cr52-upload-probe.png",
    provider: "custom",
    command: process.execPath,
    args: [MOCK, `--record=${RECORD}`, "{file}"],
  });
  ck("自定义上传器真实执行并返回远程 URL",
    ok === "OK:https://img.example.test/cr52-upload-probe.png", String(ok));
  const record = fs.existsSync(RECORD) ? JSON.parse(fs.readFileSync(RECORD, "utf8")) : null;
  ck("上传器收到独立 argv（含本地绝对路径与 {file} 替换）",
    record?.file === PROBE && Array.isArray(record?.args) &&
    record.args.includes(PROBE) &&
    record.args.some((a) => a.startsWith(`--record=${RECORD}`)), JSON.stringify(record));

  const fail = await invoke(ctx, "upload_image", {
    docDir: FIXTURE_DIR,
    relativePath: "cr52-upload-probe.png",
    provider: "custom",
    command: process.execPath,
    args: [MOCK, "--fail", "{file}"],
  });
  ck("上传器非零退出按失败返回（由前端回退本地）", fail.startsWith("ERR:"), String(fail));

  const shell = await invoke(ctx, "upload_image", {
    docDir: FIXTURE_DIR,
    relativePath: "cr52-upload-probe.png",
    provider: "custom",
    command: `${process.execPath} & calc`,
    args: [MOCK, "{file}"],
  });
  ck("shell 元字符命令被拒绝", shell.startsWith("ERR:"), String(shell));
  const traversal = await invoke(ctx, "upload_image", {
    docDir: FIXTURE_DIR,
    relativePath: "../cr52-upload-probe.png",
    provider: "custom",
    command: process.execPath,
    args: [MOCK, "{file}"],
  });
  ck("相对路径越界被拒绝", traversal.startsWith("ERR:"), String(traversal));
  const unknown = await invoke(ctx, "upload_image", {
    docDir: FIXTURE_DIR,
    relativePath: "cr52-upload-probe.png",
    provider: "other",
    command: process.execPath,
    args: [MOCK, "{file}"],
  });
  ck("未知 provider 被拒绝", unknown.startsWith("ERR:"), String(unknown));

  /* ── 动态：编辑器粘贴往返（成功插入远程 URL，失败回退本地） ── */
  /* 夹具会被自动保存回写，先重置为固定基线，避免多次运行互相污染。 */
  fs.writeFileSync(path.join(FIXTURE_DIR, "paste-doc.md"), "# 粘贴图片演示\n\n在此段落下粘贴截图。\n", "utf8");
  const fixtureWindowsPath = FIXTURE_DIR;
  await ctx.ev(`window.dispatchEvent(new CustomEvent('xinfeimd:tree-load',{detail:${JSON.stringify(fixtureWindowsPath)}}))`);
  await sleep(800);
  await ctx.ev(`(()=>{const e=[...document.querySelectorAll('[data-tree-row]')].find(e=>e.getAttribute('data-tree-row').endsWith('paste-doc.md'));if(e)e.click();return !!e})()`);
  await sleep(900);

  const paste = async (label) => ctx.evAwait(`(async()=>{
    const bin=atob(${JSON.stringify(PNG_1PX_BASE64)});
    const bytes=new Uint8Array(bin.length);
    for(let i=0;i<bin.length;i++) bytes[i]=bin.charCodeAt(i);
    const file=new File([bytes],${JSON.stringify(label)},{type:'image/png'});
    const dt=new DataTransfer(); dt.items.add(file);
    const ed=document.querySelector('.ProseMirror');
    ed.dispatchEvent(new ClipboardEvent('paste',{clipboardData:dt,bubbles:true,cancelable:true}));
    return true;
  })()`);

  await setUploadPrefs(ctx, "custom", process.execPath, `${MOCK} --record=${RECORD} {file}`);
  await paste("cr52-success.png");
  await sleep(1300);
  const successSrc = await ctx.ev(`(()=>{const a=[...document.querySelectorAll('.ProseMirror img')].filter(x=>x.getAttribute('src'));return a[a.length-1]?.getAttribute('src')||''})()`);
  const successDiag = await ctx.ev(`(()=>({title:document.title,srcs:[...document.querySelectorAll('.ProseMirror img')].filter(x=>x.getAttribute('src')).map(x=>x.getAttribute('src')),notice:document.body.innerText.slice(-200)}))()`);
  ck("粘贴图片：上传成功插入远程 URL",
    String(successSrc).startsWith("https://img.example.test/"), JSON.stringify(successDiag));

  await setUploadPrefs(ctx, "custom", process.execPath, `${MOCK} --fail {file}`);
  await paste("cr52-fallback.png");
  await sleep(1300);
  const fallbackSrc = await ctx.ev(`(()=>{const a=[...document.querySelectorAll('.ProseMirror img')].filter(x=>x.getAttribute('src'));return a[a.length-1]?.getAttribute('src')||''})()`);
  const fallbackDiag = await ctx.ev(`(()=>({srcs:[...document.querySelectorAll('.ProseMirror img')].filter(x=>x.getAttribute('src')).map(x=>x.getAttribute('src')),notice:document.body.innerText.slice(-200)}))()`);
  const notice = await ctx.ev(`document.body.innerText.includes('图床上传失败')`);
  ck("上传器失效：自动回退本地引用且无空链接",
    String(fallbackSrc).startsWith("assets/") && String(fallbackSrc).length > 10, JSON.stringify(fallbackDiag));
  ck("回退时状态栏给出明确提示", notice === true, String(notice));

  const shot = await ctx.send("Page.captureScreenshot", { format: "png" });
  fs.mkdirSync(path.dirname(SHOT), { recursive: true });
  fs.writeFileSync(SHOT, Buffer.from(shot.data, "base64"));

  await setUploadPrefs(ctx, "off", null, null);
  if (fs.existsSync(PROBE)) fs.rmSync(PROBE);
  if (fs.existsSync(RECORD)) fs.rmSync(RECORD);
  ctx.ws.close();
}

main().then(() => {
  const pass = results.filter((r) => r.ok).length;
  const fail = results.length - pass;
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, JSON.stringify({
    cr: "CR-52", pass, fail, results, generated_at: new Date().toISOString(),
  }, null, 2), "utf8");
  console.log(`\n总计 ${pass}/${results.length} PASS，${fail} FAIL`);
  process.exit(fail ? 1 : 0);
}).catch((error) => {
  console.error(error);
  process.exit(2);
});
