<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { listen } from "@tauri-apps/api/event";
import MilkdownEditor from "./components/MilkdownEditor.vue";
import MenuBar from "./components/MenuBar.vue";
import StatusBar from "./components/StatusBar.vue";
import Sidebar from "./components/Sidebar.vue";
import FindReplaceBar from "./components/FindReplaceBar.vue";
import QuickOpen from "./components/QuickOpen.vue";
import InsertTable from "./components/InsertTable.vue";
import LinkDialog from "./components/LinkDialog.vue";
import PreferencesDialog from "./components/PreferencesDialog.vue";
import HelpDialog from "./components/HelpDialog.vue";
import FormatToolbar from "./components/FormatToolbar.vue";
import { getStoredTheme, initTheme, setTheme, type Theme } from "./composables/useTheme";
import { setSidebarView, toggleSidebar, useSidebar } from "./composables/useSidebar";
import { useDocument } from "./composables/useDocument";
import { useEditorCommands } from "./composables/useEditorCommands";
import { useViewMode } from "./composables/useViewMode";
import { useFindReplace } from "./composables/useFindReplace";
import { useQuickOpen } from "./composables/useQuickOpen";
import { usePreferences } from "./composables/usePreferences";
import { isImageFile, pickImageFile, resolveImageSource } from "./composables/useAssets";
import { exportHtml, printDocument } from "./composables/exporter";
import { isTauri, openNewWindow } from "./composables/platform";

/* UI-L03 / UI-W01 / UI-K04：页面内菜单是唯一功能入口，桌面窗口与浏览器
   预览共用；原生菜单未挂载，快捷键全部由前端统一分发。 */
initTheme();
const theme = ref<Theme>(getStoredTheme());
const { visible: sidebarVisible, fileStyle } = useSidebar();
const { preferences } = usePreferences();

const initial = `# 欢迎使用 xinfeimd

一个本地优先的 Markdown 编辑器：磁盘上永远是标准 \`.md\` 文件，没有私有格式，也不需要账号。

## 从这里开始

- 顶部菜单栏可直接新建、打开、保存、导出 HTML 与打印 PDF
- 「插入」菜单里有图片与表格，选中文字会浮出格式工具栏
- \`Ctrl+F\` 查找替换，\`Ctrl+P\` 快速打开，\`Ctrl+,\` 打开偏好设置

> 所有视图切换只改变呈现方式，不会改动磁盘上的文件内容。

## 排版一览

**粗体**、*斜体*、~~删除线~~、\`行内代码\`、==高亮==，以及带 [链接](https://example.com) 的文字。

| 能力 | 入口 | 说明 |
| --- | --- | --- |
| 插入图片 | Ctrl+Shift+I | 桌面写入 assets/，预览内嵌 |
| 插入表格 | Ctrl+T | 可视化选择行列 |
| 导出 | 文件 → 导出 | HTML / 无样式 HTML / 打印 PDF |

- [x] 打开一篇文档
- [ ] 写下第一句话

\`\`\`ts
const editor = "所见即所得，磁盘仍是纯文本";
\`\`\`

\`\`\`math
E = mc^2
\`\`\`

---

选中一段文字试试浮动工具栏，或从「帮助 → 使用文档」查看全部快捷键。
`;

const editorRef = ref<InstanceType<typeof MilkdownEditor> | null>(null);
const editorWrapRef = ref<HTMLElement | null>(null);
const currentDoc = ref<string>(initial);

const view = useViewMode();
const { source, focus, typewriter, fullscreen, zoom } = view;
const sourceText = ref(initial);

const documentManager = useDocument(
  () =>
    source.value
      ? sourceText.value
      : editorRef.value?.readMarkdown() ?? currentDoc.value,
  (markdown: string) => {
    currentDoc.value = markdown;
    sourceText.value = markdown;
    editorRef.value?.writeMarkdown(markdown);
  }
);
const { fileName, dirty, externalChanged } = documentManager;

