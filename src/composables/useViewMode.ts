import { ref, type Ref } from "vue";
import { getCurrentWindow } from "@tauri-apps/api/window";

/**
 * 视图模式：源码模式、专注模式、打字机模式、全屏与编辑区缩放。
 * UI-L07 / UI-L08 / UI-K11：仅改内容呈现，不改 chrome 尺寸、不改磁盘 .md；
 * 缩放以 100% 为基准并钳制在常量区间内。
 * 全屏在桌面窗口调 Tauri 窗口接口，在浏览器预览调 Fullscreen API，
 * 两端都有真实动作；其余状态为纯前端，不依赖运行时。
 */
const ZOOM_MIN = 0.5;
const ZOOM_MAX = 2.5;
const ZOOM_STEP = 0.1;

function isTauri(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

export interface ViewMode {
  source: Ref<boolean>;
  focus: Ref<boolean>;
  typewriter: Ref<boolean>;
  fullscreen: Ref<boolean>;
  zoom: Ref<number>;
  toggleSource: () => void;
  toggleFocus: () => void;
  toggleTypewriter: () => void;
  toggleFullscreen: () => Promise<void>;
  zoomIn: () => void;
  zoomOut: () => void;
  resetZoom: () => void;
}

export function useViewMode(): ViewMode {
  const source = ref(false);
  const focus = ref(false);
  const typewriter = ref(false);
  const fullscreen = ref(false);
  const zoom = ref(1);

  function toggleSource(): void {
    source.value = !source.value;
  }

  function toggleFocus(): void {
    focus.value = !focus.value;
  }

  function toggleTypewriter(): void {
    typewriter.value = !typewriter.value;
  }

  async function toggleFullscreen(): Promise<void> {
    const next = !fullscreen.value;
    try {
      if (isTauri()) {
        await getCurrentWindow().setFullscreen(next);
      } else if (next) {
        await document.documentElement.requestFullscreen();
      } else if (document.fullscreenElement) {
        await document.exitFullscreen();
      }
    } catch (error) {
      console.warn("全屏切换失败:", error);
    }
    fullscreen.value = next;
  }

  /* 浏览器里按 Esc 退出全屏时把状态同步回来，避免状态栏一直显示「全屏」。 */
  if (!isTauri() && typeof document !== "undefined") {
    document.addEventListener("fullscreenchange", () => {
      fullscreen.value = Boolean(document.fullscreenElement);
    });
  }

  function clampZoom(value: number): number {
    return Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, Math.round(value * 100) / 100));
  }

  function zoomIn(): void {
    zoom.value = clampZoom(zoom.value + ZOOM_STEP);
  }

  function zoomOut(): void {
    zoom.value = clampZoom(zoom.value - ZOOM_STEP);
  }

  function resetZoom(): void {
    zoom.value = 1;
  }

  return {
    source,
    focus,
    typewriter,
    fullscreen,
    zoom,
    toggleSource,
    toggleFocus,
    toggleTypewriter,
    toggleFullscreen,
    zoomIn,
    zoomOut,
    resetZoom,
  };
}
