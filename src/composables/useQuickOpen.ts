import { computed, ref, watch, type ComputedRef, type Ref } from "vue";
import { invoke } from "@tauri-apps/api/core";

/**
 * 快速打开（T-004 / Ctrl+P）：模糊匹配当前文件夹内的 .md 文件。
 *
 * 文件集合由 Rust quick_open_scan 提供，与文件列表面板共用同一套过滤与摘要，
 * 因此两个入口看到的候选文件一致。根目录记住在 localStorage，打开任一文件
 * 时自动切换到该文件所在目录，避免每次都要重新选文件夹。
 */
export interface QuickFile {
  name: string;
  path: string;
  summary: string;
}

export type QuickOpenMode = "files" | "content";

export interface SearchHit {
  name: string;
  path: string;
  line: number;
  column: number;
  snippet: string;
  score: number;
}

interface WorkspaceSearchResponse {
  indexed: number;
  changed: number;
  removed: number;
  tookMs: number;
  results: SearchHit[];
}

interface QuickOpenScan {
  root: string;
  files: QuickFile[];
}

export interface QuickOpen {
  visible: Ref<boolean>;
  mode: Ref<QuickOpenMode>;
  query: Ref<string>;
  files: Ref<QuickFile[]>;
  contentResults: Ref<SearchHit[]>;
  contentMeta: Ref<string>;
  root: Ref<string>;
  activeIndex: Ref<number>;
  activeCount: ComputedRef<number>;
  notice: Ref<string>;
  busy: Ref<boolean>;
  filtered: ComputedRef<QuickFile[]>;
  open: () => Promise<void>;
  close: () => void;
  setMode: (next: QuickOpenMode) => void;
  move: (delta: number) => void;
  choose: (index: number) => Promise<void>;
  rescan: () => Promise<void>;
  rebuildIndex: () => Promise<void>;
  setRootFromPath: (path: string) => void;
}

const ROOT_KEY = "xinfeimd-quick-open-root";
const MAX_RESULTS = 50;
const CONTENT_DEBOUNCE_MS = 180;

/** 连续子串优先于分散子序列；返回 -1 表示不匹配。纯函数，可单独验证。 */
export function fuzzyScore(text: string, query: string): number {
  if (!query) return 0;
  const target = text.toLowerCase();
  const needle = query.toLowerCase();
  const direct = target.indexOf(needle);
  if (direct >= 0) return 1000 - direct;

  let cursor = 0;
  let score = 0;
  let lastHit = -1;
  for (let i = 0; i < target.length && cursor < needle.length; i += 1) {
    if (target[i] === needle[cursor]) {
      score += lastHit >= 0 && i - lastHit === 1 ? 4 : 1;
      lastHit = i;
      cursor += 1;
    }
  }
  return cursor === needle.length ? score : -1;
}

/** 兼容 Windows 反斜杠与 POSIX 斜杠，取路径的目录部分。 */
export function dirnameOf(path: string): string {
  const index = Math.max(path.lastIndexOf("\\"), path.lastIndexOf("/"));
  return index > 0 ? path.slice(0, index) : "";
}

