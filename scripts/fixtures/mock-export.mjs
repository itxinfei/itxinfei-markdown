/* CR-53 验证夹具：模拟自定义导出命令。读取 --out <path>，写出确定性内容并以 0 退出。
   由 verify-cr53.mjs 经 run_custom_export 的独立 argv 调用（无 shell）。 */
import fs from "node:fs";

const args = process.argv.slice(2);
const outIndex = args.indexOf("--out");
if (outIndex < 0 || !args[outIndex + 1]) {
  console.error("缺少 --out");
  process.exit(2);
}
const out = args[outIndex + 1];
fs.mkdirSync(out.substring(0, Math.max(out.lastIndexOf("/"), out.lastIndexOf("\\"))), { recursive: true });
fs.writeFileSync(out, `# mock export\n\n由 CR-53 自定义导出夹具生成。\n`, "utf8");
console.log(`已写出 ${out}`);
