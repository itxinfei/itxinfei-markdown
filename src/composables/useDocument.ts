import { ref, type Ref } from "vue";
import { invoke } from "@tauri-apps/api/core";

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

  function newFile(): void {
    setContent("");
    filePath.value = "";
    fileName.value = "无标题";
    resetExternalState("");
  }

  /** 侧边栏/文件列表已持有路径与内容，无需再弹原生选择器。 */
  function openPath(path: string, content: string): void {
    setContent(content);
    filePath.value = path;
    fileName.value = baseName(path);
    resetExternalState(content);
  }

  function markDirty(): void {
    dirty.value = true;
  }

  async function openFile(): Promise<void> {
    try {
      const path = await invoke<string | null>("pick_file_path");
      if (!path) return;
      const content = await invoke<string>("read_text_file", { path });
      setContent(content);
      filePath.value = path;
      fileName.value = baseName(path);
      resetExternalState(content);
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
    } catch (error) {
      console.error("保存文件失败:", error);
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
    } catch (error) {
      console.error("另存为失败:", error);
    }
  }

  return {
    filePath,
    fileName,
    dirty,
    externalChanged,
    newFile,
    openFile,
    saveFile,
    saveFileAs,
    openPath,
    markDirty,
  };
}
