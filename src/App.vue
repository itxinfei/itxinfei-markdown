<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { invoke } from "@tauri-apps/api/core";
import { TextSelection } from "@milkdown/kit/prose/state";
import MilkdownEditor from "./components/MilkdownEditor.vue";
import TabBar from "./components/TabBar.vue";
import StatusBar from "./components/StatusBar.vue";
import Sidebar from "./components/Sidebar.vue";
import FindReplaceBar from "./components/FindReplaceBar.vue";
import QuickOpen from "./components/QuickOpen.vue";
import PreferencesModal from "./components/PreferencesModal.vue";
import AboutModal from "./components/AboutModal.vue";
import TemplatePicker from "./components/TemplatePicker.vue";
import GitDiffPopup from "./components/GitDiffPopup.vue";
import ConflictDialog from "./components/ConflictDialog.vue";
import RecoveryPanel from "./components/RecoveryPanel.vue";
import SelectionToolbar from "./components/SelectionToolbar.vue";
import WritingStatsPanel from "./components/WritingStatsPanel.vue";
import RemoteCloneDialog from "./components/RemoteCloneDialog.vue";
import PanelDialog from "./components/PanelDialog.vue";
import LinkPanel from "./components/LinkPanel.vue";
import KanbanPanel from "./components/KanbanPanel.vue";
/* CR-77：内置使用文档（F1 打开，离线可用）。 */
import { HELP_DOC, HELP_DOC_NAME } from "./content/helpDoc";
import { useGitDiff } from "./composables/useGitDiff";
import { initTheme, bindThemeMenu, currentTheme } from "./composables/useTheme";
import { initEditorCss } from "./composables/useEditorCss";
import {
  bindSidebarMenu,
  toggleSidebar,
  setSidebarView,
  useSidebar,
} from "./composables/useSidebar";
import { useDocument } from "./composables/useDocument";
import { useDraft, type Draft, type DraftMeta } from "./composables/useDraft";
import { useEditorCommands } from "./composables/useEditorCommands";
import { useViewMode } from "./composables/useViewMode";
import { useFindReplace } from "./composables/useFindReplace";
import { useQuickOpen } from "./composables/useQuickOpen";
import { useExport, EXPORT_EVENT } from "./composables/useExport";
import { useImport, IMPORT_EVENT } from "./composables/useImport";
import { useCustomExports, readCustomExports } from "./composables/useCustomExports";
import {
  insertImageBlob,
  IMAGE_UPLOAD_NOTICE_EVENT,
} from "./composables/useImageUpload";
import { usePlugins } from "./composables/usePlugins";
/* P-12：统计口径与状态栏共用，避免两处各写一套。 */
import { countWords, formatLocalDate } from "./utils/textStats";

/* 恢复主题、绑定原生菜单事件（主题 + 侧边栏 + 全量命令）。 */
initTheme();
void bindThemeMenu();
/* CR-80 / UI-C06、C07：用户 CSS 与平台预设只注入编辑区作用域。 */
initEditorCss();
/* CR-50 / T-062：恢复标题自动编号开关（CSS counter 由 editor.css 按此属性挂载）。 */
if (localStorage.getItem("xinfeimd-heading-number") === "1") {
  document.documentElement.setAttribute("data-heading-number", "1");
}
/* CR-51 / T-070：嵌入内容信任态在启动时恢复（默认未信任，脚本不执行）。 */
if (localStorage.getItem("xinfeimd-trust-embeds") === "1") {
  document.documentElement.setAttribute("data-trust-embeds", "1");
}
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
const {
  visible: sidebarVisible,
  activeView: sidebarView,
  isNarrow: sidebarNarrow,
  effectiveVisible: sidebarEffectiveVisible,
} = useSidebar();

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

/* CR-36 偏好设置中心：模态开关，入口为文件菜单与侧栏底栏「设置」。 */
const prefsOpen = ref(false);
/* CR-77：帮助 → 关于，自研中文弹窗替代无反应的系统预定义项。 */
const aboutOpen = ref(false);
const templateOpen = ref(false);
/* P-08 / P-12：文件菜单入口。 */
const statsOpen = ref(false);
/* P-11：远程仓库只读拉取。 */
const remoteOpen = ref(false);
/* CR-108：链接关系 / 看板从侧栏移出，改由「视图」菜单打开独立弹窗。 */
const linksOpen = ref(false);
const kanbanOpen = ref(false);

/* CR-37 导出：HTML 落盘 + 覆盖上次导出（T-014 / T-017）。 */
const { exportHtml, exportOverwrite } = useExport({
  getView: getEditorView,
  getFilePath: () => documentManager.filePath.value,
  /* CR-51 / T-018：frontmatter 覆盖读取当前文档 Markdown（源码模式取 textarea）。 */
  getMarkdown: () => (source.value ? sourceText.value : currentDoc.value),
  notify: showNotice,
});
/* 自动化入口：CDP 无法点击原生菜单与保存对话框，detail 为 "html" | "overwrite"。 */
function onExportEvent(event: Event): void {
  const mode = (event as CustomEvent<string>).detail;
  if (mode === "html") void exportHtml();
  else if (mode === "overwrite") void exportOverwrite();
}
window.addEventListener(EXPORT_EVENT, onExportEvent);

/* UI-F08：把 .md 文件拖进正文时，以拖入内容新建未保存标签（不触碰源文件）。 */
function onDropMarkdown(event: Event): void {
  const detail = (event as CustomEvent<{ name: string; text: string }>).detail;
  if (!detail?.text) return;
  void draftKeeper.flush();
  documentManager.loadImported(detail.text, detail.name || "拖入文档.md");
  draftKeeper.syncBaseline();
  showNotice(`已从拖入文件新建「${detail.name || "文档"}」，记得另存`);
}
window.addEventListener("xinfeimd:drop-markdown", onDropMarkdown);

/* CR-53 / T-011：Pandoc 导入（结果作为新文档，不覆盖源文件）。 */
const { importDocument } = useImport(showNotice);
/* CR-53 / T-015：自定义导出条目（偏好变更时 sync 到原生菜单）。 */
const { sync: syncCustomExports, run: runCustomExport } = useCustomExports(
  () => documentManager.filePath.value,
  showNotice
);
/* 导入结果作为未保存新文档，建议名取源文件基名。 */
async function doImport(): Promise<void> {
  const result = await importDocument();
  if (!result) return;
  const base = result.sourcePath.split(/[/\\]/).pop() ?? "导入文档";
  documentManager.loadImported(result.markdown, base.replace(/\.[^.]+$/, ".md"));
}
/* 自动化入口：detail 为纯字符串 "import"（CDP 无法点原生对话框）。 */
function onImportEvent(event: Event): void {
  if ((event as CustomEvent<string>).detail === "import") void doImport();
}
window.addEventListener(IMPORT_EVENT, onImportEvent);
/* CR-53 / T-015：偏好面板变更条目后重建原生子菜单。 */
/* CR-53 / T-015：偏好面板变更条目后重建原生子菜单。
   CR-81：重建后勾选态与导入可用性一起丢，返回后统一补写。 */
async function onCustomExportsChange(): Promise<void> {
  try {
    await syncCustomExports(readCustomExports());
  } finally {
    syncMenuChecks();
    await syncImportMenu();
  }
}
window.addEventListener("xinfeimd:custom-exports-change", () => {
  void onCustomExportsChange();
});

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
const { fileName, filePath, dirty, externalChanged, tabs, tabCount, activeTabId } = documentManager;

