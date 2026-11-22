<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { listen } from "@tauri-apps/api/event";
import MilkdownEditor from "./components/MilkdownEditor.vue";
import TitleBar from "./components/TitleBar.vue";
import StatusBar from "./components/StatusBar.vue";
import Sidebar from "./components/Sidebar.vue";
import FindReplaceBar from "./components/FindReplaceBar.vue";
import QuickOpen from "./components/QuickOpen.vue";
import { initTheme, bindThemeMenu } from "./composables/useTheme";
import {
  bindSidebarMenu,
  toggleSidebar,
  setSidebarView,
  useSidebar,
} from "./composables/useSidebar";
import { useDocument } from "./composables/useDocument";
import { useEditorCommands } from "./composables/useEditorCommands";
import { useViewMode } from "./composables/useViewMode";
import { useFindReplace } from "./composables/useFindReplace";
import { useQuickOpen } from "./composables/useQuickOpen";

/* 恢复主题、绑定原生菜单事件（主题 + 侧边栏 + 全量命令）。 */
initTheme();
void bindThemeMenu();
void bindSidebarMenu();

const initial = `# xinfeimd 骨架验证

这是一个 **Tauri 2 + Vue 3 + Milkdown** 的最小可运行原型。

## 验证点

1. 即时渲染（输入 Markdown 语法后自动渲染）
2. 编辑区居中限宽、留白与状态栏对齐 Typora
3. GFM 支持：表格、删除线、任务列表
4. 左侧导航：大纲与文件树（Ctrl+Shift+L）

| 列 A | 列 B |
| --- | --- |
| 1 | 2 |

- [x] 已完成
- [ ] 待办

> 引用块测试

\`\`\`ts
const hello = "world";
\`\`\`
`;

const editorRef = ref<InstanceType<typeof MilkdownEditor> | null>(null);
const editorWrapRef = ref<HTMLElement | null>(null);
const currentDoc = ref<string>(initial);

/* UI-L07 / UI-L08 / UI-L03 / UI-K11 / UI-F05 / UI-H04：
   视图模式（专注 / 打字机 / 全屏 / 缩放 / 源码）只改内容呈现，不新增面板、
   不改排版 token、不写磁盘 .md；保存类反馈统一落在状态栏文字。
   上述条目尚未采集真实窗口证据，保持未打勾状态。 */
const view = useViewMode();
const { source, focus, typewriter, fullscreen, zoom } = view;
const { visible: sidebarVisible } = useSidebar();

/* CR-19：底栏默认隐藏，鼠标进入窗口底部 30px 区域时浮现（对齐 Typora footer）。
   用 mousemove 监听 clientY，避免与 grid 定位的 hotzone 争抢事件。 */
const statusHover = ref(false);
function onPointerMove(e: MouseEvent): void {
  /* CR-21：用缓存的视窗高度判断，避免每次 mousemove 读 getBoundingClientRect 触发布局。 */
  statusHover.value = window.innerHeight - e.clientY <= 30;
}
function onPointerLeave(): void {
  statusHover.value = false;
}
const sourceText = ref(initial);

/* 文档管理统一出口：源码模式下取 textarea 内容，否则取编辑器 Markdown。
   写盘内容的反向同步同时覆盖两种视图，保证磁盘永远是标准 .md。 */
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

/* 供侧边栏大纲、编辑器命令与查找替换共用同一个 ProseMirror 视图。 */
function getEditorView() {
  return editorRef.value?.getView() ?? null;
}
const commands = useEditorCommands(getEditorView);

/* UI-L03 / UI-K04 / UI-W01 / UI-K11：查找替换条与快速打开均为编辑区浮层，
   不新增常驻面板；样式全部引用 design token。相关 UI 条目尚未采集真实窗口
   截图与度量证据，保持未打勾状态。 */
const findReplace = useFindReplace(getEditorView, () => source.value);

function onOpenFile(path: string, content: string): void {
  documentManager.openPath(path, content);
  /* 快速打开的候选目录跟随当前文件所在文件夹。 */
  quickOpen.setRootFromPath(path);
}
const quickOpen = useQuickOpen((path, content) => onOpenFile(path, content));

function onContentChange(markdown: string): void {
  currentDoc.value = markdown;
  documentManager.markDirty();
}

/* ===== 源码模式与滚动位置（T-052）=====
   .editor-wrap 是唯一的滚动容器，进入/退出源码模式前后按可滚动高度
   的比例换算 scrollTop，长文档切换后视口位置保持一致。 */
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

/* 源码模式切换：Milkdown 实例常驻（仅用 CSS 隐藏渲染层），不销毁重建。
   进入时把编辑器 Markdown 灌入 textarea；退出时内容有变化才写回并标脏。 */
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

/* ===== 原生菜单分发 =====
   Rust 把除主题/侧边栏/文件外的所有菜单 id 以 menu-command 原始 id 转发；
   file-command 是上一版为文件菜单建立的短命令，映射到同一分发器。 */
function dispatchMenu(id: string): void {
  switch (id) {
    /* 文件 */
    case "file-new":
      documentManager.newFile();
      break;
    case "file-open":
      void documentManager.openFile();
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
    /* 编辑 */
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
    /* 段落 */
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
    /* 格式 */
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
      commands.link();
      break;
    /* 视图 */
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
    default:
      /* 原生菜单中暂为占位的项（新窗口/偏好/帮助）静默忽略，避免误报；
         其余未知 id 显式留痕，不静默吞掉（C-02）。 */
      if (
        id !== "file-menu" &&
        id !== "file-new-window" &&
        id !== "file-preferences" &&
        id !== "help-docs"
      ) {
        console.warn("未接线的菜单项:", id);
      }
  }
}