/* 单次操作反馈：文档动作与菜单动作共用一个状态栏提示，6 秒后自动清空。 */
const statusNotice = ref("");
let noticeTimer: ReturnType<typeof setTimeout> | null = null;
function setNotice(text: string): void {
  statusNotice.value = text;
  if (noticeTimer) clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => {
    statusNotice.value = "";
    noticeTimer = null;
  }, 6000);
}
watch(documentManager.notice, (text) => {
  if (text) setNotice(text);
});

function getEditorView() {
  return editorRef.value?.getView() ?? null;
}
const commands = useEditorCommands(getEditorView);
const findReplace = useFindReplace(getEditorView, () => source.value);

function onOpenFile(path: string, content: string): void {
  documentManager.openPath(path, content);
  quickOpen.setRootFromPath(path);
}
const quickOpen = useQuickOpen((path, content) => onOpenFile(path, content));

function onContentChange(markdown: string): void {
  currentDoc.value = markdown;
  documentManager.markDirty();
}

/* ===== 源码模式与滚动位置（T-052）===== */
function scrollRatio(): number {
  const element = editorWrapRef.value;
  if (!element) return 0;
  const max = element.scrollHeight - element.clientHeight;
  return max > 0 ? element.scrollTop / max : 0;
}
function restoreScroll(ratio: number): void {
  void nextTick(() => {
    const element = editorWrapRef.value;
    if (!element) return;
    element.scrollTop = ratio * (element.scrollHeight - element.clientHeight);
  });
}
function toggleSourceMode(): void {
  const ratio = scrollRatio();
  if (!source.value) {
    sourceText.value = editorRef.value?.readMarkdown() ?? currentDoc.value;
    source.value = true;
    restoreScroll(ratio);
    return;
  }
  const next = sourceText.value;
  const previous = editorRef.value?.readMarkdown() ?? currentDoc.value;
  if (next !== previous) {
    editorRef.value?.writeMarkdown(next);
    currentDoc.value = next;
    documentManager.markDirty();
  }
  source.value = false;
  restoreScroll(ratio);
}
function onSourceInputEvent(event: Event): void {
  const value = (event.target as HTMLTextAreaElement).value;
  sourceText.value = value;
  currentDoc.value = value;
  documentManager.markDirty();
}

/* ===== 源码模式下的等价编辑（避免命令作用在隐藏实例上、点了没反应）=====
   Milkdown 实例在源码模式下只是被隐藏，ProseMirror 命令改的是看不到的内容。
   这里把格式命令转成对 textarea 选区的等价 Markdown 包裹，插入命令转成
   标准 Markdown 文本；其余必须依赖所见即所得的命令给出明确反馈。 */
const SOURCE_MARK_PREFIX: Record<string, [string, string]> = {
  "fmt-bold": ["**", "**"],
  "fmt-italic": ["*", "*"],
  "fmt-underline": ["<u>", "</u>"],
  "fmt-code": ["`", "`"],
  "fmt-strike": ["~~", "~~"],
  "fmt-mark": ["==", "=="],
};

/* 不依赖 ProseMirror 的命令：源码模式下照常执行。 */
const SOURCE_ALLOWED = new Set([
  "file-new", "file-new-window", "file-open", "file-open-folder", "file-quick-open",
  "file-save", "file-save-as", "file-export-html", "file-export-html-plain",
  "file-export-pdf", "file-preferences", "insert-image", "insert-table",
  "insert-hr", "fmt-link", "view-sidebar", "view-outline", "view-files",
  "view-focus", "view-typewriter", "view-fullscreen", "view-source",
  "view-zoom-in", "view-zoom-out", "view-zoom-reset", "theme-light",
  "theme-dark", "theme-toggle", "help-docs", "help-about",
]);

