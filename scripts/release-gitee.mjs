/*
 * 一键发布脚本：编译 → 真实窗口烟测 → 打便携包 → 创建 Gitee 发行版并上传附件。
 *
 * 用法（在仓库根目录）：
 *   GITEE_TOKEN=<私人令牌> node scripts/release-gitee.mjs [--skip-build] [--skip-smoke] [--dry-run] [--stable]
 *
 *   --skip-build  复用现有 src-tauri/target/release/xinfeimd.exe，不重新编译
 *   --skip-smoke  跳过真实窗口烟测（不推荐，发布说明里会如实标注）
 *   --dry-run     走完全流程但不调用 Gitee 写接口（不发版，只打印将要发生什么）
 *   --stable      标记为正式发布（默认 prerelease=true，项目门禁未过前不要用）
 *
 * 前置条件：
 *   1) GITEE_TOKEN 环境变量：Gitee 私人令牌（权限勾 projects），脚本不会把它写入任何文件；
 *   2) 新版本先手工升版：src-tauri/tauri.conf.json 与 package.json 的 "version"；
 *   3) 发布说明维护在 releases/RELEASE-NOTES.md（占位符自动替换）。
 *
 * 产物：
 *   releases/preview-<version>/          暂存目录（exe + 证据 + README + 校验和）
 *   releases/xinfeimd-<version>-x64-portable.zip  便携包
 *   Gitee Release: tag v<version>-preview（或 --stable 时 v<version>）
 *
 * 注意：本脚本只记录观测事实与执行结果，不改门禁判据、不伪造证据。
 */
import fs from "node:fs";
import path from "node:path";
import { execFileSync, execFile, spawn } from "node:child_process";
import { promisify } from "node:util";
import net from "node:net";

const execFileAsync = promisify(execFile);
const REPO = "itxinfei/itxinfei-markdown";
const API = "https://gitee.com/api/v5";

const args = new Set(process.argv.slice(2));
const SKIP_BUILD = args.has("--skip-build");
const SKIP_SMOKE = args.has("--skip-smoke");
const DRY_RUN = args.has("--dry-run");
const STABLE = args.has("--stable");
/* 9222 可能被本机 Edge 调试端口占用；未显式指定时自动从 9222 起找空闲端口。 */
let CDP_PORT = Number(process.env.TAURI_CDP_PORT || 0);

async function portFree(port) {
  return new Promise((resolve) => {
    const srv = net.createServer();
    srv.once("error", () => resolve(false));
    srv.once("listening", () => srv.close(() => resolve(true)));
    srv.listen(port, "127.0.0.1");
  });
}

