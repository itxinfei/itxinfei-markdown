<p align="center">
  <img src="docs/brand/banner.png" alt="心飞笔记 · ITXINFEI NOTES" width="100%">
</p>

<h1 align="center">ITXINFEI NOTES · 心飞 Markdown</h1>

<h4 align="center">本地优先的 Markdown 编辑器 —— 装上就写，落盘就是纯文本，断网不缩水</h4>

<p align="center">
  <b>GitHub Pages</b>　
  <a href="https://itxinfei.github.io/itxinfei-markdown/"><b>🌐 官网</b></a> ·
  <a href="https://itxinfei.github.io/itxinfei-markdown/demo/desktop/"><b>💻 桌面演示</b></a>
</p>

<p align="center">
  <b>Cloudflare</b>　
  <a href="https://itxinfei-markdown.pages.dev/"><b>🌐 官网</b></a> ·
  <a href="https://itxinfei-markdown.pages.dev/demo/desktop/"><b>💻 桌面演示</b></a>
</p>

<p align="center">
  <a href="https://gitee.com/itxinfei/itxinfei-markdown/stargazers"><img src="https://gitee.com/itxinfei/itxinfei-markdown/badge/star.svg?theme=gvp" alt="star"></a>
  <a href="https://gitee.com/itxinfei/itxinfei-markdown/members"><img src="https://gitee.com/itxinfei/itxinfei-markdown/badge/fork.svg?theme=gvp" alt="fork"></a>
  <img src="https://img.shields.io/badge/version-v0.1.0-brightgreen.svg" alt="version">
  <img src="https://img.shields.io/badge/status-L1%20开发中-yellow.svg" alt="status">
  <img src="https://img.shields.io/badge/local--first-离线优先-important.svg" alt="local first">
  <img src="https://img.shields.io/badge/no%20account-免登录-success.svg" alt="no account">
  <img src="https://img.shields.io/badge/plain-.md-纯文本-9cf.svg" alt="plain markdown">
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Tauri-2-FFC131.svg?logo=tauri&logoColor=white" alt="tauri">
  <img src="https://img.shields.io/badge/Vue-3-42b883.svg?logo=vue.js&logoColor=white" alt="vue">
  <img src="https://img.shields.io/badge/TypeScript-5-3178C6.svg?logo=typescript&logoColor=white" alt="ts">
  <img src="https://img.shields.io/badge/Rust-stable-000000.svg?logo=rust&logoColor=white" alt="rust">
  <img src="https://img.shields.io/badge/Milkdown-7-2E7D32.svg" alt="milkdown">
  <img src="https://img.shields.io/badge/Vite-8-646CFF.svg?logo=vite&logoColor=white" alt="vite">
  <img src="https://img.shields.io/badge/license-Apache--2.0-blue.svg" alt="license">
  <img src="https://img.shields.io/badge/platform-Windows-lightgrey.svg" alt="platform">
</p>

<p align="center">
  <b>简体中文</b> · <a href="README.en.md">English</a>
</p>

<p align="center">
  <a href="#一这是什么">这是什么</a> ·
  <a href="#二三条不妥协的规矩">设计规矩</a> ·
  <a href="#三现在做到哪了">功能进度</a> ·
  <a href="#六快速开始">快速开始</a> ·
  <a href="#七常见问题">常见问题</a> ·
  <a href="https://gitee.com/itxinfei/itxinfei-markdown/releases">版本发布</a>
</p>

---

## 一、这是什么

一个 Windows 桌面端的 Markdown 编辑器，Tauri 2 + Vue 3 + Milkdown 写的。

对标版本锁死在 Typora 0.9.98（本机已安装实测版本）。目标是把它的用法搬过来，不是把它的壳做出来。

市面上的选择其实不缺，缺的是符合下面这几条的东西：

- 装了就能写，不要求登录，不要求同步，不要求订阅
- 磁盘上永远是一个能直接用记事本打开的标准 `.md`，没有私有库、没有私有格式
- 断网状态下功能不缩水，AI 相关能力默认关闭
- 主题、字体、间距这些看得见的东西，改得动

Typora 在这四条上前两条勉强、后两条不行。Obsidian 反过来了，能力全但库结构私有、插件权限过大。所以这个项目的定位很窄：一个写作者自己用得下去的本地编辑器，不做笔记平台，不做知识库，不做云端协作。

窄的代价是功能取舍很难看。取舍写在这里，不藏在 PRD 里。

