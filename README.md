<p align="center"><img src="docs/brand/banner.png" alt="心飞笔记 · ITXINFEI NOTES" width="100%"/></p>

<h1 align="center">心飞笔记 · itxinfei-markdown</h1>

<p align="center">
  <b>本地优先的 Markdown 桌面编辑器 —— 装上就写，落盘就是纯文本，断网不缩水</b><br/>
  Tauri 2 · Vue 3 + TypeScript · Milkdown 7（ProseMirror）· Vite 8 · Rust · Apache-2.0
</p>

<p align="center">
  <b>GitHub Pages</b>　
  <a href="https://itxinfei.github.io/itxinfei-markdown/"><b>🌐 官网</b></a> ·
  <a href="https://itxinfei.github.io/itxinfei-markdown/demo/desktop/"><b>💻 桌面演示</b></a>
</p>

<p align="center">
  <b>Cloudflare Pages</b>　
  <a href="https://itxinfei-markdown.pages.dev/"><b>🌐 官网</b></a> ·
  <a href="https://itxinfei-markdown.pages.dev/demo/desktop/"><b>💻 桌面演示</b></a>
</p>

<p align="center">
  <a href="https://gitee.com/itxinfei/itxinfei-markdown" target="_blank">Gitee</a> ·
  <a href="https://github.com/itxinfei/itxinfei-markdown" target="_blank">GitHub</a> ·
  <a href="https://gitee.com/itxinfei/itxinfei-markdown/releases">版本发布</a>
</p>

<p align="center">
  <a href="https://gitee.com/itxinfei/itxinfei-markdown/stargazers"><img src="https://gitee.com/itxinfei/itxinfei-markdown/badge/star.svg?theme=gvp" alt="star"></a>
  <a href="https://gitee.com/itxinfei/itxinfei-markdown/members"><img src="https://gitee.com/itxinfei/itxinfei-markdown/badge/fork.svg?theme=gvp" alt="fork"></a>
</p>

<p align="center"><b>简体中文</b> · <a href="README.en.md">English</a></p>

<p align="center"><sub>本项目处于 L1 开发阶段（package.json 版本 0.2.0，以 Releases 为准），在线演示为静态页面、入口访问码 <code>itxinfei</code>；桌面应用本身为本地程序，不要求登录、不连接云端。GitHub Pages 为备用镜像。</sub></p>

---

> **⚠️ 先说清楚：克隆下来跑不起来是正常的**
>
> 本仓库只开放源码，不含建库脚本。数据库表结构与初始化数据随商业授权 / 私有化部署交付，克隆后启动连不上数据源属于预期现象，不是文件漏传。
>
> - **只想知道长什么样** → 点上面的演示地址，静态 mock 数据，不用装任何东西。
> - **要能真跑起来** → 拿预置虚拟机镜像（数据库、缓存、注册中心、消息队列全部配好，导入即用），或走私有化交付同时获取建库脚本。
> - **只想读代码、看架构** → 完全不受影响。
>
> 联系方式见文末。

## 60 秒看懂

心飞笔记（itxinfei-markdown）是一个 **Windows 优先的本地 Markdown 桌面编辑器**，用 Tauri 2 + Vue 3 + TypeScript + Milkdown 7 构建，Rust 侧负责文件读写、原子落盘与窗口能力。它的定位很窄：**一个写作者自己用得下去的本地编辑器**——不做笔记平台、不做知识库、不做云端协作。磁盘上永远是能直接用记事本打开的标准 `.md`，没有私有库、没有私有格式；不注册、不登录、不上传；AI 能力默认关闭、以插件方式隔离运行。

| 维度 | 说明 |
| --- | --- |
| 定位 | 本地优先的 Markdown 桌面编辑器（对标 Typora 0.9.98 的用法，不抄界面与代码） |
| 技术栈 | Tauri 2 + Rust stable、Vue 3 + TypeScript、Milkdown 7（ProseMirror）、Vite 8、pnpm |
| 平台 | 主平台 Windows（MSVC + WebView2）；macOS / Linux 代码层面无专有依赖但未验证 |
| 状态 | **L1 开发中**：按 77 条 `T-xxx` 功能清单逐条验收，未完成前不建议作为生产主力编辑器 |
| 开源 | Apache-2.0（见 [LICENSE](LICENSE) 与 [NOTICE](NOTICE)） |

