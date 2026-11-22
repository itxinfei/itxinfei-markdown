<script setup lang="ts">
import { computed } from "vue";
import { getCurrentWindow } from "@tauri-apps/api/window";

/* Typora 0.9.x 顶部标题栏（UI-L10）：24px 高、距顶 4px、贯穿编辑区上方。
   顶部菜单为 Tauri 原生菜单（Rust build_menu，7 分组 49 项），由系统菜单栏渲染，
   不在网页内重建（UI-W01：DOM 中顶部工具区元素数 = 0）。CR-26 移除 CR-21 误加的
   DOM 假菜单——它与原生菜单并存且挤在标题栏里，位置错误。
   本标题栏只保留：左侧可拖拽区（文件名）+ 右侧窗口控制按钮。
   证据：window.css #top-titlebar{height:24px;top:4px;position:absolute;left:0;right:0}。 */

const props = defineProps<{
  fileName: string;
  dirty: boolean;
  fullscreen: boolean;
}>();

const titleText = computed(() => `${props.fileName || "无标题"}${props.dirty ? " •" : ""}`);

function isTauri(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

async function winAction(action: "minimize" | "maximize" | "close"): Promise<void> {
  if (!isTauri()) return;
  try {
    const win = getCurrentWindow();
    if (action === "minimize") await win.minimize();
    else if (action === "maximize") await win.toggleMaximize();
    else await win.close();
  } catch {
    /* 无窗口权限时静默降级，不影响编辑 */
  }
}
</script>

<template>
  <header class="title-bar" role="banner">
    <div class="title-drag" data-tauri-drag-region>
      <span class="title-name">{{ titleText }}</span>
    </div>
    <div class="title-controls">
      <button class="win-btn" type="button" title="最小化" aria-label="最小化" @click="winAction('minimize')">
        <svg viewBox="0 0 12 12" width="11" height="11"><path d="M2 6h8" stroke="currentColor" stroke-width="1" /></svg>
      </button>
      <button class="win-btn" type="button" title="最大化" aria-label="最大化" @click="winAction('maximize')">
        <svg viewBox="0 0 12 12" width="10" height="10"><rect x="2" y="2" width="8" height="8" fill="none" stroke="currentColor" stroke-width="1" /></svg>
      </button>
      <button class="win-btn win-close" type="button" title="关闭" aria-label="关闭" @click="winAction('close')">
        <svg viewBox="0 0 12 12" width="11" height="11"><path d="M2.5 2.5l7 7M9.5 2.5l-7 7" stroke="currentColor" stroke-width="1" /></svg>
      </button>
    </div>
  </header>
</template>

<style scoped>
.title-bar {
  height: var(--ui-titlebar-h);
  display: flex;
  align-items: center;
  justify-content: space-between;
  background: var(--bg-chrome);
  color: var(--fg-muted);
  font-family: var(--font-ui);
  font-size: 12px;
  user-select: none;
  -webkit-user-select: none;
  /* CR-28：以柔和分界阴影替代 1px 硬线，标题栏与编辑区的过渡更平缓 */
  box-shadow: var(--shadow-divider-bottom);
  overflow: hidden;
}

.title-drag {
  flex: 1;
  min-width: 0;
  height: 100%;
  display: flex;
  align-items: center;
  gap: 4px;
  padding-left: 6px;
  -webkit-app-region: drag;
  app-region: drag;
}

.win-btn {
  -webkit-app-region: no-drag;
  app-region: no-drag;
}

.title-name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  opacity: 0.85;
}

.title-controls {
  display: flex;
  align-items: stretch;
  height: 100%;
  -webkit-app-region: no-drag;
  app-region: no-drag;
}

.win-btn {
  width: 34px;
  height: 100%;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 0;
  border: 0;
  background: transparent;
  color: inherit;
  cursor: pointer;
}
.win-btn:hover { background: var(--bg-menu-hover); }
.win-close:hover { background: var(--danger, #c0392b); color: #fff; }
</style>
