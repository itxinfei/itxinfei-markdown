import { computed, ref, type Ref } from "vue";
import { invoke } from "@tauri-apps/api/core";
import { dispose } from "../core/lifecycle";

/* CR-58：写盘失败必须让用户知道（E-03「明确提示、不崩溃、不改文件」）。
   复用状态栏提示通道 xinfeimd:notice，不新增提示层级。 */
function notify(text: string): void {
  window.dispatchEvent(new CustomEvent("xinfeimd:notice", { detail: text }));
}

/**
 * 文档管理 composable：持有当前文件路径、文件名与脏状态，
 * 提供新建 / 打开 / 保存 / 另存为操作。
 *
 * 写盘统一走 Rust save_text_file（临时文件 + rename 原子写入，对齐 C-10）。
 * 每次写盘前读回磁盘内容与 lastSavedContent 比对，不一致则跳过写入并置
 * externalChanged，绝不静默覆盖外部变更（C-12）。
 * getContent / setContent 由调用方注入，分别对接编辑器的读内容与写内容。
 */
export interface DocumentManager {
  /** 当前文件完整路径；空字符串表示未保存的新文档。 */
  filePath: Ref<string>;
  /** 当前文件名（无路径时回退为「无标题」）。 */
  fileName: Ref<string>;
  /** 内容是否已修改但未保存。 */
  dirty: Ref<boolean>;
  /** 磁盘文件在编辑器之外被修改，保存已被跳过。 */
  externalChanged: Ref<boolean>;
  /** 新建空文档：清空编辑器内容与路径，脏标记清除。 */
  newFile: () => void;
  /** CR-53 / T-011：导入外来内容为未保存新文档（建议另存为 .md）。 */
  loadImported: (markdown: string, suggestedName: string) => void;
  /** 打开文件：弹出选择器 → 读文件 → 写入编辑器，成功后清除脏标记。 */
  openFile: () => Promise<void>;
  /** 保存：已有路径直接原子写入；无路径时转调另存为。 */
  saveFile: () => Promise<void>;
  /** 另存为：弹出保存对话框 → 原子写入 → 更新路径与文件名。 */
  saveFileAs: () => Promise<void>;
  /** 侧边栏打开已知路径：写入内容并同步路径、文件名与脏状态。 */
  openPath: (path: string, content: string) => void;
  /** 编辑区内容变化时标记为未保存。 */
  markDirty: () => void;
  /** 最近关闭栈长度（只含已保存路径，最多 20 条）。 */
  recentClosedCount: Ref<number>;
  /** T-005：重开最近关闭文件；空栈或读取失败返回 false。 */
  reopenLast: () => Promise<boolean>;
  /** CR-58 / E-02 三选一之一：保留本地并覆盖磁盘。 */
  overwriteDisk: () => Promise<boolean>;
  /** CR-58 / E-02 三选一之二：放弃本地改动，采用磁盘版本。 */
  acceptDisk: () => Promise<boolean>;
  /** CR-62：写盘成功计数。草稿侧据此删除已落盘的草稿（不猜 dirty 变化）。 */
  savedTick: Ref<number>;
}

/** 从完整路径取文件名，路径分隔符兼容 Windows 与 POSIX。 */
function baseName(path: string): string {
  if (!path) return "无标题";
  const parts = path.split(/[/\\]/);
  return parts[parts.length - 1] || "无标题";
}

