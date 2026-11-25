import { computed, ref, watch, type ComputedRef, type Ref } from "vue";
import { isTauri, listBrowserDocs, pickFolderMd, readDocument } from "./platform";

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
    busy.value = true;
    try {
      const result = await pickFolderMd(root.value);
      if (!result) {
        notice.value = "未选择文件夹";
        return;
      }
      root.value = result.root;
      localStorage.setItem(ROOT_KEY, result.root);
      files.value = result.files.map((file) => ({
        name: file.name,
        path: file.path,
        summary: file.summary,
      }));
      if (!result.files.length) notice.value = "该文件夹下没有 .md 文件";
    } catch (error) {
      notice.value = String(error);
    } finally {
      busy.value = false;
    }
  }

  /* 浏览器预览里优先复用已读入的文件，避免每次 Ctrl+P 都重新弹目录选择器；
     桌面窗口沿用记住的根目录扫描，菜单与快捷键同时触发也无副作用。 */
  async function open(): Promise<void> {
    visible.value = true;
    if (!files.value.length && !isTauri()) {
      files.value = listBrowserDocs().map((doc) => ({
        name: doc.name,
        path: doc.path,
        summary: doc.summary,
      }));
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
    const content = await readDocument(file.path);
    if (content === null) {
      notice.value = `读取失败：${file.name}`;
      return;
    }
    onPick(file.path, content);
    setRootFromPath(file.path);
    close();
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
