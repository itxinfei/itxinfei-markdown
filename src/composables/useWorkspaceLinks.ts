/* P-04 双链数据层：调用 Rust `workspace_links`，按当前文档派生反链/出链/关系图。 */
import { ref } from "vue";
import { invoke } from "@tauri-apps/api/core";

export interface WikiLink {
  source: string;
  sourceName: string;
  target: string;
  raw: string;
  line: number;
  column: number;
  resolved: string | null;
}

export interface LinkNode {
  id: string;
  label: string;
  path: string;
}

export interface LinkEdge {
  source: string;
  target: string;
}

export interface WorkspaceLinksData {
  files: string[];
  links: WikiLink[];
  backlinks: WikiLink[];
  outgoing: WikiLink[];
  unresolved: WikiLink[];
  nodes: LinkNode[];
  edges: LinkEdge[];
  ambiguous: string[];
}

export const QUICK_ROOT_KEY = "xinfeimd-quick-open-root";
export const WORKSPACE_ROOT_KEY = "xinfeimd-workspace-root";

export function workspaceRootFor(docPath: string): string {
  const stored = localStorage.getItem(WORKSPACE_ROOT_KEY) || localStorage.getItem(QUICK_ROOT_KEY) || "";
  if (stored) return stored;
  return docPath.replace(/[\\/][^\\/]*$/, "");
}

export function useWorkspaceLinks() {
  const data = ref<WorkspaceLinksData>({
    files: [], links: [], backlinks: [], outgoing: [], unresolved: [], nodes: [], edges: [], ambiguous: [],
  });
  const loading = ref(false);
  const error = ref("");
  const root = ref("");

  async function refresh(docPath: string): Promise<void> {
    const target = workspaceRootFor(docPath);
    root.value = target;
    if (!target) {
      error.value = "请先打开文件夹或文档";
      return;
    }
    if (typeof window === "undefined" || !("__TAURI_INTERNALS__" in window)) {
      error.value = "双链需在 Tauri 桌面窗口中使用";
      return;
    }
    loading.value = true;
    error.value = "";
    try {
      data.value = await invoke<WorkspaceLinksData>("workspace_links", {
        root: target,
        docPath: docPath || null,
      });
    } catch (reason) {
      error.value = String(reason);
    } finally {
      loading.value = false;
    }
  }

  return { data, loading, error, root, refresh };
}
