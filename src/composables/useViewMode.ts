import { ref, type Ref } from "vue";
import { getCurrentWindow } from "@tauri-apps/api/window";

/**
 * 视图模式：源码模式、专注模式、打字机模式、全屏与编辑区缩放。
 * UI-L07 / UI-L08 / UI-K11：仅改内容呈现，不改 chrome 尺寸、不改磁盘 .md；
 * 缩放以 100% 为基准并钳制在常量区间内。
 * 纯前端状态，不依赖 Tauri 运行时；全屏在非 Tauri 环境只更新本地状态，
 * 便于 headless 浏览器验证，不抛错。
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
  zoomReset: () => void;
}

const ZOOM_KEY = "xinfeimd-zoom";

/* T-054：缩放状态持久化——无记录或非法值回到 100%。 */
function loadZoom(): number {
  const raw = Number(localStorage.getItem(ZOOM_KEY));
  return Number.isFinite(raw) && raw >= ZOOM_MIN && raw <= ZOOM_MAX ? raw : 1;
}

export function useViewMode(): ViewMode {
  const source = ref(false);
  const focus = ref(false);
  const typewriter = ref(false);
  const fullscreen = ref(false);
  const zoom = ref(loadZoom());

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
    if (isTauri()) {
      try {
        await getCurrentWindow().setFullscreen(next);
      } catch (error) {
        console.warn("全屏切换失败:", error);
      }
    }
    fullscreen.value = next;
  }

  function clampZoom(value: number): number {
    return Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, Math.round(value * 100) / 100));
  }

  function persistZoom(): void {
    localStorage.setItem(ZOOM_KEY, String(zoom.value));
  }

  function zoomIn(): void {
    zoom.value = clampZoom(zoom.value + ZOOM_STEP);
    persistZoom();
  }

  function zoomOut(): void {
    zoom.value = clampZoom(zoom.value - ZOOM_STEP);
    persistZoom();
  }

  /* T-054：实际大小（Ctrl+Shift+0），回到 100% 并持久化。 */
  function zoomReset(): void {
    zoom.value = 1;
    persistZoom();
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
    zoomReset,
  };
}
