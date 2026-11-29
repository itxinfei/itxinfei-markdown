# CR-93～CR-96：导出完整性 / Mermaid / 主题导入 / 拼写检查

日期：2026-11-29
载体：真实 Tauri 2 桌面窗口（Windows WebView2，`pnpm tauri dev`，CDP `:9333`）
基线：CR-96，门禁 `pnpm gates:ui` = PASS 4 / FAIL 0 / SKIP 11

## 结论

| CR | 能力 | 真机结果 | 证据 |
|---|---|---|---|
| CR-93 | 导出克隆实时 DOM，内联 CSS 与本地图片 | 9/9 | `docs/benchmarks/ui-contrast/ui-cr93-export.json`、`ui-cr93-rich-doc.png` |
| CR-94 | Mermaid 11.13 六类图、源码折叠、错误降级、导出 SVG | 7/7 | `ui-cr94-mermaid.json`、`ui-cr94-mermaid.png`、`ui-cr94-mermaid-error.png` |
| CR-95 | 用户自备 Typora `.css` 导入与作用域隔离 | 11/11 | `ui-cr95-theme-import.json`、`ui-cr95-theme-editor.png`、`ui-cr95-theme-prefs.png` |
| CR-96 | 英文拼写检查（离线词表）、中文跳过、开关即时 | 5/5 | `ui-cr96-spellcheck.json`、`ui-cr96-spellcheck-on.png`、`ui-cr96-spellcheck-off.png` |

## 关键实现

- **导出**：不再用 `DOMSerializer` 重建语义 HTML，直接克隆当前 `.ProseMirror`，保留表格、任务 `data-checked`、highlight.js、KaTeX、GitHub Alert；剔除语言选择器/隐藏源码/contenteditable/选中节点/拼写波浪线；`read_image_data_url` 将本地图片转 data URL，单文件 20MB。
- **Mermaid**：固定 `mermaid@11.13.0`；` ```mermaid ` 块 widget 预览、源码折叠，点击预览恢复源码；主线程动态加载并串行 `render`，`securityLevel=strict`；缓存按「主题+源码」32 条。
- **主题导入**：Rust `import_theme_css` 只接受 `.css`/1MB；前端 CSSOM 逐条重绑 `.editor-content`，并把 Typora `#write`、`body/:root`、`.md-fences`、`.md-table` 映射到 `.ProseMirror` / `.editor-content` / `pre` / `table`；导入即替换自定义 CSS 并回默认预设，chrome 背景不变。
- **拼写检查**：`an-array-of-english-words@2.0.0`（MIT）进 Worker；只收 ASCII 英文词，跳过 code/math/link 与全大写缩写；`Decoration` 波浪线，导出剔除 `.spell-error`。

## 已知边界（不伪造通过）

1. **Mermaid Worker 不做 `mermaid.parse`**：Web Worker 无 DOM，Mermaid 解析链会调用 DOMPurify 并抛 `addHook/sanitize is not a function`。Worker 改为图类型白名单 + 括号/引号配平门禁，真正解析与 SVG 渲染在主线程 `mermaid.render`。功能结果已验，但「Worker 内解析」这一实现口径与 PRD 原文不同，需后续裁决是否改写或引入 DOM shim。
2. **系统拼写词典缺失**：本机 `C:\Windows\Globalization\ELS\SpellDictionaries` 只有中文 Lex，没有英文词典；WebView2 原生 `spellcheck=true` 实测红色像素为 0。因此关闭原生属性，改用离线词表。词表只做英文精确匹配，不处理词形变化与专名，属于可用的离线兜底，不改写 PRD 的「系统能力」目标。
3. 导出覆盖现有 7 类内容；mention 源码尚未实现，未作为本批被测对象。Mermaid 导出验证 6 个成功图 + 1 个错误块，不宣称 F-10 全图类型全集完成。

## 复跑

```powershell
$env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS='--remote-debugging-port=9333'
pnpm tauri dev
# 另一个终端
node scripts/verify-export-rich.mjs
node scripts/verify-mermaid.mjs
node scripts/verify-theme-import.mjs
node scripts/verify-spellcheck.mjs
```
