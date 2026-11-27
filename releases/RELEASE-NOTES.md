# xinfeimd {{TAG}}（{{VERSION}}）

> **性质声明**：这是技术预览版，**不是 V1.0 正式发布版**，未通过项目 G-12 发布总闸。
> 构建来源：`master @ {{COMMIT}}`；构建日期：{{DATE}}；平台：Windows x64。

## 怎么使用

1. 下载 `{{ZIP_NAME}}`，解压到任意目录。
2. 双击 `xinfeimd.exe` 启动。
3. 运行环境：Windows 10/11 x64，需 WebView2 Runtime（Win11 及较新 Win10 通常已内置）。

便携版不写注册表、不创建开始菜单快捷方式；用户配置与草稿写在用户目录。

## 本版亮点

- **偏好设置重排**：右栏统一 160px 标签列，外观 / 编辑 / 导出 / 图片与安全四页 11 行控件左边界完全对齐；外观页首屏不再滚动，切页自动回顶。
- **公式渲染**：行内与块级 KaTeX 公式落地，光标进入公式可回到源码编辑；代码行内 `$...$` 保持原文。
- **菜单闭环**：新增「重新打开已关闭文件」（Ctrl+Shift+T）；视图与主题菜单显示勾选态；无 Pandoc 时「导入」不可用。
- **细节修复**：偏好说明文字行高（12px 字 / 18px 行高）不再互相压字；面板滚动条改为 10px 灰阶；统一 28px 控件与聚焦环。

## 已做的验证

- Release 编译成功：Tauri 2 + Vue 3 + Rust，`opt-level=z` / LTO / strip。
- 真实桌面窗口烟测（见 `release-smoke.json` / `release-smoke.png`）：页面加载、编辑区就绪且可编辑、真实键盘输入被接受、无未捕获异常、无 console error。

## 已知限制（如实登记，未伪造任何通过）

- **G-12 发布总闸仍为 BLOCK，未发 V1.0**：G-05 / G-08 / G-13 未全部通过。本预览版不改变任何判据、阈值或证据。
- 只做最小启动/输入烟测，**未执行 V1.0 全量功能验收与 11 条产品验收**。
- 未生成 NSIS/MSI 安装包：打包工具下载受本机网络代理拦截。如需传统安装包，在可联网环境执行 `pnpm tauri build -b nsis`。

## 文件清单

- `xinfeimd.exe` — 主程序（SHA256：`{{EXE_SHA256}}`）
- `release-smoke.json` / `release-smoke.png` — 真实窗口烟测原始证据
- `SHA256SUMS.txt` — 校验和
- `README-PREVIEW.md` — 本文件

<!-- TEMPLATE-DOCS-END -->
<!-- ↓ 以下内容不会进入发布物，仅供维护者参考 -->

## 模板维护说明

- 发布前只改「本版亮点」；构建来源 / 校验和 / 版本号由 `scripts/release-gitee.mjs` 自动注入，不要手写。
- 发新版流程：① 升版（`src-tauri/tauri.conf.json` 与 `package.json` 的 `"version"`）→ ② 改本模板「本版亮点」→ ③ 提交推送 → ④ 跑 `GITEE_TOKEN=<令牌> node scripts/release-gitee.mjs`。
- 可选参数：`--skip-build`（复用现有 exe）、`--skip-smoke`（跳过烟测，不推荐）、`--dry-run`（不真正发版）、`--stable`（正式版标记；门禁未过前不要用）。
- 脚本对同 tag 已存在的 Release 会中止而不是覆盖；令牌只从环境变量读取，不落盘。