const FILE_EVENT = "file-command";
const MENU_EVENT = "menu-command";
function isTauri(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}
/* CR-21：保存 listen 返回的 unlisten，组件卸载时逐一释放，避免监听器泄漏。 */
const unlisteners: (() => void)[] = [];
async function bindMenus(): Promise<void> {
  if (!isTauri()) return;
  unlisteners.push(await listen<string>(MENU_EVENT, (event) => dispatchMenu(event.payload)));
  const fileIds: Record<string, string> = {
    new: "file-new",
    open: "file-open",
    save: "file-save",
    "save-as": "file-save-as",
  };
  unlisteners.push(await listen<string>(FILE_EVENT, (event) => {
    const id = fileIds[event.payload];
    if (id) dispatchMenu(id);
  }));
}
void bindMenus();

/* ===== 全局键盘与滚轮 =====
   原生菜单已带加速器，前端同时监听以便 headless 浏览器也能驱动；
   open() 幂等（已打开只刷新结果），两条路径同时触发不产生重复动作。
   F3 / Shift+F3 / Escape 没有对应菜单项，只在这里处理。 */
function onGlobalKeydown(event: KeyboardEvent): void {
  const mod = event.ctrlKey || event.metaKey;
  const key = event.key.toLowerCase();

  if (event.key === "Escape") {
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
  if (mod && key === "f") {
    event.preventDefault();
    findReplace.open(false);
    return;
  }
  if (mod && key === "h") {
    event.preventDefault();
    findReplace.open(true);
    return;
  }
  /* Ctrl+P 已由原生菜单加速器转发；非 Tauri 环境由前端兜底。 */
  if (mod && key === "p" && !isTauri()) {
    event.preventDefault();
    void quickOpen.open();
  }
}

/* T-054：Ctrl + 滚轮缩放编辑区，阻止 WebView2 自身的页面缩放。 */
function onGlobalWheel(event: WheelEvent): void {
  if (!event.ctrlKey) return;
  event.preventDefault();
  if (event.deltaY < 0) view.zoomIn();
  else if (event.deltaY > 0) view.zoomOut();
}

/* 自动保存：PRD 口径 30 秒防抖。仅已保存过的文档参与，避免自动弹另存对话框；
   写盘前的外部变更检测由 useDocument.saveFile 承担（C-12）。 */
const AUTOSAVE_DELAY = 30_000;
let autoSaveTimer: ReturnType<typeof setTimeout> | null = null;

onMounted(() => {
  window.addEventListener("keydown", onGlobalKeydown);
  window.addEventListener("wheel", onGlobalWheel, { passive: false });
});
onBeforeUnmount(() => {
  window.removeEventListener("keydown", onGlobalKeydown);
  window.removeEventListener("wheel", onGlobalWheel);
  /* CR-21：释放所有在组件内注册的订阅/定时器，避免卸载后回调继续持有引用。 */
  if (autoSaveTimer) {
    clearTimeout(autoSaveTimer);
    autoSaveTimer = null;
  }
  for (const unlisten of unlisteners) unlisten();
  unlisteners.length = 0;
});
/* 监听内容而非 dirty 布尔值：持续输入时 dirty 恒为 true，
   只 watch(dirty) 会导致定时器无法重置、防抖失效。 */
watch(currentDoc, () => {
  if (autoSaveTimer) {
    clearTimeout(autoSaveTimer);
    autoSaveTimer = null;
  }
  if (!dirty.value || !documentManager.filePath.value || externalChanged.value) return;
  autoSaveTimer = setTimeout(() => {
    autoSaveTimer = null;
    void documentManager.saveFile();
  }, AUTOSAVE_DELAY);
});

/* 字数口径：中文字符各计 1，连续英文/数字串各计 1。 */
function countWords(md: string): number {
  const cjk = (md.match(/[一-鿿㐀-䶿]/g) || []).length;
  const words = (md.match(/[A-Za-z0-9]+(?:['-][A-Za-z0-9]+)*/g) || []).length;
  return cjk + words;
}

const wordCount = computed(() => countWords(currentDoc.value));
/* zoom 是无单位 CSS 数值，必须以字符串传给 :style，避免被补 px 后缀。 */
const zoomStyle = computed(() => String(zoom.value));
</script>

<template>
  <main
    class="app"
    :class="{ 'is-focus': focus, 'is-typewriter': typewriter, 'status-hover': statusHover }"
    @mousemove="onPointerMove"
    @mouseleave="onPointerLeave"
  >
    <TitleBar
      :file-name="fileName"
      :dirty="dirty"
      :fullscreen="fullscreen"
      @menu="dispatchMenu"
    />
    <Sidebar :get-editor-view="getEditorView" @open-file="onOpenFile" />
    <div
      ref="editorWrapRef"
      class="editor-wrap"
      :class="{ 'is-source': source }"
      :style="{ zoom: zoomStyle }"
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

    <FindReplaceBar
      :model="findReplace"
      :source-mode="source"
      @close="findReplace.close()"
    />
    <QuickOpen :model="quickOpen" @close="quickOpen.close()" />
    <div class="status-hotzone" aria-hidden="true"></div>
    <StatusBar
      :word-count="wordCount"
      :file-name="fileName"
      :dirty="dirty"
      :external-changed="externalChanged"
      :zoom="zoom"
      :source-mode="source"
      :fullscreen="fullscreen"
      :sidebar-visible="sidebarVisible"
      :focus="focus"
      :typewriter="typewriter"
      @command="dispatchMenu"
    />
  </main>
</template>
