<script setup lang="ts">
/*
 * CR-36 偏好设置中心：模态对话框，只接入**已存在的能力**，不创建空面板
 * （UI-F10 口径）。四组偏好：主题、自动保存、Ctrl+滚轮缩放、侧栏默认视图。
 * 全 token 样式；Escape 与遮罩点击关闭；焦点可达（UI-K08）。
 */
import { nextTick, onBeforeUnmount, ref, watch } from "vue";
import { invoke } from "@tauri-apps/api/core";
import { getStoredTheme, setTheme, type Theme } from "../composables/useTheme";
import {
  clearImportedTheme,
  getCssPreset,
  getImportedThemeName,
  getUserCss,
  setCssPreset,
  setImportedTheme,
  setUserCss,
  type CssPreset,
} from "../composables/useEditorCss";
import {
  DEFAULT_WIDTH,
  setSidebarDefaultView,
  setSidebarVisible,
  setSidebarWidth,
  useSidebar,
} from "../composables/useSidebar";
import {
  readCustomExports,
  writeCustomExports,
  type CustomExportEntry,
} from "../composables/useCustomExports";
/* CR-62 / D-34：崩溃恢复草稿开关（默认开启）。 */
import { DRAFT_ENABLED_KEY } from "../composables/useDraft";
/* CR-66 / F-25：插件运行时开关与权限（默认零权限、逐项授权、可撤销）。 */
import { usePlugins } from "../composables/usePlugins";
import type { Permission } from "../core/plugins/protocol";
const plugins = usePlugins();

const props = defineProps<{ open: boolean }>();
const emit = defineEmits<{
  (e: "close"): void;
  (e: "readonly-change", value: boolean): void;
  (e: "toolbar-change", value: boolean): void;
  /* CR-86 / UI-K10：恢复出厂值——zoom 由 App.vue 持有，故上抛事件重置。 */
  (e: "restore-defaults"): void;
}>();

const { activeView } = useSidebar();

const theme = ref<Theme>(getStoredTheme());
/* CR-80：UQ-06 默认开启（2026-11-29 用户确认），外观页开关即时生效。 */
const selectionToolbar = ref(localStorage.getItem("xinfeimd-selection-toolbar") !== "0");
const cssPreset = ref<CssPreset>(getCssPreset());
const userCss = ref(getUserCss());
const themeName = ref(getImportedThemeName());
const autosave = ref(localStorage.getItem("xinfeimd-autosave") !== "0");
/* CR-114：英文拼写检查默认关闭——技术文档里品牌名/API 名几乎全被误判，
   满屏红波浪线是界面噪音的最大来源；需要时在偏好里显式开启。 */
const spellcheck = ref(localStorage.getItem("xinfeimd-spellcheck") === "1");
/* P-10：中文拼写/标点检查同样默认关闭；自定义词表一行一条「错词=建议」。 */
const cncheck = ref(localStorage.getItem("xinfeimd-cncheck") === "1");
const cnExtra = ref(localStorage.getItem("xinfeimd-cncheck-extra") || "");
/* CR-115：状态栏自动隐藏（默认关 = 常显）。 */
const statusAutoHide = ref(localStorage.getItem("xinfeimd-statusbar-autohide") === "1");
const crashDraft = ref(localStorage.getItem(DRAFT_ENABLED_KEY) !== "0");
const wheelZoom = ref(localStorage.getItem("xinfeimd-ctrl-wheel-zoom") !== "0");
const defaultView = ref<"files" | "outline">(activeView.value === "files" ? "files" : "outline");
/* CR-37 / T-017：默认导出目录模式（last=上次 / same=文档同目录 / custom=自定义）。 */
const exportDirMode = ref<"last" | "same" | "custom">(
  (localStorage.getItem("xinfeimd-export-dir") as "last" | "same" | "custom") || "last"
);
/* CR-51：自定义目录路径、导出后动作、frontmatter 覆盖开关（默认全关闭/无动作）。 */
const customExportDir = ref(localStorage.getItem("xinfeimd-export-custom-dir") || "");
const exportAfter = ref<"none" | "reveal" | "open">(
  (localStorage.getItem("xinfeimd-export-after") as "none" | "reveal" | "open") || "none"
);
const frontmatterExport = ref(localStorage.getItem("xinfeimd-frontmatter-export") === "1");
/* CR-51 / T-069：图片根目录（相对文档目录，默认 assets）与图片默认宽度（px，0=原尺寸）。 */
const imageRoot = ref(localStorage.getItem("xinfeimd-image-root") || "assets");
const imageWidth = ref(Number(localStorage.getItem("xinfeimd-image-width") || "0") || 0);
/* CR-52 / T-071：图床上传默认关闭；仅显式选择后才调用外部上传器。 */
const imageUpload = ref<"off" | "picgo" | "custom">(
  (localStorage.getItem("xinfeimd-image-upload") as "off" | "picgo" | "custom") || "off"
);
const imageUploadCommand = ref(localStorage.getItem("xinfeimd-image-upload-cmd") || "");
const imageUploadArgs = ref(localStorage.getItem("xinfeimd-image-upload-args") || "upload {file}");
/* CR-51 / T-070：嵌入内容信任开关（默认关闭，F-21 安全模式）。 */
const trustEmbeds = ref(localStorage.getItem("xinfeimd-trust-embeds") === "1");
/* CR-42 / T-056：只读模式开关（写入后由 App.vue watch 生效）。 */
const readOnly = ref(localStorage.getItem("xinfeimd-readonly") === "1");
/* CR-50 / T-062：标题自动编号（CSS counter，默认关闭）。 */
const headingNumber = ref(localStorage.getItem("xinfeimd-heading-number") === "1");
/* CR-53 / T-015：自定义导出条目（默认空，不预置备用入口）。 */
const customExports = ref<CustomExportEntry[]>(readCustomExports());
const selectedExportId = ref("");

/* CR-56：面板改「左侧分类 + 右侧内容」四页承载原有 10 个分组；
   只做导航，不新增任何设置项（UI-F10：不创建空面板）。 */
type PrefsTab = "appearance" | "editor" | "export" | "assets" | "plugins";
const TABS: { id: PrefsTab; label: string }[] = [
  { id: "appearance", label: "外观" },
  { id: "editor", label: "编辑" },
  { id: "export", label: "导出" },
  { id: "assets", label: "图片与安全" },
  { id: "plugins", label: "插件" },
];
const tab = ref<PrefsTab>("appearance");
/* CR-84：右栏切页回到顶部，避免长页（导出 / 插件）把滚动位置带到下一页。 */
const bodyEl = ref<HTMLElement | null>(null);

function resetBodyScroll(): void {
  if (bodyEl.value) bodyEl.value.scrollTop = 0;
}

function pickTab(next: PrefsTab): void {
  tab.value = next;
  resetBodyScroll();
}

/* 分类导航键盘可达：↑↓ / ←→ 换页，Home / End 跳首尾（UI-K08）。
   焦点按下标移动，不依赖 aria-selected 的重渲染时序。 */
function onTabKeydown(event: KeyboardEvent): void {
  const keys = ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Home", "End"];
  if (!keys.includes(event.key)) return;
  event.preventDefault();
  const current = TABS.findIndex((t) => t.id === tab.value);
  let next = current;
  if (event.key === "Home") next = 0;
  else if (event.key === "End") next = TABS.length - 1;
  else if (event.key === "ArrowUp" || event.key === "ArrowLeft") next = (current + TABS.length - 1) % TABS.length;
  else next = (current + 1) % TABS.length;
  tab.value = TABS[next].id;
  resetBodyScroll();
  (event.currentTarget as HTMLElement | null)?.querySelectorAll<HTMLElement>('[role="tab"]')[next]?.focus();
}