/* ===== CR-62 / S-06：崩溃恢复草稿 =====
   写入策略在 useDraft（30 s 或 500 字取先到 + 三类补写点），这里只负责接线：
   内容变化上报、切文档前补写、保存成功后删草稿、启动时列草稿并弹恢复面板。 */
const draftKeeper = useDraft(
  () => documentManager.filePath.value,
  () => documentManager.dirty.value,
  () =>
    source.value
      ? sourceText.value
      : editorRef.value?.readMarkdown() ?? currentDoc.value
);

type RecoveryDraft = DraftMeta & { diskChanged?: boolean };
const recoveryDrafts = ref<RecoveryDraft[]>([]);
const recoveryOpen = ref(false);

/** 列草稿并标注「磁盘版本是否已变」；列表空则关面板。 */
async function refreshDrafts(openPanel = true): Promise<void> {
  /* 非 Tauri 环境（浏览器预览）无后端命令，直接按空列表处理，不调用 invoke。 */
  if (!isTauri()) {
    recoveryDrafts.value = [];
    recoveryOpen.value = false;
    return;
  }
  let list: DraftMeta[] = [];
  try {
    const raw = await invoke<DraftMeta[] | null>("list_drafts");
    list = Array.isArray(raw) ? raw : [];
  } catch (error) {
    console.error("读取草稿列表失败:", error);
  }
  const marked: RecoveryDraft[] = [];
  for (const item of list) {
    let diskChanged = true;
    try {
      diskChanged = await invoke<boolean>("draft_disk_changed", { docId: item.docId });
    } catch {
      /* 判断不了就按「已变」提示，宁可让用户看一眼磁盘版本。 */
    }
    marked.push({ ...item, diskChanged });
  }
  recoveryDrafts.value = marked;
  if (!marked.length) recoveryOpen.value = false;
  else if (openPanel) recoveryOpen.value = true;
}

/** 恢复草稿：先取磁盘版本作为「已保存基线」，再把草稿内容放进编辑器并标脏。
    D-34 第 6 条：确认前不写盘；恢复成功后草稿即删（后续按正常策略重新生成）。 */
async function onRecoveryRestore(docId: string): Promise<void> {
  try {
    const draft = await invoke<Draft>("read_draft", { docId });
    let disk = "";
    try {
      disk = await invoke<string>("read_text_file", { path: draft.path });
    } catch {
      disk = "";
    }
    documentManager.openPath(draft.path, disk);
    currentDoc.value = draft.text;
    sourceText.value = draft.text;
    editorRef.value?.writeMarkdown(draft.text);
    documentManager.markDirty();
    draftKeeper.reset(draft.text);
    await invoke("discard_draft", { docId });
    await refreshDrafts(false);
    if (!recoveryDrafts.value.length) recoveryOpen.value = false;
    showNotice(`已恢复 ${draft.chars} 字未保存内容，记得保存`);
  } catch (error) {
    showNotice(`恢复草稿失败：${String(error)}`);
  }
}

/** 用磁盘版本：放弃草稿，按磁盘当前内容打开。 */
async function onRecoveryUseDisk(docId: string): Promise<void> {
  try {
    const draft = await invoke<Draft>("read_draft", { docId });
    const disk = await invoke<string>("read_text_file", { path: draft.path });
    documentManager.openPath(draft.path, disk);
    draftKeeper.reset(disk);
    await invoke("discard_draft", { docId });
    await refreshDrafts(false);
    if (!recoveryDrafts.value.length) recoveryOpen.value = false;
  } catch (error) {
    showNotice(`读取磁盘版本失败：${String(error)}`);
  }
}

async function onRecoveryDiscard(docId: string): Promise<void> {
  try {
    await invoke("discard_draft", { docId });
  } catch (error) {
    showNotice(`丢弃草稿失败：${String(error)}`);
  }
  await refreshDrafts(false);
  if (!recoveryDrafts.value.length) recoveryOpen.value = false;
}

/* 写盘成功即删草稿：内容已经在磁盘上，留着会让下次启动误报「未保存内容」。
   用 savedTick 而不是 dirty 变化：切文档同样会把 dirty 置 false，那会误删别的文档的草稿。 */
watch(
  () => documentManager.savedTick.value,
  () => {
    void draftKeeper.discardCurrent();
  }
);

function onWindowBlur(): void {
  void draftKeeper.flush();
}
function onBeforeUnload(): void {
  void draftKeeper.flush();
}

/* CR-47（用户反馈「顶部名字应该是文件名字」）：原生标题栏跟随文档显示文件名，
   未保存时加 * 前缀（Typora 0.9.x 惯例）；无文档时显示「无标题」。
   守卫：无 Tauri internals 的纯浏览器环境（headless 验证实例）跳过，防崩溃。 */
watch([fileName, dirty], ([name, isDirty]) => {
  if (!("__TAURI_INTERNALS__" in window)) return;
  void getCurrentWindow().setTitle(`${isDirty ? "* " : ""}${name}`);
}, { immediate: true });

/* CR-45：Git diff 状态栏常驻统计 + 浮层。计算收归 useGitDiff 共享 store，
   App 层只在文本/文档路径变化时 notify（内部防抖 1s）；
   非 Git 仓库时 stats 为 null，状态栏字段不渲染（零占用）。 */
const gitPopupOpen = ref(false);
const { stats: gitStats, notify: gitNotify } = useGitDiff();
function toggleGitDiff(): void {
  gitPopupOpen.value = !gitPopupOpen.value;
}
watch(
  [currentDoc, () => documentManager.filePath.value],
  ([text, path]) => gitNotify(text, path),
);

/* ===== CR-81 / P0：原生菜单勾选态 =====
   勾选真值只在前端（localStorage / 视图状态），每次变更经 set_menu_checked
   回写原生 CheckMenuItem；挂载后先做一次全量对齐。非 Tauri 环境直接跳过。 */
function setMenuCheck(id: string, checked: boolean): void {
  if (!isTauri()) return;
  void invoke("set_menu_checked", { id, checked }).catch((error) => {
    console.warn(`同步菜单勾选失败(${id}):`, error);
  });
}
function syncViewMenuChecks(): void {
  /* CR-85 / UI-S08：菜单勾选跟随「有效可见性」——窄窗自动折叠时不勾，
     与用户看到的实际状态一致；localStorage 里的用户开合意图不动。 */
  setMenuCheck("view-sidebar", sidebarEffectiveVisible.value);
  /* 大纲/文件树互斥：侧栏收起时两项都不勾，避免“看不见的当前视图”。 */
  setMenuCheck("view-outline", sidebarEffectiveVisible.value && sidebarView.value === "outline");
  setMenuCheck("view-files", sidebarEffectiveVisible.value && sidebarView.value === "files");
  setMenuCheck("view-git-diff", gitPopupOpen.value);
  setMenuCheck("view-focus", focus.value);
  setMenuCheck("view-typewriter", typewriter.value);
  setMenuCheck("view-fullscreen", fullscreen.value);
  setMenuCheck("view-source", source.value);
}
function syncThemeMenuChecks(): void {
  setMenuCheck("theme-light", currentTheme.value === "light");
  setMenuCheck("theme-dark", currentTheme.value === "dark");
}
/* CR-81：导入项可用性由真实探测结果决定（本机无 Pandoc 时置灰）。setup 阶段写入
   会在窗口装挂菜单时丢失，所以挂在挂载后与菜单重建后各补一次。 */