function sourceArea(): HTMLTextAreaElement | null {
  return editorWrapRef.value?.querySelector<HTMLTextAreaElement>("textarea.source-editor") ?? null;
}
function replaceSourceRange(text: string, caretOffset?: number): boolean {
  const area = sourceArea();
  if (!area) return false;
  const start = area.selectionStart;
  const end = area.selectionEnd;
  const next = sourceText.value.slice(0, start) + text + sourceText.value.slice(end);
  sourceText.value = next;
  currentDoc.value = next;
  documentManager.markDirty();
  void nextTick(() => {
    area.focus();
    const caret = start + (caretOffset ?? text.length);
    area.setSelectionRange(caret, caret);
  });
  return true;
}
function wrapSource(prefix: string, suffix: string): boolean {
  const area = sourceArea();
  if (!area) return false;
  const selected = sourceText.value.slice(area.selectionStart, area.selectionEnd);
  return replaceSourceRange(prefix + selected + suffix, prefix.length + selected.length);
}
function sourceTable(rows: number, cols: number): string {
  const header = Array.from({ length: cols }, (_, i) => `列 ${i + 1}`).join(" | ");
  const divider = Array.from({ length: cols }, () => "---").join(" | ");
  const body = Array.from(
    { length: rows },
    () => `| ${Array.from({ length: cols }, () => "   ").join(" | ")} |`
  ).join("\n");
  return `| ${header} |\n| ${divider} |\n${body}\n`;
}

/* ===== 页面内对话框（UI-W01：不用原生 alert / prompt）===== */
const tableDialog = ref(false);
const linkDialog = ref(false);
const linkInitialText = ref("");
const prefsDialog = ref(false);
const helpDialog = ref(false);

function anyDialogOpen(): boolean {
  return tableDialog.value || linkDialog.value || prefsDialog.value || helpDialog.value;
}
function closeDialogs(): boolean {
  const opened = anyDialogOpen();
  tableDialog.value = false;
  linkDialog.value = false;
  prefsDialog.value = false;
  helpDialog.value = false;
  return opened;
}

function selectedText(): string {
  const editorView = getEditorView();
  if (!editorView) return "";
  const { from, to, empty } = editorView.state.selection;
  return empty ? "" : editorView.state.doc.textBetween(from, to, " ");
}
function openLinkDialog(): void {
  linkInitialText.value = selectedText();
  linkDialog.value = true;
}
function onLinkSubmit(href: string, text: string): void {
  linkDialog.value = false;
  if (source.value) {
    const ok = replaceSourceRange(`[${text || href}](${href})`);
    setNotice(ok ? "已插入超链接（源码）" : "源码编辑区不可用");
    return;
  }
  if (text) commands.insertLinkWithText(href, text);
  else commands.insertLink(href);
  setNotice("已插入超链接");
}
function onTablePick(rows: number, cols: number): void {
  tableDialog.value = false;
  if (source.value) {
    const ok = replaceSourceRange(sourceTable(rows, cols));
    setNotice(ok ? `已插入 ${cols} 列 × ${rows} 行表格（源码）` : "源码编辑区不可用");
    return;
  }
  void nextTick(() => commands.insertTable(rows, cols));
  setNotice(`已插入 ${cols} 列 × ${rows} 行表格`);
}

/* ===== 图片：菜单选择 / 粘贴 / 拖拽共用一条路径（T-068）===== */
async function insertImageFile(file: File): Promise<void> {
  if (!isImageFile(file)) {
    setNotice("所选文件不是图片");
    return;
  }
  try {
    const asset = await resolveImageSource(
      file,
      documentManager.filePath.value,
      preferences.value.imageAssets
    );
    if (source.value) {
      const ok = replaceSourceRange(`![${asset.alt}](${asset.src})`);
      setNotice(ok ? (asset.saved ? `图片已写入 ${asset.src}（源码引用）` : "图片已内嵌（源码）") : "源码编辑区不可用");
      return;
    }
    commands.insertImage(asset.src, asset.alt);
    setNotice(asset.saved ? `图片已写入 ${asset.src}` : "图片已内嵌到文档");
  } catch (error) {
    setNotice(`插入图片失败：${String(error)}`);
  }
}
async function insertImageFromPicker(): Promise<void> {
  const file = await pickImageFile();
  if (file) await insertImageFile(file);
}
function onEditorPaste(event: ClipboardEvent): void {
  const files = Array.from(event.clipboardData?.files ?? []).filter(isImageFile);
  if (!files.length) return;
  event.preventDefault();
  event.stopPropagation();
  void insertImageFile(files[0]);
}
function onEditorDrop(event: DragEvent): void {
  const files = Array.from(event.dataTransfer?.files ?? []).filter(isImageFile);
  if (!files.length) return;
  event.preventDefault();
  void insertImageFile(files[0]);
}

