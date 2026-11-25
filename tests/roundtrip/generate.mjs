/**
 * Round-Trip 样本集生成器（F-08 / G-09）
 *
 * 生成 100 个覆盖 Typora/Milkdown 全语法与边界的 .md 样本，
 * 供 verify-roundtrip.mjs 在真实 Tauri 桌面窗口做 原文 → 文档模型 → 序列化回原文 的往返验证。
 *
 * 覆盖维度（PRD F-08）：标题、段落空行、强调、嵌套列表、任务列表、引用/Alert、
 * 代码块、链接图片、表格、中文/特殊字符、混合格式、异常/残缺语法。
 * 样本一旦生成即固定，verify 脚本只读不改；如需调整样本须重跑本生成器并升 report 版本。
 */
import fs from "node:fs";
import path from "node:path";

const DIR = path.resolve(import.meta.dirname);
const samples = [];

const add = (name, body) => samples.push({ name, body: body.trim() + "\n" });

/* ── 01-12 标题（ATX / Setext / 多级 / 中文 / 特殊字符） ── */
add("01-h1", "# 一级标题\n\n正文段落。\n");
add("02-h2-h6", "## 二级\n\n### 三级\n\n#### 四级\n\n##### 五级\n\n###### 六级\n");
add("03-setext", "一级 Setext\n===========\n\n二级 Setext\n-----------\n");
add("04-heading-mixed", "# H1\ntext\n## H2\n\n### H3\n###### H6\n");
add("05-heading-zh", "# 中文标题：标点与全角（）【】\n\n段落里的中文，含逗号、句号。\n");
add("06-heading-esc", "# 标题 #\n\n## 带 # 号的 ## 标题\n");
add("07-heading-inline", "# 标题带 **粗体** 与 `code`\n");
add("08-heading-trailing", "## 尾随空格标题   \n\n正文。\n");
add("09-heading-numbers", "# 1. 编号标题\n## 2.2 小节\n");
add("10-heading-empty-gap", "# H1\n\n\n\n# H2\n");
add("11-heading-emoji", "# 🚀 标题 emoji 🎉\n\n内容 ✅。\n");
add("12-heading-url", "# 标题 https://example.com/path\n");

/* ── 13-24 段落与空行 ── */
add("13-paragraph-single", "单行段落。\n");
add("14-paragraph-multi", "第一段第一行。\n第一段第二行。\n\n第二段。\n");
add("15-paragraph-blank", "A\n\n\n\nB\n");
add("16-paragraph-long", "这是一段很长的中文段落，".repeat(12) + "\n");
add("17-paragraph-leading-space", "  行首两空格（不是代码块）。\n\n正文。\n");
add("18-paragraph-tabs", "含\t制表符\t的段落。\n");
add("19-paragraph-special", "特殊字符：< > & \" ' \\ / | ~ ^ ` * _ [ ] ( ) { }\n");
add("20-paragraph-zh-punct", "中文标点：，。！？；：、（）《》「」『』……——\n");
add("21-paragraph-latin", "Lorem ipsum dolor sit amet, consectetur adipiscing elit.\n");
add("22-paragraph-mixed", "中文 English 混排 123 数字 ④ 圈码 ½ 分数。\n");
add("23-paragraph-backslash", "反斜杠转义：\\*不是斜体\\* \\[不是链接\\]\n");
add("24-paragraph-html", "行内 <span>HTML</span> 与 <br/> 标签。\n");