## 二、三条不妥协的规矩

### 1、磁盘是唯一真相

编辑器内存里的状态再漂亮，落盘只走一个出口：事务 → 原子写入 → 撤销栈。写到一半断电，文件要么是旧版本、要么是新版本，不会出现半截内容。外部有程序改了同一个文件，编辑器不静默覆盖，先提示再决定。

### 2、没有账号，没有云

不注册、不登录、不上传。想做跨设备同步，用 Syncthing、用 Git、用网盘，那是你的事，编辑器不掺和。这条换来的好处很实际：你写的每个字最终落在哪个路径、以什么权限存在，你完全清楚。

### 3、AI 是插件，不是底座

离线优先。插件跑在隔离环境里，崩了不影响输入、不影响已保存的文件。不接任何默认开启的联网能力。

## 三、现在做到哪了

项目还在 L1 阶段（Typora 已有功能覆盖是发布硬门槛），完成度按 [`docs/Typora功能清单.md`](docs/Typora功能清单.md) 的 77 条 `T-xxx` 逐条推进，不按"大概做完了"算。

| 能力 | 状态 |
|---|---|
| 编辑器主链路（Milkdown / ProseMirror） | 已接通 |
| 文件树、多文档切换、文档闭环 | 已接通 |
| 查找替换（`FindReplaceBar`） | 已接通 |
| 快速打开 / 工作区全文检索（`QuickOpen` + P-02） | 已接通：文件 / 正文双模式，Rust 倒排索引与增量刷新 |
| Git 面板（P-03） | 已接通：状态列表、逐文件/全部暂存、只提交已暂存、`pull --ff-only`、push、错误提示 |
| 双链（P-04） | 已接通：`[[...]]` 反链/出链/未解析、SVG 关系图、`.md` 改名旧引用告警；入口在「视图 → 链接关系…」独立弹窗 |
| 模板（P-05） | 已接通：普通 `.md` 模板存配置目录、默认模板、保存/导入/导出、`编辑 → 插入模板…` |
| 看板（P-07） | 已接通：解析首张 Markdown 表格为三列看板，拖拽改状态、卡片改名、列内新建；表格外正文保留。入口在「视图 → 看板…」独立弹窗。边界：仅首张表、触屏未覆盖 |
| 每日笔记与写作统计（P-08/P-12） | 已接通：`Ctrl+Shift+D` 按日期创建/打开 `YYYY-MM-DD.md`（已有文件不覆盖）；字数口径与状态栏一致，含字符/行/段落/标题/阅读分钟、目标进度与 Markdown 导出 |
| 思维导图（P-09） | 已接通：菜单/右键插入标准 Mermaid `mindmap` 块，复用渲染器，磁盘仍是普通 Markdown |
| 中文拼写与标点（P-10） | 已接通：常见错字/叠字/连续标点 + 自定义词表，跳过代码/公式/链接，偏好可关，导出剔除装饰 |
| 从远程仓库拉取（P-11） | 已接通：`git clone --depth 1` 只读、拒绝 `file://` 与 URL 内嵌账号密码、鉴权走系统 Git 凭据、不提供 push，成功后文件树直达 |
| Mermaid 11.13（F-10） | 已接通：flowchart / sequence / class / state / gantt / pie 预览、源码折叠、错误降级与导出 SVG |
| 用户自备主题（F-15） | 已接通：导入 `.css`，Typora `#write/body/.md-fences/.md-table` 选择器映射，只作用编辑区、切换不重启 |
| 导出完整性（F-19/F-20） | 已接通：实时 DOM 克隆，保留表格/任务/代码高亮/公式/告警，本地图片内联 data URL |
| 英文拼写检查（F-21） | 已接通：离线词表、Worker 检查，中文不参与，偏好可关，导出剔除波浪线 |
| AI 侧栏（F-28/F-29） | 已接通基础写法、流式增量与请求治理：BYOK OpenAI 兼容端点、密钥存系统凭据库、逐次发送确认、六模板、建议边收边显示、按 Markdown 解析应用（标题/列表/行内标记保留结构，事务可撤销）、按自填单价估算费用、请求日志默认关闭且可筛选/导出、瞬时失败有上限退避重试、可清理本应用全部系统凭据；`tests/ai/eval/` 200 条虚构中英集已实跑 `auto`：语义 95.2%、事实 0.5%、可应用 93.5%、首字 P95 55.0 s，**F-28 判 fail**（可应用率与首字未达标，不签字）；大纲提示 strict A/B 把 34 条大纲可应用从 23/34 提到 34/34，但全量尚未有干净复跑（一次 `auto` 出现 28 条 HTTP 500 空输出，已作废）；真机 AI 链路 15/15 通过，含 `##`/列表应用后成为 h2/li 的断言；Agent 未做 |
| 工作区问答（F-30） | 当前文档所在文件夹的 `.md` 本地分块索引，BM25 + 哈希 embedding 检索，来源带路径与行号；首次使用需显式勾选“允许本机索引”，未授权不扫描；命中后才发模型并要求 `[n]` 引用，无命中直接回“未找到依据”且零请求；来源可点击打开并定位；回答只读不写正文。索引按 size/mtime 缓存、跳过 symlink、单工作区 64 MB 上限，过滤中文单字停用词。Rust 4/4（200/200 检索命中 + 缓存失效 + 停用词零依据 + 字节预算截断）、真实 Tauri 11/11；**未跑真实模型 200 条引用评测，不签字** |
| 浮动格式栏（UI-W03） | 默认开启：选中文字出现 6 个格式按钮，可在偏好设置关闭 |
| 六态视觉（UI-F02） | 7 类代表控件 × 6 态 42/42 有可区分定义 |
| 格式工具栏、插入表格、链接对话框 | 已接通 |
| 视图模式、自动保存、状态栏 | 已接通 |
| 大纲面板、偏好设置、帮助 | 已接通 |
| 滚动与缩放细节 | 已接通 |