function isTauri(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

export function useQuickOpen(
  onPick: (path: string, content: string, match?: string) => void
): QuickOpen {
  const visible = ref(false);
  const mode = ref<QuickOpenMode>("files");
  const query = ref("");
  const files = ref<QuickFile[]>([]);
  const contentResults = ref<SearchHit[]>([]);
  const contentMeta = ref("");
  const root = ref(localStorage.getItem(ROOT_KEY) ?? "");
  const activeIndex = ref(0);
  const notice = ref("");
  const busy = ref(false);
  let contentTimer: number | undefined;
  let contentSeq = 0;

  const filtered = computed<QuickFile[]>(() => {
    const needle = query.value.trim();
    if (!needle) return files.value.slice(0, MAX_RESULTS);
    return files.value
      .map((file) => ({
        file,
        score: Math.max(
          fuzzyScore(file.name, needle),
          fuzzyScore(file.path, needle) * 0.5
        ),
      }))
      .filter((entry) => entry.score >= 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, MAX_RESULTS)
      .map((entry) => entry.file);
  });

  const activeCount = computed(() =>
    mode.value === "content" ? contentResults.value.length : filtered.value.length
  );

  async function scan(): Promise<void> {
    notice.value = "";
    if (!isTauri()) {
      notice.value = "快速打开需在 Tauri 桌面窗口中使用";
      return;
    }
    busy.value = true;
    try {
      const result = await invoke<QuickOpenScan | null>("quick_open_scan", {
        root: root.value || null,
      });
      if (!result) {
        notice.value = "未选择文件夹";
        return;
      }
      root.value = result.root;
      localStorage.setItem(ROOT_KEY, result.root);
      files.value = result.files;
      if (!result.files.length) notice.value = "该文件夹下没有 .md 文件";
    } catch (error) {
      notice.value = String(error);
    } finally {
      busy.value = false;
    }
  }

  async function searchContent(): Promise<void> {
    const needle = query.value.trim();
    if (mode.value !== "content") return;
    if (!needle) {
      contentResults.value = [];
      contentMeta.value = "";
      notice.value = "";
      return;
    }
    if (!root.value) {
      contentResults.value = [];
      notice.value = "请先选择工作区文件夹";
      return;
    }
    if (!isTauri()) {
      notice.value = "正文搜索需在 Tauri 桌面窗口中使用";
      return;
    }
    const seq = ++contentSeq;
    busy.value = true;
    try {
      const result = await invoke<WorkspaceSearchResponse>("workspace_search", {
        root: root.value,
        query: needle,
        limit: MAX_RESULTS,
      });
      if (seq !== contentSeq) return;
      contentResults.value = result.results;
      contentMeta.value = `索引 ${result.indexed} 篇 · ${result.tookMs} ms`;
      notice.value = result.results.length ? "" : "正文中没有命中";
    } catch (error) {
      if (seq === contentSeq) {
        contentResults.value = [];
        notice.value = String(error);
      }
    } finally {
      if (seq === contentSeq) busy.value = false;
    }
  }

  /* 已缓存时只聚焦，不重复扫描；菜单加速器和前端快捷键同时触发也无副作用。 */
  async function open(): Promise<void> {
    visible.value = true;
    if (mode.value === "content") {
      if (!root.value) {
        notice.value = "请先切换文件夹";
        return;
      }
      if (query.value.trim()) void searchContent();
      return;
    }
    if (!isTauri()) {
      notice.value = "快速打开需在 Tauri 桌面窗口中使用";
      return;
    }
    if (!files.value.length) await scan();
  }

  function close(): void {
    visible.value = false;
    query.value = "";
    contentResults.value = [];
    contentMeta.value = "";
    activeIndex.value = 0;
    notice.value = "";
    if (contentTimer !== undefined) {
      window.clearTimeout(contentTimer);
      contentTimer = undefined;
    }
  }

  function setMode(next: QuickOpenMode): void {
    if (mode.value === next) return;
    mode.value = next;
    activeIndex.value = 0;
    notice.value = "";
    if (next === "content" && query.value.trim()) void searchContent();
  }

  function move(delta: number): void {
    const total = activeCount.value;
    if (!total) {
      activeIndex.value = 0;
      return;
    }
    activeIndex.value = (activeIndex.value + delta + total) % total;
  }

  async function choose(index: number): Promise<void> {
    if (mode.value === "content") {
      const hit = contentResults.value[index];
      if (!hit) return;
      try {
        const content = await invoke<string>("read_text_file", { path: hit.path });
        onPick(hit.path, content, query.value.trim());
        setRootFromPath(hit.path);
        close();
      } catch (error) {
        notice.value = String(error);
      }
      return;
    }
    const file = filtered.value[index];
    if (!file) return;
    try {
      const content = await invoke<string>("read_text_file", { path: file.path });
      onPick(file.path, content);
      setRootFromPath(file.path);
      close();
    } catch (error) {
      notice.value = String(error);
    }
  }

  async function rescan(): Promise<void> {
    files.value = [];
    query.value = "";
    activeIndex.value = 0;
    await scan();
  }

  async function rebuildIndex(): Promise<void> {
    if (!root.value) {
      notice.value = "请先选择工作区文件夹";
      return;
    }
    if (!isTauri()) {
      notice.value = "索引重建需在 Tauri 桌面窗口中使用";
      return;
    }
    busy.value = true;
    try {
      const result = await invoke<WorkspaceSearchResponse>(
        "rebuild_workspace_index",
        { root: root.value }
      );
      contentMeta.value = `索引 ${result.indexed} 篇 · ${result.tookMs} ms`;
      notice.value = result.indexed ? "" : "该文件夹下没有可索引的 .md 文件";
      if (query.value.trim()) await searchContent();
      else contentResults.value = [];
    } catch (error) {
      notice.value = String(error);
    } finally {
      busy.value = false;
    }
  }

  /* 打开任一文件后把根目录对齐到该文件所在目录；缓存作废，下次打开时重扫。 */
  function setRootFromPath(path: string): void {
    const dir = dirnameOf(path);
    if (!dir || dir === root.value) return;
    root.value = dir;
    localStorage.setItem(ROOT_KEY, dir);
    files.value = [];
    contentResults.value = [];
    contentMeta.value = "";
  }

  watch([query, mode], () => {
    activeIndex.value = 0;
    if (contentTimer !== undefined) {
      window.clearTimeout(contentTimer);
      contentTimer = undefined;
    }
    if (mode.value !== "content") return;
    const needle = query.value.trim();
    if (!needle) {
      contentResults.value = [];
      contentMeta.value = "";
      notice.value = "";
      return;
    }
    contentTimer = window.setTimeout(() => {
      contentTimer = undefined;
      void searchContent();
    }, CONTENT_DEBOUNCE_MS);
  });

  return {
    visible,
    mode,
    query,
    files,
    contentResults,
    contentMeta,
    root,
    activeIndex,
    activeCount,
    notice,
    busy,
    filtered,
    open,
    close,
    setMode,
    move,
    choose,
    rescan,
    rebuildIndex,
    setRootFromPath,
  };
}