/* ===== 命令分发：菜单、工具按钮、浮动工具栏共用 ===== */
function dispatchMenu(id: string): void {
  if (source.value && !SOURCE_ALLOWED.has(id)) {
    const pair = SOURCE_MARK_PREFIX[id];
    if (pair) {
      setNotice(wrapSource(pair[0], pair[1]) ? "已写入 Markdown 标记" : "源码编辑区不可用");
      return;
    }
    setNotice("该命令需切回所见即所得模式（Ctrl+/）");
    return;
  }
  switch (id) {
    case "file-new":
      documentManager.newFile();
      break;
    case "file-new-window":
      void openNewWindow().then(() => setNotice("已新建窗口"));
      break;
    case "file-open":
      void documentManager.openFile();
      break;
    case "file-open-folder":
      setSidebarView("files");
      window.dispatchEvent(new CustomEvent("xf-open-folder", { detail: fileStyle.value }));
      setNotice("请在侧边栏选择文件夹");
      break;
    case "file-quick-open":
      void quickOpen.open();
      break;
    case "file-save":
      void documentManager.saveFile();
      break;
    case "file-save-as":
      void documentManager.saveFileAs();
      break;
    case "file-export-html":
      void exportHtml(currentDoc.value, fileName.value, true).then(setNotice);
      break;
    case "file-export-html-plain":
      void exportHtml(currentDoc.value, fileName.value, false).then(setNotice);
      break;
    case "file-export-pdf":
      printDocument(currentDoc.value, fileName.value);
      setNotice("已打开打印对话框，可选择另存为 PDF");
      break;
    case "file-preferences":
      prefsDialog.value = true;
      break;
    case "edit-undo":
      commands.undo();
      break;
    case "edit-redo":
      commands.redo();
      break;
    case "edit-cut":
      void commands.cut();
      break;
    case "edit-copy":
      void commands.copy();
      break;
    case "edit-paste":
      void commands.paste();
      break;
    case "edit-delete":
      commands.remove();
      break;
    case "edit-select-all":
      commands.selectAll();
      break;
    case "edit-find":
      findReplace.open(false);
      break;
    case "edit-replace":
      findReplace.open(true);
      break;
    case "para-text":
      commands.text();
      break;
    case "para-h1":
      commands.heading(1);
      break;
    case "para-h2":
      commands.heading(2);
      break;
    case "para-h3":
      commands.heading(3);
      break;
    case "para-h4":
      commands.heading(4);
      break;
    case "para-h5":
      commands.heading(5);
      break;
    case "para-h6":
      commands.heading(6);
      break;
    case "para-blockquote":
      commands.blockquote();
      break;
    case "para-code":
      commands.codeBlock();
      break;
    case "para-math":
      commands.mathBlock();
      break;
    case "para-ul":
      commands.bulletList();
      break;
    case "para-ol":
      commands.orderedList();
      break;
    case "para-task":
      commands.taskList();
      break;
    case "para-indent":
      commands.indent();
      break;
    case "para-outdent":
      commands.outdent();
      break;
    case "fmt-bold":
      commands.bold();
      break;
    case "fmt-italic":
      commands.italic();
      break;
    case "fmt-underline":
      commands.underline();
      break;
    case "fmt-code":
      commands.inlineCode();
      break;
    case "fmt-strike":
      commands.strike();
      break;
    case "fmt-mark":
      commands.highlight();
      break;
    case "fmt-link":
      openLinkDialog();
      break;
    case "fmt-clear":
      commands.clearFormat();
      break;
    case "insert-image":
      void insertImageFromPicker();
      break;
    case "insert-table":
      tableDialog.value = true;
      break;
    case "insert-hr":
      if (source.value) {
        setNotice(replaceSourceRange("\n---\n") ? "已插入分割线（源码）" : "源码编辑区不可用");
      } else {
        commands.insertHr();
      }
      break;
    case "table-add-row":
      commands.tableAddRow();
      break;
    case "table-add-column":
      commands.tableAddColumn();
      break;
    case "table-delete-row":
      commands.tableDeleteRow();
      break;
    case "table-delete-column":
      commands.tableDeleteColumn();
      break;
    case "table-delete":
      commands.tableDelete();
      break;
    case "view-sidebar":
      toggleSidebar();
      break;
    case "view-outline":
      setSidebarView("outline");
      break;
    case "view-files":
      setSidebarView("files");
      break;
    case "view-focus":
      view.toggleFocus();
      break;
    case "view-typewriter":
      view.toggleTypewriter();
      break;
    case "view-fullscreen":
      void view.toggleFullscreen();
      break;
    case "view-source":
      toggleSourceMode();
      break;
    case "view-zoom-in":
      view.zoomIn();
      break;
    case "view-zoom-out":
      view.zoomOut();
      break;
    case "view-zoom-reset":
      view.resetZoom();
      break;
    case "theme-light":
    case "theme-dark": {
      const next: Theme = id === "theme-dark" ? "dark" : "light";
      setTheme(next);
      theme.value = next;
      break;
    }
    case "theme-toggle": {
      const next: Theme = theme.value === "dark" ? "light" : "dark";
      setTheme(next);
      theme.value = next;
      break;
    }
    case "help-docs":
    case "help-about":
      helpDialog.value = true;
      break;
    default:
      setNotice(`未识别的命令：${id}`);
      console.warn("未接线的命令:", id);
  }
}