> **三条不妥协的规矩**：① 磁盘是唯一真相（事务 → 原子写入 → 撤销栈，断电不出现半截文件）；② 没有账号、没有云（跨设备用 Syncthing / Git / 网盘，由用户自行选择）；③ AI 是插件不是底座（离线优先、隔离运行、默认关闭、逐次确认）。

## 三条主线

1. **本地写作主线**：Milkdown 所见即所得编辑、文件树与多文档切换、查找替换、快速打开与工作区全文检索（Rust 倒排索引）、双链关系图、模板、看板、每日笔记与写作统计、Mermaid 思维导图、中文拼写标点、用户自备主题与导出完整性。
2. **工程质量主线**：以 [docs/Typora功能清单.md](docs/Typora功能清单.md) 的 77 条 `T-xxx` 作为 L1 验收基线，`pnpm gates` 九阶段门禁（doc / ui / ui-evidence / stage1 / merge / security / release / baseline），证据先于状态，开发契约 [docs/大模型开发契约.md](docs/大模型开发契约.md) 定义 22 条硬约束。
3. **桌面与 AI 主线**：Tauri 2 壳提供小体积安装包与本地文件能力；AI 侧栏（BYOK OpenAI 兼容端点、密钥存系统凭据库、流式增量、逐次确认）与工作区问答（本地分块 BM25 + 哈希 embedding 检索、引用来源、只读不写）作为可选插件，默认关闭、不接默认联网能力。

## 关键数字

以下为 2026-12-19 对当前工作区的结构统计与项目文档自述（非压测数据）：

