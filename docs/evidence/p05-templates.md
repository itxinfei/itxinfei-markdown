# P-05 模板系统

- 日期：2026-11-29
- 环境：Windows 本地，Tauri 2 真实窗口（WebView2），1200×780，CDP `:9333`，dev
- 命令：`cargo test --lib templates`；`node scripts/verify-p05.mjs`；`pnpm build`；`pnpm gates:ui`
- 结论：Rust **2/2 pass**，真实窗口 **5/5 pass**，构建与 G-06 通过；人工验收待签字。

## 1. 范围

P-05 模板始终是普通 Markdown，不引入私有格式：

1. 模板存应用配置目录 `templates/<名称>.md`，首次访问写入「会议纪要 / 周报 / 技术方案」3 个默认模板。
2. 保存、导入、导出均为 `.md` 文件；单模板上限 1MB。
3. 名称过滤路径分隔符与 Windows 非法字符；保存同名文件为显式覆盖。
4. 「编辑 → 插入模板…」打开模板面板；列表可载入、插入、导出，编辑器可改正文后保存。
5. 插入把 Markdown 追加到当前文档末尾，交给编辑器正常序列化；不做私有节点。

## 2. 实现

### Rust `src-tauri/src/templates.rs`

- `list_templates(app)`：确保目录存在；首次创建时写 3 个默认模板；返回 `id / name / body`。
- `save_template(app, name, body)`：校验名称与 1MB 上限，写 `<名称>.md` 并回读。
- `import_template(app, path?)`：`path` 为空时弹系统文件对话框；否则直接读入，自动化可绕过对话框。
- `export_template(app, id, path?)`：`path` 为空时弹保存对话框；否则直接写出。
- 名称清洗：拒绝空名、`/ \ ..`、`< > : " | ? *`；`.md` 后缀只补一次。
- 注册 4 个 Tauri 命令；原生「编辑」菜单增加 `edit-insert-template`「插入模板…」。

### 前端

- `src/components/TemplatePicker.vue`：540px 模态，模板列表、插入/导出、名称与正文编辑、导入、保存。
- `src/App.vue`：菜单命令打开面板；`insertTemplate` 读取当前编辑器 Markdown，追加模板正文后写回。
- 全部样式使用既有 token；无新色值、无裸间距。

## 3. 验证

### Rust 单测

`cargo test --lib templates`：2/2 pass。

1. `rejects_path_and_invalid_names`：空名、路径分隔符、`..`、Windows 非法字符均拒绝。
2. `appends_markdown_extension_once`：`周报` / `周报.md` / ` 方案.MD ` 均归一为单个 `.md`。

### 真实窗口

`node scripts/verify-p05.mjs`：5/5 pass。

| 断言 | 实测 | 结果 |
| --- | --- | --- |
| P-05-DEFAULTS | 列表含会议纪要/周报/技术方案；3 个 `.md` 落在 `%APPDATA%\com.xinfeimd.app\templates` | pass |
| P-05-SAVE | 返回值与磁盘内容均与输入逐字一致 | pass |
| P-05-EXPORT | 导出的 `.md` 与模板正文逐字一致 | pass |
| P-05-IMPORT | 导入 `.md` 后列表可见；再导出内容不变（往返无损） | pass |
| P-05-INSERT | 面板列出 ≥4 模板；选中载入逐字一致；插入后编辑器出现 `TEMPLATE-BODY` | pass |

### 构建 / 门禁

- `pnpm build`：418 modules，JS `1,154.86 kB`、CSS `101.77 kB`，通过。
- `pnpm gates:ui`：PASS 4 / FAIL 0；G-06 PASS。

## 4. 已知边界

1. 插入位置为当前文档末尾，不是光标处；后续可接 ProseMirror 光标插入。
2. 保存同名模板直接覆盖，不弹二次确认。
3. 没有模板删除入口；配置文件可由用户自行管理。
4. 不支持变量占位/日期替换，模板就是静态 Markdown。
5. 导入/导出对话框依赖本机系统窗口；自动化验证使用显式 `path` 参数。
6. 人工验收未签字，`human_signature` 仍为 `null`。
