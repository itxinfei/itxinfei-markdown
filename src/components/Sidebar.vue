<script setup lang="ts">
import { ref } from "vue";
import type { EditorView } from "@milkdown/kit/prose/view";
import { useSidebar } from "../composables/useSidebar";
import OutlinePanel from "./OutlinePanel.vue";
import FileTreePanel from "./FileTreePanel.vue";

defineProps<{
  getEditorView: () => EditorView | null;
}>();
const emit = defineEmits<{
  (e: "open-file", path: string, content: string): void;
  (e: "command", id: string): void;
}>();

const { visible, activeView, width, setSidebarView, setSidebarWidth } = useSidebar();

/* CR-33：头部只留「文件 / 大纲」两个 tab。侧栏开合走原生「视图」菜单，
   打开文件夹走「文件」菜单与面板空状态按钮，头部不放任何图标。 */

const resizing = ref(false);
let startX = 0;
let startWidth = 0;

function onResizeStart(event: MouseEvent): void {
  resizing.value = true;
  startX = event.clientX;
  startWidth = width.value;
  document.body.classList.add("sidebar-resizing");
  window.addEventListener("mousemove", onResizeMove);
  window.addEventListener("mouseup", onResizeEnd);
}

function onResizeMove(event: MouseEvent): void {
  setSidebarWidth(startWidth + (event.clientX - startX));
}

function onResizeEnd(): void {
  resizing.value = false;
  document.body.classList.remove("sidebar-resizing");
  window.removeEventListener("mousemove", onResizeMove);
  window.removeEventListener("mouseup", onResizeEnd);
}
</script>

<template>
  <aside
    class="sidebar"
    :class="{ 'is-collapsed': !visible, 'is-resizing': resizing }"
    :style="{ width: visible ? `${width}px` : '0px' }"
  >
    <div class="sidebar-inner">
      <header class="sidebar-header">
        <div class="sidebar-tabs" role="tablist">
          <button
            class="seg-tab"
            :class="{ active: activeView === 'files' }"
            role="tab"
            :aria-selected="activeView === 'files'"
            @click="setSidebarView('files')"
          >
            <span class="seg-label">文件</span>
            <span class="seg-border"></span>
          </button>
          <button
            class="seg-tab"
            :class="{ active: activeView === 'outline' }"
            role="tab"
            :aria-selected="activeView === 'outline'"
            @click="setSidebarView('outline')"
          >
            <span class="seg-label">大纲</span>
            <span class="seg-border"></span>
          </button>
        </div>
      </header>

      <div class="sidebar-body">
        <div v-show="activeView === 'files'" class="files-view">
          <FileTreePanel @open-file="(p, c) => emit('open-file', p, c)" />
        </div>
        <OutlinePanel v-show="activeView === 'outline'" :get-editor-view="getEditorView" />
      </div>

      <!-- UI-F10 / OPT-01 B8：侧栏底部信息/操作区。只接已有能力或状态提示，
           不创建空面板；AI 入口默认离线，点击不发网络请求。 -->
      <nav class="sidebar-footer" aria-label="侧栏快捷入口">
        <button class="footer-entry" title="快速打开（Ctrl+P）" @click="emit('command', 'home')">
          <svg class="footer-icon" viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.5 7 8 2.5 13.5 7v6h-4v-4h-3v4h-4z" /></svg><span>主页</span>
        </button>
        <button class="footer-entry" title="偏好设置" @click="emit('command', 'file-preferences')">
          <svg class="footer-icon" viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="8" cy="8" r="2.2" /><path d="M8 1.8v1.5M8 12.7v1.5M1.8 8h1.5M12.7 8h1.5M3.6 3.6l1 1M11.4 11.4l1 1M12.4 3.6l-1 1M4.6 11.4l-1 1" /></svg><span>设置</span>
        </button>
        <button class="footer-entry" title="AI 状态（默认离线）" @click="emit('command', 'ai-status')">
          <svg class="footer-icon" viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 2.2 9.4 6.6 13.8 8 9.4 9.4 8 13.8 6.6 9.4 2.2 8 6.6 6.6z" /></svg><span>AI</span>
        </button>
      </nav>
    </div>

    <div class="sidebar-resizer" @mousedown="onResizeStart"></div>
  </aside>
</template>