/* ── 25-36 强调与行内标记 ── */
add("25-bold", "**粗体** 和 __双下划线粗体__。\n");
add("26-italic", "*斜体* 和 _单下划线斜体_。\n");
add("27-bold-italic", "***粗斜体*** 和 ___双下划线粗斜体___。\n");
add("28-strikethrough", "~~删除线~~ 文本。\n");
add("29-inline-code", "行内代码 `const x = 1;` 与 ``包含 ` 反引号``。\n");
add("30-underline", "<u>下划线</u> 自定义标记。\n");
add("31-highlight", "==高亮== 自定义标记。\n");
add("32-inline-mixed", "**粗** + *斜* + ~~删~~ + `码` 混合。\n");
add("33-nested-emphasis", "**粗体里 *斜体* 结束**。\n");
add("34-emphasis-zh", "中文**粗体**中文*斜体*中文。\n");
add("35-code-special", "`a*b_c#[]()` 代码内特殊字符原样。\n");
add("36-emphasis-esc", "\\*字面星号\\* 与 \\_字面下划线\\_。\n");

/* ── 37-50 列表（嵌套 / 有序 / 任务 / 混合） ── */
add("37-ul-basic", "- 苹果\n- 香蕉\n- 橘子\n");
add("38-ul-star", "* 星号无序\n* 第二项\n");
add("39-ul-plus", "+ 加号无序\n+ 第二项\n");
add("40-ol-basic", "1. 第一\n2. 第二\n3. 第三\n");
add("41-ol-start", "3. 从三开始\n4. 第四\n");
add("42-ul-nested", "- 父项\n  - 子项一\n  - 子项二\n    - 孙项\n- 父项二\n");
add("43-ol-nested", "1. 第一\n   1. 子一\n   2. 子二\n2. 第二\n");
add("44-list-mixed", "- 无序\n  1. 有序子项\n  2. 有序子项\n- 无序二\n");
add("45-task-list", "- [x] 已完成\n- [ ] 未完成\n- [x] 中文任务\n");
add("46-task-nested", "- [ ] 父任务\n  - [x] 子任务\n  - [ ] 子任务二\n");
add("47-list-paragraph", "- 第一项\n\n  第二段落（缩进）。\n\n- 第二项\n");
add("48-list-code", "- 项目\n\n  ```js\n  const a = 1;\n  ```\n\n- 下一项\n");
add("49-list-emphasis", "- **粗体项**\n- *斜体项*\n- `代码项`\n");
add("50-list-long", Array.from({ length: 15 }, (_, i) => `- 列表项 ${i + 1} 内容`).join("\n") + "\n");

/* ── 51-62 引用与 Alert ── */
add("51-quote-single", "> 单行引用。\n");
add("52-quote-multi", "> 第一段。\n> 第二段。\n\n> 另一个引用。\n");
add("53-quote-nested", "> 外层\n> > 内层\n> > 继续\n");
add("54-quote-mixed", "> 引用带 **粗体** 与 `code`。\n>\n> - 列表项\n> - 列表项二\n");
add("55-alert-note", "> [!NOTE]\n> 这是一条提示。\n");
add("56-alert-tip", "> [!TIP]\n> 小技巧内容。\n");
add("57-alert-important", "> [!IMPORTANT]\n> 重要信息。\n");
add("58-alert-warning", "> [!WARNING]\n> 警告内容。\n");
add("59-alert-caution", "> [!CAUTION]\n> 谨慎操作。\n");
add("60-alert-five", "> [!NOTE]\n> A\n\n> [!TIP]\n> B\n\n> [!IMPORTANT]\n> C\n\n> [!WARNING]\n> D\n\n> [!CAUTION]\n> E\n");
add("61-alert-escape", "> \\[!NOTE]\n> 转义形式不应被识别为 Alert。\n");
add("62-quote-heading", "> # 引用里的标题\n> 正文。\n");

/* ── 63-74 代码块 ── */
add("63-code-js", "```js\nconst x = 1;\nconsole.log(x);\n```\n");
add("64-code-ts", "```typescript\nconst n: number = 42;\n```\n");
add("65-code-python", "```python\ndef hello():\n    print('hi')\n```\n");
add("66-code-nolang", "```\n无语言标记的代码块\n第二行\n```\n");
add("67-code-json", "```json\n{\"a\": 1, \"b\": [2, 3]}\n```\n");
add("68-code-special", "```\n特殊字符 < > & * _ # [ ] ` ~ |\n```\n");
add("69-code-math", "```math\nE = mc^2\n```\n");
add("70-code-backtick", "````\n里面有三反引号 ```\n````\n");
add("71-code-multiple", "```js\na=1\n```\n\n```py\nb=2\n```\n");
add("72-code-indented", "    缩进代码块\n    第二行\n");
add("73-code-html", "```html\n<div class=\"x\">hi</div>\n```\n");
add("74-code-empty", "```\n```\n");

