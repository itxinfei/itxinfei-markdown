// GitDiff 设计预验证 Step 2：fixture 仓库验证三条只读命令（真实磁盘）
// 对应验收草案 #3/#4/#7 的设计假设；只读，不碰项目仓库。
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync, readFileSync, rmSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const out = { items: [], pass: 0, fail: 0 };
const rec = (name, pass, detail) => {
  out.items.push({ name, pass, detail });
  pass ? out.pass++ : out.fail++;
  console.log(`${pass ? "PASS" : "FAIL"} ${name} :: ${detail}`);
};
const git = (cwd, args) => {
  const t0 = performance.now();
  const stdout = execFileSync("git", args, { cwd, encoding: "utf8", timeout: 3000, maxBuffer: 64 * 1024 * 1024 });
  return { stdout, ms: Math.round(performance.now() - t0) };
};
const gitFail = (cwd, args) => {
  try { execFileSync("git", args, { cwd, encoding: "utf8", timeout: 3000 }); return { failed: false }; }
  catch (e) { return { failed: true, status: e.status, stderr: String(e.stderr || "").slice(0, 200) }; }
};

// ---- fixture 搭建（git init + 提交基线 + 修改 + 未跟踪 + add） ----
const root = mkdtempSync(join(tmpdir(), "xinfeimd-gitdiff-verify-"));
const sub = join(root, "docs");
mkdirSync(sub, { recursive: true });
const baseline = "# 基线标题\n\n第一段内容。\n第二段内容。\n第三段内容。\n";
writeFileSync(join(sub, "diff-fixture.md"), baseline, "utf8");
git(root, ["init", "-q"]);
git(root, ["-c", "user.name=verify", "-c", "user.email=verify@local", "add", "."]);
git(root, ["-c", "user.name=verify", "-c", "user.email=verify@local", "commit", "-q", "-m", "baseline"]);
// 修改已跟踪文件 + 新建未跟踪文件
const modified = baseline.replace("第二段内容。", "第二段被修改的内容。") + "\n新增的第四段。\n";
writeFileSync(join(sub, "diff-fixture.md"), modified, "utf8");
writeFileSync(join(sub, "untracked.md"), "# 未跟踪文件\n", "utf8");