watch(
  () => props.open,
  (open) => {
    if (open) {
      theme.value = getStoredTheme();
      selectionToolbar.value = localStorage.getItem("xinfeimd-selection-toolbar") !== "0";
      cssPreset.value = getCssPreset();
      userCss.value = getUserCss();
      themeName.value = getImportedThemeName();
      autosave.value = localStorage.getItem("xinfeimd-autosave") !== "0";
      spellcheck.value = localStorage.getItem("xinfeimd-spellcheck") === "1";
      cncheck.value = localStorage.getItem("xinfeimd-cncheck") === "1";
      cnExtra.value = localStorage.getItem("xinfeimd-cncheck-extra") || "";
      statusAutoHide.value = localStorage.getItem("xinfeimd-statusbar-autohide") === "1";
      wheelZoom.value = localStorage.getItem("xinfeimd-ctrl-wheel-zoom") !== "0";
      defaultView.value = activeView.value === "files" ? "files" : "outline";
      exportDirMode.value =
        (localStorage.getItem("xinfeimd-export-dir") as typeof exportDirMode.value) || "last";
      customExportDir.value = localStorage.getItem("xinfeimd-export-custom-dir") || "";
      exportAfter.value =
        (localStorage.getItem("xinfeimd-export-after") as typeof exportAfter.value) || "none";
      frontmatterExport.value = localStorage.getItem("xinfeimd-frontmatter-export") === "1";
      imageRoot.value = localStorage.getItem("xinfeimd-image-root") || "assets";
      imageWidth.value = Number(localStorage.getItem("xinfeimd-image-width") || "0") || 0;
      imageUpload.value =
        (localStorage.getItem("xinfeimd-image-upload") as typeof imageUpload.value) || "off";
      imageUploadCommand.value = localStorage.getItem("xinfeimd-image-upload-cmd") || "";
      imageUploadArgs.value =
        localStorage.getItem("xinfeimd-image-upload-args") || "upload {file}";
      trustEmbeds.value = localStorage.getItem("xinfeimd-trust-embeds") === "1";
      headingNumber.value = localStorage.getItem("xinfeimd-heading-number") === "1";
      crashDraft.value = localStorage.getItem(DRAFT_ENABLED_KEY) !== "0";
      customExports.value = readCustomExports();
      tab.value = "appearance";
      void nextTick(resetBodyScroll);
      document.addEventListener("keydown", onKeydown);
    } else {
      document.removeEventListener("keydown", onKeydown);
    }
  }
);

function onKeydown(event: KeyboardEvent): void {
  if (event.key === "Escape") {
    event.stopPropagation();
    emit("close");
  }
}

function pickTheme(value: Theme): void {
  theme.value = value;
  setTheme(value);
}

/* CR-86 / UI-K10：恢复出厂值。5 项核心状态——主题、侧栏宽、侧栏可见、
   缩放、默认视图——回到定义处默认值；其余偏好键清回「无记录即默认」。
   所有写回走既有 setter，避免绕过模块单例状态。 */
function restoreDefaults(): void {
  setTheme("light");
  setSidebarWidth(DEFAULT_WIDTH);
  setSidebarVisible(true);
  setSidebarDefaultView("outline");
  emit("restore-defaults");
  /* 同步本弹窗内的响应式镜像，使界面即时回到默认态。 */
  theme.value = "light";
  selectionToolbar.value = true;
  cssPreset.value = "default";
  userCss.value = "";
  themeName.value = "";
  autosave.value = true;
  /* CR-114：拼写/中文检查的默认态是关闭。 */
  spellcheck.value = false;
  cncheck.value = false;
  statusAutoHide.value = false;
  cnExtra.value = "";
  crashDraft.value = true;
  wheelZoom.value = true;
  defaultView.value = "outline";
  exportDirMode.value = "last";
  customExportDir.value = "";
  exportAfter.value = "none";
  frontmatterExport.value = false;
  imageRoot.value = "assets";
  imageWidth.value = 0;
  imageUpload.value = "off";
  imageUploadCommand.value = "";
  imageUploadArgs.value = "upload {file}";
  trustEmbeds.value = false;
  readOnly.value = false;
  headingNumber.value = false;
  customExports.value = [];
  /* 无记录即默认的键：直接删记录，让读侧回到定义处默认值。 */
  for (const key of [
    "xinfeimd-selection-toolbar", "xinfeimd-spellcheck", "xinfeimd-cncheck", "xinfeimd-cncheck-extra",
    "xinfeimd-statusbar-autohide",
    "xinfeimd-autosave", DRAFT_ENABLED_KEY,
    "xinfeimd-ctrl-wheel-zoom", "xinfeimd-export-dir", "xinfeimd-export-custom-dir",
    "xinfeimd-export-after", "xinfeimd-frontmatter-export", "xinfeimd-image-root",
    "xinfeimd-image-width", "xinfeimd-image-upload", "xinfeimd-image-upload-cmd",
    "xinfeimd-image-upload-args", "xinfeimd-trust-embeds", "xinfeimd-readonly",
    "xinfeimd-heading-number",
  ]) localStorage.removeItem(key);
  setCssPreset("default");
  setUserCss("");
  writeCustomExports([]);
  emit("readonly-change", false);
  emit("toolbar-change", true);
  window.dispatchEvent(new CustomEvent("xinfeimd:statusbar-change"));
}

function toggleSelectionToolbar(): void {
  selectionToolbar.value = !selectionToolbar.value;
  emit("toolbar-change", selectionToolbar.value);
}

function pickCssPreset(value: CssPreset): void {
  cssPreset.value = value;
  setCssPreset(value);
}

function onUserCssInput(event: Event): void {
  const value = (event.target as HTMLTextAreaElement).value;
  userCss.value = value;
  themeName.value = "";
  setUserCss(value);
}

/* F-15 / CR-95：导入用户自备 Typora 主题 CSS。
   Rust 只做选文件 / 读 UTF-8 / 1MB 校验，选择器映射与作用域隔离在前端。 */
async function importTheme(): Promise<void> {
  try {
    const imported = await invoke<{ path: string; name: string; css: string } | null>("import_theme_css");
    if (!imported) return;
    /* 导入主题即替换自定义 CSS，并回到默认预设，避免 GitHub/Gitee 预设叠加。 */
    setCssPreset("default");
    setImportedTheme(imported.name, imported.css);
    cssPreset.value = "default";
    userCss.value = getUserCss();
    themeName.value = imported.name;
  } catch (error) {
    console.error("导入主题失败:", error);
  }
}

function removeTheme(): void {
  clearImportedTheme();
  userCss.value = "";
  themeName.value = "";
}

function toggleAutosave(): void {
  autosave.value = !autosave.value;
  if (autosave.value) localStorage.removeItem("xinfeimd-autosave");
  else localStorage.setItem("xinfeimd-autosave", "0");
}

/* CR-114：拼写检查默认关闭，只切视图装饰，不扫描正文、不外发文本。
   开启写 "1"，关闭移除键（缺省即关闭）。 */
function toggleSpellcheck(): void {
  spellcheck.value = !spellcheck.value;
  if (spellcheck.value) localStorage.setItem("xinfeimd-spellcheck", "1");
  else localStorage.removeItem("xinfeimd-spellcheck");
  window.dispatchEvent(new CustomEvent("xinfeimd:spellcheck-change"));
}

