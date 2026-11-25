/*
 * CR-53 / T-015：自定义导出条目。
 * - 条目存 localStorage `xinfeimd-custom-exports`：id/name/command/args/outName/enabled。
 * - 偏好变更后 sync() 调 Rust `sync_custom_exports` 运行时重建原生子菜单。
 * - 菜单点击（file-export-custom-<id>）→ run()：当前文档须已保存，后端计算同目录输出路径，
 *   命令白名单 + 独立 argv 无 shell + 20 秒超时。
 * - 默认无预置条目（不捆绑、不给"以防万一"的备用入口）。
 */
import { invoke } from "@tauri-apps/api/core";

const STORAGE_KEY = "xinfeimd-custom-exports";

export interface CustomExportEntry {
  id: string;
  name: string;
  command: string;
  args: string[];
  outName: string;
  enabled: boolean;
}

function isTauri(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

export function readCustomExports(): CustomExportEntry[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((e) => e && typeof e.id === "string" && typeof e.name === "string")
      .map((e) => ({
        id: String(e.id),
        name: String(e.name),
        command: String(e.command ?? ""),
        args: Array.isArray(e.args) ? e.args.map(String) : [],
        outName: String(e.outName ?? ""),
        enabled: Boolean(e.enabled),
      }));
  } catch {
    return [];
  }
}

export function writeCustomExports(entries: CustomExportEntry[]): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(entries));
}

export function useCustomExports(
  getFilePath: () => string | null,
  notify: (message: string) => void
) {
  async function sync(entries: CustomExportEntry[]): Promise<void> {
    if (!isTauri()) return;
    try {
      await invoke("sync_custom_exports", { entries });
    } catch (error) {
      notify(`同步自定义导出菜单失败：${String(error)}`);
    }
  }

  async function run(id: string): Promise<void> {
    if (!isTauri()) {
      notify("自定义导出需在 Tauri 桌面窗口中使用");
      return;
    }
    const entry = readCustomExports().find((e) => e.id === id);
    if (!entry) {
      notify(`未找到导出条目：${id}`);
      return;
    }
    const filePath = getFilePath();
    if (!filePath) {
      notify("请先保存文档再执行自定义导出");
      return;
    }
    try {
      const out = await invoke<string>("run_custom_export", { entry, filePath });
      notify(`已导出：${out}`);
    } catch (error) {
      notify(`自定义导出失败：${String(error)}`);
    }
  }

  return { sync, run };
}