export function useDocument(
  getContent: () => string,
  setContent: (markdown: string) => void
): DocumentManager {
  const filePath = ref("");
  const fileName = ref("无标题");
  const dirty = ref(false);
  const externalChanged = ref(false);
  /** 上一次成功写盘（或打开）的内容，作为外部变更比对基准。 */
  const lastSavedContent = ref("");
  /* T-005 / UQ-07：最近关闭栈只存路径，不存未保存草稿。
     上限 20 条为本次实现的默认假设，可由 CR 覆盖。 */
  const recentClosed = ref<string[]>([]);
  const recentClosedCount = computed(() => recentClosed.value.length);
  /* CR-62：写盘成功一次加一，供草稿侧判断「内容已在磁盘上」。 */
  const savedTick = ref(0);
  let suppressCloseRecord = false;

  /** 读回磁盘内容；读不到也按「有变更」处理，避免覆盖未知状态。 */
  async function hasExternalChange(): Promise<boolean> {
    if (!filePath.value) return false;
    try {
      const disk = await invoke<string>("read_text_file", { path: filePath.value });
      return disk !== lastSavedContent.value;
    } catch {
      return true;
    }
  }

  function resetExternalState(content: string): void {
    lastSavedContent.value = content;
    externalChanged.value = false;
    dirty.value = false;
  }

  /* 关闭当前路径时入栈；未保存内容按 UQ-07 丢弃，不做草稿恢复。 */
  function recordClose(): void {
    if (suppressCloseRecord || !filePath.value) return;
    recentClosed.value = [filePath.value, ...recentClosed.value.filter((p) => p !== filePath.value)].slice(0, 20);
  }

  /** M-8：文档离开（关闭 / 切走 / 被导入内容替换）时按台账逆序释放它的登记资源。
      无登记项时 dispose 返回 { released: 0, remaining: 0 }——这是「无资源需释放」
      的真实结果，不是跳过；S-08 逐轮读 exportLedger 的 remaining 作判据。 */
  function releaseDoc(docId: string): void {
    void dispose(docId || "untitled");
  }

  function applyPath(path: string, content: string): void {
    setContent(content);
    filePath.value = path;
    fileName.value = baseName(path);
    resetExternalState(content);
  }

  async function reopenLast(): Promise<boolean> {
    const path = recentClosed.value[0];
    if (!path) return false;
    try {
      /* 重开以磁盘当前内容为准：外部变更在这种情况下不是冲突，而是要读取的新内容。 */
      const content = await invoke<string>("read_text_file", { path });
      suppressCloseRecord = true;
      applyPath(path, content);
      recentClosed.value = recentClosed.value.slice(1);
      return true;
    } catch (error) {
      console.error("重开最近关闭文件失败:", error);
      return false;
    } finally {
      suppressCloseRecord = false;
    }
  }

  function newFile(): void {
    recordClose();
    releaseDoc(filePath.value);
    setContent("");
    filePath.value = "";
    fileName.value = "无标题";
    resetExternalState("");
  }

  /* CR-53 / T-011：Pandoc 导入结果作为未保存新文档，路径留空、内容置入编辑器，
     文件名用作另存建议；源文档磁盘内容不被触碰。 */
  function loadImported(markdown: string, suggestedName: string): void {
    recordClose();
    releaseDoc(filePath.value);
    setContent(markdown);
    filePath.value = "";
    fileName.value = suggestedName || "导入文档";
    resetExternalState(markdown);
    markDirty();
  }

  /** 侧边栏/文件列表已持有路径与内容，无需再弹原生选择器。 */
  function openPath(path: string, content: string): void {
    recordClose();
    releaseDoc(filePath.value);
    applyPath(path, content);
  }

  function markDirty(): void {
    dirty.value = true;
  }

  async function openFile(): Promise<void> {
    try {
      const path = await invoke<string | null>("pick_file_path");
      if (!path) return;
      const content = await invoke<string>("read_text_file", { path });
      recordClose();
      releaseDoc(filePath.value);
      applyPath(path, content);
    } catch (error) {
      console.error("打开文件失败:", error);
    }
  }

  async function saveFile(): Promise<void> {
    const content = getContent();
    // 从未保存过的文档，保存操作转调另存以弹保存对话框。
    if (!filePath.value) {
      await saveFileAs();
      return;
    }
    if (await hasExternalChange()) {
      externalChanged.value = true;
      console.warn("保存已跳过：磁盘文件在编辑器之外被修改", filePath.value);
      return;
    }
    try {
      await invoke("save_text_file", { path: filePath.value, content });
      lastSavedContent.value = content;
      externalChanged.value = false;
      dirty.value = false;
      savedTick.value += 1;
    } catch (error) {
      console.error("保存文件失败:", error);
      notify(`保存失败：${String(error)}`);
    }
  }

  /* CR-58 / E-02：外部变更三选一。saveFile() 只负责「发现冲突并停下」，
     三个动作各自显式调用，绝不静默覆盖磁盘。 */

  /** 选一：保留本地内容，明确覆盖磁盘版本。 */
  async function overwriteDisk(): Promise<boolean> {
    if (!filePath.value) return false;
    const content = getContent();
    try {
      await invoke("save_text_file", { path: filePath.value, content });
      lastSavedContent.value = content;
      externalChanged.value = false;
      dirty.value = false;
      savedTick.value += 1;
      return true;
    } catch (error) {
      console.error("覆盖保存失败:", error);
      notify(`覆盖失败：${String(error)}`);
      return false;
    }
  }

  /** 选二：放弃本地改动，采用磁盘当前版本。 */
  async function acceptDisk(): Promise<boolean> {
    if (!filePath.value) return false;
    try {
      const disk = await invoke<string>("read_text_file", { path: filePath.value });
      setContent(disk);
      resetExternalState(disk);
      savedTick.value += 1;
      return true;
    } catch (error) {
      console.error("读取磁盘版本失败:", error);
      return false;
    }
  }

  async function saveFileAs(): Promise<void> {
    const content = getContent();
    try {
      const path = await invoke<string | null>("pick_save_path");
      if (!path) return;
      await invoke("save_text_file", { path, content });
      filePath.value = path;
      fileName.value = baseName(path);
      resetExternalState(content);
      savedTick.value += 1;
    } catch (error) {
      console.error("另存为失败:", error);
      notify(`另存为失败：${String(error)}`);
    }
  }

  return {
    filePath,
    fileName,
    dirty,
    externalChanged,
    newFile,
    loadImported,
    openFile,
    saveFile,
    saveFileAs,
    openPath,
    markDirty,
    recentClosedCount,
    reopenLast,
    overwriteDisk,
    acceptDisk,
    savedTick,
  };
}