没做的条目在清单里有明确标记，不标 `BLOCKED` 就悄悄删掉——这条是硬约束（C-02）。

规模：前端 34 个文件 4831 行，Rust 侧 2 个文件 648 行。

## 四、技术架构

```
src/                     前端
├── components/          17 个组件：编辑器容器、文件树、大纲、查找栏、各类对话框
├── composables/          状态与命令
├── plugins/              扩展点
└── styles/               tokens.css 是设计变量唯一事实源

src-tauri/src/           本地能力：文件读写、原子落盘、窗口与菜单
```

| 层 | 选型 | 理由 |
|---|---|---|
| 壳 | Tauri 2 | 安装包比 Electron 小一个量级，内存占用可控 |
| 编辑器 | Milkdown 7（ProseMirror） | 所见即所得的同时保留完整文档模型，撤销栈和自定义命令好做 |
| 框架 | Vue 3 + TypeScript | 组件粒度细，适合面板多的界面 |
| 构建 | Vite 8 | — |

## 五、质量门禁

这个项目有个不太常见的地方：开发主要由 AI 编码 Agent 执行，人只保留范围变更批准、需求口径确认和发布放行。听起来风险很大，所以配了一整套约束：

- **开发契约** —— [`docs/大模型开发契约.md`](docs/大模型开发契约.md) 定义 22 条硬约束 C-01～C-22，覆盖基线只读、禁止静默删减、唯一写盘出口、插件零权限、禁止自证
- **九段门禁** —— `pnpm gates` 跑 doc / ui / ui-evidence / stage1 / merge / security / release / baseline 九阶段
- **证据先于状态** —— 说"已通过"必须附门禁输出和 `docs/benchmarks/gates/last-run.json` 路径
- **基线锁定** —— 基线文档改动必须走 CR 并重新生成 hash；改门禁脚本、改证据、改白名单是最严重的违规

这套东西解决的是 AI 开发最容易失控的地方——自己宣布自己做完了。门禁不过，说什么都没用。

## 界面预览

下面四张图来自 `docs/images/screens/`，是开发过程中真实跑起来的桌面端截图，不是设计稿。

<table align="center">
  <tr>
    <td align="center" width="50%"><img src="docs/images/screens/02-doc-opened.png" width="96%" alt="文档编辑"><br><sub>文档编辑：标题 / 列表 / 引用 / 代码块 / 表格</sub></td>
    <td align="center" width="50%"><img src="docs/images/screens/09-quick-open.png" width="96%" alt="快速打开"><br><sub>快速打开：按文件名搜索当前文件夹</sub></td>
  </tr>
  <tr>
    <td align="center" width="50%"><img src="docs/images/screens/10-prefs-0.png" width="96%" alt="偏好设置"><br><sub>偏好设置</sub></td>
    <td align="center" width="50%"><img src="docs/images/screens/15-dark-editor.png" width="96%" alt="深色模式"><br><sub>深色模式编辑区</sub></td>
  </tr>
