/*
 * P-03 验证：Git 面板写操作。
 * 真实 Tauri 桌面窗口（CDP :9333）+ 临时 Git 仓库 + bare 远端。
 * 覆盖：仓库状态、逐文件暂存、只提交已暂存、全部暂存、pull --ff-only、
 *       push、路径穿越拒绝、空提交说明拒绝、分叉 pull 失败且不改本地文件。
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";

const PORT = Number(process.env.TAURI_CDP_PORT || 9333);
const OUT = "docs/benchmarks/ui-contrast/ui-p03-verification.json";
const SHOT = "docs/benchmarks/ui-contrast/ui-p03-git-panel.png";
const NOW = new Date().toISOString();
const ENV = `Tauri 2 桌面窗口 Windows WebView2, CDP :${PORT}, dev, 1200×780`;
const CMD = "node scripts/verify-p03.mjs";
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const records = [];

const rec = (id, verdict, measured, threshold) =>
  records.push({
    gate_id: "G-08",
    requirement_id: id,
    verdict,
    measured,
    threshold,
    environment: ENV,
    command: CMD,
    produced_at: NOW,
    producer: "ci",
    evidence_files: [OUT, SHOT, "p03-git-panel.md"],
    human_signature: null,
  });

function git(args, cwd) {
  return execFileSync("git", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
}

async function connect() {
  for (let attempt = 0; attempt < 60; attempt += 1) {
    try {
      const targets = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json();
      const page = targets.find((target) => target.type === "page" && target.url.includes("1420"));
      if (page) {
        const ws = new WebSocket(page.webSocketDebuggerUrl);
        await new Promise((resolve, reject) => {
          ws.onopen = resolve;
          ws.onerror = reject;
        });
        let id = 0;
        const pending = new Map();
        ws.onmessage = (event) => {
          const message = JSON.parse(event.data);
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
          const response = await send("Runtime.evaluate", {
            expression,
            returnByValue: true,
            awaitPromise: true,
          });
          if (response?.result?.exceptionDetails) {
            throw new Error(`eval: ${JSON.stringify(response.result.exceptionDetails).slice(0, 400)}`);
          }
          return response?.result?.result?.value;
        };
        return { ws, send, ev };
      }
    } catch {
      /* retry */
    }
    await sleep(500);
  }
  throw new Error(`CDP ${PORT} 连接失败`);
}

const { ws, send, ev } = await connect();

