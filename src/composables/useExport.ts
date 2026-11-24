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
/* CR-51：自定义导出目录 / 导出后动作 / YAML frontmatter 覆盖总开关。 */
const EXPORT_CUSTOM_DIR_KEY = "xinfeimd-export-custom-dir";
const EXPORT_AFTER_KEY = "xinfeimd-export-after";
const FRONTMATTER_EXPORT_KEY = "xinfeimd-frontmatter-export";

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

/* CR-51 / T-018：解析文档开头 YAML frontmatter，只取白名单导出键。
   安全：默认关闭；仅 `---` 包裹的首块；无嵌套、无多元表达；值限标量字符串；
   目录值只允许相对路径且拒绝 `..` 与绝对/盘符路径（防越界/UNC）。 */
export interface FrontmatterOverrides {
  title?: string;
  dir?: string;
  after?: "none" | "reveal" | "open";
}
export function parseFrontmatter(markdown: string): FrontmatterOverrides {
  const normalized = markdown.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  const match = /^---\n([\s\S]*?)\n---(?:\n|$)/.exec(normalized);
  if (!match) return {};
  const out: FrontmatterOverrides = {};
  for (const line of match[1].split("\n")) {
    const kv = /^([A-Za-z][\w-]*)\s*:\s*(.*?)\s*$/.exec(line);
    if (!kv) continue;
    const key = kv[1].toLowerCase();
    let value = kv[2];
    if ((value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    if (key === "title" && value) out.title = value;
    else if (key === "export_dir" && isSafeRelativeDir(value)) out.dir = value;
    else if (key === "export_after" && ["none", "reveal", "open"].includes(value)) {
      out.after = value as "none" | "reveal" | "open";
    }
  }
  return out;
}
function isSafeRelativeDir(value: string): boolean {
  if (!value || value.length > 260) return false;
  if (/^[a-zA-Z]:[\\/]/.test(value) || value.startsWith("\\") || value.startsWith("/")) return false;
  if (/(^|[\\/])\.\.([\\/]|$)/.test(value) || value.includes("..")) return false;
  return !/[\0<>:"|?*]/.test(value);
}

export interface ExportDeps {
  getView: () => EditorView | null;
  getFilePath: () => string | null;
  getMarkdown: () => string;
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
    let baseName = filePath
      ? (filePath.split(/[/\\]/).pop() ?? "document").replace(/\.md$/i, "")
      : "document";
    /* CR-51 / T-018：frontmatter 覆盖仅在显式开启时生效，且只接受白名单键。 */
    const overrides = localStorage.getItem(FRONTMATTER_EXPORT_KEY) === "1"
      ? parseFrontmatter(deps.getMarkdown())
      : {};
    if (overrides.title) baseName = overrides.title.replace(/[/\\<>:"|?*]/g, "_").slice(0, 120);

    /* T-017 三模式：same=文档同目录 / custom=自定义目录 / last=上次导出目录（默认）。 */
    const mode = localStorage.getItem(EXPORT_DIR_MODE_KEY) || "last";
    let defaultDir: string | null = null;
    if (mode === "same") {
      defaultDir = filePath ? dirOf(filePath) : null;
    } else if (mode === "custom") {
      defaultDir = localStorage.getItem(EXPORT_CUSTOM_DIR_KEY) || null;
    } else {
      const last = localStorage.getItem(LAST_EXPORT_KEY);
      defaultDir = last ? dirOf(last) : null;
    }
    /* frontmatter export_dir：相对文档目录解析，优先于偏好；不可用时保留偏好目录。 */
    if (overrides.dir && filePath) {
      const base = dirOf(filePath);
      if (base) defaultDir = `${base}/${overrides.dir.replace(/\\/g, "/")}`;
    }
    try {
      const target = await invoke<string | null>("pick_export_path", {
        defaultDir,
        fileName: `${baseName}.html`,
      });
      if (!target) return;
      await invoke("save_text_file", { path: target, content: buildStandaloneHtml(view, overrides.title || baseName) });
      localStorage.setItem(LAST_EXPORT_KEY, target);
      deps.notify(`已导出 HTML：${target}`);
      /* T-017：导出后动作（默认 none）；失败只提示，不影响导出结果。 */
      const after = overrides.after || localStorage.getItem(EXPORT_AFTER_KEY) || "none";
      if (after !== "none") {
        try {
          await invoke("reveal_path", { path: target, reveal: after === "reveal" });
        } catch (error) {
          deps.notify(`已导出，但打开失败：${String(error)}`);
        }
      }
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
      /* CR-51 / T-017：覆盖导出同样遵循导出后动作偏好。 */
      const after = localStorage.getItem(EXPORT_AFTER_KEY) || "none";
      if (after !== "none") {
        try {
          await invoke("reveal_path", { path: last, reveal: after === "reveal" });
        } catch (error) {
          deps.notify(`已覆盖，但打开失败：${String(error)}`);
        }
      }
    } catch (error) {
      deps.notify(String(error));
    }
  }

  return { exportHtml, exportOverwrite };
}

/* 自动化/验证入口：detail 为 "html" | "overwrite"（纯字符串）。 */
export const EXPORT_EVENT = "xinfeimd:export";
