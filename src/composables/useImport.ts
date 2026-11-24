/*
 * CR-53 / T-011：Pandoc 导入。
 * - 仅在本机检测到 Pandoc 时启用（pandoc_available）；无则提示安装指引、不捆绑。
 * - 导入经原生文件选择器（pick_import_path），Rust pandoc_import 白名单格式转 markdown；
 * - 结果作为「未保存的新文档」返回，由调用方写文档模型并提示另存为，避免覆盖源文件。
 * 自动化入口：CDP 无法点原生对话框，detail 为纯字符串 "check" | "import"。
 */
import { invoke } from "@tauri-apps/api/core";

export const PANDOC_FORMATS = [
  "docx", "latex", "tex", "ltx", "rst", "org", "wiki", "dokuwiki", "textile", "opml", "epub",
] as const;

function isTauri(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

export function useImport(notify: (message: string) => void) {
  async function pandocAvailable(): Promise<boolean> {
    if (!isTauri()) return false;
    try {
      return await invoke<boolean>("pandoc_available", { pandocBin: null });
    } catch {
      return false;
    }
  }

  /* 导入后返回 { markdown, sourcePath }：调用方另存为新 .md，不覆盖源文件。 */
  async function importDocument(): Promise<{ markdown: string; sourcePath: string } | null> {
    if (!isTauri()) {
      notify("导入需在 Tauri 桌面窗口中使用");
      return null;
    }
    if (!(await pandocAvailable())) {
      notify("未检测到 Pandoc，请先安装并加入 PATH（https://pandoc.org/installing.html）");
      return null;
    }
    try {
      const path = await invoke<string | null>("pick_import_path");
      if (!path) return null;
      const ext = path.split(".").pop()?.toLowerCase() ?? "";
      if (!PANDOC_FORMATS.includes(ext as (typeof PANDOC_FORMATS)[number])) {
        notify(`不支持的导入格式：${ext || "无扩展名"}`);
        return null;
      }
      const markdown = await invoke<string>("pandoc_import", { path, format: ext, pandocBin: null });
      notify(`已导入：${path.split(/[/\\]/).pop()}（请另存为 .md）`);
      return { markdown, sourcePath: path };
    } catch (error) {
      notify(`导入失败：${String(error)}`);
      return null;
    }
  }

  return { pandocAvailable, importDocument };
}

export const IMPORT_EVENT = "xinfeimd:import";
