import fs from "node:fs";
import path from "node:path";
const dir = path.resolve(import.meta.dirname, "..", "docs", "benchmarks", "tree-fixture", "large-corpus");
fs.mkdirSync(dir, { recursive: true });
const parts = ["# 五万字大文档内存采集夹具\n\n"];
for (let i = 1; i <= 250; i += 1) {
  parts.push(`## 第 ${i} 节\n\n`);
  for (let j = 0; j < 8; j += 1) {
    parts.push(`这是第 ${i} 节第 ${j + 1} 段。中文正文内容用于内存压力测试，`.concat("段落填充文本用于模拟真实写作场景，".repeat(5), `**粗体**与[链接](https://example.com/${i})。\n\n`));
  }
  parts.push(`- 列表项一\n- 列表项二\n- 列表项三\n\n\`\`\`js\nconst section = ${i};\n\`\`\`\n\n`);
}
const md = parts.join("");
fs.writeFileSync(path.join(dir, "large-doc.md"), md, "utf8");
console.log("chars =", md.length, "≈", Math.round(md.length / 10000), "万字");
console.log("path =", path.join(dir, "large-doc.md"));
