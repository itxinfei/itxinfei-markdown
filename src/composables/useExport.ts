/*
 * CR-37 导出（T-014 / T-017）：当前文档序列化为独立 HTML 文件落盘。
 * - T-014 覆盖上次导出：记住上次导出绝对路径（localStorage），一键重写不弹窗；
 * - T-017 默认导出目录：「same」= 文档同目录、「last」= 上次导出目录（默认 last）。
 * 自动化入口：CDP 无法点击原生菜单与保存对话框，生产走文件→导出菜单，
 * 验证经 window 事件 xinfeimd:export（detail: "html" | "overwrite"）直达（同 CR-30 tree-load 口径）。
 */
import { invoke } from "@tauri-apps/api/core";
import { DOMSerializer } from "@milkdown/kit/prose/model";
import type { EditorView } from "@milkdown/kit/prose/view";

const LAST_EXPORT_KEY = "xinfeimd-last-export";
const EXPORT_DIR_MODE_KEY = "xinfeimd-export-dir";

function isTauri(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

function dirOf(path: string): string | null {
  const index = Math.max(path.lastIndexOf("\\"), path.lastIndexOf("/"));
  return index > 0 ? path.slice(0, index) : null;
}

/* 全文序列化：ProseMirror doc 经 DOMSerializer 输出真实节点，
   包一层最小内联样式的独立 HTML（无网络资源，离线可开）。 */
function buildStandaloneHtml(view: EditorView, title: string): string {
  const serializer = DOMSerializer.fromSchema(view.state.schema);
  const container = document.createElement("div");
  container.appendChild(serializer.serializeFragment(view.state.doc.content));
  return [
    "<!DOCTYPE html>",
    '<html lang="zh-CN">',
    "<head>",
    '<meta charset="utf-8">',
    `<title>${title}</title>`,
    "<style>",
    "body{margin:0 auto;padding:40px 30px;max-width:860px;font-family:system-ui,-apple-system,'Segoe UI','Microsoft YaHei',sans-serif;line-height:1.75;color:#24292f}",
    "h1,h2,h3,h4,h5,h6{line-height:1.4}",
    "pre{background:#f6f8fa;padding:12px;border-radius:6px;overflow:auto}",
    "code{background:#f6f8fa;padding:2px 4px;border-radius:4px}",
    "blockquote{margin:0;padding:0 1em;color:#57606a;border-left:3px solid #d0d7de}",
    "table{border-collapse:collapse}",
    "th,td{border:1px solid #d0d7de;padding:6px 12px}",
    "</style>",
    "</head>",
    "<body>",
    container.innerHTML,
    "</body>",
    "</html>",
  ].join("\n");
}

export interface ExportDeps {
  getView: () => EditorView | null;
  getFilePath: () => string | null;
  notify: (message: string) => void;
}

export function useExport(deps: ExportDeps) {
  async function exportHtml(): Promise<void> {
    if (!isTauri()) {
      deps.notify("导出需在 Tauri 桌面窗口中使用");
      return;
    }
    const view = deps.getView();
    if (!view) {
      deps.notify("编辑器尚未就绪");
      return;
    }
    const filePath = deps.getFilePath();
    const baseName = filePath
      ? (filePath.split(/[/\\]/).pop() ?? "document").replace(/\.md$/i, "")
      : "document";
    /* T-017：起始目录按偏好——文档同目录 / 上次导出目录（默认）。 */
    const mode = localStorage.getItem(EXPORT_DIR_MODE_KEY) === "same" ? "same" : "last";
    let defaultDir: string | null = null;
    if (mode === "same") {
      defaultDir = filePath ? dirOf(filePath) : null;
    } else {
      const last = localStorage.getItem(LAST_EXPORT_KEY);
      defaultDir = last ? dirOf(last) : null;
    }
    try {
      const target = await invoke<string | null>("pick_export_path", {
        defaultDir,
        fileName: `${baseName}.html`,
      });
      if (!target) return;
      await invoke("save_text_file", { path: target, content: buildStandaloneHtml(view, baseName) });
      localStorage.setItem(LAST_EXPORT_KEY, target);
      deps.notify(`已导出 HTML：${target}`);
    } catch (error) {
      deps.notify(String(error));
    }
  }

  /* T-014：覆盖上次导出——直接重写上次路径，不弹对话框。 */
  async function exportOverwrite(): Promise<void> {
    const last = localStorage.getItem(LAST_EXPORT_KEY);
    if (!last) {
      deps.notify("无上次导出记录，请先「导出为 HTML」");
      return;
    }
    const view = deps.getView();
    if (!view) {
      deps.notify("编辑器尚未就绪");
      return;
    }
    try {
      await invoke("save_text_file", { path: last, content: buildStandaloneHtml(view, last) });
      deps.notify(`已覆盖上次导出：${last}`);
    } catch (error) {
      deps.notify(String(error));
    }
  }

  return { exportHtml, exportOverwrite };
}

/* 自动化/验证入口：detail 为 "html" | "overwrite"（纯字符串）。 */
export const EXPORT_EVENT = "xinfeimd:export";