</table>

## 六、快速开始

1. 准备环境：Node 20+、pnpm、Rust stable 工具链、Windows 上的 MSVC 构建工具
2. 装依赖
3. 起开发服务

```bash
pnpm install
pnpm dev          # Vite 热更新
pnpm tauri dev    # 桌面端
```

打包发行版：

```bash
pnpm build
pnpm tauri build
```

开发和文档加载顺序先看 [`CLAUDE.md`](CLAUDE.md)，基线在 [`docs/`](docs/)：PRD、UI 设计规范、Typora 功能清单、稳定性与内存优化方案、大模型开发契约。

## 七、常见问题

**1、第一次 `pnpm tauri dev` 编译很久，还报链接错误**

Rust 首次编译本来就要几分钟，之后走增量。链接报错通常是缺 MSVC 构建工具或没装 WebView2 运行时——Windows 10/11 一般自带，旧系统要手动装。

**2、`pnpm gates` 过不去**

先看退出码，它是有语义的：`0` 继续、`1` 修完重跑、`2` 停下申请人类放行、`3` 报告错误。不要改判定脚本来让它变绿，也不要加 `--force`——这是项目最不能破的一条规矩。

**3、为什么不做云同步、不做账号**

这是设计选择，不是还没做。加了账号就有了服务端、有了数据归属、有了隐私边界问题。想要跨设备，用 Syncthing 或 Git，都比内置一套同步更可靠，也更透明。

**4、支持 macOS / Linux 吗**

Tauri 本身跨平台，代码层面没有 Windows 专有依赖。但主平台定的是 Windows，其他平台没做过验证——安装包、快捷键、字体渲染都可能出问题。要用的话按已知风险自担。

**5、和 Typora 是什么关系**

对标它的功能和用法，不抄它的界面和代码。功能清单锁在 0.9.98 版本，是为了有个确定的验收基线，不是为了复刻。

## 八、路线图

- **L1**（进行中）：Typora 0.9.98 已有功能 100% 覆盖，按 `T-xxx` 逐条验收
- **L2**：插件体系，零权限沙箱
- **L3**：AI 能力，默认离线，显式开启

L1 没走完之前不插 L2/L3，这条也是硬约束（C-03）。

## 九、参与贡献

欢迎提 Issue 和 PR，规则见 [CONTRIBUTING.md](CONTRIBUTING.md)，安全策略见 [SECURITY.md](SECURITY.md)，版本变更见 [CHANGELOG.md](CHANGELOG.md)。

## 十、开源协议

Apache-2.0，见 [LICENSE](LICENSE) 与 [NOTICE](NOTICE)。

## 十一、交流

作者：心飞为你飞（itxinfei）

<p align="center">
  <a href="https://qm.qq.com/cgi-bin/qm/qr?k=0&group_code=661543188"><img src="https://img.shields.io/badge/QQ%E7%BE%A4-661543188-blue.svg?logo=tencentqq&logoColor=white" alt="QQ群"></a>
  <a href="mailto:itxinfei@gmail.com"><img src="https://img.shields.io/badge/email-itxinfei%40gmail.com-orange.svg" alt="email"></a>
  <a href="https://gitee.com/itxinfei"><img src="https://img.shields.io/badge/Gitee-itxinfei-C71D23.svg?logo=gitee&logoColor=white" alt="gitee"></a>
</p>

## 联系

技术问题、bug 反馈、合作与闭源商用授权，都可以直接找我：

- 邮箱：[itxinfei@gmail.com](mailto:itxinfei@gmail.com)
- QQ：747011882 · QQ 群：[661543188](https://qm.qq.com/cgi-bin/qm/qr?k=gNgch-wCkfUu-QbI7DZSudrax2BN7vY0)
- 微信公众号：心飞为你飞 · 扫码关注
  <img src="docs/心飞为你飞.jpg" alt="心飞为你飞 公众号二维码" width="160">
- Gitee：[gitee.com/itxinfei](https://gitee.com/itxinfei) · GitHub：[github.com/itxinfei](https://github.com/itxinfei)

## 商业交付说明

本仓以 Apache-2.0 协议开源，可自由修改与商用。本仓不属于可上线业务系统，交付形态与定价方式见说明：

- [在线查看说明](docs/paid/商业交付说明-markdown.md)　|　[下载 Word 版](docs/paid/商业交付说明-markdown.docx)
- 咨询：itxinfei@gmail.com
