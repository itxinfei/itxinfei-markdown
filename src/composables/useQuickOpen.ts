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

interface QuickOpenScan {
  root: string;
  files: QuickFile[];
}

export interface QuickOpen {
  visible: Ref<boolean>;
  query: Ref<string>;
  files: Ref<QuickFile[]>;
  root: Ref<string>;
  activeIndex: Ref<number>;
  notice: Ref<string>;
  busy: Ref<boolean>;
  filtered: ComputedRef<QuickFile[]>;
  open: () => Promise<void>;
  close: () => void;
  move: (delta: number) => void;
  choose: (index: number) => Promise<void>;
  rescan: () => Promise<void>;
  setRootFromPath: (path: string) => void;
}

const ROOT_KEY = "xinfeimd-quick-open-root";
const MAX_RESULTS = 50;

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
  onPick: (path: string, content: string) => void
): QuickOpen {
  const visible = ref(false);
  const query = ref("");
  const files = ref<QuickFile[]>([]);
  const root = ref(localStorage.getItem(ROOT_KEY) ?? "");
  const activeIndex = ref(0);
  const notice = ref("");
  const busy = ref(false);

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

  /* 已缓存时只聚焦，不重复扫描；菜单加速器和前端快捷键同时触发也无副作用。 */
  async function open(): Promise<void> {
    visible.value = true;
    if (!isTauri()) {
      notice.value = "快速打开需在 Tauri 桌面窗口中使用";
      return;
    }
    if (!files.value.length) await scan();
  }

  function close(): void {
    visible.value = false;
    query.value = "";
    activeIndex.value = 0;
    notice.value = "";
  }

  function move(delta: number): void {
    const total = filtered.value.length;
    if (!total) {
      activeIndex.value = 0;
      return;
    }
    activeIndex.value = (activeIndex.value + delta + total) % total;
  }

  async function choose(index: number): Promise<void> {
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

  /* 打开任一文件后把根目录对齐到该文件所在目录；缓存作废，下次打开时重扫。 */
  function setRootFromPath(path: string): void {
    const dir = dirnameOf(path);
    if (!dir || dir === root.value) return;
    root.value = dir;
    localStorage.setItem(ROOT_KEY, dir);
    files.value = [];
  }

  watch(query, () => {
    activeIndex.value = 0;
  });

  return {
    visible,
    query,
    files,
    root,
    activeIndex,
    notice,
    busy,
    filtered,
    open,
    close,
    move,
    choose,
    rescan,
    setRootFromPath,
  };
}