async function syncImportMenu(): Promise<void> {
  if (!isTauri()) return;
  try {
    const available = await invoke<boolean>("pandoc_available", { pandocBin: null });
    await invoke("set_menu_enabled", { id: "file-import", enabled: available });
  } catch (error) {
    console.warn("同步导入菜单可用性失败:", error);
  }
}
function syncMenuChecks(): void {
  syncViewMenuChecks();
  syncThemeMenuChecks();
}
watch(
  [sidebarVisible, sidebarNarrow, sidebarView, gitPopupOpen, focus, typewriter, fullscreen, source],
  syncViewMenuChecks
);
watch(currentTheme, syncThemeMenuChecks);

/* 供侧边栏大纲、编辑器命令与查找替换共用同一个 ProseMirror 视图。 */
function getEditorView() {
  return editorRef.value?.getView() ?? null;
}

function replaceMarkdown(from: number, to: number, markdown: string): { ok: boolean; error?: string } {
  return editorRef.value?.replaceMarkdown(from, to, markdown) ?? { ok: false, error: "编辑器未就绪" };
}
const commands = useEditorCommands(getEditorView);

/* UI-L03 / UI-K04 / UI-W01 / UI-K11：查找替换条与快速打开均为编辑区浮层，
   不新增常驻面板；样式全部引用 design token。相关 UI 条目尚未采集真实窗口
   截图与度量证据，保持未打勾状态。 */
const findReplace = useFindReplace(getEditorView, () => source.value);

/* P-02：正文命中定位。把 Markdown 源查询映射到 ProseMirror 文档里的文本，
   不依赖源码行号与渲染行号的一一对应；occurrence 用于区分重复行。 */
function locateMatches(view: NonNullable<ReturnType<typeof getEditorView>>, needle: string): number[] {
  const lower = needle.toLowerCase();
  if (!lower) return [];
  const found: number[] = [];
  view.state.doc.descendants((node, pos) => {
    if (!node.isTextblock) return;
    const text = node.textContent;
    let index = text.toLowerCase().indexOf(lower);
    while (index >= 0) {
      let remaining = index;
      node.forEach((child, offset) => {
        if (!child.isText) return;
        const length = child.textContent.length;
        if (remaining <= length) found.push(pos + 1 + offset + remaining);
        else remaining -= length;
      });
      index = text.toLowerCase().indexOf(lower, index + lower.length);
    }
  });
  return found;
}

function revealMatch(needle: string, attempt = 0, occurrence = 0): void {
  const view = getEditorView();
  if (!view) {
    if (attempt < 4) window.setTimeout(() => revealMatch(needle, attempt + 1, occurrence), 60);
    return;
  }
  const matches = locateMatches(view, needle);
  const pos = matches[occurrence] ?? matches[0] ?? null;
  if (pos === null) return;
  view.dispatch(
    view.state.tr
      .setSelection(TextSelection.create(view.state.doc, pos, pos + needle.length))
      .scrollIntoView()
  );
  view.focus();
}

