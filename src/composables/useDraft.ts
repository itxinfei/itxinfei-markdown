/* CR-62 / S-06：崩溃恢复草稿的写入策略（D-34 第 2 条）

   触发口径沿用方案 4.4 既有值，**不新增数值**：
     - 内容变化后 30 s，或本次增量累计 500 字，**取先到**
     - 三类补写点：切文档前 / 窗口失焦 / 退出前（均由 App 调用 flush）
   只对「有路径且 dirty」的文档写草稿：无路径的新文档没有 docId，也不存在
   「磁盘版本」，恢复语义不成立（该限制写入 CR 卡）。

   草稿写盘走 Rust save_draft → 4.2 原子状态机（唯一写盘出口），本文件不碰 fs。
   写失败绝不阻断编辑：草稿是保险，不是主流程。 */

import { invoke } from "@tauri-apps/api/core";

/** 偏好键：崩溃恢复草稿（默认开启，关闭后 S-06 判 N/A）。 */
export const DRAFT_ENABLED_KEY = "xinfeimd-crash-draft";
export const DRAFT_INTERVAL_MS = 30_000;
export const DRAFT_CHARS = 500;

export interface DraftMeta {
  docId: string;
  path: string;
  fileName: string;
  chars: number;
  savedAt: number;
  ageMs: number;
}

export interface Draft {
  docId: string;
  path: string;
  chars: number;
  diskMtime: number;
  diskHash: string;
  savedAt: number;
  text: string;
}

export function draftEnabled(): boolean {
  return localStorage.getItem(DRAFT_ENABLED_KEY) !== "0";
}

export interface DraftKeeper {
  /** 编辑器内容变化时调用。 */
  noteChange: (text: string) => void;
  /** 立刻补写（切文档 / 失焦 / 退出前）。 */
  flush: () => Promise<void>;
  /** 基线重置（打开新文档 / 恢复草稿后）。 */
  reset: (text: string) => void;
  /** 换文档后按当前内容同步基线（不传参，直接取当前内容）。 */
  syncBaseline: () => void;
  /** 保存成功或采用磁盘版本后删掉当前草稿。 */
  discardCurrent: () => Promise<void>;
}

export function useDraft(
  getPath: () => string,
  isDirty: () => boolean,
  getContent: () => string
): DraftKeeper {
  /** 上次成功写草稿（或基线重置）时的字符数。 */
  let baseline = 0;
  let timer: number | null = null;
  let lastDocId = "";
  /** 基线对应的文档路径：切文档后字符数不可比，必须重置。 */
  let lastPath = "";

  function clearTimer(): void {
    if (timer !== null) {
      window.clearTimeout(timer);
      timer = null;
    }
  }

  async function flush(): Promise<void> {
    clearTimer();
    if (!draftEnabled()) return;
    const path = getPath();
    if (!path || !isDirty()) return;
    const text = getContent();
    if (text.length === baseline) return;
    try {
      const meta = await invoke<DraftMeta>("save_draft", { path, content: text });
      lastDocId = meta.docId;
      baseline = text.length;
      lastPath = path;
    } catch {
      /* 草稿写失败不影响编辑；下次变化会再试。 */
    }
  }

  function arm(): void {
    if (timer !== null) return;
    timer = window.setTimeout(() => {
      timer = null;
      void flush();
    }, DRAFT_INTERVAL_MS);
  }

  function noteChange(text: string): void {
    if (!draftEnabled() || !getPath()) return;
    const path = getPath();
    /* 切了文档：旧基线不可比（500 字增量会算错），按新文档重置基线。 */
    if (path !== lastPath) {
      lastPath = path;
      baseline = text.length;
      clearTimer();
      arm();
      return;
    }
    if (Math.abs(text.length - baseline) >= DRAFT_CHARS) {
      void flush();
      return;
    }
    arm();
  }

  function reset(text: string): void {
    clearTimer();
    baseline = text.length;
    lastPath = getPath();
  }

  function syncBaseline(): void {
    reset(getContent());
  }

  async function discardCurrent(): Promise<void> {
    clearTimer();
    if (!lastDocId) return;
    const docId = lastDocId;
    lastDocId = "";
    try {
      await invoke("discard_draft", { docId });
    } catch {
      /* 删不掉就留着，7 天 TTL 兜底。 */
    }
  }

  return { noteChange, flush, reset, syncBaseline, discardCurrent };
}