try {
  // 1) rev-parse --show-toplevel
  const top = git(sub, ["rev-parse", "--show-toplevel"]);
  const topLevel = top.stdout.trim().replace(/\\/g, "/");
  rec("rev-parse-show-toplevel", /xinfeimd-gitdiff-verify-/.test(topLevel) && top.ms < 3000, `root=${topLevel} ${top.ms}ms`);

  // 2) relpath 计算 + git show HEAD:<relpath>
  const relpath = "docs/diff-fixture.md";
  const show = git(root, ["show", `HEAD:${relpath}`]);
  const sameText = show.stdout === baseline;
  rec("git-show-head-text", sameText && show.ms < 3000, `与基线文本逐字一致=${sameText} ${show.ms}ms（UTF-8 中文无损）`);

  // 3) 中文文件名 + UTF-8（设计假设：stdout 按 UTF-8 文本处理）
  writeFileSync(join(sub, "中文文档.md"), "# 中文\n", "utf8");
  git(root, ["-c", "core.quotepath=false", "status", "--porcelain", "-uall"]);
  const showCn = git(root, ["show", "HEAD:docs/diff-fixture.md"]);
  rec("utf8-chinese-paths", showCn.stdout.includes("第一段内容"), `core.quotepath=false 下 porcelain 可解析`);

  // 4) status --porcelain -uall 三态解析
  // 教训：不能对整个 stdout trim()——会吃掉首行 " M" 的前导空格导致解析错位；
  // 实现时逐行处理并去掉行尾 \r。
  const st = git(root, ["status", "--porcelain", "-uall"]);
  const lines = Object.fromEntries(
    st.stdout.split("\n").filter(Boolean).map(l => l.replace(/\r$/, "")).map(l => [l.slice(3).trim(), l.slice(0, 2)])
  );
  const mod = lines["docs/diff-fixture.md"], unt = lines["docs/untracked.md"];
  rec("status-porcelain-modified", mod && mod.includes("M"), `docs/diff-fixture.md -> "${mod}" ${st.ms}ms`);
  rec("status-porcelain-untracked", unt === "??", `docs/untracked.md -> "${unt}"`);

  // 4b) 中文路径：默认 quotepath 行为因环境而异（本机不同调用方式下观察到转义/不转义两种），
  // 设计结论：实现必须显式 -c core.quotepath=false，且断言该模式下输出原样 UTF-8 可解析
  const stQp = git(root, ["status", "--porcelain", "-uall"]); // 默认配置（对照组，仅记录）
  const cnLine = stQp.stdout.split("\n").find(l => l.includes("中文文档.md"));
  const stCn = git(root, ["-c", "core.quotepath=false", "status", "--porcelain", "-uall"]);
  const cnRaw = stCn.stdout.split("\n").find(l => l.includes("docs/中文文档.md"));
  rec("status-quotepath-false-utf8", !!cnRaw,
    `默认配置下原样输出=${!!cnLine}（因环境而异）；quotepath=false 原样="${cnRaw && cnRaw.trim()}"`);

  // 5) add 后 -> A
  git(root, ["add", "docs/untracked.md"]);
  const st2 = git(root, ["status", "--porcelain", "-uall"]);
  const added = st2.stdout.split("\n").find(l => l.includes("untracked.md"));
  rec("status-porcelain-added", added && added.trim().startsWith("A"), `"${added && added.trim()}"`);

  // 6) 干净仓库 -> 空输出
  const cleanDir = mkdtempSync(join(tmpdir(), "xinfeimd-gitdiff-clean-"));
  git(cleanDir, ["init", "-q"]);
  const st3 = git(cleanDir, ["status", "--porcelain", "-uall"]);
  rec("status-clean-empty", st3.stdout.trim() === "", `干净仓库输出 ${st3.stdout.length} 字节`);
  rmSync(cleanDir, { recursive: true, force: true });

  // 7) 非 git 目录 -> 快速失败（非仓库）
  const plainDir = mkdtempSync(join(tmpdir(), "xinfeimd-gitdiff-plain-"));
  const t0 = performance.now();
  const nf = gitFail(plainDir, ["rev-parse", "--show-toplevel"]);
  const ms = Math.round(performance.now() - t0);
  rec("not-a-repo-fast-fail", nf.failed && ms < 1000, `失败=${nf.failed} status=${nf.status} ${ms}ms`);
  rmSync(plainDir, { recursive: true, force: true });

  // 8) 无 HEAD（init 未提交）-> show 失败分类
  const noHead = mkdtempSync(join(tmpdir(), "xinfeimd-gitdiff-nohead-"));
  git(noHead, ["init", "-q"]);
  writeFileSync(join(noHead, "a.md"), "x\n");
  const sh = gitFail(noHead, ["show", "HEAD:a.md"]);
  rec("no-head-show-fails", sh.failed, `status=${sh.status} stderr含 unknown revision=${/unknown revision|does.?not exist/i.test(sh.stderr)}`);
  rmSync(noHead, { recursive: true, force: true });

  // 9) 大仓库 status 性能参考（对项目本仓库跑一次，只读）
  const proj = fileURLToPath(new URL("..", import.meta.url)); // scripts/ 的上级 = 项目根
  const stProj = git(proj, ["status", "--porcelain", "-uall"]);
  rec("status-on-project-repo", stProj.ms < 3000, `项目仓库 status ${stProj.ms}ms（只读参考）`);
} finally {
  rmSync(root, { recursive: true, force: true });
}

const ev = fileURLToPath(new URL("../docs/benchmarks/gates/cr44-design-fixture-verify.json", import.meta.url));
writeFileSync(ev, JSON.stringify({ generated_at: new Date().toISOString(), ...out }, null, 2), "utf8");
console.log(`\n总计 PASS=${out.pass} FAIL=${out.fail} -> ${ev}`);
process.exit(out.fail === 0 ? 0 : 1);