/* 兼容旧的原生菜单事件链；原生菜单当前未挂载，这些监听不会触发。 */
async function bindMenus(): Promise<void> {
  if (!isTauri()) return;
  await listen<string>("menu-command", (event) => dispatchMenu(event.payload));
  const fileIds: Record<string, string> = {
    new: "file-new",
    open: "file-open",
    save: "file-save",
    "save-as": "file-save-as",
  };
  await listen<string>("file-command", (event) => {
    const id = fileIds[event.payload];
    if (id) dispatchMenu(id);
  });
}
void bindMenus();

/* ===== 全局快捷键：与菜单项一一对应 =====
   Ctrl+Z/Y/X/C/V/A 交给编辑器与浏览器自身处理，避免破坏原生撤销栈与剪贴板。 */
const KEY_COMMANDS: Record<string, string> = {
  n: "file-new",
  o: "file-open",
  s: "file-save",
  p: "file-quick-open",
  f: "edit-find",
  h: "edit-replace",
  b: "fmt-bold",
  i: "fmt-italic",
  u: "fmt-underline",
  k: "fmt-link",
  t: "insert-table",
  ",": "file-preferences",
  "\\": "fmt-clear",
  "0": "para-text",
  "1": "para-h1",
  "2": "para-h2",
  "3": "para-h3",
  "4": "para-h4",
  "5": "para-h5",
  "6": "para-h6",
  "=": "view-zoom-in",
  "+": "view-zoom-in",
  "-": "view-zoom-out",
  "/": "view-source",
};
const SHIFT_COMMANDS: Record<string, string> = {
  s: "file-save-as",
  l: "view-sidebar",
  n: "file-new-window",
  i: "insert-image",
  m: "para-math",
  k: "para-code",
  q: "para-blockquote",
};
const FUNCTION_COMMANDS: Record<string, string> = {
  F8: "view-focus",
  F9: "view-typewriter",
  F11: "view-fullscreen",
};

function onGlobalKeydown(event: KeyboardEvent): void {
  const mod = event.ctrlKey || event.metaKey;
  const key = event.key.toLowerCase();

  if (event.key === "Escape") {
    if (closeDialogs()) return;
    if (quickOpen.visible.value) quickOpen.close();
    else if (findReplace.visible.value) findReplace.close();
    return;
  }
  if (event.key === "F3" && findReplace.visible.value) {
    event.preventDefault();
    if (event.shiftKey) findReplace.findPrev();
    else findReplace.findNext();
    return;
  }
  if (!mod && FUNCTION_COMMANDS[event.key]) {
    event.preventDefault();
    dispatchMenu(FUNCTION_COMMANDS[event.key]);
    return;
  }
  if (!mod || anyDialogOpen()) return;

  const id = event.shiftKey ? SHIFT_COMMANDS[key] : KEY_COMMANDS[key];
  if (!id) return;
  event.preventDefault();
  dispatchMenu(id);
}

