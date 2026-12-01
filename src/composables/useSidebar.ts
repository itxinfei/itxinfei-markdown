/*
 * 侧边栏管理：显示/隐藏、当前视图、宽度
 * 纯前端单例状态，不依赖 Tauri 运行时，可在 headless 环境直接验证；
 * 原生「视图」菜单经 Rust emit 事件，由 bindSidebarMenu 接到此模块。
 * 布局口径（UQ-01 暂定）：左侧单栏 + 大纲 / 文件树 / 双链三视图切换。
 */
import { computed, ref } from "vue";
import { listen } from "@tauri-apps/api/event";

export type SidebarView = "outline" | "files" | "links" | "kanban" | "ai";

const VISIBLE_KEY = "xinfeimd-sidebar-visible";
const VIEW_KEY = "xinfeimd-sidebar-view";
const WIDTH_KEY = "xinfeimd-sidebar-width";
const SIDEBAR_EVENT = "sidebar-command";

/* 宽度拖拽约束，避免过窄不可用或过宽侵占编辑区。
   默认 270 对齐 Typora --sidebar-width（宽屏），窄屏 Typora 降为 240。 */
const MIN_WIDTH = 180;
const MAX_WIDTH = 400;
/* CR-86 / UI-K10：导出供「恢复默认」引用，避免偏好面板硬编码宽度默认值导致漂移。 */
export const DEFAULT_WIDTH = 270;

function loadVisible(): boolean {
  /* CR-18：产品决策为「侧栏常驻」（对齐用户既有定制，不采用 Typora 的默认隐藏）。
     仅在用户显式关闭过（存 "0"）时才折叠；无记录或 "1" 均默认展开。 */
  return localStorage.getItem(VISIBLE_KEY) !== "0";
}
function loadView(): SidebarView {
  const v = localStorage.getItem(VIEW_KEY);
  /* CR-45：历史遗留的 "git" 视图值回退到 outline；CR-83 新增 ai 离线面板视图。
     P-04 新增 links 双链视图；P-07 新增 kanban 表格看板视图。 */
  return v === "files" || v === "ai" || v === "links" || v === "kanban" ? v : "outline";
}
function loadWidth(): number {
  const raw = Number(localStorage.getItem(WIDTH_KEY));
  return Number.isFinite(raw) && raw >= MIN_WIDTH && raw <= MAX_WIDTH
    ? raw
    : DEFAULT_WIDTH;
}
/* 模块级单例：整个应用共享同一份侧边栏状态。 */
const visible = ref<boolean>(loadVisible());
const activeView = ref<SidebarView>(loadView());
const width = ref<number>(loadWidth());

/* CR-85 / UI-S08：窗口 <1200px 时自动折叠侧栏，正文不被压缩。
   关键：只读 window 宽度做「派生可见性」，不写 localStorage——用户显式开合意图
   原样保留，窗口拉宽后自动回到原来的状态。避免窄窗自动折叠把用户偏好改掉。 */
const NARROW_BREAKPOINT = 1200;
const windowWidth = ref<number>(typeof window === "undefined" ? NARROW_BREAKPOINT : window.innerWidth);
const isNarrow = computed(() => windowWidth.value < NARROW_BREAKPOINT);
const effectiveVisible = computed(() => visible.value && !isNarrow.value);

if (typeof window !== "undefined") {
  window.addEventListener("resize", () => {
    windowWidth.value = window.innerWidth;
  });
}

function persist(): void {
  localStorage.setItem(VISIBLE_KEY, visible.value ? "1" : "0");
  localStorage.setItem(VIEW_KEY, activeView.value);
  localStorage.setItem(WIDTH_KEY, String(width.value));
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

/* CR-36 偏好面板：只写「默认视图」偏好，不改变当前会话的可见状态。 */
export function setSidebarDefaultView(view: SidebarView): void {
  localStorage.setItem(VIEW_KEY, view);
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
    isNarrow,
    effectiveVisible,
    minWidth: MIN_WIDTH,
    maxWidth: MAX_WIDTH,
    toggleSidebar,
    setSidebarVisible,
    setSidebarView,
    setSidebarWidth,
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
      case "view-kanban":
        setSidebarView("kanban");
        break;
      /* CR-45：view-git-diff 改由 App 层处理（状态栏浮层开关），不再属于侧栏视图 */
      default:
        break;
    }
  });
}
