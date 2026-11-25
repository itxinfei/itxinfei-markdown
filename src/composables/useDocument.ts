import { ref, type Ref } from "vue";
import {
  baseName,
  isTauri,
  openDocument,
  readDocument,
  saveDocument,
} from "./platform";

/**
 * 文档管理：路径 / 文件名 / 脏状态 / 外部变更保护 / 操作反馈。
 * 文件读写统一走 platform.ts，桌面与浏览器预览都有真实动作。
 * 写盘前读回磁盘内容与 lastSavedContent 比对，不一致则跳过写入（C-12）。
 */
export interface DocumentManager {
  filePath: Ref<string>;
  fileName: Ref<string>;
  dirty: Ref<boolean>;
  externalChanged: Ref<boolean>;
  notice: Ref<string>;
  newFile: () => void;
  openFile: () => Promise<void>;
  saveFile: () => Promise<void>;
  saveFileAs: () => Promise<void>;
  openPath: (path: string, content: string) => void;
  markDirty: () => void;
}

export function useDocument(
  getContent: () => string,
  setContent: (markdown: string) => void
): DocumentManager {
  const filePath = ref("");
  const fileName = ref("无标题");
  const dirty = ref(false);
  const externalChanged = ref(false);
  const notice = ref("");
  const lastSavedContent = ref("");

  function say(message: string): void {
    notice.value = message;
  }

  /** 浏览器预览没有磁盘路径，外部变更检测不适用。 */
  async function hasExternalChange(): Promise<boolean> {
    if (!filePath.value || !isTauri()) return false;
    const disk = await readDocument(filePath.value);
    return disk === null || disk !== lastSavedContent.value;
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
    say("已新建文档");
  }

  function openPath(path: string, content: string): void {
    setContent(content);
    filePath.value = path;
    fileName.value = baseName(path);
    resetExternalState(content);
    say(`已打开 ${fileName.value}`);
  }

  function markDirty(): void {
    dirty.value = true;
  }

  async function openFile(): Promise<void> {
    const doc = await openDocument();
    if (!doc) return;
    openPath(doc.path, doc.content);
  }

  async function write(path: string): Promise<void> {
    const content = getContent();
    if (path && (await hasExternalChange())) {
      externalChanged.value = true;
      say("保存已跳过：磁盘文件在编辑器之外被修改");
      return;
    }
    const savedPath = await saveDocument(path, fileName.value, content);
    if (!savedPath) {
      say("保存失败或已取消");
      return;
    }
    filePath.value = savedPath;
    fileName.value = baseName(savedPath);
    resetExternalState(content);
    say(isTauri() ? `已保存 ${fileName.value}` : `已导出 ${fileName.value}（预览模式为下载）`);
  }

  async function saveFile(): Promise<void> {
    await write(filePath.value);
  }

  async function saveFileAs(): Promise<void> {
    await write("");
  }

  return {
    filePath,
    fileName,
    dirty,
    externalChanged,
    notice,
    newFile,
    openFile,
    saveFile,
    saveFileAs,
    openPath,
    markDirty,
  };
}
