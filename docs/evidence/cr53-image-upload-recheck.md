# CR-53 图床端到端复验记录（T-071，不改功能）

| 项 | 内容 |
|---|---|
| 日期 | 2026-11-24 |
| 范围 | 按用户裁决「图床端到端复验」，仅重跑 CR-52 落地功能，不改图床代码 |
| 验证脚本 | `scripts/verify-cr52.mjs`（真实 Tauri CDP :9222 + 真实上传器夹具 `scripts/fixtures/mock-uploader.mjs`） |
| 结果 | **23/23 PASS，0 FAIL** |

## 复验结论

1. 自定义命令输入即时落盘（`mock-uploader`）。
2. 上传器真实执行并返回 http(s) 远程 URL：`https://img.example.test/cr52-upload-probe.png`。
3. 上传器收到独立 argv（含本地绝对路径与 `{file}` 替换），无 shell 拼接。
4. 上传器非零退出按失败返回，前端自动回退本地引用。
5. shell 元字符命令、相对路径越界、未知 provider 均被 Rust 侧拒绝。
6. 粘贴图片链路：上传成功插入远程 URL；上传器失效时回退本地引用且无空链接；状态栏给出明确提示「图床上传失败，已回退本地图片」。

## 证据

- 机器可读结果：`docs/benchmarks/ui-contrast/ui-cr52-verification.json`（本次复验重写，23/23）。
- 真实窗口截图：`docs/benchmarks/ui-contrast/ui-cr52.png`（本次复验重写）。

## 范围声明

本次仅复验，未改动图床相关代码（`upload_image` / `useImageUpload` / 偏好面板图床组保持 CR-52 状态）；CR-53 新增的 Pandoc 导入与自定义导出条目不触及图床链路。