/* ── 75-86 链接与图片 ── */
add("75-link-inline", "[示例链接](https://example.com)\n");
add("76-link-title", "[带标题](https://example.com \"标题\")\n");
add("77-link-zh", "[中文链接](https://例子.测试)\n");
add("78-link-autolink", "<https://example.com>\n");
add("79-link-email", "<user@example.com>\n");
add("80-link-ref", "[参考链接][ref]\n\n[ref]: https://example.com\n");
add("81-link-collapsed", "[参考][]\n\n[参考]: https://example.com\n");
add("82-link-image", "![替代文字](https://example.com/a.png)\n");
add("83-image-title", "![图](https://example.com/a.png \"图标题\")\n");
add("84-link-in-list", "- [链接一](https://a.com)\n- [链接二](https://b.com)\n");
add("85-link-emphasis", "[**粗体链接**](https://example.com)\n");
add("86-link-bare", "裸 URL：https://example.com/path?q=1&x=2\n");

/* ── 87-96 表格 ── */
add("87-table-basic", "| A | B |\n| --- | --- |\n| 1 | 2 |\n");
add("88-table-align", "| 左 | 中 | 右 |\n| :--- | :---: | ---: |\n| a | b | c |\n");
add("89-table-nocell-pad", "A|B\n---|---\n1|2\n");
add("90-table-empty-cell", "| A | B |\n| --- | --- |\n|   | 2 |\n");
add("91-table-inline", "| 粗 | 码 |\n| --- | --- |\n| **b** | `c` |\n");
add("92-table-zh", "| 列一 | 列二 |\n| --- | --- |\n| 中 | 文 |\n");
add("93-table-multirow", "| A | B |\n| --- | --- |\n| 1 | 2 |\n| 3 | 4 |\n| 5 | 6 |\n");
add("94-table-link", "| 链接 | 值 |\n| --- | --- |\n| [a](https://a.com) | 1 |\n");
add("95-table-escape", "| A | B |\n| --- | --- |\n| a\\|b | c |\n");
add("96-table-task", "| 任务 | 状态 |\n| --- | --- |\n| 一 | [x] |\n");

/* ── 97-100 边界 / 异常 / 混合 / 大段 ── */
add("97-mixed-all", "# 综合标题\n\n段落 **粗体** 与 [链接](https://x.com)。\n\n- 列表\n  - 嵌套\n\n> [!NOTE]\n> 提示\n\n```js\nconst a = 1;\n```\n\n| A | B |\n| --- | --- |\n| 1 | 2 |\n");
add("98-malformed", "**未闭合粗体\n\n- 列表无内容\n\n[坏链接](\n\n> 引用\n无标记的第二行\n");
add("99-boundary", "---\n\n***\n\n___\n\n段落前后分隔线。\n");
add("100-large-mixed", Array.from({ length: 20 }, (_, i) =>
  `## 第 ${i + 1} 节\n\n这是第 ${i + 1} 节的正文，含 **粗体**、*斜体*、\`代码\` 与 [链接](https://x.com/${i + 1})。\n\n- 项目 ${i + 1}\n- 项目 ${i + 2}\n`
).join("\n"));

/* ── 写出 ── */
if (samples.length !== 100) {
  console.error(`样本数应为 100，实际 ${samples.length}`);
  process.exit(1);
}
for (const { name, body } of samples) {
  fs.writeFileSync(path.join(DIR, name + ".md"), body, "utf8");
}
console.log(`生成 ${samples.length} 个 Round-Trip 样本 → ${DIR}`);