async function resolveCdpPort() {
  if (CDP_PORT) return CDP_PORT;
  for (let p = 9222; p <= 9299; p += 1) {
    if (await portFree(p)) return p;
  }
  throw new Error("找不到空闲 CDP 端口（9222-9299 均被占用）");
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const step = (msg) => console.log(`\n== ${msg}`);

function sh(cmd, cmdArgs, extra = {}) {
  // Windows 上 pnpm/npm/yarn 是 .cmd 包装脚本：Node 20+ 出于安全限制，
  // 直接 spawn .cmd 会 EINVAL，必须 shell:true（本脚本参数均为固定字面量，无注入面）
  const winCmdMap = { pnpm: "pnpm.cmd", npm: "npm.cmd", yarn: "yarn.cmd" };
  const isWinWrap = process.platform === "win32" && Boolean(winCmdMap[cmd]);
  return execFileSync(isWinWrap ? winCmdMap[cmd] : cmd, cmdArgs, {
    encoding: "utf8",
    shell: isWinWrap,
    ...extra,
  });
}

async function main() {
  const version = JSON.parse(fs.readFileSync("src-tauri/tauri.conf.json", "utf8")).version;
  const tag = STABLE ? `v${version}` : `v${version}-preview`;
  const name = `v${version} ${STABLE ? "正式版" : "技术预览版"}（便携包）`;
  const zipName = `xinfeimd-${version}-x64-portable.zip`;
  const staging = path.join("releases", `preview-${version}`);
  const zipPath = path.join("releases", zipName);
  const exePath = path.join("src-tauri", "target", "release", "xinfeimd.exe");

  const token = process.env.GITEE_TOKEN;
  if (!DRY_RUN && !token) {
    console.error("缺 GITEE_TOKEN 环境变量（Gitee 私人令牌，权限勾 projects）。");
    process.exit(1);
  }

  const commit = sh("git", ["rev-parse", "--short", "HEAD"]).trim();
  console.log(`版本 ${version} | tag ${tag} | commit ${commit} | dry-run=${DRY_RUN}`);

  /* ---------- 1) 编译 ---------- */
  if (!SKIP_BUILD) {
    step("Release 编译（--no-bundle，便携交付不走 NSIS/WiX）");
    sh("pnpm", ["tauri", "build", "--no-bundle"]);
  } else {
    step("跳过编译（--skip-build）");
  }
  if (!fs.existsSync(exePath)) throw new Error(`exe 不存在：${exePath}`);

  /* ---------- 2) 真实窗口烟测 ---------- */
  const smokeJson = path.join("docs", "benchmarks", "release", "release-smoke.json");
  if (!SKIP_SMOKE) {
    CDP_PORT = await resolveCdpPort();
    step(`真实桌面窗口烟测（CDP ${CDP_PORT}）`);
    // 清掉可能占用 exe 文件或端口的旧进程
    try { sh("taskkill", ["/F", "/IM", "xinfeimd.exe"]); } catch { /* 无旧进程 */ }
    const child = spawn(path.resolve(exePath), [], {
      env: { ...process.env, WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${CDP_PORT}` },
      stdio: "ignore",
    });
    try {
      sh("node", ["scripts/smoke-release.mjs"], { env: { ...process.env, TAURI_CDP_PORT: String(CDP_PORT) } });
    } finally {
      await sleep(500);
      try { sh("taskkill", ["/F", "/IM", "xinfeimd.exe"]); } catch { /* 已退出 */ }
      void child;
    }
    const smoke = JSON.parse(fs.readFileSync(smokeJson, "utf8"));
    const c = smoke.checks;
    const passed = Object.values(c).every(Boolean);
    console.log(`烟测：${passed ? "5/5 通过" : `未全过 ${JSON.stringify(c)}`}`);
    if (!passed) throw new Error("烟测未全过，中止发布（不伪造证据）");
  } else {
    step("跳过烟测（--skip-smoke，发布说明将如实标注）");
  }

  /* ---------- 3) 暂存 + 便携包 ---------- */
  step(`暂存 ${staging} 并打包`);
  fs.mkdirSync(staging, { recursive: true });
  const exeHash = sh("sha256sum", [exePath]).trim().split(/\s+/)[0].replace(/^\\/, "").toUpperCase();

  // 生成 README-PREVIEW.md（模板占位符替换；只取 TEMPLATE-DOCS-END 标记前的正文，
  // 标记后的「模板维护说明」不进入发布物）
  const tpl = fs.readFileSync("releases/RELEASE-NOTES.md", "utf8").split("<!-- TEMPLATE-DOCS-END -->")[0];
  const readme = tpl
    .replaceAll("{{NAME}}", "xinfeimd")
    .replaceAll("{{VERSION}}", version)
    .replaceAll("{{TAG}}", tag)
    .replaceAll("{{COMMIT}}", commit)
    .replaceAll("{{DATE}}", new Date().toISOString().slice(0, 10))
    .replaceAll("{{ZIP_NAME}}", zipName)
    .replaceAll("{{EXE_SHA256}}", exeHash.toLowerCase());
  fs.writeFileSync(path.join(staging, "README-PREVIEW.md"), readme);

  fs.copyFileSync(exePath, path.join(staging, "xinfeimd.exe"));
  if (fs.existsSync(smokeJson)) fs.copyFileSync(smokeJson, path.join(staging, "release-smoke.json"));
  const smokePng = smokeJson.replace(/\.json$/, ".png");
  if (fs.existsSync(smokePng)) fs.copyFileSync(smokePng, path.join(staging, "release-smoke.png"));

  // 包内校验和只列包内文件（ZIP 自身哈希发布后单独写 releases/SHA256SUMS.txt）
  const exeHashInPkg = sh("sha256sum", [path.join(staging, "xinfeimd.exe")]).trim().split(/\s+/)[0].replace(/^\\/, "");
  fs.writeFileSync(path.join(staging, "SHA256SUMS.txt"), `${exeHashInPkg} *xinfeimd.exe\n`);

  await execFileAsync("powershell", [
    "-NoProfile", "-Command",
    "Compress-Archive -Path $env:STAGING\\* -DestinationPath $env:ZIP -Force",
  ], { env: { ...process.env, STAGING: staging, ZIP: zipPath } });
  const zipHash = sh("sha256sum", [zipPath]).trim().split(/\s+/)[0].replace(/^\\/, "");
  fs.writeFileSync("releases/SHA256SUMS.txt", `${zipHash} *${zipName}\n`);
  console.log(`${zipName} 打包完成（SHA256 ${zipHash.slice(0, 12)}…）`);

  /* ---------- 4) Gitee 发行版 ---------- */
  step(DRY_RUN ? "Gitee 发版（dry-run，只打印不写）" : "Gitee 发版");
  const notes = fs.readFileSync(path.join(staging, "README-PREVIEW.md"), "utf8");
  if (DRY_RUN) {
    console.log(`将创建 Release：tag=${tag} name=${name} prerelease=${!STABLE}`);
    console.log(`将上传附件：${zipName}（${fs.statSync(zipPath).size} bytes）`);
    console.log("发布说明首行：", notes.split("\n")[0]);
    return;
  }

  // 查重：同 tag 已有 Release 时中止，避免覆盖/重复
  const listRes = await fetch(`${API}/repos/${REPO}/releases?access_token=${token}`);
  const releases = await listRes.json();
  if (Array.isArray(releases) && releases.some((r) => r.tag_name === tag)) {
    console.error(`tag ${tag} 已存在 Release，先在 Gitee 上删除或换版本号再发。`);
    process.exit(1);
  }

  const createRes = await fetch(`${API}/repos/${REPO}/releases`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      access_token: token, tag_name: tag, target_commitish: "master",
      name, body: notes, prerelease: String(!STABLE),
    }),
  });
  const created = await createRes.json();
  if (!createRes.ok) throw new Error(`创建 Release 失败: ${createRes.status} ${JSON.stringify(created).slice(0, 300)}`);
  console.log(`Release 创建成功 id=${created.id}`);

  const zipBuf = fs.readFileSync(zipPath);
  const form = new FormData();
  form.append("access_token", token);
  form.append("file", new Blob([zipBuf], { type: "application/zip" }), zipName);
  const upRes = await fetch(`${API}/repos/${REPO}/releases/${created.id}/attach_files`, { method: "POST", body: form });
  const up = await upRes.json();
  if (!upRes.ok) throw new Error(`附件上传失败: ${upRes.status} ${JSON.stringify(up).slice(0, 300)}`);
  console.log(`附件上传成功：${up.browser_download_url ?? zipName}`);

  console.log(`\n完成：https://gitee.com/${REPO}/releases/tag/${tag}`);
}

main().catch((e) => { console.error("发布失败：", e.message); process.exit(1); });