function toggleCncheck(): void {
  cncheck.value = !cncheck.value;
  if (cncheck.value) localStorage.setItem("xinfeimd-cncheck", "1");
  else localStorage.removeItem("xinfeimd-cncheck");
  window.dispatchEvent(new CustomEvent("xinfeimd:cncheck-change"));
}

/* CR-115：状态栏自动隐藏开关，即时生效（App 监听事件切 class）。 */
function toggleStatusAutoHide(): void {
  statusAutoHide.value = !statusAutoHide.value;
  if (statusAutoHide.value) localStorage.setItem("xinfeimd-statusbar-autohide", "1");
  else localStorage.removeItem("xinfeimd-statusbar-autohide");
  window.dispatchEvent(new CustomEvent("xinfeimd:statusbar-change"));
}

function onCnExtraInput(event: Event): void {
  const value = (event.target as HTMLTextAreaElement).value;
  cnExtra.value = value;
  if (value.trim()) localStorage.setItem("xinfeimd-cncheck-extra", value);
  else localStorage.removeItem("xinfeimd-cncheck-extra");
  window.dispatchEvent(new CustomEvent("xinfeimd:cncheck-change"));
}

function toggleWheelZoom(): void {
  wheelZoom.value = !wheelZoom.value;
  if (wheelZoom.value) localStorage.removeItem("xinfeimd-ctrl-wheel-zoom");
  else localStorage.setItem("xinfeimd-ctrl-wheel-zoom", "0");
}

/* CR-62 / D-34 第 1 条：关闭后崩溃即丢未保存内容，S-06 判 N/A。 */
function toggleCrashDraft(): void {
  crashDraft.value = !crashDraft.value;
  if (crashDraft.value) localStorage.removeItem(DRAFT_ENABLED_KEY);
  else localStorage.setItem(DRAFT_ENABLED_KEY, "0");
}

function pickDefaultView(view: "files" | "outline"): void {
  defaultView.value = view;
  setSidebarDefaultView(view);
}

/* CR-66 / F-25：插件开关与权限。启用即激活 Worker；权限默认拒绝、逐项授予。 */
const pluginManifests = plugins.runtime.manifests();
function isPluginOn(id: string): boolean {
  return plugins.runtime.isEnabled(id);
}
function togglePlugin(id: string): void {
  if (isPluginOn(id)) void plugins.runtime.deactivate(id);
  else void plugins.runtime.activate(id);
}
function isPermOn(id: string, perm: Permission): boolean {
  return plugins.runtime.grantedOf(id).includes(perm);
}
function togglePerm(id: string, perm: Permission): void {
  if (isPermOn(id, perm)) plugins.runtime.revoke(id, perm);
  else plugins.runtime.grant(id, perm);
}

function pickExportDirMode(mode: "last" | "same" | "custom"): void {
  exportDirMode.value = mode;
  localStorage.setItem("xinfeimd-export-dir", mode);
}

/* CR-51 / T-017：自定义目录经原生选择器（无手填路径，避免越界输入）。 */
async function chooseCustomDir(): Promise<void> {
  try {
    const picked = await invoke<string | null>("pick_directory");
    if (!picked) return;
    customExportDir.value = picked;
    localStorage.setItem("xinfeimd-export-custom-dir", picked);
    pickExportDirMode("custom");
  } catch {
    /* 纯浏览器环境（headless 验证）无此命令，保持原值。 */
  }
}

function pickExportAfter(value: "none" | "reveal" | "open"): void {
  exportAfter.value = value;
  localStorage.setItem("xinfeimd-export-after", value);
}

function toggleFrontmatterExport(): void {
  frontmatterExport.value = !frontmatterExport.value;
  if (frontmatterExport.value) localStorage.setItem("xinfeimd-frontmatter-export", "1");
  else localStorage.removeItem("xinfeimd-frontmatter-export");
}

/* CR-51 / T-069：图片根目录与默认宽度。根目录只接受安全相对路径，
   与 Rust save_image_file 同一白名单口径，双重防护。 */
function onImageRootInput(value: string): void {
  const safe = value.length <= 120 && !value.includes("..") &&
    !/^[a-zA-Z]:[\\/]/.test(value) && !/^[\\/]/.test(value) &&
    (value === "" || /^[\w/-]+$/.test(value));
  if (!safe) return;
  imageRoot.value = value;
  if (value) localStorage.setItem("xinfeimd-image-root", value);
  else localStorage.removeItem("xinfeimd-image-root");
}

function onImageWidthInput(value: string): void {
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0 || n > 4096) return;
  imageWidth.value = Math.floor(n);
  if (n > 0) localStorage.setItem("xinfeimd-image-width", String(Math.floor(n)));
  else localStorage.removeItem("xinfeimd-image-width");
}

/* CR-53 / T-015：自定义导出条目——增删、上下排序、字段编辑；
   任何变更写 localStorage 后经事件通知 App 同步原生菜单（避免组件直接依赖 window 逻辑）。 */
function persistCustomExports(): void {
  writeCustomExports(customExports.value);
  window.dispatchEvent(new CustomEvent("xinfeimd:custom-exports-change"));
}
function addCustomExport(): void {
  if (customExports.value.length >= 20) return;
  const used = new Set(customExports.value.map((e) => e.id));
  let n = 1;
  while (used.has(`custom-${n}`)) n += 1;
  customExports.value.push({
    id: `custom-${n}`,
    name: `自定义导出 ${n}`,
    command: "",
    args: ["{file}", "-o", "{out}"],
    outName: `export-${n}.md`,
    enabled: false,
  });
  persistCustomExports();
}
function removeCustomExport(id: string): void {
  customExports.value = customExports.value.filter((e) => e.id !== id);
  persistCustomExports();
}
function moveCustomExport(index: number, delta: number): void {
  const target = index + delta;
  if (target < 0 || target >= customExports.value.length) return;
  const next = [...customExports.value];
  [next[index], next[target]] = [next[target], next[index]];
  customExports.value = next;
  persistCustomExports();
}
function updateCustomExport(id: string, key: keyof CustomExportEntry, value: string | boolean | string[]): void {
  const entry = customExports.value.find((e) => e.id === id);
  if (!entry) return;
  (entry as unknown as Record<string, string | boolean | string[]>)[key] = value;
  persistCustomExports();
}

/* CR-52 / T-071：上传器三档，默认 off；命令与参数只做前端同步校验，
   真正拦截在 Rust upload_image（无 shell、控制字符与元字符拒绝）。 */
function pickImageUploadProvider(value: "off" | "picgo" | "custom"): void {
  imageUpload.value = value;
  localStorage.setItem("xinfeimd-image-upload", value);
}

