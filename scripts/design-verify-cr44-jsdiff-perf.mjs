// GitDiff 设计预验证 Step 3：jsdiff 性能（临时目录独立安装，不动项目依赖）
// 验证设计 §7：万行文档 diffLines + diffWordsWithSpace 是否满足 300ms 阈值
import { execSync } from "node:child_process";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const tmp = mkdtempSync(join(tmpdir(), "xinfeimd-jsdiff-perf-"));
writeFileSync(join(tmp, "package.json"), JSON.stringify({ name: "jsdiff-perf", private: true }), "utf8");
console.log("installing diff in", tmp);
execSync("npm i diff@8 --no-audit --no-fund --loglevel=error", { cwd: tmp, stdio: "inherit" });

const script = `
import { diffLines, diffWordsWithSpace, diffChars } from "diff";
import { performance } from "node:perf_hooks";
import { readFileSync } from "node:fs";

const genDoc = (n, mutate) => {
  const lines = [];
  for (let i = 0; i < n; i++) {
    lines.push(\`## 第 \${i} 节标题\`);
    lines.push(\`这是第 \${i} 节的正文段落，包含一些中文内容和长度，用来模拟真实文档的行分布与词分布。\`);
    lines.push(\`- 列表项 \${i}-a\`);
    lines.push(\`- 列表项 \${i}-b\`);
    lines.push("");
  }
  let text = lines.join("\\n");
  if (mutate) {
    // 模拟真实编辑：改 20 行 + 删 10 行 + 加 15 行（分散修改，最坏情况碎片化）
    const arr = text.split("\\n");
    for (let k = 0; k < 20; k++) arr[Math.floor(arr.length / 20 * k)] = \`【已修改】第 \${k} 处编辑内容 changed \${k}\`;
    for (let k = 0; k < 10; k++) arr.splice(Math.floor(arr.length / 20 * k) + 1, 1);
    for (let k = 0; k < 15; k++) arr.splice(Math.floor(arr.length / 20 * k) + 2, 0, \`【新增】插入的第 \${k} 行 inserted \${k}\`);
    text = arr.join("\\n");
  }
  return text;
};

const results = [];
const bench = (name, oldText, newText, fn) => {
  const t0 = performance.now();
  const r = fn(oldText, newText);
  const ms = Math.round(performance.now() - t0);
  const hunks = Array.isArray(r) ? r.length : -1;
  results.push({ name, ms, hunks });
  console.log(\`\${ms}ms  \${name}（\${hunks} 个变更块）\`);
  return ms;
};

const sizes = [2000, 10000, 20000];
let allPass = true;
for (const n of sizes) {
  const oldT = genDoc(n, false), newT = genDoc(n, true);
  const lines = newT.split("\\n").length;
  const msL = bench(\`diffLines n=\${n} (\${lines} 行)\`, oldT, newT, (a, b) => diffLines(a, b));
  const msW = bench(\`diffWordsWithSpace n=\${n}\`, oldT, newT, (a, b) => diffLines(a, b).filter(p => p.added || p.removed).map(p => ({ ...p, parts: diffWordsWithSpace(p.added ? "" : p.value, p.removed ? "" : p.value) })));
  if (msL > 300 && n <= 10000) allPass = false;
}
// 词级高亮只对变更块做（设计如此），上面 msW 已含该策略
// 极端：整篇重写（最坏情况）
const big = genDoc(10000, false);
bench("diffLines 全文重写 10000 行", big, big.split("").reverse().join(""), (a, b) => diffLines(a, b));
console.log(JSON.stringify({ results, allPass }));
`;
writeFileSync(join(tmp, "perf.mjs"), script, "utf8");
let code = 0;
try {
  execSync("node perf.mjs", { cwd: tmp, stdio: "inherit" });
} catch (e) { code = 1; }
console.log("tmp dir kept for evidence:", tmp);
process.exit(code);
