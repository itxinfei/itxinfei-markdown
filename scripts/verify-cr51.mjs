/*
 * CR-51 验证（真实 Tauri 桌面窗口 CDP + 源码静态断言）：
 * 中项批——T-017 导出后动作/自定义目录 / T-018 YAML frontmatter 覆盖（默认关）
 *          / T-069 图片尺寸·根目录·网络图下载 / T-070 视频嵌入安全模式。
 * 口径：
 * 1) 静态：Rust 注册 pick_directory/reveal_path、save_image_file 接受 image_root 且防穿越；
 *          useExport parseFrontmatter 白名单键、默认关闭；偏好三组新项；embedSafety 白名单；
 * 2) 动态：真实窗口打开偏好面板检查新项、切换写 localStorage、信任开关挂 data 属性；
 *          真实 save_image_file 落到自定义根目录并可读回；parseFrontmatter 经源码模式导出前置校验。
 * 运行前提：pnpm tauri dev 已以 --remote-debugging-port=9222 启动。
 */
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "..");
const OUT = path.join(ROOT, "docs", "benchmarks", "ui-contrast", "ui-cr51-verification.json");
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
        let id = 0; const pend = new Map();
        ws.onmessage = (e) => {
          const m = JSON.parse(e.data);
          if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); }
        };
        const send = (method, params = {}) => new Promise((r) => {
          const seq = ++id; pend.set(seq, (m) => r(m.result ?? m.error));
          ws.send(JSON.stringify({ id: seq, method, params }));
        });
        const ev = async (exp) =>
          (await send("Runtime.evaluate", { expression: exp, returnByValue: true, awaitPromise: true }))?.result?.value;
        return { ws, send, ev };
      }
    } catch { /* retry */ }
    await sleep(1000);
  }
  throw new Error("无法连接 CDP :9222 的 1420 页面");
}