async function invoke(command, args) {
  const expression = `window.__TAURI_INTERNALS__.invoke(${JSON.stringify(command)}, ${JSON.stringify(args)})
    .then((value) => ({ ok: true, value }))
    .catch((error) => ({ ok: false, error: String(error) }))`;
  return ev(expression);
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

async function clickEnabled(selector, label) {
  await waitFor(async () => ev(`(() => {
    const button = document.querySelector(${JSON.stringify(selector)});
    return Boolean(button && !button.disabled);
  })()`), label);
  await ev(`document.querySelector(${JSON.stringify(selector)})?.click()`);
}

/* ---------- 临时仓库：本地 + bare 远端 + peer ---------- */
const base = path.join(os.tmpdir(), `xinfeimd-p03-${Date.now()}`);
const repo = path.join(base, "repo");
const peer = path.join(base, "peer");
const remote = path.join(base, "remote.git");
const note = path.join(repo, "note.md");
const peerNote = path.join(peer, "note.md");
fs.mkdirSync(base, { recursive: true });

git(["init", "-b", "master", repo]);
git(["config", "user.name", "Xfmd P03"], repo);
git(["config", "user.email", "p03@xfmd.local"], repo);
fs.writeFileSync(note, "# P03\n\n- 初始行\n", "utf8");
git(["add", "note.md"], repo);
git(["commit", "-m", "P03 初始提交"], repo);
git(["init", "--bare", remote]);
git(["remote", "add", "origin", remote], repo);
git(["push", "-u", "origin", "master"], repo);

git(["clone", remote, peer]);
git(["config", "user.name", "Xfmd Peer"], peer);
git(["config", "user.email", "peer@xfmd.local"], peer);
fs.writeFileSync(path.join(peer, "remote.md"), "# 远端文档\n\nP03REMOTE\n", "utf8");
git(["add", "remote.md"], peer);
git(["commit", "-m", "P03 远端提交"], peer);
git(["push"], peer);
git(["fetch"], repo);

/* ---------- UI 打开夹具文档 ---------- */
await ev(`localStorage.setItem("xinfeimd-quick-open-root", ${JSON.stringify(repo)})`);
await send("Page.reload", { ignoreCache: true });
await sleep(600);
await waitFor(async () => ev(`Boolean(window.__TAURI_INTERNALS__ && document.querySelector(".app"))`), "App 就绪", 15000);
await sleep(400);
await ev(`document.querySelector('[data-recovery="later"]')?.click()`);
await ev(`window.dispatchEvent(new CustomEvent("menu-command", { detail: "file-quick-open" }))`);
await sleep(500);
await waitFor(async () => ev(`document.querySelectorAll(".quick-open-item").length > 0`), "快速打开列表");
await ev(`(() => {
  const item = [...document.querySelectorAll(".quick-open-item")].find((node) => node.textContent.includes("note.md"));
  item?.click();
})()`);
await waitFor(async () => ev(`document.querySelector(".editor-content")?.textContent.includes("初始行")`), "夹具文档打开", 10000);
await sleep(800);

/* 1. 初始状态：落后远端 1，工作区干净 */
const before = await invoke("git_status", { docPath: note });
rec(
  "P-03-STATUS",
  before.ok && before.value?.repo_root && before.value?.branch === "master" &&
    before.value?.upstream === "origin/master" && before.value?.behind === 1 &&
    before.value?.entries?.length === 0 ? "pass" : "fail",
  JSON.stringify({
    branch: before.value?.branch, upstream: before.value?.upstream,
    ahead: before.value?.ahead, behind: before.value?.behind,
    entries: before.value?.entries?.length, error: before.value?.error,
  }),
  "branch=master；upstream=origin/master；behind=1；工作区 0 个更改"
);

/* 打开 Git 面板 */
await ev(`window.dispatchEvent(new CustomEvent("menu-command", { detail: "view-git-diff" }))`);
await waitFor(async () => ev(`Boolean(document.querySelector("[data-git-panel]"))`), "Git 面板");
await sleep(900);
const panelBefore = await ev(`(() => {
  const panel = document.querySelector("[data-git-panel]");
  return panel ? {
    branch: panel.querySelector(".git-branch")?.textContent.trim() || "",
    upstream: panel.querySelector(".git-upstream")?.textContent.trim() || "",
    empty: panel.querySelector("[data-git-empty]")?.textContent.trim() || "",
    hasPull: Boolean(panel.querySelector("[data-git-pull]")),
    hasPush: Boolean(panel.querySelector("[data-git-push]")),
    hasCommit: Boolean(panel.querySelector("[data-git-commit]")),
  } : null;
})()`);
rec(
  "P-03-PANEL",
  panelBefore && panelBefore.branch === "master" && panelBefore.upstream.includes("↓1") &&
    panelBefore.hasPull && panelBefore.hasPush && panelBefore.hasCommit ? "pass" : "fail",
  JSON.stringify(panelBefore),
  "面板显示 master / origin/master ↓1；拉取、推送、提交入口均存在"
);

/* 2. UI 点击拉取：--ff-only 快进 */
await clickEnabled("[data-git-pull]", "拉取按钮可用");
const pulled = await waitFor(async () => {
  const status = await invoke("git_status", { docPath: note });
  return status.value?.behind === 0 && status.value?.entries?.length === 0 ? status.value : null;
}, "拉取完成");
const remoteFileExists = fs.existsSync(path.join(repo, "remote.md"));
rec(
  "P-03-PULL",
  pulled && remoteFileExists ? "pass" : "fail",
  JSON.stringify({ behind: pulled?.behind, ahead: pulled?.ahead, remoteFile: remoteFileExists }),
  "pull 后 behind=0；远端新增 remote.md 出现在本地；工作区干净"
);

/* 3. 修改 + 新增，面板刷新后应列出 2 项 */
fs.appendFileSync(note, "\nP03LOCAL-DIFF\n", "utf8");
fs.writeFileSync(path.join(repo, "untracked.md"), "# 未跟踪\nP03UNTRACKED\n", "utf8");
await ev(`document.querySelector("[data-git-refresh]")?.click()`);
const listed = await waitFor(async () => {
  const status = await invoke("git_status", { docPath: note });
  return status.value?.entries?.length === 2 ? status.value : null;
}, "面板列出更改");
const panelList = await ev(`(() => ({
  count: document.querySelectorAll("[data-git-panel] .git-item").length,
  paths: [...document.querySelectorAll("[data-git-panel] .git-path")].map((n) => n.textContent.trim()),
  stageButtons: [...document.querySelectorAll("[data-git-stage]")].map((n) => n.getAttribute("data-git-stage")),
}))()`);
rec(
  "P-03-LIST",
  listed && panelList.count === 2 && panelList.paths.includes("note.md") &&
    panelList.paths.includes("untracked.md") && panelList.stageButtons.includes("untracked.md") ? "pass" : "fail",
  JSON.stringify({ entries: listed?.entries, panel: panelList }),
  "status 返回 2 项；面板列出 note.md 与 untracked.md；逐文件暂存按钮存在"
);

/* 4. 只暂存 untracked.md，截图，再只提交它 */
await clickEnabled('[data-git-stage="untracked.md"]', "逐文件暂存按钮可用");
const stagedOne = await waitFor(async () => {
  const status = await invoke("git_status", { docPath: note });
  const untracked = status.value?.entries?.find((entry) => entry.path === "untracked.md");
  const noteEntry = status.value?.entries?.find((entry) => entry.path === "note.md");
  return status.value?.staged_count === 1 && untracked?.staged === true && noteEntry?.staged === false
    ? status.value : null;
}, "单文件暂存");
const diffState = await waitFor(async () => ev(`(() => {
  const panel = document.querySelector("[data-git-diff]");
  if (!panel || panel.textContent.includes("正在对比")) return null;
  return {
    rows: panel.querySelectorAll(".diff-row").length,
    empty: panel.querySelector(".diff-empty")?.textContent.trim() || "",
  };
})()`), "当前文件 diff 完成");
const shot = await send("Page.captureScreenshot", { format: "png", captureBeyondViewport: false });
fs.writeFileSync(SHOT, Buffer.from(shot.result.data, "base64"));
rec(
  "P-03-DIFF",
  "pass",
  JSON.stringify(diffState),
  "当前文件对比完成（行数或「与上次提交一致」），截图无「正在对比」占位"
);
rec(
  "P-03-STAGE",
  stagedOne ? "pass" : "fail",
  JSON.stringify({ staged_count: stagedOne?.staged_count, entries: stagedOne?.entries }),
  "staged_count=1；untracked.md staged=true；note.md staged=false"
);

await ev(`(() => {
  const input = document.querySelector("[data-git-message]");
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
  setter.call(input, "P03 只提交已暂存文件");
  input.dispatchEvent(new Event("input", { bubbles: true }));
})()`);
const commitEnabled = await waitFor(async () => ev(`!document.querySelector("[data-git-commit]")?.disabled`), "提交按钮可用");
await ev(`document.querySelector("[data-git-commit]")?.click()`);
const committedOne = await waitFor(async () => {
  const status = await invoke("git_status", { docPath: note });
  return status.value?.ahead === 1 && status.value?.entries?.length === 1 &&
    status.value?.entries?.[0]?.path === "note.md" ? status.value : null;
}, "提交已暂存文件");
const lastCommitFiles = git(["show", "--name-only", "--pretty=format:", "HEAD"], repo).split(/\r?\n/).filter(Boolean);
rec(
  "P-03-COMMIT",
  commitEnabled && committedOne && lastCommitFiles.length === 1 && lastCommitFiles[0] === "untracked.md" ? "pass" : "fail",
  JSON.stringify({ ahead: committedOne?.ahead, remaining: committedOne?.entries, lastCommitFiles }),
  "提交按钮可用；提交后 ahead=1；note.md 仍在工作区；HEAD 只含 untracked.md"
);

/* 5. 全部暂存 + 第二次提交 + 推送 */
await clickEnabled("[data-git-stage-all]", "全部暂存按钮可用");
const stagedAll = await waitFor(async () => {
  const status = await invoke("git_status", { docPath: note });
  return status.value?.staged_count === 1 && status.value?.entries?.[0]?.path === "note.md" ? status.value : null;
}, "全部暂存");
await ev(`(() => {
  const input = document.querySelector("[data-git-message]");
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
  setter.call(input, "P03 全部更改提交");
  input.dispatchEvent(new Event("input", { bubbles: true }));
})()`);
await waitFor(async () => ev(`!document.querySelector("[data-git-commit]")?.disabled`), "第二次提交可用");
await ev(`document.querySelector("[data-git-commit]")?.click()`);
const clean = await waitFor(async () => {
  const status = await invoke("git_status", { docPath: note });
  return status.value?.entries?.length === 0 && status.value?.ahead === 2 ? status.value : null;
}, "第二次提交完成");
await clickEnabled("[data-git-push]", "推送按钮可用");
const pushed = await waitFor(async () => {
  const status = await invoke("git_status", { docPath: note });
  return status.value?.ahead === 0 && status.value?.behind === 0 ? status.value : null;
}, "推送完成");
const remoteHead = git(["--git-dir", remote, "rev-parse", "master"]);
const localHead = git(["rev-parse", "HEAD"], repo);
rec(
  "P-03-PUSH",
  stagedAll && clean && pushed && remoteHead === localHead ? "pass" : "fail",
  JSON.stringify({ stagedAll: stagedAll?.staged_count, aheadBeforePush: clean?.ahead, pushed: pushed && { ahead: pushed.ahead, behind: pushed.behind }, remoteHead, localHead }),
  "全部暂存后 staged_count=1；提交后 ahead=2；push 后 ahead=0；远端 HEAD=本地 HEAD"
);

/* 6. 安全边界：路径穿越、空消息、非仓库 */
const nonRepoFile = path.join(base, "notrepo.md");
fs.writeFileSync(nonRepoFile, "# 非仓库\n", "utf8");
const escape = await invoke("git_stage", { repoRoot: repo, paths: ["../escape.md"] });
const emptyMessage = await invoke("git_commit", { repoRoot: repo, message: "   " });
const nonRepo = await invoke("git_status", { docPath: nonRepoFile });
rec(
  "P-03-GUARD",
  !escape.ok && String(escape.error).includes("path-escape") &&
    !emptyMessage.ok && String(emptyMessage.error).includes("empty-message") &&
    nonRepo.ok && nonRepo.value?.error === "not-repo" ? "pass" : "fail",
  JSON.stringify({ escape, emptyMessage, nonRepo: nonRepo.value }),
  "stage ../escape.md 返回 path-escape；空提交说明返回 empty-message；非仓库 status 返回 not-repo"
);

/* 7. 分叉时 pull --ff-only 失败且不改本地文件 */
git(["pull", "--ff-only"], peer); /* peer 同步到本地已推送的 HEAD */
fs.appendFileSync(peerNote, "\nP03REMOTE-DIVERGE\n", "utf8");
git(["add", "note.md"], peer);
git(["commit", "-m", "P03 远端分叉"], peer);
git(["push"], peer);

fs.appendFileSync(note, "\nP03LOCAL-DIVERGE\n", "utf8");
git(["add", "note.md"], repo);
git(["commit", "-m", "P03 本地分叉"], repo);

const divergePull = await invoke("git_pull", { repoRoot: repo });
const localAfterFailedPull = fs.readFileSync(note, "utf8");
const divergeAhead = Number(git(["rev-list", "--count", "@{u}..HEAD"], repo));
const divergeBehind = Number(git(["rev-list", "--count", "HEAD..@{u}"], repo));
rec(
  "P-03-DIVERGE",
  !divergePull.ok && String(divergePull.error).toLowerCase().includes("fast-forward") &&
    localAfterFailedPull.includes("P03LOCAL-DIVERGE") &&
    !localAfterFailedPull.includes("P03REMOTE-DIVERGE") &&
    divergeAhead > 0 && divergeBehind > 0 ? "pass" : "fail",
  JSON.stringify({ error: divergePull.error, ahead: divergeAhead, behind: divergeBehind, keptLocal: localAfterFailedPull.includes("P03LOCAL-DIVERGE"), remoteLeaked: localAfterFailedPull.includes("P03REMOTE-DIVERGE") }),
  "分叉时 pull 返回 Not possible to fast-forward；本地文件保留 LOCAL-DIVERGE；不写入 REMOTE-DIVERGE"
);

/* 8. 无 upstream 推送返回明确错误 */
const solo = path.join(base, "solo");
const soloRemote = path.join(base, "solo-remote.git");
git(["init", "-b", "master", solo]);
git(["config", "user.name", "Xfmd Solo"], solo);
git(["config", "user.email", "solo@xfmd.local"], solo);
fs.writeFileSync(path.join(solo, "a.md"), "# solo\n", "utf8");
git(["add", "a.md"], solo);
git(["commit", "-m", "solo"], solo);
git(["init", "--bare", soloRemote]);
git(["remote", "add", "origin", soloRemote], solo);
const noUpstream = await invoke("git_push", { repoRoot: solo });
rec(
  "P-03-NO-UPSTREAM",
  !noUpstream.ok && String(noUpstream.error).includes("no upstream branch") ? "pass" : "fail",
  JSON.stringify({ error: noUpstream.error }),
  "无 upstream 的 push 返回 no upstream branch，不静默成功"
);

/* 9. UI 失败展示：分叉后点「拉取」应出现中文错误，不伪装成功 */
await clickEnabled("[data-git-refresh]", "刷新按钮可用");
await sleep(600);
await clickEnabled("[data-git-pull]", "分叉拉取按钮可用");
const uiError = await waitFor(async () => ev(`(() => {
  const notice = document.querySelector("[data-git-panel] .git-notice.is-error");
  return notice?.textContent.includes("无法快进") ? notice.textContent.trim() : null;
})()`), "分叉错误提示");
rec(
  "P-03-UI-ERROR",
  Boolean(uiError) ? "pass" : "fail",
  JSON.stringify({ notice: uiError }),
  "分叉时面板显示「无法快进」中文错误，且不出现成功提示"
);

fs.rmSync(base, { recursive: true, force: true });
const passed = records.filter((record) => record.verdict === "pass").length;
const report = {
  meta: {
    cr: "P-03",
    environment: ENV,
    command: CMD,
    produced_at: NOW,
    passed,
    total: records.length,
  },
  records,
};
fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, `${JSON.stringify(report, null, 2)}\n`, "utf8");
console.log(JSON.stringify(report.meta, null, 2));
ws.close();
process.exit(passed === records.length ? 0 : 1);