function onGlobalWheel(event: WheelEvent): void {
  if (!event.ctrlKey) return;
  event.preventDefault();
  if (event.deltaY < 0) view.zoomIn();
  else if (event.deltaY > 0) view.zoomOut();
}

onMounted(() => {
  window.addEventListener("keydown", onGlobalKeydown);
  window.addEventListener("wheel", onGlobalWheel, { passive: false });
});
onBeforeUnmount(() => {
  window.removeEventListener("keydown", onGlobalKeydown);
  window.removeEventListener("wheel", onGlobalWheel);
  if (noticeTimer) clearTimeout(noticeTimer);
});

/* 自动保存：30 秒防抖；监听内容而非 dirty 布尔值，持续输入也能重置定时器。
   开关由偏好设置控制（T-010）。 */
const AUTOSAVE_DELAY = 30_000;
let autoSaveTimer: ReturnType<typeof setTimeout> | null = null;
watch(currentDoc, () => {
  if (autoSaveTimer) {
    clearTimeout(autoSaveTimer);
    autoSaveTimer = null;
  }
  if (!preferences.value.autoSave) return;
  if (!dirty.value || !documentManager.filePath.value || externalChanged.value) return;
  autoSaveTimer = setTimeout(() => {
    autoSaveTimer = null;
    void documentManager.saveFile();
  }, AUTOSAVE_DELAY);
});

/* zoom 是无单位 CSS 数值，必须以字符串传给 :style，避免被补 px 后缀。 */
const zoomStyle = computed(() => String(zoom.value));

function onThemeChange(next: Theme): void {
  theme.value = next;
}
</script>

<template>
  <main class="app" :class="{ 'is-focus': focus, 'is-typewriter': typewriter }">
    <MenuBar
      :command="dispatchMenu"
      :file-name="fileName"
      :dirty="dirty"
      :theme="theme"
      :sidebar-visible="sidebarVisible"
      :source-mode="source"
      :focus-mode="focus"
      :zoom="zoom"
    />
    <div class="workspace">
      <Sidebar :get-editor-view="getEditorView" @open-file="onOpenFile" />
      <div
        ref="editorWrapRef"
        class="editor-wrap"
        :class="{ 'is-source': source }"
        :style="{ zoom: zoomStyle }"
        @paste.capture="onEditorPaste"
        @dragover.prevent
        @drop="onEditorDrop"
      >
        <MilkdownEditor
          ref="editorRef"
          :model-value="currentDoc"
          @update:model-value="onContentChange"
        />
        <textarea
          v-if="source"
          class="source-editor"
          :value="sourceText"
          spellcheck="false"
          @input="onSourceInputEvent"
        ></textarea>
      </div>

      <FormatToolbar
        :get-editor-view="getEditorView"
        :command="dispatchMenu"
        :source-mode="source"
      />
      <FindReplaceBar
        :model="findReplace"
        :source-mode="source"
        @close="findReplace.close()"
      />
      <QuickOpen :model="quickOpen" @close="quickOpen.close()" />
    </div>
    <StatusBar
      :content="currentDoc"
      :file-name="fileName"
      :dirty="dirty"
      :external-changed="externalChanged"
      :zoom="zoom"
      :source-mode="source"
      :fullscreen="fullscreen"
      :notice="statusNotice"
    />

    <InsertTable v-if="tableDialog" @close="tableDialog = false" @pick="onTablePick" />
    <LinkDialog v-if="linkDialog" :initial-text="linkInitialText" @close="linkDialog = false" @submit="onLinkSubmit" />
    <PreferencesDialog v-if="prefsDialog" @close="prefsDialog = false" @theme="onThemeChange" />
    <HelpDialog v-if="helpDialog" @close="helpDialog = false" />
  </main>
</template>