function onImageUploadCommandInput(value: string): void {
  const safe = value.length <= 260 && !value.includes("..") &&
    !/[\r\n\0&|;<>$`'"\u0000-\u001f]/.test(value) &&
    (value === "" || value.startsWith("/") || value.startsWith("\\") ||
      /^[a-zA-Z]:[\\/]/.test(value) || /^[\w.-]+$/.test(value));
  if (!safe) return;
  imageUploadCommand.value = value;
  if (value) localStorage.setItem("xinfeimd-image-upload-cmd", value);
  else localStorage.removeItem("xinfeimd-image-upload-cmd");
}

function onImageUploadArgsInput(value: string): void {
  const tokens = value.trim().split(/\s+/).filter(Boolean);
  const safe = value.length <= 600 && tokens.length <= 12 &&
    tokens.every((token) => token.length <= 300) &&
    !/[\r\n\0&|;<>$`'"\u0000-\u001f]/.test(value);
  if (!safe) return;
  imageUploadArgs.value = value;
  localStorage.setItem("xinfeimd-image-upload-args", value);
}

/* CR-51 / T-070：切换信任即时广播给编辑器（html 节点视图订阅同源事件）。 */
function toggleTrustEmbeds(): void {
  trustEmbeds.value = !trustEmbeds.value;
  if (trustEmbeds.value) {
    localStorage.setItem("xinfeimd-trust-embeds", "1");
    document.documentElement.setAttribute("data-trust-embeds", "1");
  } else {
    localStorage.removeItem("xinfeimd-trust-embeds");
    document.documentElement.removeAttribute("data-trust-embeds");
  }
  window.dispatchEvent(new CustomEvent("xinfeimd:trust-embeds", { detail: trustEmbeds.value }));
}

function toggleReadOnly(): void {
  readOnly.value = !readOnly.value;
  if (readOnly.value) localStorage.setItem("xinfeimd-readonly", "1");
  else localStorage.removeItem("xinfeimd-readonly");
  /* CR-42：通知 App 同步 editable（编辑器即时生效，不经 reload）。 */
  emit("readonly-change", readOnly.value);
}

/* CR-50 / T-062：切换标题编号，即时挂 <html data-heading-number>。 */
function toggleHeadingNumber(): void {
  headingNumber.value = !headingNumber.value;
  if (headingNumber.value) {
    localStorage.setItem("xinfeimd-heading-number", "1");
    document.documentElement.setAttribute("data-heading-number", "1");
  } else {
    localStorage.removeItem("xinfeimd-heading-number");
    document.documentElement.removeAttribute("data-heading-number");
  }
}

onBeforeUnmount(() => document.removeEventListener("keydown", onKeydown));
</script>

<template>
  <div v-if="open" class="prefs-mask" @click.self="emit('close')">
    <div class="prefs-dialog" role="dialog" aria-modal="true" aria-label="偏好设置">
      <header class="prefs-header">
        <span class="prefs-title">偏好设置</span>
        <button class="prefs-close" type="button" title="关闭" @click="emit('close')">
          <svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8" /></svg>
        </button>
      </header>

      <!-- CR-56：左分类 + 右内容。10 个分组按页显隐（v-show 保留 DOM，
           既有验证脚本的选择器与状态不失效）。 -->
      <nav class="prefs-nav" role="tablist" aria-orientation="vertical" aria-label="设置分类" @keydown="onTabKeydown">
        <button
          v-for="t in TABS"
          :key="t.id"
          class="prefs-nav-item"
          :class="{ active: tab === t.id }"
          type="button"
          role="tab"
          :aria-selected="tab === t.id"
          :tabindex="tab === t.id ? 0 : -1"
          @click="pickTab(t.id)"
        >{{ t.label }}</button>
      </nav>

      <div ref="bodyEl" class="prefs-body">
        <section v-show="tab === 'appearance'" class="prefs-group prefs-group--row">
          <h3 class="prefs-label">主题</h3>
          <div class="prefs-options" role="radiogroup" aria-label="主题">
            <button class="prefs-option" data-pref="theme-light" :class="{ active: theme === 'light' }" type="button" role="radio" :aria-checked="theme === 'light'" @click="pickTheme('light')">浅色</button>
            <button class="prefs-option" data-pref="theme-dark" :class="{ active: theme === 'dark' }" type="button" role="radio" :aria-checked="theme === 'dark'" @click="pickTheme('dark')">深色</button>
          </div>
        </section>

        <!-- CR-80 / UI-C07：平台预设（F-23 自研轻量实现），作用域仅编辑内容 -->
        <section v-show="tab === 'appearance'" class="prefs-group prefs-group--row">
          <h3 class="prefs-label">写作预设</h3>
          <div class="prefs-options" role="radiogroup" aria-label="写作预设">
            <button class="prefs-option" data-pref="css-default" :class="{ active: cssPreset === 'default' }" type="button" role="radio" :aria-checked="cssPreset === 'default'" @click="pickCssPreset('default')">默认</button>
            <button class="prefs-option" data-pref="css-github" :class="{ active: cssPreset === 'github' }" type="button" role="radio" :aria-checked="cssPreset === 'github'" @click="pickCssPreset('github')">GitHub</button>
            <button class="prefs-option" data-pref="css-gitee" :class="{ active: cssPreset === 'gitee' }" type="button" role="radio" :aria-checked="cssPreset === 'gitee'" @click="pickCssPreset('gitee')">Gitee</button>
          </div>
          <p class="prefs-hint prefs-hint-wrap">预设只影响编辑区，菜单 / 侧栏 / 状态栏 / 设置页样式不变。</p>
        </section>

        <!-- CR-80 / UI-C06：用户自备 CSS，仅作用于编辑内容容器 -->
        <section v-show="tab === 'appearance'" class="prefs-group">
          <h3 class="prefs-label">自定义编辑区 CSS</h3>
          <label class="prefs-field prefs-field--stack">
            <span>CSS 代码</span>
            <textarea
              class="prefs-css-input"
              data-pref="user-css"
              spellcheck="false"
              placeholder=".ProseMirror p { color: red; }"
              :value="userCss"
              @input="onUserCssInput"
            ></textarea>
          </label>
          <!-- F-15 / CR-95：导入用户自备 .css 主题，选择器自动映射到编辑器结构。 -->
          <div class="prefs-options prefs-theme-actions">
            <button class="prefs-option" data-pref="theme-import" type="button" @click="importTheme">导入主题 CSS…</button>
            <button v-if="themeName" class="prefs-option" data-pref="theme-remove" type="button" @click="removeTheme">移除「{{ themeName }}」</button>
          </div>
          <p v-if="themeName" class="prefs-hint prefs-hint-wrap" data-pref="theme-name">当前导入主题：{{ themeName }}（仅作用于编辑区）</p>
          <p class="prefs-hint prefs-hint-wrap">仅作用于编辑内容；不加载网络字体 / 图片，切换即时生效。</p>
        </section>

        <!-- CR-80 / UI-W02、W03：浮动格式栏开关（UQ-06 默认开启） -->
        <section v-show="tab === 'appearance'" class="prefs-group prefs-group--row">
          <h3 class="prefs-label">编辑辅助</h3>
          <button class="prefs-switch" data-pref="selection-toolbar" :class="{ on: selectionToolbar }" type="button" role="switch" :aria-checked="selectionToolbar" @click="toggleSelectionToolbar">
            <span class="prefs-switch-text">选中文字时显示浮动格式栏</span>
            <span class="prefs-knob"></span>
          </button>
          <p class="prefs-hint prefs-hint-wrap">开启后仅选中文字时显示单行格式按钮；默认开启，可在此关闭。</p>
        </section>

        <!-- CR-115：状态栏默认常显；此开关改为「自动隐藏」，开启后鼠标移到底部边缘才浮现 -->
        <section v-show="tab === 'appearance'" class="prefs-group prefs-group--row">
          <h3 class="prefs-label">状态栏</h3>
          <button class="prefs-switch" data-pref="statusbar-autohide" :class="{ on: statusAutoHide }" type="button" role="switch" :aria-checked="statusAutoHide" @click="toggleStatusAutoHide">
            <span class="prefs-switch-text">自动隐藏状态栏</span>
            <span class="prefs-knob"></span>
          </button>
          <p class="prefs-hint prefs-hint-wrap">默认常显字数、行列号与编码；开启后鼠标移到底部边缘才浮现（Typora 式）。</p>
        </section>

        <section v-show="tab === 'editor'" class="prefs-group prefs-group--row">
          <h3 class="prefs-label">拼写检查</h3>
          <button class="prefs-switch" data-pref="spellcheck" :class="{ on: spellcheck }" type="button" role="switch" :aria-checked="spellcheck" @click="toggleSpellcheck">
            <span class="prefs-switch-text">英文拼写检查（离线词表）</span>
            <span class="prefs-knob"></span>
          </button>
          <p class="prefs-hint prefs-hint-wrap">本机 WebView2 无英文词典，改用内置离线词表；中文不参与，不联网、不上传正文。</p>
        </section>

        <section v-show="tab === 'editor'" class="prefs-group prefs-group--row">
          <h3 class="prefs-label">中文拼写与标点</h3>
          <button class="prefs-switch" data-pref="cncheck" :class="{ on: cncheck }" type="button" role="switch" :aria-checked="cncheck" @click="toggleCncheck">
            <span class="prefs-switch-text">常见错别字、叠字与连续标点（本地规则）</span>
            <span class="prefs-knob"></span>
          </button>
          <p class="prefs-hint prefs-hint-wrap">只做视图波浪线，不改 Markdown 标记；不进入代码块、公式与链接。规则与词表全在本地。</p>
          <label class="prefs-field prefs-field--stack">
            <span>自定义词表（一行一条，错词=建议）</span>
            <textarea
              class="prefs-css-input"
              data-pref="cncheck-extra"
              spellcheck="false"
              placeholder="在次=再次&#10;按装=安装"
              :value="cnExtra"
              @input="onCnExtraInput"
            ></textarea>
          </label>
        </section>

        <section v-show="tab === 'editor'" class="prefs-group prefs-group--row">
          <h3 class="prefs-label">自动保存</h3>
          <button class="prefs-switch" data-pref="autosave" :class="{ on: autosave }" type="button" role="switch" :aria-checked="autosave" @click="toggleAutosave">
            <span class="prefs-switch-text">停止输入 30 秒后写入磁盘</span>
            <span class="prefs-knob"></span>
          </button>
          <p class="prefs-hint prefs-hint-wrap">停止输入 30 秒后写入磁盘；关闭后仅 Ctrl+S 手动保存。</p>
          <button class="prefs-switch" data-pref="crash-draft" :class="{ on: crashDraft }" type="button" role="switch" :aria-checked="crashDraft" @click="toggleCrashDraft">
            <span class="prefs-switch-text">崩溃恢复草稿</span>
            <span class="prefs-knob"></span>
          </button>
          <p class="prefs-hint prefs-hint-wrap">编辑器进程崩溃时把未保存内容留在本地，下次启动可选择恢复；关闭后崩溃会直接丢失未保存的编辑。</p>
        </section>

        <section v-show="tab === 'editor'" class="prefs-group prefs-group--row">
          <h3 class="prefs-label">编辑区</h3>
          <button class="prefs-switch" data-pref="wheel-zoom" :class="{ on: wheelZoom }" type="button" role="switch" :aria-checked="wheelZoom" @click="toggleWheelZoom">
            <span class="prefs-switch-text">按住 Ctrl 滚动鼠标滚轮缩放</span>
            <span class="prefs-knob"></span>
          </button>
          <button class="prefs-switch" data-pref="readonly" :class="{ on: readOnly }" type="button" role="switch" :aria-checked="readOnly" @click="toggleReadOnly">
            <span class="prefs-switch-text">只读模式</span>
            <span class="prefs-knob"></span>
          </button>
          <p class="prefs-hint prefs-hint-wrap">只读模式下内容不可编辑，链接仍可点击。</p>
          <button class="prefs-switch" data-pref="heading-number" :class="{ on: headingNumber }" type="button" role="switch" :aria-checked="headingNumber" @click="toggleHeadingNumber">
            <span class="prefs-switch-text">标题自动编号</span>
            <span class="prefs-knob"></span>
          </button>
        </section>

        <section v-show="tab === 'appearance'" class="prefs-group prefs-group--row">
          <h3 class="prefs-label">侧栏默认视图</h3>
          <div class="prefs-options" role="radiogroup" aria-label="侧栏默认视图">
            <button class="prefs-option" data-pref="view-files" :class="{ active: defaultView === 'files' }" type="button" role="radio" :aria-checked="defaultView === 'files'" @click="pickDefaultView('files')">文件</button>
            <button class="prefs-option" data-pref="view-outline" :class="{ active: defaultView === 'outline' }" type="button" role="radio" :aria-checked="defaultView === 'outline'" @click="pickDefaultView('outline')">大纲</button>
          </div>
        </section>

        <section v-show="tab === 'export'" class="prefs-group prefs-group--row">
          <h3 class="prefs-label">默认导出目录</h3>
          <div class="prefs-options" role="radiogroup" aria-label="默认导出目录">
            <button class="prefs-option" data-pref="export-dir-last" :class="{ active: exportDirMode === 'last' }" type="button" role="radio" :aria-checked="exportDirMode === 'last'" @click="pickExportDirMode('last')">上次导出目录</button>
            <button class="prefs-option" data-pref="export-dir-same" :class="{ active: exportDirMode === 'same' }" type="button" role="radio" :aria-checked="exportDirMode === 'same'" @click="pickExportDirMode('same')">文档同目录</button>
            <button class="prefs-option" data-pref="export-dir-custom" :class="{ active: exportDirMode === 'custom' }" type="button" role="radio" :aria-checked="exportDirMode === 'custom'" @click="chooseCustomDir">自定义目录…</button>
          </div>
          <p v-if="exportDirMode === 'custom' && customExportDir" class="prefs-hint">{{ customExportDir }}</p>
        </section>

        <section v-show="tab === 'export'" class="prefs-group prefs-group--row">
          <h3 class="prefs-label">导出后动作</h3>
          <div class="prefs-options" role="radiogroup" aria-label="导出后动作">
            <button class="prefs-option" data-pref="after-none" :class="{ active: exportAfter === 'none' }" type="button" role="radio" :aria-checked="exportAfter === 'none'" @click="pickExportAfter('none')">不打开</button>
            <button class="prefs-option" data-pref="after-reveal" :class="{ active: exportAfter === 'reveal' }" type="button" role="radio" :aria-checked="exportAfter === 'reveal'" @click="pickExportAfter('reveal')">打开所在目录</button>
            <button class="prefs-option" data-pref="after-open" :class="{ active: exportAfter === 'open' }" type="button" role="radio" :aria-checked="exportAfter === 'open'" @click="pickExportAfter('open')">打开文件</button>
          </div>
        </section>

        <section v-show="tab === 'export'" class="prefs-group prefs-group--row">
          <h3 class="prefs-label">导出高级</h3>
          <button class="prefs-switch" data-pref="frontmatter" :class="{ on: frontmatterExport }" type="button" role="switch" :aria-checked="frontmatterExport" @click="toggleFrontmatterExport">
            <span class="prefs-switch-text">允许 frontmatter 覆盖导出设置</span>
            <span class="prefs-knob"></span>
          </button>
        </section>

        <section v-show="tab === 'assets'" class="prefs-group">
          <h3 class="prefs-label">图片</h3>
          <label class="prefs-field">
            <span>根目录（相对文档）</span>
            <input class="prefs-input" data-pref="image-root" type="text" :value="imageRoot" placeholder="assets" @change="onImageRootInput(($event.target as HTMLInputElement).value)" />
          </label>
          <label class="prefs-field">
            <span>默认宽度（px）</span>
            <input class="prefs-input" data-pref="image-width" type="number" min="0" max="4096" :value="imageWidth" placeholder="0 = 原尺寸" @change="onImageWidthInput(($event.target as HTMLInputElement).value)" />
          </label>
          <p class="prefs-hint prefs-hint--field">宽度为 0 时保留原图尺寸。</p>
          <span class="prefs-sublabel">图床上传</span>
          <div class="prefs-options prefs-options--indent" role="radiogroup" aria-label="图床上传">
            <button class="prefs-option" data-pref="upload-off" :class="{ active: imageUpload === 'off' }" type="button" role="radio" :aria-checked="imageUpload === 'off'" @click="pickImageUploadProvider('off')">关闭</button>
            <button class="prefs-option" data-pref="upload-picgo" :class="{ active: imageUpload === 'picgo' }" type="button" role="radio" :aria-checked="imageUpload === 'picgo'" @click="pickImageUploadProvider('picgo')">PicGo/PicList</button>
            <button class="prefs-option" data-pref="upload-custom" :class="{ active: imageUpload === 'custom' }" type="button" role="radio" :aria-checked="imageUpload === 'custom'" @click="pickImageUploadProvider('custom')">自定义命令</button>
          </div>
          <p v-if="imageUpload === 'picgo'" class="prefs-hint prefs-hint-wrap">使用 PATH 中的 picgo upload；失败自动回退本地图片。</p>
          <template v-if="imageUpload === 'custom'">
            <label class="prefs-field">
              <span>可执行文件</span>
              <input class="prefs-input" data-pref="upload-cmd" type="text" :value="imageUploadCommand" placeholder="picgo 或上传器路径" @change="onImageUploadCommandInput(($event.target as HTMLInputElement).value)" />
            </label>
            <label class="prefs-field">
              <span>参数（{file} = 本地图片）</span>
              <input class="prefs-input" data-pref="upload-args" type="text" :value="imageUploadArgs" placeholder="upload {file}" @change="onImageUploadArgsInput(($event.target as HTMLInputElement).value)" />
            </label>
          </template>
        </section>

        <section v-show="tab === 'assets'" class="prefs-group prefs-group--row">
          <h3 class="prefs-label">嵌入内容安全</h3>
          <button class="prefs-switch" data-pref="trust-embeds" :class="{ on: trustEmbeds }" type="button" role="switch" :aria-checked="trustEmbeds" @click="toggleTrustEmbeds">
            <span class="prefs-switch-text">允许渲染嵌入内容</span>
            <span class="prefs-knob"></span>
          </button>
          <p class="prefs-hint prefs-hint-wrap">关闭时白名单内的视频/嵌入仅显示源码，不发起网络请求。</p>
        </section>

        <!-- CR-53 / T-015：自定义导出条目（默认空；命令/参数无 shell，语法 {file}/{out}）。 -->
        <section v-show="tab === 'export'" class="prefs-group">
          <h3 class="prefs-label">自定义导出</h3>
          <p class="prefs-hint prefs-hint-wrap">命令与参数为独立 argv（不经 shell）；{file}=当前 md，{out}=输出文件。</p>
          <template v-for="(entry, index) in customExports" :key="entry.id">
            <div
              class="export-entry"
              :class="{ 'is-selected': selectedExportId === entry.id }"
              @click="selectedExportId = entry.id"
              @focusin="selectedExportId = entry.id"
            >
              <div class="export-entry-head">
                <label class="prefs-field export-name">
                  <span>名称</span>
                  <input class="prefs-input" :value="entry.name" maxlength="60" @change="updateCustomExport(entry.id, 'name', ($event.target as HTMLInputElement).value)" />
                </label>
                <button class="export-mini" type="button" :disabled="index === 0" title="上移" @click="moveCustomExport(index, -1)">↑</button>
                <button class="export-mini" type="button" :disabled="index === customExports.length - 1" title="下移" @click="moveCustomExport(index, 1)">↓</button>
                <button class="export-mini export-danger" type="button" title="删除" @click="removeCustomExport(entry.id)">×</button>
              </div>
              <label class="prefs-field export-full">
                <span>命令</span>
                <input class="prefs-input export-full" :value="entry.command" maxlength="260" placeholder="PATH 中可执行名或绝对路径，如 pandoc" @change="updateCustomExport(entry.id, 'command', ($event.target as HTMLInputElement).value)" />
              </label>
              <label class="prefs-field export-full">
                <span>参数</span>
                <input class="prefs-input export-full" :value="entry.args.join(' ')" placeholder="空格分隔，如 {file} -o {out}" @change="updateCustomExport(entry.id, 'args', ($event.target as HTMLInputElement).value.trim().split(/\s+/).filter(Boolean))" />
              </label>
              <label class="prefs-field export-full">
                <span>输出文件</span>
                <input class="prefs-input export-full" :value="entry.outName" maxlength="120" placeholder="当前文档同目录，如 export.md" @change="updateCustomExport(entry.id, 'outName', ($event.target as HTMLInputElement).value)" />
              </label>
              <button class="prefs-switch" data-pref="export-entry-enabled" :class="{ on: entry.enabled }" type="button" role="switch" :aria-checked="entry.enabled" @click="updateCustomExport(entry.id, 'enabled', !entry.enabled)">
                <span class="prefs-switch-text">在导出菜单中显示</span>
                <span class="prefs-knob"></span>
              </button>
            </div>
          </template>
          <button class="prefs-add" type="button" :disabled="customExports.length >= 20" @click="addCustomExport">+ 新增导出条目</button>
        </section>

        <!-- CR-66 / F-25：内置示例插件。默认全部停用、权限默认拒绝，逐项授权可撤销。 -->
        <section v-show="tab === 'plugins'" class="prefs-group">
          <h3 class="prefs-label">内置示例插件</h3>
          <p class="prefs-hint prefs-hint-wrap">插件运行在独立沙箱，默认无权限；权限需逐项授予，随时可撤销。仅用于验证扩展能力。</p>
          <div v-for="m in pluginManifests" :key="m.id" class="plugin-entry">
            <button class="prefs-switch" :data-pref="`plugin-${m.id}`" :class="{ on: isPluginOn(m.id) }" type="button" role="switch" :aria-checked="isPluginOn(m.id)" @click="togglePlugin(m.id)">
              <span class="prefs-switch-text">{{ m.name }} <small>v{{ m.version }}</small></span>
              <span class="prefs-knob"></span>
            </button>
            <p class="prefs-hint prefs-hint-wrap">{{ m.description }}</p>
            <div class="plugin-perms">
              <button
                v-for="perm in m.permissions"
                :key="perm"
                class="prefs-option plugin-perm"
                :data-pref="`perm-${m.id}-${perm}`"
                :class="{ active: isPermOn(m.id, perm) }"
                type="button"
                role="switch"
                :aria-checked="isPermOn(m.id, perm)"
                @click="togglePerm(m.id, perm)"
              >{{ perm }}</button>
            </div>
          </div>
        </section>
      </div>

      <!-- CR-86 / UI-K10：唯一「恢复默认」入口，置于弹窗页脚，作用于全部偏好。 -->
      <footer class="prefs-footer">
        <button class="prefs-restore" data-pref="restore-defaults" type="button" @click="restoreDefaults">恢复默认</button>
      </footer>
    </div>
  </div>
</template>

<style scoped>
.prefs-mask {
  position: fixed;
  inset: 0;
  z-index: 200;
  display: flex;
  align-items: center;
  justify-content: center;
  background: var(--bg-mask);
}
/* CR-56：360px 单列长卷 → 760px 两列（左分类 / 右内容）。
   CR-84：尺寸收敛到 --ui-prefs-* token；右栏改 160px 标签列，480 内容高度
   在 1200×780 窗口实测已容不下外观页，抬到 560 并保留小窗 max-height 收缩。 */
.prefs-dialog {
  display: grid;
  grid-template-columns: var(--ui-prefs-nav-w) minmax(0, 1fr);
  /* CR-86 / UI-K10：末行留给「恢复默认」页脚。 */
  grid-template-rows: auto minmax(0, 1fr) auto;
  width: var(--ui-prefs-w);
  max-width: calc(100vw - 64px);
  /* CR-88：保留内部密度优化，但按用户要求回到统一 540px，避免切页时面板高度跳动。 */
  height: min(var(--ui-prefs-h), calc(100vh - 64px));
  overflow: hidden;
  background: var(--bg-menu);
  border: var(--border-w) solid var(--divider-soft);
  border-radius: var(--radius-modal);
  box-shadow: var(--shadow-modal);
  font-family: var(--font-ui);
  font-size: var(--fs-sidebar);
  color: var(--fg-primary);
}
.prefs-header {
  grid-column: 1 / -1;
  grid-row: 1;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: var(--ui-prefs-chrome-pad-y) var(--ui-prefs-pad);
  border-bottom: var(--border-w) solid var(--divider-soft);
}
.prefs-nav {
  grid-column: 1;
  grid-row: 2;
  display: flex;
  flex-direction: column;
  gap: var(--sp-btn-gap);
  padding: var(--ui-prefs-chrome-pad-y);
  border-right: var(--border-w) solid var(--divider-soft);
  background: var(--bg-chrome);
}
.prefs-nav-item {
  height: var(--ui-control-h);
  padding: 0 var(--sp-modal-item-pad);
  border: none;
  border-radius: var(--radius-control);
  background: transparent;
  color: var(--fg-secondary);
  font: inherit;
  text-align: left;
  cursor: pointer;
  transition: color var(--dur-hover), background-color var(--dur-hover);
}
.prefs-nav-item:hover {
  color: var(--fg-primary);
  background: var(--bg-sidebar-hover);
}
.prefs-nav-item:active {
  color: var(--fg-primary);
  background: var(--bg-selected);
}
.prefs-nav-item:disabled {
  opacity: 0.4;
  cursor: default;
}
.prefs-nav-item.active {
  color: var(--fg-selected);
  background: var(--bg-selected);
  font-weight: var(--fw-semibold);
}
.prefs-title {
  font-size: var(--fs-dialog-title);
  font-weight: var(--fw-heading);
}
.prefs-close {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: var(--ui-control-h);
  height: var(--ui-control-h);
  padding: 0;
  border: none;
  border-radius: var(--radius-control);
  background: transparent;
  color: var(--fg-muted);
  cursor: pointer;
  transition: color var(--dur-hover), background-color var(--dur-hover);
}
.prefs-close:hover {
  color: var(--fg-primary);
  background: var(--bg-sidebar-hover);
}
.prefs-body {
  grid-column: 2;
  grid-row: 2;
  min-height: 0;
  overflow-y: auto;
  padding: var(--ui-prefs-pad);
  display: flex;
  flex-direction: column;
  gap: var(--ui-prefs-pad);
  /* UI-W07：细滚动条 ≤10px、灰阶；轨道透明，避免浅色面板右侧出现一条亮槽。 */
  scrollbar-width: thin;
  scrollbar-color: var(--border) transparent;
}
.prefs-body::-webkit-scrollbar {
  width: 10px;
}
.prefs-body::-webkit-scrollbar-track {
  background: transparent;
}
.prefs-body::-webkit-scrollbar-thumb {
  border: 2px solid transparent;
  border-radius: var(--radius-float);
  background: var(--border);
  background-clip: content-box;
}
.prefs-group {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
/* CR-84：简单设置行改为「固定 160px 标签列 + 右侧控件列」，与输入行同一条左边界（UI-S07/W06）。 */
.prefs-group--row {
  display: grid;
  grid-template-columns: var(--ui-prefs-label-w) minmax(0, 1fr);
  align-items: center;
  column-gap: var(--sp-modal-item-pad);
  row-gap: 8px;
}
.prefs-group--row > :not(.prefs-label) {
  grid-column: 2;
}
.prefs-label {
  margin: 0;
  font-size: var(--fs-sidebar);
  color: var(--fg-primary);
  font-weight: var(--fw-semibold);
}
/* 组内二级标题（如「图床上传」），比组标题弱一档。 */
.prefs-sublabel {
  margin-top: 8px;
  color: var(--fg-secondary);
  font-size: var(--fs-statusbar);
  font-weight: var(--fw-semibold);
}
.prefs-options {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
/* 堆叠分组里的子级控件仍与输入列对齐（图片页的图床三选一）。 */
.prefs-options--indent {
  margin-left: calc(var(--ui-prefs-label-w) + var(--sp-modal-item-pad));
}
/* F-15：导入主题按钮与上方 CSS 文本框留一个刻度，不新增视觉层级。 */
.prefs-theme-actions {
  margin-top: var(--sp-actions-gap);
}
.prefs-option {
  min-height: var(--ui-control-h);
  padding: 0 var(--sp-btn-pad-x);
  border: var(--border-w) solid var(--border);
  border-radius: var(--radius-control);
  background: var(--bg-chrome);
  color: var(--fg-secondary);
  font: inherit;
  white-space: nowrap;
  cursor: pointer;
  transition: color var(--dur-hover), background-color var(--dur-hover), border-color var(--dur-hover);
}
.prefs-option:hover {
  color: var(--fg-primary);
  background: var(--bg-sidebar-hover);
}
.prefs-option:active {
  color: var(--fg-primary);
  border-color: var(--accent);
  background: var(--bg-selected);
}
.prefs-option:disabled {
  opacity: 0.4;
  cursor: default;
}
.prefs-option.active {
  color: var(--fg-selected);
  background: var(--bg-selected);
  border-color: transparent;
}
/* CR-51：自定义目录只读回显（长路径截断，不新增视觉层级）。 */
.prefs-hint {
  margin: 0;
  overflow: hidden;
  color: var(--fg-secondary);
  font-size: var(--fs-statusbar);
  text-overflow: ellipsis;
  white-space: nowrap;
}
/* CR-86 / UI-K10：页脚「恢复默认」——单一入口，视觉次级（不抢主操作）。 */
.prefs-footer {
  grid-column: 1 / -1;
  grid-row: 3;
  display: flex;
  justify-content: flex-end;
  padding: var(--ui-prefs-chrome-pad-y) var(--ui-prefs-pad);
  border-top: var(--border-w) solid var(--divider-soft);
}
.prefs-restore {
  min-height: var(--ui-control-h);
  padding: 0 var(--sp-btn-pad-x);
  border: var(--border-w) solid var(--divider-soft);
  border-radius: var(--radius-modal-btn);
  background: var(--bg-app);
  color: var(--fg-secondary);
  font-family: var(--font-ui);
  font-size: var(--fs-sidebar);
  cursor: pointer;
}
.prefs-restore:hover {
  color: var(--fg-primary);
  border-color: var(--border);
}
/* CR-53：说明型提示需完整可读，允许换行；路径回显仍走上面的单行截断。
   CR-84：原先误用段落间距 token 当行高（0.8em），12px 文字行高只有 9.6px 导致多行互相压字。 */
.prefs-hint-wrap {
  overflow: visible;
  white-space: normal;
  line-height: var(--lh-sidebar);
}
/* 与输入行同列的说明文字，跟在输入框下方而不是回到标签列（需写在 .prefs-hint 之后覆盖 margin 简写）。 */
.prefs-hint--field {
  margin-left: calc(var(--ui-prefs-label-w) + var(--sp-modal-item-pad));
}
/* CR-51：偏好输入行（沿用控件 token，无裸值）。 */
/* CR-56：输入行改为「固定标签列 + 自适应输入列」，宽面板下不再把标签挤成竖排。 */
/* CR-84：标签列从 168px 收到规范的 160px，所有控件左边界统一为 200px（24 + 160 + 16）。 */
.prefs-field {
  display: grid;
  grid-template-columns: var(--ui-prefs-label-w) minmax(0, 1fr);
  align-items: center;
  gap: var(--sp-modal-item-pad);
  color: var(--fg-primary);
  font-size: var(--fs-sidebar);
}
/* 多行 CSS 输入：标签在上、文本框占满整列，避免 160px 空槽把编辑区挤到右侧。 */
.prefs-field--stack {
  grid-template-columns: minmax(0, 1fr);
  align-items: stretch;
  gap: var(--sp-btn-gap);
}
.prefs-field--stack > span {
  color: var(--fg-secondary);
  font-size: var(--fs-statusbar);
}
.prefs-input {
  width: 100%;
  height: var(--ui-control-h);
  padding: 0 8px;
  border: var(--border-w) solid var(--border);
  border-radius: var(--radius-control);
  background: var(--bg-app);
  color: var(--fg-primary);
  font-family: var(--font-ui);
  font-size: var(--fs-sidebar);
}
.prefs-input:hover:not(:focus):not(:disabled) {
  border-color: var(--accent);
}
.prefs-input:active:not(:disabled) {
  border-color: var(--accent);
}
.prefs-input:disabled {
  opacity: 0.4;
  cursor: default;
}
/* CR-80 / UI-C06：用户 CSS 文本框（多行，沿用控件 token；高度取 6 倍刻度） */
.prefs-css-input {
  width: 100%;
  min-height: calc(var(--ui-prefs-pad) * 5);
  padding: 8px;
  border: var(--border-w) solid var(--border);
  border-radius: var(--radius-control);
  background: var(--bg-app);
  color: var(--fg-primary);
  font-family: var(--font-mono);
  font-size: var(--fs-statusbar);
  line-height: var(--lh-code);
  resize: vertical;
}
/* CR-56：开关从「整行大药丸」改为行式——名称左、旋钮右，
   状态只由旋钮表达，不再把「已开启（…）/已关闭」写进文案。
   CR-84：行高收到 28px 控件体系，去掉 4px 上下补丁，保证开关文案与其他控件同左边界。 */
.prefs-switch {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--sp-modal-gap);
  width: 100%;
  min-height: var(--ui-control-h);
  padding: 0;
  border: none;
  border-radius: var(--radius-control);
  background: transparent;
  color: var(--fg-primary);
  font: inherit;
  text-align: left;
  cursor: pointer;
  transition: color var(--dur-hover), background-color var(--dur-hover);
}
.prefs-switch-text {
  flex: 1 1 auto;
  min-width: 0;
}
.prefs-switch:hover {
  background: var(--bg-sidebar-hover);
}
.prefs-switch:active {
  background: var(--bg-selected);
}
.prefs-switch:disabled {
  opacity: 0.4;
  cursor: default;
}
.prefs-knob {
  flex: 0 0 auto;
  width: 32px;
  height: 18px;
  border-radius: var(--radius-float);
  background: var(--border);
  position: relative;
  transition: background-color var(--dur-hover);
}
.prefs-knob::after {
  content: "";
  position: absolute;
  top: 2px;
  left: 2px;
  width: 14px;
  height: 14px;
  border-radius: 50%;
  background: var(--bg-menu);
  transition: transform var(--dur-hover);
}
.prefs-switch.on .prefs-knob {
  background: var(--accent);
}
.prefs-switch.on .prefs-knob::after {
  transform: translateX(14px);
}
/* UI-W06 聚焦环：复用全局 --focus-ring，不给控件另造高亮色。 */
.prefs-nav-item:focus-visible,
.prefs-option:focus-visible,
.prefs-switch:focus-visible,
.prefs-input:focus-visible,
.prefs-css-input:focus-visible,
.prefs-close:focus-visible,
.prefs-add:focus-visible,
.export-mini:focus-visible {
  outline: var(--focus-ring);
  outline-offset: 1px;
}
/* CR-53 / T-015：自定义导出条目列表——全部复用既有 token，无新裸值。 */
.export-entry {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: var(--sp-modal-item-pad);
  border: var(--border-w) solid var(--divider-soft);
  border-radius: var(--radius-panel);
  background: var(--bg-chrome);
}
.export-entry-head {
  display: flex;
  align-items: flex-end;
  gap: var(--sp-actions-gap);
}
.export-name {
  flex: 1 1 auto;
}
/* CR-53：命令/参数/输出文件名在窄面板内纵向堆叠，避免标签被输入框挤压成竖排。 */
.export-full {
  display: flex;
  flex-direction: column;
  align-items: stretch;
  justify-content: flex-start;
  width: 100%;
}
.export-full input.prefs-input {
  width: 100%;
}
.export-mini {
  flex: 0 0 auto;
  min-width: var(--ui-control-h);
  height: var(--ui-control-h);
  padding: 0;
  border: var(--border-w) solid var(--border);
  border-radius: var(--radius-control);
  background: var(--bg-chrome);
  color: var(--fg-secondary);
  font: inherit;
  cursor: pointer;
}
.export-mini:hover:not(:disabled) {
  color: var(--fg-primary);
  background: var(--bg-sidebar-hover);
}
.export-mini:active:not(:disabled) {
  color: var(--fg-primary);
  background: var(--bg-selected);
}
.export-mini:disabled {
  opacity: 0.4;
  cursor: default;
}
.export-entry.is-selected .export-mini:not(:disabled) {
  border-color: var(--accent);
}
.export-danger {
  color: var(--danger);
}
.prefs-add {
  min-height: 32px;
  margin-top: 4px;
  padding: 4px 8px;
  border: var(--border-w) dashed var(--border);
  border-radius: var(--radius-modal-btn);
  background: var(--bg-chrome);
  color: var(--fg-secondary);
  font: inherit;
  cursor: pointer;
}
.prefs-add:disabled {
  opacity: 0.4;
  cursor: default;
}
/* CR-66 / F-25：插件条目与权限按钮，全部沿用既有 token（无裸值/非刻度间距）。 */
.plugin-entry {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: var(--sp-modal-item-pad);
  border: var(--border-w) solid var(--divider-soft);
  border-radius: var(--radius-panel);
  background: var(--bg-chrome);
}
.plugin-entry small {
  color: var(--fg-muted);
  font-size: var(--fs-statusbar);
}
.plugin-perms {
  display: flex;
  flex-wrap: wrap;
  gap: var(--sp-actions-gap);
}
.plugin-perm {
  min-height: var(--ui-control-h);
  font-size: var(--fs-statusbar);
}
</style>