async function onOpenRagSource(path: string, line: number, snippet: string): Promise<void> {
  try {
    const content = await invoke<string>("read_text_file", { path });
    await onOpenFile(path, content);
    /* 打开文件后编辑器内容替换是异步的；等两拍再定位，避免在旧文档里找行号。 */
    await nextTick();
    await nextTick();
    const lines = content.split(/\r?\n/);
    const target = (lines[line - 1] || snippet.split("\n").find((item) => item.trim()) || "")
      .replace(/^[#>\-*\s\d.、]+/, "")
      .trim();
    if (target) {
      /* 同一行文本可能重复出现；按来源行之前的出现次数选对应序号，避免总落到第一处。 */
      const occurrence = lines.slice(0, line - 1).join("\n").split(target).length - 1;
      revealMatch(target.slice(0, 60), 0, Math.max(0, occurrence));
    }
  } catch (error) {
    console.warn("打开 RAG 来源失败", path, error);
  }
}

async function onOpenFile(path: string, content: string, match?: string): Promise<void> {
  /* CR-62：切文档前补写草稿（D-34 第 2 条的补写点之一）。 */
  void draftKeeper.flush();
  documentManager.openPath(path, content);
  /* 新文档的字符数基线在这里对齐，否则首次 500 字增量会被算成旧文档的差值。 */
  draftKeeper.syncBaseline();
  /* 快速打开的候选目录跟随当前文件所在文件夹。 */
  quickOpen.setRootFromPath(path);
  /* P-02：正文搜索命中后等编辑器切到新文档，再把选区落到匹配文本。 */
  if (match) {
    await nextTick();
    revealMatch(match);
  }
}
const quickOpen = useQuickOpen((path, content, match) => onOpenFile(path, content, match));

/* UI-L06：标签切换与关闭。切换前补写草稿；关闭只释放当前标签状态，
   脏标签由 documentManager 拒绝并提示，不静默丢内容。 */
function onTabActivate(id: number): void {
  if (id === activeTabId.value) return;
  void draftKeeper.flush();
  if (documentManager.activateTab(id)) {
    draftKeeper.syncBaseline();
    if (documentManager.filePath.value) quickOpen.setRootFromPath(documentManager.filePath.value);
  }
}
function onTabClose(id: number): void {
  if (id === activeTabId.value) void draftKeeper.flush();
  if (documentManager.closeTab(id)) draftKeeper.syncBaseline();
}

/* UI-W10 / UI-F05：非阻塞提示只落在状态栏，4 秒后自动清除；定时器随卸载释放。 */
const statusNotice = ref("");
let noticeTimer: ReturnType<typeof setTimeout> | null = null;
function showNotice(text: string): void {
  statusNotice.value = text;
  if (noticeTimer) clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => {
    statusNotice.value = "";
    noticeTimer = null;
  }, 4000);
}
/* CR-66 / F-25：插件运行时。notice 走唯一出口；状态栏文本与命令列表由 ref 驱动。 */
const plugins = usePlugins();
plugins.runtime.setNoticeSink(showNotice);
/* 模板按顶层 ref 解包，中转一层确保插件文本随 Worker 消息刷新。 */
const pluginStatusText = computed(() => plugins.statusText.value);
/* CR-52：编辑器侧的图床失败提示统一回流到状态栏（唯一提示出口）。 */
function onImageUploadNotice(event: Event): void {
  showNotice(String((event as CustomEvent<unknown>).detail ?? ""));
}
async function reopenLastFile(): Promise<void> {
  const done = await documentManager.reopenLast();
  if (!done) showNotice("无最近关闭文件");
  else draftKeeper.syncBaseline();
}

/* CR-58 / D-16：启动自检已在 Rust 侧执行完毕（残留事务前滚 / 孤儿 tmp 清理），
   这里只取回结果做一次性提示；平时（无事发生）保持静默，不加面板不加图标。 */
interface RecoveryReport {
  scanned: number;
  rolledForward: number;
  cleanedJournal: number;
  cleanedOrphanTmp: number;
  issues: string[];
}
async function reportRecovery(): Promise<void> {
  try {
    const report = await invoke<RecoveryReport>("recovery_report");
    if (report.rolledForward > 0) {
      showNotice(`上次保存未完成，已恢复 ${report.rolledForward} 个事务`);
    } else if (report.cleanedOrphanTmp > 0) {
      showNotice(`已清理 ${report.cleanedOrphanTmp} 个残留临时文件`);
    } else if (report.issues.length > 0) {
      showNotice(`启动自检：${report.issues[0]}`);
    }
  } catch {
    /* 非 Tauri 环境（浏览器预览）无该命令：静默降级。 */
  }
}

/* CR-58 / E-02：外部变更三选一。saveFile 只负责「发现冲突并停下」，
   三条分支各自显式写盘或换源，绝不静默覆盖任何一方。 */
const conflictOpen = ref(false);
watch(externalChanged, (changed) => {
  if (changed) conflictOpen.value = true;
});
async function onConflictUseDisk(): Promise<void> {
  conflictOpen.value = false;
  showNotice((await documentManager.acceptDisk()) ? "已采用磁盘版本" : "读取磁盘版本失败");
}
async function onConflictKeepLocal(): Promise<void> {
  conflictOpen.value = false;
  showNotice((await documentManager.overwriteDisk()) ? "已用本地内容覆盖磁盘" : "覆盖失败：文件可能不可写");
}
async function onConflictSaveAs(): Promise<void> {
  conflictOpen.value = false;
  await documentManager.saveFileAs();
}

function onContentChange(markdown: string): void {
  currentDoc.value = markdown;
  documentManager.markDirty(markdown);
  /* CR-62：草稿写入策略（30 s / 500 字取先到）。 */
  draftKeeper.noteChange(markdown);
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
    /* T-052 修复：textarea 先按内容撑高（autosize），.editor-wrap 才有
       可滚动高度，滚动比例恢复才有效；否则比例恒 0、视口位置丢失。 */
    void nextTick(() => {
      autosizeSourceEditor();
      restoreScroll(ratio);
    });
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

/* T-052：源码 textarea 高度跟随内容，保证 .editor-wrap 是唯一滚动容器。 */
function autosizeSourceEditor(): void {
  const area = document.querySelector<HTMLTextAreaElement>(".source-editor");
  if (!area) return;
  area.style.height = "auto";
  area.style.height = `${area.scrollHeight}px`;
}

function onSourceInputEvent(event: Event): void {
  const value = (event.target as HTMLTextAreaElement).value;
  sourceText.value = value;
  currentDoc.value = value;
  documentManager.markDirty();
  autosizeSourceEditor();
}

/* 打开新文件等外部写入同样要重算高度（T-052）。 */
watch(sourceText, () => {
  if (source.value) void nextTick(autosizeSourceEditor);
});

/* T-030 源码模式：交换 textarea 当前行与相邻行；边界不动，撤销交浏览器原生栈。 */
function moveSourceLine(delta: -1 | 1): void {
  const area = document.querySelector<HTMLTextAreaElement>(".source-editor");
  const pos = area?.selectionStart ?? 0;
  const lines = sourceText.value.split("\n");
  const lineStart = sourceText.value.lastIndexOf("\n", pos - 1) + 1;
  const index = sourceText.value.slice(0, pos).split("\n").length - 1;
  const target = index + delta;
  if (target < 0 || target >= lines.length) return;

  const offset = Math.min(pos - lineStart, lines[index].length);
  [lines[index], lines[target]] = [lines[target], lines[index]];
  const next = lines.join("\n");
  sourceText.value = next;
  currentDoc.value = next;
  documentManager.markDirty();
  let newLineStart = 0;
  for (let i = 0; i < target; i += 1) newLineStart += lines[i].length + 1;
  const newPos = newLineStart + Math.min(offset, lines[target].length);
  void nextTick(() => area?.setSelectionRange(newPos, newPos));
}

/* ===== 原生菜单分发 =====
   Rust 把除主题/侧边栏/文件外的所有菜单 id 以 menu-command 原始 id 转发；
   file-command 是上一版为文件菜单建立的短命令，映射到同一分发器。 */
/* P-05：模板插入当前文档末尾；写入仍是标准 Markdown，由编辑器正常序列化。 */
function insertTemplate(body: string): void {
  const current = editorRef.value?.readMarkdown() ?? currentDoc.value;
  const merged = current.trimEnd().length > 0 ? `${current.trimEnd()}\n\n${body}` : body;
  editorRef.value?.writeMarkdown(merged.endsWith("\n") ? merged : `${merged}\n`);
  templateOpen.value = false;
  showNotice("已插入模板");
}

/* P-09：插入 Mermaid mindmap 模板；只写入标准 md 代码块，渲染交给 mermaidRender。
   走整篇 writeMarkdown 是为了让 Milkdown 按 fenced code 重新解析；
   直接 insertText 只会得到一段字面反引号文本。 */
function insertMindmap(): void {
  const block = [
    "```mermaid",
    "mindmap",
    "  root((中心主题))",
    "    分支一",
    "      要点 A",
    "    分支二",
    "      要点 B",
    "```",
  ].join("\n");
  const current = (editorRef.value?.readMarkdown() ?? currentDoc.value).trimEnd();
  replaceWholeDoc(`${current}\n\n${block}\n`);
  showNotice("已插入思维导图模板");
}

/* P-07：看板改标题/拖状态后整篇回写编辑器；仍是标准 Markdown 表格。
   writeMarkdown 是程序化写入，不触发编辑器 change 事件，因此同步 currentDoc 与脏标记。 */
function replaceWholeDoc(markdown: string): void {
  editorRef.value?.writeMarkdown(markdown);
  currentDoc.value = markdown;
  documentManager.markDirty(markdown);
}

/* P-08：每日笔记。目录优先级：当前文档所在目录 → 工作区根 → 快速打开根。
   磁盘已有当天文件则只读打开；没有才按标准 Markdown 模板创建。 */
async function openDailyNote(): Promise<void> {
  const root =
    docDir.value ||
    localStorage.getItem("xinfeimd-workspace-root") ||
    localStorage.getItem("xinfeimd-quick-open-root") ||
    "";
  if (!root) {
    showNotice("请先保存文档或打开一个文件夹，再创建每日笔记");
    return;
  }
  const date = formatLocalDate();
  const sep = root.includes("\\") ? "\\" : "/";
  const path = `${root.replace(/[\\/]$/, "")}${sep}${date}.md`;
  try {
    const exists = await invoke<boolean>("path_exists", { path });
    let content: string;
    if (exists) {
      content = await invoke<string>("read_text_file", { path });
      showNotice(`已打开 ${date}.md`);
    } else {
      content = [
        `# ${date} 日记`,
        "",
        `> 日期：${date}`,
        "",
        "## 今日记录",
        "",
        "## 明日计划",
        "",
      ].join("\n");
      await invoke("save_text_file", { path, content });
      showNotice(`已创建 ${date}.md`);
    }
    await onOpenFile(path, content);
  } catch (error) {
    showNotice(`每日笔记失败：${String(error)}`);
  }
}

/* P-11：克隆成功即切到文件树并加载该目录，不自动推送。 */
function onRemoteCloned(path: string): void {
  remoteOpen.value = false;
  localStorage.setItem("xinfeimd-workspace-root", path);
  localStorage.setItem("xinfeimd-quick-open-root", path);
  setSidebarView("files");
  window.dispatchEvent(new CustomEvent("xinfeimd:folder-open", { detail: path }));
  showNotice("已拉取远程仓库");
}

/* CR-108：从链接弹窗打开目标文档后收起弹窗，避免遮住正文。 */
function onLinkPanelOpen(path: string, content: string): void {
  linksOpen.value = false;
  onOpenFile(path, content);
}

function dispatchMenu(id: string): void {
  switch (id) {
    /* 文件 */
    case "file-new":
      void draftKeeper.flush();
      documentManager.newFile();
      draftKeeper.syncBaseline();
      break;
    case "file-open":
      void draftKeeper.flush();
      void documentManager.openFile().then(() => draftKeeper.syncBaseline());
      break;
    /* CR-33：打开文件夹是文件树面板的能力，经自定义事件转发给面板。 */
    case "file-open-folder":
      window.dispatchEvent(new CustomEvent("xinfeimd:folder-open"));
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
    case "file-daily-note":
      void openDailyNote();
      break;
    case "file-writing-stats":
      statsOpen.value = true;
      break;
    case "file-clone-remote":
      remoteOpen.value = true;
      break;
    /* CR-37：导出 HTML 与覆盖上次导出（T-014）。 */
    case "file-export-html":
      void exportHtml();
      break;
    case "file-export-overwrite":
      void exportOverwrite();
      break;
    /* CR-53 / T-011：Pandoc 导入（无 Pandoc 时 composable 给安装指引）。 */
    case "file-import":
      void draftKeeper.flush();
      void doImport().then(() => draftKeeper.syncBaseline());
      break;
    /* CR-50 / T-016：打印 / 打印预览，交浏览器/WebView2 打印对话框。 */
    case "file-print":
      window.print();
      break;
    case "file-reopen":
      void reopenLastFile();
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
    case "edit-paste-plain":
      void commands.pasteAsPlainText();
      break;
    case "edit-copy-markdown":
      void commands.copyAsMarkdown();
      break;
    case "edit-copy-plain":
      void commands.copyAsPlainText();
      break;
    case "edit-copy-html":
      void commands.copyAsHtml();
      break;
    case "edit-insert-template":
      templateOpen.value = true;
      break;
    case "edit-select-line":
      commands.selectLine();
      break;
    case "edit-select-word":
      commands.selectWord();
      break;
    case "edit-select-mark-range":
      commands.selectMarkRange();
      break;
    case "edit-delete-word":
      commands.deleteWordAtCursor();
      break;
    case "edit-select-paragraph":
      commands.selectParagraph();
      break;
    case "edit-goto-start":
      commands.moveToDocStart();
      break;
    case "edit-goto-end":
      commands.moveToDocEnd();
      break;
    case "edit-jump-selection":
      commands.jumpToSelection();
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
    case "para-alert-note":
    case "para-alert-tip":
    case "para-alert-important":
    case "para-alert-warning":
    case "para-alert-caution":
      commands.alert(id.replace("para-alert-", "") as "note" | "tip" | "important" | "warning" | "caution");
      break;
    case "para-code":
      commands.codeBlock();
      break;
    case "para-math":
      commands.mathBlock();
      break;
    case "para-mindmap":
      insertMindmap();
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
    /* 插入（CR-49）：表格复用 gfm 节点装配，图片经文件选择器 + save_image_file
       （CR-43 后端）落盘后插入 image 节点，链接复用 fmt-link（选区套 link 标记）。 */
    case "insert-image":
      imageInputRef.value?.click();
      break;
    case "insert-table":
      commands.insertTable();
      break;
    case "insert-link":
      commands.link();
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
    /* CR-108：链接关系 / 看板改为独立弹窗，不再占用侧栏标签。 */
    case "view-links":
      linksOpen.value = true;
      break;
    case "view-kanban":
      kanbanOpen.value = true;
      break;
    /* CR-45：Git diff 改为状态栏浮层开关（CR-44 的侧栏第三标签已移除）；
       view-git-diff 来自视图菜单/Ctrl+Shift+G，toggle-git-diff 来自状态栏字段 */
    case "view-git-diff":
    case "toggle-git-diff":
      toggleGitDiff();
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
      view.zoomReset();
      break;
    /* CR-83：侧栏底栏三入口。主页接快速打开、设置接偏好弹窗；AI 由侧栏切换到
       离线面板视图。下方 ai-status 仅作原生菜单兜底提示，不发起网络请求。 */
    case "home":
      void quickOpen.open();
      break;
    case "file-preferences":
      prefsOpen.value = true;
      break;
    /* CR-77：帮助 → 关于。先前是系统预定义项，Windows 上 metadata 为空点击无反应。 */
    case "help-about":
      aboutOpen.value = true;
      break;
    /* CR-77：新建窗口 / 使用文档都开新窗口——不抢占当前窗口正在编辑的内容。
       新窗口语境由 label 承载（win-* / help-*），启动时不参与崩溃草稿恢复。 */
    case "file-new-window":
      void invoke("open_new_window", { kind: "blank" });
      break;
    case "help-docs":
      void invoke("open_new_window", { kind: "help" });
      break;
    case "ai-status":
      showNotice("AI 默认离线，未发起网络请求");
      break;
    default:
      /* CR-53 / T-015：自定义导出条目（id 前缀匹配，避免为每个条目写 case）。 */
      if (id.startsWith("file-export-custom-")) {
        void runCustomExport(id.slice("file-export-custom-".length));
        break;
      }
      /* CR-66 / F-25：插件命令（id 前缀匹配；权限在运行时网关已裁定）。 */
      if (plugins.isPluginCommand(id)) {
        if (!plugins.runCommand(id)) console.warn("插件命令未注册:", id);
        break;
      }
      /* 纯容器项（无点击动作）静默忽略；其余未知 id 显式留痕，不静默吞掉（C-02）。 */
      if (id !== "file-menu" && id !== "file-preferences") {
        console.warn("未接线的菜单项:", id);
      }
  }
}

const FILE_EVENT = "file-command";
const MENU_EVENT = "menu-command";
function isTauri(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

/* ===== CR-34 / T-023：编辑器右键菜单 =====
   只聚合既有剪贴板命令（剪切/复制/粘贴/粘贴为纯文本/复制为纯文本/复制为
   Markdown/复制为 HTML），不新增能力；属局部浮层非顶部工具区（同 CR-30
   文件树菜单口径，不违反 UI-W01）。源码模式 textarea 保留原生菜单。 */
const editorMenu = ref({ visible: false, x: 0, y: 0 });
function onEditorContextmenu(event: MouseEvent): void {
  if (source.value) return;
  event.preventDefault();
  editorMenu.value = { visible: true, x: event.clientX, y: event.clientY };
}
function runEditorMenu(id: string): void {
  editorMenu.value.visible = false;
  dispatchMenu(id);
}
function onGlobalClickForMenu(event: MouseEvent): void {
  if (!editorMenu.value.visible) return;
  const target = event.target as HTMLElement;
  if (target.closest(".editor-context-menu")) return;
  editorMenu.value.visible = false;
}
window.addEventListener("click", onGlobalClickForMenu);
onBeforeUnmount(() => window.removeEventListener("click", onGlobalClickForMenu));

/* CR-21：保存 listen 返回的 unlisten，组件卸载时逐一释放，避免监听器泄漏。 */
const unlisteners: (() => void)[] = [];
/* CR-40 自动化入口：CDP 无法触发 muda 原生加速器（同 CR-30 口径），
   验证脚本经 window CustomEvent「menu-command」直发命令 id。 */
function onWindowMenuCommand(event: Event): void {
  const detail = (event as CustomEvent<string>).detail;
  if (detail) dispatchMenu(detail);
}
window.addEventListener(MENU_EVENT, onWindowMenuCommand);
onBeforeUnmount(() => window.removeEventListener(MENU_EVENT, onWindowMenuCommand));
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

  /* CR-81 / T-005：原生菜单已加入「重新打开已关闭文件」（Ctrl+Shift+T 原生加速器），
     Tauri 下由菜单事件触发；前端只在浏览器/无原生菜单时兜底，避免双触发（D-27）。 */
  if (mod && event.shiftKey && key === "t") {
    event.preventDefault();
    if (!isTauri()) void reopenLastFile();
    return;
  }

  /* CR-45：Git diff 浮层 Ctrl+Shift+G（无原生加速器，D-27 单一归属）。 */
  if (mod && event.shiftKey && key === "g") {
    event.preventDefault();
    toggleGitDiff();
    return;
  }

  /* T-030：IME 组词期不拦截；浮层打开时交给浮层自己处理方向键。 */
  if (!event.isComposing && event.altKey && !mod &&
      (key === "arrowup" || key === "arrowdown") &&
      !findReplace.visible.value && !quickOpen.visible.value) {
    event.preventDefault();
    const delta: -1 | 1 = key === "arrowup" ? -1 : 1;
    if (source.value) moveSourceLine(delta);
    else if (delta < 0) commands.moveLineUp();
    else commands.moveLineDown();
    updateCursorPosition();
    return;
  }

  if (event.key === "Escape") {
    if (quickOpen.visible.value) quickOpen.close();
    else if (findReplace.visible.value) findReplace.close();
    /* CR-72：恢复面板 Esc 等同「稍后决定」——关面板、草稿保留（下次启动仍在）。 */
    else if (recoveryOpen.value) recoveryOpen.value = false;
    /* CR-72：冲突弹窗 Esc 等同「稍后决定」——不覆盖磁盘、不丢本地未保存内容。 */
    else if (conflictOpen.value) conflictOpen.value = false;
    /* 偏好弹窗 Esc 关闭。 */
    else if (prefsOpen.value) prefsOpen.value = false;
    /* CR-77：关于弹窗 Esc 关闭。 */
    else if (aboutOpen.value) aboutOpen.value = false;
    /* P-12：写作统计 Esc 关闭。 */
    else if (statsOpen.value) statsOpen.value = false;
    /* P-11：远程拉取 Esc 关闭。 */
    else if (remoteOpen.value) remoteOpen.value = false;
    /* CR-108：链接关系 / 看板弹窗 Esc 关闭。 */
    else if (linksOpen.value) linksOpen.value = false;
    else if (kanbanOpen.value) kanbanOpen.value = false;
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
  /* T-023：粘贴为纯文本，剥离 HTML 样式。 */
  if (mod && event.shiftKey && key === "v") {
    event.preventDefault();
    void commands.pasteAsPlainText();
    return;
  }
  /* T-026：选区命令。Ctrl+L 选行 / Ctrl+D 选词 / Ctrl+E 选样式范围 /
     Ctrl+Shift+D 删词，覆盖浏览器默认（地址栏 / 书签 / 搜索）。 */
  if (mod && !event.shiftKey && key === "l") {
    event.preventDefault();
    commands.selectLine();
    return;
  }
  if (mod && !event.shiftKey && key === "d") {
    event.preventDefault();
    commands.selectWord();
    return;
  }
  if (mod && !event.shiftKey && key === "e") {
    event.preventDefault();
    commands.selectMarkRange();
    return;
  }
  if (mod && event.shiftKey && key === "d") {
    event.preventDefault();
    commands.deleteWordAtCursor();
    return;
  }
  /* T-027：跳到文档首 / 尾。 */
  if (mod && event.key === "Home") {
    event.preventDefault();
    commands.moveToDocStart();
    return;
  }
  if (mod && event.key === "End") {
    event.preventDefault();
    commands.moveToDocEnd();
    return;
  }
  /* T-027：跳到选区 Ctrl+J（视口滚动回光标位置，不改选区/文档）。 */
  if (mod && !event.shiftKey && key === "j") {
    event.preventDefault();
    commands.jumpToSelection();
    return;
  }
  /* Ctrl+P 已由原生菜单加速器转发；非 Tauri 环境由前端兜底。 */
  if (mod && key === "p" && !isTauri()) {
    event.preventDefault();
    void quickOpen.open();
  }
  /* T-054：缩放快捷键兜底（D-27：键位只由前端处理，原生菜单项无加速器）。
     覆盖 Ctrl+Shift+0 / Ctrl+Shift+= / Ctrl+Shift+- 及无 Shift 变体
     （后者同时阻止 WebView2 自身的页面缩放默认键）。Shift 变形：
     Shift+= 产生 "+"、Shift+- 产生 "_"，两者按同义处理。 */
  if (mod && (key === "0" || key === "+" || key === "=" || key === "_" || key === "-")) {
    event.preventDefault();
    if (key === "0") view.zoomReset();
    else if (key === "_" || key === "-") view.zoomOut();
    else view.zoomIn();
  }
}

/* T-054：Ctrl + 滚轮缩放编辑区，阻止 WebView2 自身的页面缩放。
   偏好开关 localStorage['xinfeimd-ctrl-wheel-zoom']='0' 时关闭（CR-36 接入偏好面板）。 */
function onGlobalWheel(event: WheelEvent): void {
  if (!event.ctrlKey) return;
  if (localStorage.getItem("xinfeimd-ctrl-wheel-zoom") === "0") return;
  event.preventDefault();
  if (event.deltaY < 0) view.zoomIn();
  else if (event.deltaY > 0) view.zoomOut();
}

/* 自动保存：PRD 口径 30 秒防抖。仅已保存过的文档参与，避免自动弹另存对话框；
   写盘前的外部变更检测由 useDocument.saveFile 承担（C-12）。 */
const AUTOSAVE_DELAY = 30_000;
let autoSaveTimer: ReturnType<typeof setTimeout> | null = null;

/* CR-42 T-056：只读模式（偏好开关，切窗口/重启保持）；editable prop 直连，
   编辑器就绪与变化由 MilkdownInner watch 应用。 */
const readOnly = ref(localStorage.getItem("xinfeimd-readonly") === "1");
const editable = computed(() => !readOnly.value);
/* CR-43：文档所在目录（未保存为空——粘贴图片需先保存）。 */
const docDir = computed(() => {
  const path = documentManager.filePath.value;
  if (!path) return "";
  const index = Math.max(path.lastIndexOf("\\"), path.lastIndexOf("/"));
  return index > 0 ? path.slice(0, index) : "";
});

/* ===== CR-49 / CR-52：右键菜单「插入」组 =====
   图片：隐藏 file input（WebView2 原生文件选择器，不弹网页对话框——UI 铁律），
   选定后交给 useImageUpload 统一链路：先本地落盘，显式配置图床才上传；
   上传失败保留本地引用并提示。表格走 insertTable，链接复用 fmt-link。 */
const imageInputRef = ref<HTMLInputElement | null>(null);
async function onImageFileChosen(event: Event): Promise<void> {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0] ?? null;
  input.value = "";
  if (!file) return;
  const view = getEditorView();
  if (!view) return;
  const mime = file.type || (file.name.toLowerCase().endsWith(".jpg") ? "image/jpeg" : "image/png");
  try {
    await insertImageBlob(view, file, mime, file.name, docDir.value);
  } catch (error) {
    showNotice(`插入图片失败：${String(error)}`);
  }
}

onMounted(() => {
  window.addEventListener("keydown", onGlobalKeydown);
  window.addEventListener("wheel", onGlobalWheel, { passive: false });
  document.addEventListener("selectionchange", updateCursorPosition);
  document.addEventListener("selectionchange", updateSelectionToolbar);
  editorWrapRef.value?.addEventListener("scroll", updateSelectionToolbar, { passive: true });
  window.addEventListener("resize", updateSelectionToolbar);
  window.addEventListener(IMAGE_UPLOAD_NOTICE_EVENT, onImageUploadNotice);
  /* CR-53 / T-015：启动时把已存条目同步到原生「自定义导出」子菜单。
     CR-81：sync_custom_exports 会重建整张菜单（勾选/可用性一起被重置），
     必须等它返回后再补写勾选态与导入可用性。 */
  void (async () => {
    try {
      await syncCustomExports(readCustomExports());
    } finally {
      syncMenuChecks();
      await syncImportMenu();
    }
  })();
  /* CR-58：启动自检结果（有前滚/清理才提示）。 */
  void reportRecovery();
  /* CR-77：新窗口语境由窗口 label 承载（Rust 侧建窗时定 help-* / win-*）。
     help-* 载入内置使用文档；非 main 窗口不做崩溃草稿恢复——草稿归属原窗口，
     新窗口误恢复会覆盖别人的内容。 */
  const winLabel =
    typeof window !== "undefined" && "__TAURI_INTERNALS__" in window
      ? getCurrentWindow().label
      : "main";
  const isChildWindow = winLabel !== "main";
  if (winLabel.startsWith("help")) {
    documentManager.loadImported(HELP_DOC, HELP_DOC_NAME);
  }
  /* CR-62：启动即列草稿；有未处理草稿就弹恢复面板（崩溃后第一入口）。 */
  if (!isChildWindow) void refreshDrafts();
  /* CR-66 / F-25：启动插件运行时（恢复上次启用态；权限默认拒绝）。 */
  plugins.runtime.start();
  window.addEventListener("blur", onWindowBlur);
  window.addEventListener("beforeunload", onBeforeUnload);
  updateCursorPosition();
});
onBeforeUnmount(() => {
  window.removeEventListener("keydown", onGlobalKeydown);
  window.removeEventListener("wheel", onGlobalWheel);
  document.removeEventListener("selectionchange", updateCursorPosition);
  document.removeEventListener("selectionchange", updateSelectionToolbar);
  editorWrapRef.value?.removeEventListener("scroll", updateSelectionToolbar);
  window.removeEventListener("resize", updateSelectionToolbar);
  window.removeEventListener(IMAGE_UPLOAD_NOTICE_EVENT, onImageUploadNotice);
  window.removeEventListener(IMPORT_EVENT, onImportEvent);
  window.removeEventListener("xinfeimd:custom-exports-change", onCustomExportsChange);
  window.removeEventListener("blur", onWindowBlur);
  window.removeEventListener("beforeunload", onBeforeUnload);
  /* CR-21：释放所有在组件内注册的订阅/定时器，避免卸载后回调继续持有引用。 */
  if (autoSaveTimer) {
    clearTimeout(autoSaveTimer);
    autoSaveTimer = null;
  }
  if (noticeTimer) {
    clearTimeout(noticeTimer);
    noticeTimer = null;
  }
  /* CR-66 / F-25：停止 watchdog 并释放全部插件 Worker（走 M-8 台账）。 */
  plugins.runtime.stop();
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
  /* CR-36：自动保存可在偏好设置中关闭（localStorage['xinfeimd-autosave']='0'）。 */
  if (localStorage.getItem("xinfeimd-autosave") === "0") return;
  autoSaveTimer = setTimeout(() => {
    autoSaveTimer = null;
    void documentManager.saveFile();
  }, AUTOSAVE_DELAY);
});

/* 字数口径见 utils/textStats（P-12 与状态栏共用）。 */
const wordCount = computed(() => countWords(currentDoc.value));
/* UI-L04：换行类型从当前内容识别；编码按 read_text_file 的 UTF-8 实现事实展示。 */
const lineEnding = computed(() => {
  if (currentDoc.value.includes("\r\n")) return "UTF-8 · CRLF";
  if (currentDoc.value.includes("\r")) return "UTF-8 · CR";
  return "UTF-8 · LF";
});
const cursorLine = ref(1);
const cursorColumn = ref(1);
const cursorOffset = ref(0);

/* 从 ProseMirror 选区推导行列/光标位置；headless 下 view 为 null 时保持 1:1/0，
   不伪造位置，真实 Tauri 窗口由 selectionchange 事件持续刷新。 */
function updateCursorPosition(): void {
  const view = getEditorView();
  if (!view) return;
  const pos = Math.min(view.state.selection.from, view.state.doc.content.size);
  const before = view.state.doc.textBetween(0, pos, "\n");
  const lines = before.split("\n");
  cursorLine.value = lines.length;
  cursorColumn.value = lines[lines.length - 1].length + 1;
  cursorOffset.value = pos;
}
/* ===== CR-80 / UI-W02、W03：选中浮动工具栏 =====
   UQ-06 默认态按 2026-11-29 用户「你继续」授权改为开启；偏好面板开关写入 localStorage 并即时生效。
   仅在非空选区且选区位于 .ProseMirror 内时挂载，位置取选区上方 8px。
   命令复用 dispatchMenu，不新增编辑能力；选区变化 / 滚动 / 缩放时重算位置。 */
const toolbarEnabled = ref(localStorage.getItem("xinfeimd-selection-toolbar") !== "0");
const selectionToolbar = ref<{ x: number; y: number } | null>(null);
function onToolbarChange(value: boolean): void {
  toolbarEnabled.value = value;
  localStorage.setItem("xinfeimd-selection-toolbar", value ? "1" : "0");
  if (!value) selectionToolbar.value = null;
  else updateSelectionToolbar();
}
function updateSelectionToolbar(): void {
  if (!toolbarEnabled.value || source.value) {
    selectionToolbar.value = null;
    return;
  }
  const selection = window.getSelection();
  if (!selection || selection.isCollapsed || selection.rangeCount === 0) {
    selectionToolbar.value = null;
    return;
  }
  const range = selection.getRangeAt(0);
  const host = editorWrapRef.value?.querySelector(".ProseMirror");
  const node = range.commonAncestorContainer;
  if (!host || !(node === host || host.contains(node))) {
    selectionToolbar.value = null;
    return;
  }
  const rect = range.getBoundingClientRect();
  if (!rect.width && !rect.height) {
    selectionToolbar.value = null;
    return;
  }
  selectionToolbar.value = {
    x: Math.min(Math.max(rect.left + rect.width / 2, 0), window.innerWidth),
    y: Math.max(rect.top - 8, 8),
  };
}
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
    <!-- CR-46：DOM 标题栏移除（用户反馈「编辑器上方标题多余」）——
         窗口控制与拖拽由 Windows 原生标题栏承担（CR-29 起唯一一套），
         文件名与脏标记由状态栏呈现，DOM 顶部零占用。 -->
    <Sidebar
      :get-editor-view="getEditorView"
      :replace-markdown="replaceMarkdown"
      :current-doc-path="filePath"
      @open-file="onOpenFile"
      @open-rag-source="onOpenRagSource"
      @command="dispatchMenu"
    />
    <div class="workspace">
      <TabBar
        v-if="tabCount > 1"
        :tabs="tabs"
        :active-id="activeTabId"
        @activate="onTabActivate"
        @close="onTabClose"
      />
      <div
        ref="editorWrapRef"
        class="editor-wrap"
        :class="{ 'is-source': source }"
        :style="{ zoom: zoomStyle }"
        @contextmenu="onEditorContextmenu"
      >
        <MilkdownEditor
          ref="editorRef"
          :model-value="currentDoc"
          :editable="editable"
          :doc-dir="docDir"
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
    </div>

    <!-- CR-80 / UI-W02：仅选区出现的一行浮动格式栏；不选区时 DOM 无该节点 -->
    <SelectionToolbar
      v-if="selectionToolbar"
      :x="selectionToolbar.x"
      :y="selectionToolbar.y"
      @command="dispatchMenu"
    />

    <FindReplaceBar
      :model="findReplace"
      :source-mode="source"
      @close="findReplace.close()"
    />
    <!-- CR-34 / T-023：编辑器右键菜单（剪贴板命令簇） -->
    <div
      v-if="editorMenu.visible"
      class="editor-context-menu"
      :style="{ left: `${editorMenu.x}px`, top: `${editorMenu.y}px` }"
      role="menu"
      @contextmenu.prevent
    >
      <button class="ctx-item" type="button" role="menuitem" @click="runEditorMenu('edit-cut')"><span>剪切</span><span class="ctx-shortcut">Ctrl+X</span></button>
      <button class="ctx-item" type="button" role="menuitem" @click="runEditorMenu('edit-copy')"><span>复制</span><span class="ctx-shortcut">Ctrl+C</span></button>
      <button class="ctx-item" type="button" role="menuitem" @click="runEditorMenu('edit-paste')"><span>粘贴</span><span class="ctx-shortcut">Ctrl+V</span></button>
      <button class="ctx-item" type="button" role="menuitem" @click="runEditorMenu('edit-paste-plain')"><span>粘贴为纯文本</span><span class="ctx-shortcut">Ctrl+Shift+V</span></button>
      <div class="ctx-sep"></div>
      <button class="ctx-item" type="button" role="menuitem" @click="runEditorMenu('edit-copy-plain')">复制为纯文本</button>
      <button class="ctx-item" type="button" role="menuitem" @click="runEditorMenu('edit-copy-markdown')">复制为 Markdown</button>
      <button class="ctx-item" type="button" role="menuitem" @click="runEditorMenu('edit-copy-html')">复制为 HTML</button>
      <div class="ctx-sep"></div>
      <!-- CR-48（用户反馈「右键菜单你要完成一下」）：补「段落」二级子菜单与全选，
           全部复用既有 para-* 命令与编辑命令，不新增能力；对齐 Typora 0.9.98 右键结构。 -->
      <div class="ctx-group">
        <button class="ctx-item ctx-parent" type="button" role="menuitem" aria-haspopup="menu">
          段落<span class="ctx-arrow">›</span>
        </button>
        <div class="ctx-submenu" role="menu">
          <button class="ctx-item" type="button" role="menuitem" @click="runEditorMenu('para-text')">正文</button>
          <div class="ctx-sep"></div>
          <button class="ctx-item" type="button" role="menuitem" @click="runEditorMenu('para-h1')">标题 1</button>
          <button class="ctx-item" type="button" role="menuitem" @click="runEditorMenu('para-h2')">标题 2</button>
          <button class="ctx-item" type="button" role="menuitem" @click="runEditorMenu('para-h3')">标题 3</button>
          <button class="ctx-item" type="button" role="menuitem" @click="runEditorMenu('para-h4')">标题 4</button>
          <button class="ctx-item" type="button" role="menuitem" @click="runEditorMenu('para-h5')">标题 5</button>
          <button class="ctx-item" type="button" role="menuitem" @click="runEditorMenu('para-h6')">标题 6</button>
          <div class="ctx-sep"></div>
          <button class="ctx-item" type="button" role="menuitem" @click="runEditorMenu('para-blockquote')">引用</button>
          <button class="ctx-item" type="button" role="menuitem" @click="runEditorMenu('para-code')">代码块</button>
          <button class="ctx-item" type="button" role="menuitem" @click="runEditorMenu('para-math')">公式块</button>
          <button class="ctx-item" type="button" role="menuitem" @click="runEditorMenu('para-mindmap')">思维导图</button>
          <div class="ctx-sep"></div>
          <button class="ctx-item" type="button" role="menuitem" @click="runEditorMenu('para-ul')">无序列表</button>
          <button class="ctx-item" type="button" role="menuitem" @click="runEditorMenu('para-ol')">有序列表</button>
          <button class="ctx-item" type="button" role="menuitem" @click="runEditorMenu('para-task')">任务列表</button>
          <div class="ctx-sep"></div>
          <button class="ctx-item" type="button" role="menuitem" @click="runEditorMenu('para-indent')">增加缩进</button>
          <button class="ctx-item" type="button" role="menuitem" @click="runEditorMenu('para-outdent')">减少缩进</button>
        </div>
      </div>
      <!-- CR-49（用户反馈「插入组也补上，图片、表格、链接一起」）：复用 ctx-group
           二级子菜单结构与既有命令（insertTable / fmt-link / save_image_file），
           不新增能力；对齐 Typora 0.9.98 右键「插入」组。 -->
      <div class="ctx-group">
        <button class="ctx-item ctx-parent" type="button" role="menuitem" aria-haspopup="menu">
          插入<span class="ctx-arrow">›</span>
        </button>
        <div class="ctx-submenu" role="menu">
          <button class="ctx-item" type="button" role="menuitem" @click="runEditorMenu('insert-image')">图片</button>
          <button class="ctx-item" type="button" role="menuitem" @click="runEditorMenu('insert-table')">表格</button>
          <button class="ctx-item" type="button" role="menuitem" @click="runEditorMenu('insert-link')">链接</button>
        </div>
      </div>
      <button class="ctx-item" type="button" role="menuitem" @click="runEditorMenu('edit-select-all')"><span>全选</span><span class="ctx-shortcut">Ctrl+A</span></button>
    </div>
    <!-- CR-49：插入图片的隐藏文件选择器，display:none 不占布局。 -->
    <input
      ref="imageInputRef"
      type="file"
      accept="image/*"
      class="hidden-image-input"
      @change="onImageFileChosen"
    />
    <QuickOpen :model="quickOpen" @close="quickOpen.close()" />
    <PreferencesModal
      :open="prefsOpen"
      @close="prefsOpen = false"
      @readonly-change="readOnly = $event"
      @toolbar-change="onToolbarChange"
      @restore-defaults="view.zoomReset()"
    />
    <AboutModal :open="aboutOpen" @close="aboutOpen = false" />
    <WritingStatsPanel
      :open="statsOpen"
      :content="currentDoc"
      :doc-path="filePath"
      @close="statsOpen = false"
    />
    <RemoteCloneDialog :open="remoteOpen" @close="remoteOpen = false" @cloned="onRemoteCloned" />
    <PanelDialog :open="linksOpen" title="链接关系" :width="820" @close="linksOpen = false">
      <LinkPanel :doc-path="filePath" @open-file="onLinkPanelOpen" />
    </PanelDialog>
    <PanelDialog :open="kanbanOpen" title="看板" :width="960" @close="kanbanOpen = false">
      <KanbanPanel :content="currentDoc" @change="replaceWholeDoc" />
    </PanelDialog>
    <TemplatePicker
      :open="templateOpen"
      @close="templateOpen = false"
      @insert="insertTemplate"
    />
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
      :encoding="lineEnding"
      syntax="Markdown"
      :line="cursorLine"
      :column="cursorColumn"
      :cursor-offset="cursorOffset"
      :notice="statusNotice"
      :plugin-note="pluginStatusText"
      :git="gitStats"
      :git-active="gitPopupOpen"
      @command="dispatchMenu"
    />
    <!-- CR-45：Git diff 浮层，状态栏字段 / Ctrl+Shift+G 开关，点外部收起 -->
      <GitDiffPopup
        v-if="gitPopupOpen"
        :text="currentDoc"
        :path="documentManager.filePath.value"
        @close="gitPopupOpen = false"
      />
      <!-- CR-58 / E-02：外部变更三选一。发现冲突才出现，三个动作各自显式，不静默覆盖。 -->
      <ConflictDialog
        :visible="conflictOpen"
        :file-name="fileName"
        @use-disk="onConflictUseDisk"
        @save-as="onConflictSaveAs"
        @keep-local="onConflictKeepLocal"
        @cancel="conflictOpen = false"
      />
    <!-- CR-62 / S-06：崩溃后恢复面板（草稿 / 磁盘两路，确认前不写盘）。 -->
    <RecoveryPanel
      :open="recoveryOpen"
      :drafts="recoveryDrafts"
      @restore="onRecoveryRestore"
      @use-disk="onRecoveryUseDisk"
      @discard="onRecoveryDiscard"
      @later="recoveryOpen = false"
    />
  </main>
</template>
