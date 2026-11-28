import { computed, ref, type Ref } from "vue";
import { invoke } from "@tauri-apps/api/core";
import { dispose } from "../core/lifecycle";

/* CR-58：写盘失败必须让用户知道（E-03「明确提示、不崩溃、不改文件」）。
   复用状态栏提示通道 xinfeimd:notice，不新增提示层级。 */
function notify(text: string): void {
  window.dispatchEvent(new CustomEvent("xinfeimd:notice", { detail: text }));
}

/** UI-L06：标签栏只消费稳定身份与脏标记，不把全文塞进模板。 */
export interface DocumentTabView {
  id: number;
  fileName: string;
  filePath: string;
  dirty: boolean;
}

interface DocumentTab extends DocumentTabView {
  content: string;
  lastSavedContent: string;
  externalChanged: boolean;
}

export interface DocumentManager {
  /** 当前文件完整路径；空字符串表示未保存的新文档。 */
  filePath: Ref<string>;
  /** 当前文件名（无路径时回退为「无标题」）。 */
  fileName: Ref<string>;
  /** 内容是否已修改但未保存。 */
  dirty: Ref<boolean>;
  /** 磁盘文件在编辑器之外被修改，保存已被跳过。 */
  externalChanged: Ref<boolean>;
  /** UI-L06：打开的文档标签（至少 1 个）。 */
  tabs: Ref<DocumentTabView[]>;
  tabCount: Ref<number>;
  activeTabId: Ref<number>;
  /** 新建空文档：单初始文档原位清空，其余情况开新标签。 */
  newFile: () => void;
  /** CR-53 / T-011：导入外来内容为未保存新文档（建议另存为 .md）。 */
  loadImported: (markdown: string, suggestedName: string) => void;
  /** 打开文件：弹出选择器 → 读文件 → 激活已有标签或新建标签。 */
  openFile: () => Promise<void>;
  /** 保存：已有路径直接原子写入；无路径时转调另存为。 */
  saveFile: () => Promise<void>;
  /** 另存为：弹出保存对话框 → 原子写入 → 更新路径与文件名。 */
  saveFileAs: () => Promise<void>;
  /** 侧边栏打开已知路径：激活已有标签或新建标签。 */
  openPath: (path: string, content: string) => void;
  /** 编辑区内容变化时更新当前标签内容与脏状态。 */
  markDirty: (markdown?: string) => void;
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
  /** UI-L06：切换标签；内容由单一编辑器承载，切换前先保存当前标签内容。 */
  activateTab: (id: number) => boolean;
  /** UI-L06：关闭标签；脏标签拒绝关闭并提示，避免静默丢内容。 */
  closeTab: (id: number) => boolean;
}

/** 从完整路径取文件名，路径分隔符兼容 Windows 与 POSIX。 */
function baseName(path: string): string {
  if (!path) return "无标题";
  const parts = path.split(/[/\\]/);
  return parts[parts.length - 1] || "无标题";
}

/** 编辑器序列化会在末尾补换行；脏判断按归一化 Markdown 比较，避免打开即脏。 */
function sameMarkdown(a: string, b: string): boolean {
  const normalize = (value: string) => value.replace(/\r\n/g, "\n").replace(/\n+$/g, "");
  return normalize(a) === normalize(b);
}