- **版本与基线**：`package.json` 版本 **0.2.0**（开发中，正式版本以 [Releases](https://gitee.com/itxinfei/itxinfei-markdown/releases) 为准）；前端构建 Vite 8、TypeScript、Vue 3，桌面壳 Tauri 2 + Rust stable；`.nvmrc` 锁定 Node **24.16.0**。
- **功能基线**：L1 阶段按 [docs/Typora功能清单.md](docs/Typora功能清单.md) 的 **77 条 `T-xxx`** 逐条推进，不按「大概做完了」算；未做条目在清单中明确标记。
- **代码规模（项目文档自述，随迭代变化）**：前端约 34 个文件 / 4831 行，Rust 侧约 2 个文件 / 648 行；`src/components/` 含 17 个组件。
- **质量门禁**：`pnpm gates` 九阶段（doc / ui / ui-evidence / stage1 / merge / security / release / baseline），退出码有语义（0 继续、1 修完重跑、2 停下申请人类放行、3 报告错误）；门禁证据与 `docs/benchmarks/gates/last-run.json` 对应。
- **界面素材**：`docs/images/screens/` 附 **4 张**开发过程真实桌面截图（非设计稿）；`docs/demo/desktop/` 为静态桌面演示（`index.html` + `login.html`）；`docs/paid/` 附商业交付说明（md + docx）。
- **CI / 部署**：`.github/workflows/` 含 `deploy-cf-pages.yml`（演示站部署）与 `gates.yml`（门禁）。
- **许可**：Apache-2.0 + [NOTICE](NOTICE)（第三方依赖许可声明）。
- **诚实的未达标项**：AI 侧栏 F-28 在 `tests/ai/eval/` 200 条虚构中英集实跑中语义 95.2%、可应用 93.5%、首字 P95 55.0s，**F-28 判 fail 不签字**；工作区问答 F-30 **未跑真实模型 200 条引用评测，不签字**。

## 为什么选它

- **磁盘是唯一真相**：落盘只走「事务 → 原子写入 → 撤销栈」一个出口，断电时文件要么是旧版本、要么是新版本，不会出现半截内容；外部程序改了同一文件会先提示再决定，不静默覆盖。
- **无账号、无云、无订阅**：不注册、不登录、不上传，每个字落在哪个路径、以什么权限存在完全透明；跨设备同步交给 Syncthing / Git / 网盘，编辑器不掺和。
- **AI 是可选插件**：离线优先、隔离环境运行，崩溃不影响输入与已保存文件；BYOK 自带 OpenAI 兼容端点，密钥存系统凭据库，请求逐次确认、日志默认关闭。
- **现代轻量技术栈**：Tauri 2 安装包比 Electron 小一个量级、内存占用可控；Milkdown 7（ProseMirror）所见即所得且保留完整文档模型，撤销栈与自定义命令好做。
- **工程约束严格**：九阶段门禁 + 证据先于状态 + 基线锁定，AI 编码 Agent 执行时仍由人保留范围变更、需求口径与发布放行，避免「自己宣布做完」。
- **进度诚实**：功能状态、AI 评测 fail 项与未验证平台都在 README 与文档中明确标注，不夸大完成度。

## 界面预览

以下四张图来自 [docs/images/screens/](docs/images/screens/)，是开发过程中真实跑起来的桌面端截图，不是设计稿：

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

在线静态演示（访问码 `itxinfei`）：

- [桌面演示（GitHub Pages）](https://itxinfei.github.io/itxinfei-markdown/demo/desktop/) · [Cloudflare 镜像](https://itxinfei-markdown.pages.dev/demo/desktop/)

> 在线演示为静态页面，仅展示界面形态；完整编辑、文件与 AI 能力需在本地按「快速启动」构建运行桌面应用。

## 系统架构

应用为 Tauri 桌面架构：前端 Vue 3 负责编辑界面与状态，Rust 侧通过 Tauri 命令提供本地文件读写、原子落盘、窗口与菜单能力。

```text
itxinfei-markdown/
├── package.json · pnpm-workspace.yaml · pnpm-lock.yaml   前端依赖与脚本（Node 24.16.0 / pnpm）
├── vite.config.ts · tsconfig.json · tsconfig.node.json   Vite 与 TypeScript 配置
├── src/                                                   前端
│   ├── components/                                        17 个组件：编辑器容器、文件树、大纲、查找栏、对话框等
│   ├── composables/                                      状态与命令
│   ├── plugins/                                          扩展点
│   └── styles/tokens.css                                 设计变量唯一事实源
├── src-tauri/                                             Rust 桌面壳
│   ├── src/                                               文件读写、原子落盘、窗口与菜单
│   ├── tauri.conf.json                                    Tauri 配置
│   ├── Cargo.toml · Cargo.lock · build.rs · app-icon.png
├── tests/                                                  前端 / AI 评测等测试（含 tests/ai/eval）
├── scripts/                                               check-gates.mjs、ui-style.mjs 等门禁脚本
├── docs/                                                  PRD、功能清单、开发契约、UI 规范、证据与截图
│   ├── images/screens/                                    4 张桌面实拍截图
│   ├── demo/desktop/                                      静态桌面演示（index.html + login.html）
│   ├── paid/                                              商业交付说明（md + docx）
│   ├── design/ · evidence/ · benchmarks/ · site/ · _astro/
├── .github/workflows/                                      deploy-cf-pages.yml + gates.yml
└── LICENSE · NOTICE · README.en.md · CONTRIBUTING.md · SECURITY.md · CHANGELOG.md
```

- **编辑数据流**：Milkdown / ProseMirror 维护文档模型，编辑操作进入撤销栈；保存时经 Rust 侧「事务 → 原子写入」落盘为标准 `.md`，外部修改先提示再决定，避免静默覆盖。
- **本地检索**：快速打开与工作区全文检索使用 Rust 倒排索引（文件 / 正文双模式，增量刷新）；工作区问答在本地分块索引（BM25 + 哈希 embedding），命中后才发模型并要求引用来源，无命中零请求。
- **AI 插件化**：AI 侧栏与工作区问答运行在隔离 / 可选路径，BYOK 端点与密钥由用户配置，请求需逐次确认，日志默认关闭。
- **演示部署**：`docs/demo/` 为纯静态站，由 `deploy-cf-pages.yml` 部署到 GitHub Pages / Cloudflare Pages；`gates.yml` 承载门禁流水线。

## 技术栈

| 类别 | 选型（以 package.json、src-tauri/Cargo.toml 实际声明为准） |
| --- | --- |
| 桌面壳 | Tauri **2**（Rust stable），安装包体积与内存占用优于 Electron |
| 编辑器 | Milkdown **7**（ProseMirror），所见即所得 + 完整文档模型 |
| 前端框架 | Vue **3** + TypeScript，组件化面板 |
| 构建工具 | Vite **8**、pnpm、Node **24.16.0**（`.nvmrc`） |
| 本地能力 | Rust 文件读写、原子写入、窗口 / 菜单、系统凭据库 |
| AI（可选） | BYOK OpenAI 兼容端点；工作区问答 BM25 + 哈希 embedding；默认关闭 |
| 质量门禁 | `pnpm gates` 九阶段、`vue-tsc` 类型检查、UI 样式基线、AI 评测集 |
| 演示与部署 | GitHub Pages + Cloudflare Pages、GitHub Actions（deploy-cf-pages.yml / gates.yml） |
| 许可 | Apache-2.0 + NOTICE |

## 快速启动

### 1. 准备环境

- Node.js **24.16.0**（见 `.nvmrc`）与 pnpm；
- Rust stable 工具链（`rustup`）；
- Windows 主平台还需 MSVC 构建工具与 WebView2 运行时（Windows 10/11 通常自带 WebView2，旧系统需手动安装）。

### 2. 安装依赖并启动

```bash
pnpm install

pnpm dev          # Vite 热更新（浏览器内前端开发）
pnpm tauri dev    # 启动桌面端（首次编译 Rust 较慢，之后走增量）
```

### 3. 构建发行版

```bash
pnpm build        # vue-tsc --noEmit && vite build
pnpm tauri build  # 打包桌面安装包
```

### 4. 质量门禁

```bash
pnpm gates        # 九阶段门禁：doc / ui / ui-evidence / stage1 / merge / security / release / baseline
```

门禁退出码有语义：`0` 继续、`1` 修完重跑、`2` 停下申请人类放行、`3` 报告错误。**不要改判定脚本让它变绿，也不要加 `--force`**——这是项目最不能破的规矩。开发与文档加载顺序先看 [CLAUDE.md](CLAUDE.md)，基线文档在 [docs/](docs/)（PRD、UI 设计规范、Typora 功能清单、稳定性与内存优化方案、大模型开发契约）。

### 5. 在线演示

访问 [GitHub Pages 桌面演示](https://itxinfei.github.io/itxinfei-markdown/demo/desktop/) 或 [Cloudflare 镜像](https://itxinfei-markdown.pages.dev/demo/desktop/)，输入访问码 `itxinfei` 查看静态演示；在线页面不包含完整本地编辑与 AI 能力。

## 文档与资源

- [项目官网（GitHub Pages）](https://itxinfei.github.io/itxinfei-markdown/) · [Cloudflare 镜像](https://itxinfei-markdown.pages.dev/)
- [docs/demo/desktop/](docs/demo/desktop/)：静态桌面演示；[docs/images/screens/](docs/images/screens/)：4 张桌面实拍截图。
- [docs/Typora功能清单.md](docs/Typora功能清单.md)：L1 验收基线（77 条 `T-xxx`）。
- [docs/大模型开发契约.md](docs/大模型开发契约.md)：22 条开发硬约束（C-01～C-22）。
- [docs/PRD.md](docs/PRD.md) · [docs/UI设计规范.md](docs/UI设计规范.md) · [docs/稳定性与内存优化方案.md](docs/稳定性与内存优化方案.md) · [docs/环境搭建.md](docs/环境搭建.md)。
- [docs/paid/商业交付说明-markdown.md](docs/paid/商业交付说明-markdown.md) · [Word 版](docs/paid/商业交付说明-markdown.docx)。
- [README.en.md](README.en.md)：English README；[CHANGELOG.md](CHANGELOG.md)：版本变更。
- 工程规范：[CONTRIBUTING.md](CONTRIBUTING.md)、[AGENTS.md](AGENTS.md)、[CLAUDE.md](CLAUDE.md)、[SECURITY.md](SECURITY.md)、[CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md)、[DESIGN.md](DESIGN.md)、[NOTICE](NOTICE)。
- 仓库：[Gitee](https://gitee.com/itxinfei/itxinfei-markdown) · [GitHub](https://github.com/itxinfei/itxinfei-markdown) · [Releases](https://gitee.com/itxinfei/itxinfei-markdown/releases)。

## 边界与限制

- **L1 开发中，非稳定发布版**：项目仍在 L1 阶段（Typora 0.9.98 已有功能 100% 覆盖是发布硬门槛），当前版本 0.2.0，功能与界面可能变化；未完成验收前不建议作为唯一主力编辑器，重要文档请自行备份。
- **AI 能力尚未签字**：AI 侧栏 F-28 在 200 条评测中可应用率与首字延迟未达标（判 fail），工作区问答 F-30 未跑真实模型引用评测；AI 输出可能出错，须人工核对，不替代专业判断。AI 默认关闭，BYOK 密钥由用户自行配置与保管。
- **平台限制**：主平台为 Windows；Tauri 虽跨平台，但 macOS / Linux 的安装包、快捷键、字体渲染未做验证，使用风险自担。
- **不做云同步与账号**：这是设计选择而非未完成功能；跨设备同步请使用 Syncthing、Git 或网盘，数据归属与隐私由用户自行负责。
- **本地优先但仍需备份**：虽然采用原子写入与撤销栈降低损坏风险，仍建议通过 Git / 网盘 / 定期复制备份重要 `.md` 文件。
- **对标 Typora 的边界**：仅对标其功能与用法、锁定 0.9.98 作为验收基线，不复制其界面与代码，也不承诺与 Typora 的文件格式、主题或插件完全兼容。
- **演示站为静态 mock**：`docs/demo/` 仅展示界面，不连接本地文件系统或 AI 服务。
- **许可与第三方资产**：项目以 Apache-2.0 开源，第三方依赖与字体 / 图标等资产的许可见 [NOTICE](NOTICE)；商用前请自行核对依赖许可。

## 开源版与商业交付

- 本仓源码以 **Apache-2.0** 协议开源（见 [LICENSE](LICENSE)），可自由使用、修改与商用，第三方依赖许可以 [NOTICE](NOTICE) 为准。
- 若需要在开源版基础上提供**桌面编辑器定制、插件 / 主题开发、AI 能力接入、私有化部署或技术培训**，可参考商业交付说明：
  - [在线查看说明](docs/paid/商业交付说明-markdown.md)　·　[下载 Word 版](docs/paid/商业交付说明-markdown.docx)
  - 咨询与报价：[itxinfei@gmail.com](mailto:itxinfei@gmail.com)

## 授权与联系

- 开源协议：[Apache-2.0](LICENSE)（第三方声明见 [NOTICE](NOTICE)）。
- 作者：心飞为你飞（itxinfei）。
- 邮箱：[itxinfei@gmail.com](mailto:itxinfei@gmail.com)
- QQ：747011882 · QQ 群：[661543188](https://qm.qq.com/cgi-bin/qm/qr?k=gNgch-wCkfUu-QbI7DZSudrax2BN7vY0)
- Gitee：[gitee.com/itxinfei](https://gitee.com/itxinfei) · GitHub：[github.com/itxinfei](https://github.com/itxinfei)
- 微信公众号「心飞为你飞」：

<p align="center"><img src="docs/心飞为你飞.jpg" alt="心飞为你飞公众号" width="160"/></p>

## 常见问题（FAQ）

**1. 第一次 `pnpm tauri dev` 编译很久，还报链接错误？**
Rust 首次编译需要几分钟，之后走增量。链接报错通常是缺 MSVC 构建工具或没装 WebView2 运行时——Windows 10/11 一般自带 WebView2，旧系统需手动安装。

**2. `pnpm gates` 过不去怎么办？**
先看退出码：`0` 继续、`1` 修完重跑、`2` 停下申请人类放行、`3` 报告错误。不要改判定脚本让它变绿，也不要加 `--force`，这是项目最不能破的规矩。

**3. 为什么不做云同步、不做账号？**
这是设计选择。加账号就有服务端、数据归属与隐私边界问题；想要跨设备，用 Syncthing、Git 或网盘比内置同步更可靠、更透明。

**4. 支持 macOS / Linux 吗？**
Tauri 本身跨平台，代码层面没有 Windows 专有依赖，但主平台定为 Windows，其他平台未做验证——安装包、快捷键、字体渲染都可能出问题，按已知风险自担。

**5. 和 Typora 是什么关系？**
对标它的功能和用法，不抄它的界面和代码；功能清单锁在 0.9.98 版本，是为了有确定的验收基线，不是为了复刻。

**6. AI 功能默认开启吗？**
默认关闭。AI 侧栏采用 BYOK（OpenAI 兼容端点），密钥保存在系统凭据库，请求需逐次确认、日志默认关闭；AI 输出须人工核对。

**7. 在线演示和桌面应用有什么区别？**
`docs/demo/desktop/` 是纯静态页面，只展示界面；完整的文件读写、编辑、Git 与 AI 能力需要在本地按「快速启动」构建运行。

## 参与贡献

欢迎提交 Issue 与 Pull Request。提交前请阅读：

- [CONTRIBUTING.md](CONTRIBUTING.md)：贡献流程与提交规范；
- [AGENTS.md](AGENTS.md)：仓库结构与协作约定；
- [CLAUDE.md](CLAUDE.md)：AI 协作与构建约定；
- [SECURITY.md](SECURITY.md)：安全问题披露；
- [README.en.md](README.en.md)：English README。

所有仓库主分支统一为 `master`；提交邮箱使用 `itxinfei@gmail.com`。提交前请确保 `pnpm build`（含 `vue-tsc`）与相关门禁通过，避免提交 `node_modules/`、`target/`、`dist/` 等构建产物；涉及编辑内核、原子写入、AI 与凭据的改动须附带说明与测试，不得提交真实 API Key 或用户文档内容。