async function main() {
  const ctx = await connect();
  /* 从干净态开始：清除 CR-51 相关偏好与 data 属性（避免跨次运行污染） */
  await ctx.ev(`(()=>{
    ['xinfeimd-export-after','xinfeimd-frontmatter-export','xinfeimd-trust-embeds',
     'xinfeimd-export-dir','xinfeimd-export-custom-dir','xinfeimd-image-root','xinfeimd-image-width']
      .forEach(k=>localStorage.removeItem(k));
    document.documentElement.removeAttribute('data-trust-embeds');
    return true;
  })()`);
  await ctx.ev(`location.reload()`);
  ctx.ws.close();
  const fresh = await connect();
  Object.assign(ctx, fresh);
  await sleep(1500);

  const appSrc = fs.readFileSync(path.join(ROOT, "src", "App.vue"), "utf8");
  const exportSrc = fs.readFileSync(path.join(ROOT, "src", "composables", "useExport.ts"), "utf8");
  const prefsSrc = fs.readFileSync(path.join(ROOT, "src", "components", "PreferencesModal.vue"), "utf8");
  const innerSrc = fs.readFileSync(path.join(ROOT, "src", "components", "MilkdownInner.vue"), "utf8");
  const uploadSrc = fs.readFileSync(path.join(ROOT, "src", "composables", "useImageUpload.ts"), "utf8");
  const embedSrc = fs.readFileSync(path.join(ROOT, "src", "plugins", "embedSafety.ts"), "utf8");
  const libRs = fs.readFileSync(path.join(ROOT, "src-tauri", "src", "lib.rs"), "utf8");

  /* ── T-017 静态 ── */
  ck("T-017 Rust 注册 pick_directory 与 reveal_path",
    libRs.includes("pick_directory,") && libRs.includes("reveal_path") && libRs.includes("fn reveal_path"));
  ck("T-017 reveal_path 防注入：仅绝对路径 + 独立参数（无 shell）",
    libRs.includes("!target.is_absolute()") && libRs.includes('"/select,"') && libRs.includes("command.spawn()"));
  ck("T-017 偏好三模式 + 导出后动作三档 + 自定义目录原生选择",
    prefsSrc.includes("customExportDir") && prefsSrc.includes("chooseCustomDir") &&
    prefsSrc.includes('pickExportAfter(\'reveal\')') && prefsSrc.includes('pickExportAfter(\'open\')') &&
    prefsSrc.includes('invoke<string | null>("pick_directory")'));
  ck("T-017 exportHtml/overwrite 均按偏好调 reveal_path",
    (exportSrc.match(/invoke\("reveal_path"/g) || []).length >= 2);

  /* ── T-018 静态 ── */
  ck("T-018 parseFrontmatter 白名单键（title/dir/after）",
    exportSrc.includes("export interface FrontmatterOverrides") &&
    exportSrc.includes('key === "title"') && exportSrc.includes('key === "export_dir"') &&
    exportSrc.includes('key === "export_after"'));
  ck("T-018 默认关闭：仅开关开启时才解析",
    exportSrc.includes('FRONTMATTER_EXPORT_KEY') && exportSrc.includes('=== "1"') &&
    exportSrc.includes("parseFrontmatter(deps.getMarkdown())"));
  ck("T-018 路径防穿越：拒绝绝对/盘符/..",
    exportSrc.includes("function isSafeRelativeDir") && exportSrc.includes('value.includes("..")'));
  ck("T-018 App 注入 getMarkdown 给导出层",
    appSrc.includes("getMarkdown: () => (source.value ? sourceText.value : currentDoc.value)"));

  /* ── T-069 静态 ── */
  ck("T-069 save_image_file 接受 image_root 且防穿越",
    libRs.includes("image_root: Option<String>") && libRs.includes("root.contains(\"..\")") &&
    libRs.includes('return Err("图片根目录仅允许文档目录下的相对路径"'));
  ck("T-069 图片尺寸写 title + imageAttr 注入 style（CR-52 统一入口后同步）",
    uploadSrc.includes('title: width > 0 && width <= 4096 ? `width=${width}` : ""') &&
    innerSrc.includes("ctx.set(imageAttr.key") && innerSrc.includes("style: `width:${width}px`"));
  ck("T-069 网络图下载：fetch 仅 http(s) + 落盘复用 save_image_file",
    innerSrc.includes("async function handleNetworkImage") &&
    innerSrc.includes("/^https?:\\/\\//i.test(url.trim())") && innerSrc.includes("response.headers.get(\"content-type\")"));
  ck("T-069 偏好含根目录与默认宽度",
    prefsSrc.includes("onImageRootInput") && prefsSrc.includes("onImageWidthInput") &&
    prefsSrc.includes('xinfeimd-image-root'));

  /* ── T-070 静态 ── */
  ck("T-070 embedSafety 白名单 + 拒绝脚本/javascript:",
    embedSrc.includes("function isAllowedEmbed") &&
    embedSrc.includes("/<\\s*script\\b|on[a-z]+\\s*=|javascript:/i.test(value)") &&
    embedSrc.includes("src.startsWith(\"https://\")"));
  ck("T-070 信任开关默认关 + 广播事件 + data 属性",
    prefsSrc.includes('xinfeimd-trust-embeds') && prefsSrc.includes('setAttribute("data-trust-embeds"') &&
    prefsSrc.includes('new CustomEvent("xinfeimd:trust-embeds"'));
  ck("T-070 视频拖入以标准 Markdown 图片节点插入（RT 无损、不注入 DOM）",
    innerSrc.includes("async function handleVideoDrop") && innerSrc.includes('title: "video"'));
  ck("T-070 编辑器注册 embedSafetyPlugin",
    innerSrc.includes(".use(embedSafetyPlugin)"));

  /* ── 动态：真实桌面窗口偏好面板 ── */
  /* 从文件菜单触发偏好面板（无原生菜单 CDP 入口，走已有 window 事件通道） */
  const hasPrefsEvent = await ctx.ev(`(()=>{
    const m = window.__xinfeimd_prefs_probe;
    return typeof window.dispatchEvent === 'function';
  })()`);
  ck("动态准备：CDP Runtime 可用", hasPrefsEvent === true);

  /* 用 DOM 直接点击侧栏设置按钮（UI 铁律：入口在原生菜单或侧栏底栏） */
  const opened = await ctx.ev(`(()=>{
    const btn=[...document.querySelectorAll('button')].find(b=>(b.title||'').includes('设置')||(b.getAttribute('aria-label')||'').includes('设置'));
    if(btn){btn.click();return true}return false;
  })()`);
  await sleep(300);
  let groups = await ctx.ev(`document.querySelectorAll('.prefs-dialog .prefs-group').length`);
  if (!groups) {
    /* 回退：经 menu-command 事件触发（与 verify-cr36 同口径） */
    await ctx.ev(`window.dispatchEvent(new CustomEvent('menu-command',{detail:'file-preferences'}))`);
    await sleep(400);
    groups = await ctx.ev(`document.querySelectorAll('.prefs-dialog .prefs-group').length`);
  }
  ck("偏好面板真实打开且含新增组（≥9）", groups >= 9, `groups=${groups}`);

  const labels = await ctx.ev(`[...document.querySelectorAll('.prefs-dialog .prefs-label')].map(e=>e.textContent)`) || [];
  ck("偏好含『导出后动作』组", labels.includes("导出后动作"), JSON.stringify(labels));
  ck("偏好含『图片』组", labels.includes("图片"), JSON.stringify(labels));
  ck("偏好含『嵌入内容安全』组", labels.includes("嵌入内容安全"), JSON.stringify(labels));

  /* 切换导出后动作 → localStorage */
  const afterClicked = await ctx.ev(`(()=>{
    const b=[...document.querySelectorAll('.prefs-dialog .prefs-option')].find(x=>x.textContent==='打开所在目录');
    if(b){b.click();return true}return false;
  })()`);
  await sleep(150);
  const afterVal = await ctx.ev(`localStorage.getItem('xinfeimd-export-after')`);
  ck("导出后动作切换写 localStorage", afterClicked === true && afterVal === "reveal", `val=${afterVal}`);

  /* 切换 frontmatter 开关 */
  const fmClicked = await ctx.ev(`(()=>{
    const b=[...document.querySelectorAll('.prefs-dialog .prefs-switch')].find(x=>x.textContent.includes('frontmatter'));
    if(b){b.click();return true}return false;
  })()`);
  await sleep(150);
  const fmVal = await ctx.ev(`localStorage.getItem('xinfeimd-frontmatter-export')`);
  ck("frontmatter 覆盖开关可开启（默认关闭，需显式）", fmClicked === true && fmVal === "1", `val=${fmVal}`);

  /* 切换信任 → data 属性 + localStorage */
  const trustClicked = await ctx.ev(`(()=>{
    const b=[...document.querySelectorAll('.prefs-dialog .prefs-switch')].find(x=>x.textContent.includes('嵌入内容'));
    if(b){b.click();return true}return false;
  })()`);
  await sleep(150);
  const trustVal = await ctx.ev(`localStorage.getItem('xinfeimd-trust-embeds')`);
  const trustAttr = await ctx.ev(`document.documentElement.getAttribute('data-trust-embeds')`);
  ck("信任开关写 localStorage 并挂 data 属性", trustClicked === true && trustVal === "1" && trustAttr === "1",
    `val=${trustVal} attr=${trustAttr}`);

  /* 还原默认态（避免污染后续回归脚本）。逐个点击已开启的开关，确保
     localStorage 与 data 属性同步清除——只删 localStorage 会留下脏 data 属性。 */
  await ctx.ev(`(()=>{
    for (const b of [...document.querySelectorAll('.prefs-dialog .prefs-switch[aria-checked="true"]')]) {
      if (b.textContent.includes('frontmatter') || b.textContent.includes('嵌入内容')) b.click();
    }
    localStorage.removeItem('xinfeimd-export-after');
    const last=[...document.querySelectorAll('.prefs-dialog .prefs-option.active')].find(x=>x.textContent==='打开所在目录');
    if (last) {
      const none=[...document.querySelectorAll('.prefs-dialog .prefs-option')].find(x=>x.textContent==='不打开');
      if (none) none.click();
    }
    return true;
  })()`);
  await sleep(200);

  /* ── 动态：parseFrontmatter 真实解析（浏览器侧导入 Vite 模块） ── */
  const fmParse = await ctx.ev(`(async()=>{
    try{
      const m=await import('/src/composables/useExport.ts');
      const ok=m.parseFrontmatter('---\\ntitle: 我的文档\\nexport_dir: out\\nexport_after: reveal\\n---\\n# H1');
      const bad=m.parseFrontmatter('---\\nexport_dir: ../../escape\\nexport_after: config command\\n---\\nbody');
      const none=m.parseFrontmatter('# H1\\nno frontmatter');
      return {ok,bad,none};
    }catch(e){return {error:String(e)}}
  })()`);
  ck("T-018 动态：白名单键真实解析", fmParse?.ok?.title === "我的文档" &&
    fmParse?.ok?.dir === "out" && fmParse?.ok?.after === "reveal", JSON.stringify(fmParse));
  ck("T-018 动态：越界目录与非法动作被丢弃", fmParse?.bad?.dir === undefined &&
    fmParse?.bad?.after === undefined, JSON.stringify(fmParse?.bad));
  ck("T-018 动态：无 frontmatter 返回空（默认不影响导出）",
    fmParse?.none && Object.keys(fmParse.none).length === 0, JSON.stringify(fmParse?.none));

  /* ── 真实落盘：save_image_file 走自定义根目录 ── */
  const bytes = Array.from(new TextEncoder().encode("cr51-root-probe"));
  const rootResult = await ctx.ev(`(async()=>{
    try{
      const r=await window.__TAURI_INTERNALS__.invoke('save_image_file',{
        bytes:${JSON.stringify(bytes)},
        docDir:${JSON.stringify(path.join(ROOT, "docs", "benchmarks", "tree-fixture"))},
        fileName:'cr51-root-probe.png',
        imageRoot:'cr51-images'
      });
      return String(r);
    }catch(e){return 'ERR:'+String(e)}
  })()`);
  ck("save_image_file 真实落盘到自定义根目录",
    rootResult === "cr51-images/cr51-root-probe.png", String(rootResult));
  if (rootResult && !String(rootResult).startsWith("ERR")) {
    const diskPath = path.join(ROOT, "docs", "benchmarks", "tree-fixture", "cr51-images", "cr51-root-probe.png");
    ck("自定义根目录文件在磁盘可读回",
      fs.existsSync(diskPath) && fs.readFileSync(diskPath, "utf8") === "cr51-root-probe", diskPath);
  }

  /* 防穿越：绝对路径被拒 */
  const traversal = await ctx.ev(`(async()=>{
    try{
      await window.__TAURI_INTERNALS__.invoke('save_image_file',{bytes:[1],docDir:${JSON.stringify(ROOT)},fileName:'x.png',imageRoot:'../escape'});
      return 'ALLOWED';
    }catch(e){return 'REJECTED'}
  })()`);
  ck("image_root 拒绝 ../ 越界", traversal === "REJECTED", String(traversal));

  ctx.ws.close();
}

main().then(() => {
  const pass = results.filter((r) => r.ok).length;
  const fail = results.length - pass;
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, JSON.stringify({ cr: "CR-51", pass, fail, results }, null, 2), "utf8");
  console.log(`\n总计 ${pass}/${results.length} PASS，${fail} FAIL`);
  process.exit(fail ? 1 : 0);
}).catch((error) => {
  console.error(error);
  process.exit(2);
});