export function useDocument(
  getContent: () => string,
  setContent: (markdown: string) => void
): DocumentManager {
  /* 启动骨架文档作为唯一初始标签的基线：打开第一个文件时原位替换，
     避免用户什么都没做就先出现「骨架 + 文件」两个标签。 */
  const initialContent = getContent();
  let nextTabId = 2;
  const tabs = ref<DocumentTab[]>([
    {
      id: 1,
      filePath: "",
      fileName: "无标题",
      dirty: false,
      content: initialContent,
      lastSavedContent: initialContent,
      externalChanged: false,
    },
  ]);
  const activeTabId = ref(1);

  const filePath = ref("");
  const fileName = ref("无标题");
  const dirty = ref(false);
  const externalChanged = ref(false);
  /** 上一次成功写盘（或打开）的内容，作为外部变更比对基准。 */
  /* T-005 / UQ-07：最近关闭栈只存路径，不存未保存草稿。
     上限 20 条为本次实现的默认假设，可由 CR 覆盖。 */
  const recentClosed = ref<string[]>([]);
  const recentClosedCount = computed(() => recentClosed.value.length);
  /* CR-62：写盘成功一次加一，供草稿侧判断「内容已在磁盘上」。 */
  const savedTick = ref(0);
  let suppressCloseRecord = false;

  const tabsView = computed<DocumentTabView[]>(() =>
    tabs.value.map(({ id, fileName: name, filePath: path, dirty: isDirty }) => ({
      id,
      fileName: name,
      filePath: path,
      dirty: isDirty,
    }))
  );
  const tabCount = computed(() => tabs.value.length);

  function activeTab(): DocumentTab {
    return tabs.value.find((tab) => tab.id === activeTabId.value) ?? tabs.value[0];
  }

  function syncRefs(tab: DocumentTab): void {
    filePath.value = tab.filePath;
    fileName.value = tab.fileName;
    dirty.value = tab.dirty;
    externalChanged.value = tab.externalChanged;
  }

  /** 把当前编辑器内容写回活动标签；切换标签/开新标签前调用。 */
  function captureActive(): void {
    const tab = activeTab();
    if (!tab) return;
    const content = getContent();
    tab.content = content;
    if (!sameMarkdown(content, tab.lastSavedContent)) tab.dirty = true;
    syncRefs(tab);
  }

  function isPristineInitial(tab: DocumentTab): boolean {
    return tabs.value.length === 1 && !tab.filePath && !tab.dirty
      && tab.content === initialContent;
  }

  function replaceInitial(tab: DocumentTab, path: string, name: string, content: string, isDirty: boolean): void {
    setContent(content);
    tab.filePath = path;
    tab.fileName = name;
    tab.content = content;
    tab.lastSavedContent = content;
    tab.dirty = isDirty;
    tab.externalChanged = false;
    syncRefs(tab);
  }

  function createTab(path: string, name: string, content: string, isDirty: boolean): DocumentTab {
    const tab: DocumentTab = {
      id: nextTabId++,
      filePath: path,
      fileName: name,
      content,
      lastSavedContent: content,
      dirty: isDirty,
      externalChanged: false,
    };
    tabs.value.push(tab);
    activeTabId.value = tab.id;
    setContent(content);
    syncRefs(tab);
    return tab;
  }

  /** 读回磁盘内容；读不到也按「有变更」处理，避免覆盖未知状态。 */
  async function hasExternalChange(tab: DocumentTab): Promise<boolean> {
    if (!tab.filePath) return false;
    try {
      const disk = await invoke<string>("read_text_file", { path: tab.filePath });
      return disk !== tab.lastSavedContent;
    } catch {
      return true;
    }
  }

  function resetExternalState(tab: DocumentTab, content: string): void {
    tab.lastSavedContent = content;
    tab.externalChanged = false;
    tab.dirty = false;
  }

  /* 关闭标签时入栈；未保存内容按 UQ-07 丢弃，不做草稿恢复。 */
  function recordClose(path: string): void {
    if (suppressCloseRecord || !path) return;
    recentClosed.value = [path, ...recentClosed.value.filter((p) => p !== path)].slice(0, 20);
  }

  /** M-8：标签关闭时按台账逆序释放它的登记资源。 */
  function releaseDoc(docId: string): void {
    void dispose(docId || "untitled");
  }

  async function reopenLast(): Promise<boolean> {
    const path = recentClosed.value[0];
    if (!path) return false;
    const open = tabs.value.find((tab) => tab.filePath === path);
    if (open) {
      activateTab(open.id);
      recentClosed.value = recentClosed.value.slice(1);
      return true;
    }
    try {
      /* 重开以磁盘当前内容为准：外部变更在这种情况下不是冲突，而是要读取的新内容。 */
      const content = await invoke<string>("read_text_file", { path });
      suppressCloseRecord = true;
      captureActive();
      createTab(path, baseName(path), content, false);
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
    const tab = activeTab();
    /* 单初始骨架 / 单空白标签原位清空；已有真实文档再开新标签。 */
    if (!tab.filePath && !tab.dirty && (tab.content === initialContent || tab.content.trim() === "")) {
      replaceInitial(tab, "", "无标题", "", false);
      return;
    }
    captureActive();
    createTab("", "无标题", "", false);
  }

  /* CR-53 / T-011：Pandoc 导入结果作为未保存新文档，路径留空、内容置入编辑器，
     文件名用作另存建议；源文档磁盘内容不被触碰。 */
  function loadImported(markdown: string, suggestedName: string): void {
    const tab = activeTab();
    const name = suggestedName || "导入文档";
    if (isPristineInitial(tab)) {
      replaceInitial(tab, "", name, markdown, true);
      return;
    }
    captureActive();
    createTab("", name, markdown, true);
  }

  /** 侧边栏/文件列表已持有路径与内容，无需再弹原生选择器。 */
  function openPath(path: string, content: string): void {
    const open = tabs.value.find((tab) => tab.filePath && tab.filePath === path);
    if (open) {
      /* 已打开且干净的标签按磁盘最新内容刷新；有未保存改动则保留本地内容。 */
      if (!open.dirty && open.content !== content) {
        open.content = content;
        open.lastSavedContent = content;
        if (open.id === activeTabId.value) setContent(content);
      }
      activateTab(open.id);
      return;
    }
    const tab = activeTab();
    if (isPristineInitial(tab)) {
      replaceInitial(tab, path, baseName(path), content, false);
      return;
    }
    captureActive();
    createTab(path, baseName(path), content, false);
  }

  function markDirty(markdown?: string): void {
    const tab = activeTab();
    if (!tab) return;
    const content = markdown ?? getContent();
    tab.content = content;
    /* 不自动清脏：导入文档的基线等于全文，但仍应保持未保存状态。 */
    if (!sameMarkdown(content, tab.lastSavedContent)) tab.dirty = true;
    syncRefs(tab);
  }

  async function openFile(): Promise<void> {
    try {
      const path = await invoke<string | null>("pick_file_path");
      if (!path) return;
      const content = await invoke<string>("read_text_file", { path });
      openPath(path, content);
    } catch (error) {
      console.error("打开文件失败:", error);
    }
  }

  async function saveFile(): Promise<void> {
    const tab = activeTab();
    const content = getContent();
    // 从未保存过的文档，保存操作转调另存以弹保存对话框。
    if (!tab.filePath) {
      await saveFileAs();
      return;
    }
    if (await hasExternalChange(tab)) {
      tab.externalChanged = true;
      externalChanged.value = true;
      console.warn("保存已跳过：磁盘文件在编辑器之外被修改", tab.filePath);
      return;
    }
    try {
      await invoke("save_text_file", { path: tab.filePath, content });
      tab.content = content;
      tab.lastSavedContent = content;
      tab.externalChanged = false;
      tab.dirty = false;
      syncRefs(tab);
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
    const tab = activeTab();
    if (!tab.filePath) return false;
    const content = getContent();
    try {
      await invoke("save_text_file", { path: tab.filePath, content });
      tab.content = content;
      tab.lastSavedContent = content;
      tab.externalChanged = false;
      tab.dirty = false;
      syncRefs(tab);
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
    const tab = activeTab();
    if (!tab.filePath) return false;
    try {
      const disk = await invoke<string>("read_text_file", { path: tab.filePath });
      setContent(disk);
      tab.content = disk;
      resetExternalState(tab, disk);
      syncRefs(tab);
      savedTick.value += 1;
      return true;
    } catch (error) {
      console.error("读取磁盘版本失败:", error);
      return false;
    }
  }

  async function saveFileAs(): Promise<void> {
    const tab = activeTab();
    const content = getContent();
    try {
      const path = await invoke<string | null>("pick_save_path");
      if (!path) return;
      await invoke("save_text_file", { path, content });
      tab.filePath = path;
      tab.fileName = baseName(path);
      tab.content = content;
      resetExternalState(tab, content);
      syncRefs(tab);
      savedTick.value += 1;
    } catch (error) {
      console.error("另存为失败:", error);
      notify(`另存为失败：${String(error)}`);
    }
  }

  function activateTab(id: number): boolean {
    if (id === activeTabId.value) return true;
    const target = tabs.value.find((tab) => tab.id === id);
    if (!target) return false;
    captureActive();
    activeTabId.value = id;
    setContent(target.content);
    syncRefs(target);
    return true;
  }

  function closeTab(id: number): boolean {
    const index = tabs.value.findIndex((tab) => tab.id === id);
    if (index < 0 || tabs.value.length <= 1) return false;
    const tab = tabs.value[index];
    if (tab.dirty) {
      notify(`「${tab.fileName}」有未保存修改，请先保存或另存为`);
      return false;
    }
    recordClose(tab.filePath);
    releaseDoc(tab.filePath);
    tabs.value.splice(index, 1);
    if (tab.id === activeTabId.value) {
      const next = tabs.value[Math.min(index, tabs.value.length - 1)];
      activeTabId.value = next.id;
      setContent(next.content);
      syncRefs(next);
    }
    return true;
  }

  return {
    filePath,
    fileName,
    dirty,
    externalChanged,
    tabs: tabsView,
    tabCount,
    activeTabId,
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
    activateTab,
    closeTab,
  };
}
