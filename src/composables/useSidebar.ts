/*
 * 侧边栏管理：显示/隐藏、当前视图、宽度
 * 纯前端单例状态，不依赖 Tauri 运行时，可在 headless 环境直接验证；
 * 原生「视图」菜单经 Rust emit 事件，由 bindSidebarMenu 接到此模块。
 * 布局口径（UQ-01 暂定）：左侧单栏 + 大纲 / 文件树两视图切换。
 */
import { ref } from "vue";
import { listen } from "@tauri-apps/api/event";

export type SidebarView = "outline" | "files";
export type FileStyle = "list" | "tree";

const VISIBLE_KEY = "xinfeimd-sidebar-visible";
const VIEW_KEY = "xinfeimd-sidebar-view";
const WIDTH_KEY = "xinfeimd-sidebar-width";
const FILE_STYLE_KEY = "xinfeimd-file-style";
const SIDEBAR_EVENT = "sidebar-command";

/* 宽度拖拽约束，避免过窄不可用或过宽侵占编辑区。
   默认 270 对齐 Typora --sidebar-width（宽屏），窄屏 Typora 降为 240。 */
const MIN_WIDTH = 180;
const MAX_WIDTH = 400;
const DEFAULT_WIDTH = 270;

function loadVisible(): boolean {
  /* CR-18：产品决策为「侧栏常驻」（对齐用户既有定制，不采用 Typora 的默认隐藏）。
     仅在用户显式关闭过（存 "0"）时才折叠；无记录或 "1" 均默认展开。 */
  return localStorage.getItem(VISIBLE_KEY) !== "0";
}
function loadView(): SidebarView {
  return localStorage.getItem(VIEW_KEY) === "files" ? "files" : "outline";
}
function loadWidth(): number {
  const raw = Number(localStorage.getItem(WIDTH_KEY));
  return Number.isFinite(raw) && raw >= MIN_WIDTH && raw <= MAX_WIDTH
    ? raw
    : DEFAULT_WIDTH;
}
function loadFileStyle(): FileStyle {
  return localStorage.getItem(FILE_STYLE_KEY) === "tree" ? "tree" : "list";
}

/* 模块级单例：整个应用共享同一份侧边栏状态。 */
const visible = ref<boolean>(loadVisible());
const activeView = ref<SidebarView>(loadView());
const width = ref<number>(loadWidth());
const fileStyle = ref<FileStyle>(loadFileStyle());

function persist(): void {
  localStorage.setItem(VISIBLE_KEY, visible.value ? "1" : "0");
  localStorage.setItem(VIEW_KEY, activeView.value);
  localStorage.setItem(WIDTH_KEY, String(width.value));
  localStorage.setItem(FILE_STYLE_KEY, fileStyle.value);
}

export function setFileStyle(style: FileStyle): void {
  fileStyle.value = style;
  persist();
}

export function toggleSidebar(): void {
  visible.value = !visible.value;
  persist();
}

export function setSidebarVisible(value: boolean): void {
  visible.value = value;
  persist();
}

/* 切换视图时确保侧边栏处于打开状态。 */
export function setSidebarView(view: SidebarView): void {
  activeView.value = view;
  visible.value = true;
  persist();
}

export function setSidebarWidth(value: number): void {
  width.value = Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, value));
  persist();
}

export function useSidebar() {
  return {
    visible,
    activeView,
    width,
    fileStyle,
    minWidth: MIN_WIDTH,
    maxWidth: MAX_WIDTH,
    toggleSidebar,
    setSidebarVisible,
    setSidebarView,
    setSidebarWidth,
    setFileStyle,
  };
}

function isTauri(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

/* 绑定原生视图菜单事件；非 Tauri 环境（headless 浏览器）直接跳过。 */
export async function bindSidebarMenu(): Promise<void> {
  if (!isTauri()) return;
  await listen<string>(SIDEBAR_EVENT, (event) => {
    switch (event.payload) {
      case "view-sidebar":
        toggleSidebar();
        break;
      case "view-outline":
        setSidebarView("outline");
        break;
      case "view-files":
        setSidebarView("files");
        break;
      default:
        break;
    }
  });
}