<style scoped>
.sidebar {
  flex: 0 0 auto;
  position: relative;
  height: 100%;
  overflow: hidden;
  background: var(--bg-chrome);
  /* CR-39（用户反馈「模糊特效删除掉」）：柔和阴影晕染改回 1px 细分界线 */
  border-right: var(--border-w) solid var(--divider-soft);
  z-index: var(--z-sidebar);
  transition: width var(--dur-panel) ease;
}
.sidebar.is-resizing {
  transition: none;
}
.sidebar.is-collapsed {
  background: transparent;
}

.sidebar-inner {
  width: 100%;
  height: 100%;
  display: flex;
  flex-direction: column;
}

/* CR-38（用户反馈「高度有点低了……样式不要搞边框样式，直接一半」）：
   头部加高（28→44px），标签不再是药丸轨道——去容器底色/圆角/投影，
   tab 平铺各占等宽，选中态只用柔和底色加粗。
   CR-45：第三枚「Git」标签移除（改状态栏常驻字段 + 浮层），回归两枚各半。 */
.sidebar-header {
  flex: 0 0 auto;
  height: 44px;
  display: flex;
  align-items: stretch;
  padding: 8px;
}

/* CR-38：标签轨道铺满整行；CR-44 起三枚 tab 各占三分之一 */
.sidebar-tabs {
  display: flex;
  align-items: stretch;
  flex: 1;
  min-width: 0;
  gap: 4px;
}
.seg-tab {
  position: relative;
  flex: 1 1 0;
  min-width: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 0;
  border: none;
  border-radius: var(--radius-control);
  background: transparent;
  /* CR-47（用户反馈「不要设计过度的颜色」）：文件/大纲文字统一正文黑（--fg-primary），
     不再用灰色未选中 + 蓝色选中两套色。 */
  color: var(--fg-primary);
  font-family: var(--font-ui);
  font-size: var(--fs-sidebar);
  cursor: pointer;
  transition: color var(--dur-hover), background-color var(--dur-hover);
}
.seg-tab:hover {
  color: var(--fg-primary);
  background: var(--bg-sidebar-hover);
}
.seg-tab.active {
  color: var(--fg-primary);
  background: var(--bg-sidebar-hover);
  font-weight: var(--fw-semibold);
}
.seg-border {
  display: none;
}

.sidebar-body {
  flex: 1;
  min-height: 0;
  overflow: hidden;
}

/* UI-F10：底栏是侧栏内的信息/操作区，与文件列表同一视觉体系；无彩色徽章。 */
.sidebar-footer {
  flex: 0 0 auto;
  display: flex;
  align-items: center;
  justify-content: space-around;
  gap: var(--sp-actions-gap);
  height: calc(var(--ui-control-h) + 8px);
  padding: var(--sp-actions-pad-x);
  /* CR-39：柔和上分界改回 1px 细分界线 */
  border-top: var(--border-w) solid var(--divider-soft);
}

.footer-entry {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: var(--sp-actions-gap);
  min-width: 0;
  height: var(--ui-control-h);
  padding: 0 var(--sp-actions-pad-x);
  /* CR-74（S0-1 校准）：默认态按 UI-W04 去 border（原为 1px 透明占位，hover 不改边框色，属残留）；高度固定不变布局。 */
  border: none;
  border-radius: var(--radius-control);
  background: transparent;
  color: var(--fg-secondary);
  font-family: var(--font-ui);
  font-size: var(--fs-sidebar);
  cursor: pointer;
  transition: color var(--dur-hover), background-color var(--dur-hover);
}
.footer-entry:hover,
.footer-entry:focus-visible {
  color: var(--fg-primary);
  background: var(--bg-sidebar-hover);
  outline: none;
}

.files-view {
  height: 100%;
}

.sidebar-resizer {
  position: absolute;
  top: 0;
  right: 0;
  width: 5px;
  height: 100%;
  cursor: col-resize;
  z-index: var(--z-sidebar);
}
.sidebar-resizer::after {
  content: "";
  position: absolute;
  top: 0;
  right: 0;
  width: 2px;
  height: 100%;
  border-radius: 2px;
  background: transparent;
  transition: background-color var(--dur-hover);
}
.sidebar-resizer:hover::after,
.sidebar.is-resizing .sidebar-resizer::after {
  background: var(--accent);
  opacity: 0.55;
}
</style>
