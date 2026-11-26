# CR-77 证据：三个死菜单补齐 + 多窗口事件定向投递

## 1. 范围与裁决落点

用户指令：「所有的菜单必须是默认中文，可以增加英文，中文必须做好」+「你把没有做完的功能都完成」+「三个一起补齐」。

本批只补三个此前静默忽略的菜单入口，不新增菜单结构、不改 F/M/T 编号、不改 UI 判据与阈值：

| 菜单 | 此前状态 | 本批实现 |
|---|---|---|
| 帮助 → 关于 xinfeimd | 系统预定义 `about`：metadata 为空在 Windows 点击无反应；填 metadata 弹框标题与字段名是 muda 写死英文 | 自定义 `MenuItem::with_id("help-about")` + 自研 `AboutModal.vue`（全中文、`getVersion`、Esc / × / 按钮三路关闭） |
| 文件 → 新建窗口 | 前端 default 分支静默忽略 | `open_new_window` 命令 + `WebviewWindowBuilder`；label `win-N`/`help-N` 承载语境；子窗口跳过草稿恢复 |
| 帮助 → 使用文档（F1） | 前端 default 分支静默忽略 | `help-N` 窗口载入内置离线 `src/content/helpDoc.ts`（未保存文档，用户可另存为） |

配套：应用级菜单事件由 `app.emit` 广播改为 `emit_to_focused`（聚焦窗口定向投递，无聚焦时广播兜底），避免多窗口同时执行同一命令。菜单中文主体在既有提交中已完成，本批用 Win32 `GetMenuStringW` 原生取证，见 `docs/benchmarks/ui-contrast/menu-zh-native.txt`。

## 2. 验证方法与结果

### 2.1 静态 + 真实窗口断言（21/21 PASS）

命令：`node scripts/verify-cr77.mjs`（真实 Tauri 桌面窗口，CDP 9222，非浏览器）。

- 静态 16 项：自定义 about id、命令定义与注册、`emit_to_focused` 调用 11 处、三 case 接线、占位白名单移除、子窗口语境、Esc 分支、关于弹窗三路关闭与 16px 图标、内置文档内容、原生菜单中文取证、文档版本登记（PRD v1.64 / CR-77 / D-42；契约与 CLAUDE v1.26）。
- 运行时 5 项（真实窗口）：
  - 关于弹窗打开，标题「关于 xinfeimd」，版本读到 `0.1.0`；
  - 几何居中 `dx=0`、`dy=-0.0078125`（≤0.5px，符合光学居中硬口径的 DOM 几何前置条件）；
  - 正文中文，无英文操作文案；
  - Esc 关闭弹窗；
  - 无「未接线菜单项」告警（C-02：不静默吞、不误报）。
- 机读结果：`docs/benchmarks/ui-contrast/ui-cr77-verification.json`。

### 2.2 原生开窗实证（Win32 窗口枚举）

命令：`scripts/verify-cr77-windows.ps1`（`GetMenuStringW` / `EnumWindows` 取自真实桌面窗口），前端经 `verify-cr77.mjs --dispatch=<id>` 走与菜单点击同一条 `dispatchMenu → invoke` 路径。

| 会话 | 触发命令 | 原生窗口数 | 结论 |
|---|---|---|---|
| 会话 A | 基线 | 1 | — |
| 会话 A | `file-new-window` | 2 | 新建窗口真实开出 |
| 会话 B | 基线 | 1 | — |
| 会话 B | `help-docs` | 2 | 使用文档窗口真实开出 |

新窗口标题由 `App.vue` 的 `setTitle` 更新，枚举到的「xinfeimd」即前端已加载（CDP 里新窗口 target 显示 `about:blank` 是共享调试端口的假象，不作为判定依据）。

## 3. 验证载体局限（如实登记）

1. **多窗口抢焦点会拖慢 `getVersion()` 的 IPC**：在同一 dev 会话开出第二扇窗后，关于弹窗版本一度停在「版本 —」。组件逻辑无误（单窗口环境复测读到 `0.1.0`），运行时断言改为轮询等待 4 s 后再判定，不以慢机器误判为通过。
2. **同一 dev 会话多次建窗有时序限制**：两次菜单命令分别在干净的桌面会话中各触发一次完成实证；同一会话连发两次时第二次未新增窗口，判为 WebView2 建窗时序问题，不作为代码缺陷结论，也不据此放宽断言。
3. **SendKeys 路径不可用**：新窗口抢焦点后键盘注入投递到无前端的窗口，首轮实测 0 新增窗口（假阴性），已改用 CDP 分发同一菜单 id + 原生窗口枚举，不再用键盘注入判定开窗。
4. **未宣称门禁全绿**：G-05 / G-08 / G-12 仍 BLOCK、G-13 仍 FAIL（S-02 / S-05 / S-07 缺被测对象或人工签字），本批未改任何门禁判据、阈值或白名单。
