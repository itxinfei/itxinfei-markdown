<script setup lang="ts">
import { ref } from "vue";
import type { EditorView } from "@milkdown/kit/prose/view";
import { useSidebar } from "../composables/useSidebar";
import OutlinePanel from "./OutlinePanel.vue";
import FileTreePanel from "./FileTreePanel.vue";
import FileListPanel from "./FileListPanel.vue";

defineProps<{ getEditorView: () => EditorView | null }>();
const emit = defineEmits<{
  (e: "open-file", path: string, content: string): void;
}>();

const {
  visible,
  activeView,
  width,
  fileStyle,
  toggleSidebar,
  setSidebarView,
  setSidebarWidth,
  setFileStyle,
} = useSidebar();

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

        <div class="sidebar-actions">
          <!-- 文件视图：列表 / 树 切换 -->
          <button
            v-if="activeView === 'files'"
            class="style-switch"
            :class="{ active: fileStyle === 'list' }"
            title="文件列表"
            @click="setFileStyle('list')"
          >
            <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round">
              <path d="M2.5 4h11M2.5 8h11M2.5 12h11" />
            </svg>
          </button>
          <button
            v-if="activeView === 'files'"
            class="style-switch"
            :class="{ active: fileStyle === 'tree' }"
            title="文件树"
            @click="setFileStyle('tree')"
          >
            <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round">
              <path d="M1.5 4.5v7A1.5 1.5 0 0 0 3 13h10a1.5 1.5 0 0 0 1.5-1.5V6A1.5 1.5 0 0 0 13 4.5H8L6.2 2.8H3A1.5 1.5 0 0 0 1.5 4.5z" />
            </svg>
          </button>
          <button class="sidebar-close" title="关闭侧边栏" @click="toggleSidebar">
            <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round">
              <path d="M4 4l8 8M12 4l-8 8" />
            </svg>
          </button>
        </div>
      </header>

      <div class="sidebar-body">
        <div v-show="activeView === 'files'" class="files-view">
          <FileListPanel v-show="fileStyle === 'list'" @open-file="(p, c) => emit('open-file', p, c)" />
          <FileTreePanel v-show="fileStyle === 'tree'" @open-file="(p, c) => emit('open-file', p, c)" />
        </div>
        <OutlinePanel v-show="activeView === 'outline'" :get-editor-view="getEditorView" />
      </div>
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
  border-right: var(--border-w) solid var(--border);
  transition: width var(--dur-panel) ease;
}
.sidebar.is-resizing {
  transition: none;
}
.sidebar.is-collapsed {
  border-right-color: transparent;
}

.sidebar-inner {
  width: 100%;
  height: 100%;
  display: flex;
  flex-direction: column;
}

.sidebar-header {
  flex: 0 0 auto;
  height: var(--ui-control-h);
  display: flex;
  align-items: stretch;
  justify-content: space-between;
  border-bottom: var(--border-w) solid var(--border);
}

/* 文字分段 tab：平分宽度，active 标签下方 4px 下划线（对齐 .info-panel-tab） */
.sidebar-tabs {
  display: flex;
  align-items: stretch;
  flex: 1;
  min-width: 0;
}
.seg-tab {
  position: relative;
  flex: 1;
  padding: 0;
  border: none;
  background: transparent;
  color: var(--fg-secondary);
  font-family: var(--font-ui);
  font-size: var(--fs-sidebar);
  cursor: pointer;
  opacity: 0.8;
  transition: color var(--dur-hover), opacity var(--dur-hover);
}
.seg-tab:hover {
  color: var(--fg-primary);
}
.seg-tab.active {
  color: var(--fg-primary);
  opacity: 1;
}
.seg-border {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  height: 0;
  background: var(--fg-primary);
  transition: height var(--dur-hover);
}
.seg-tab.active .seg-border {
  height: 4px;
}

.sidebar-actions {
  display: flex;
  align-items: center;
  gap: var(--sp-actions-gap);
  padding: 0 var(--sp-actions-pad-x);
}

.style-switch,
.sidebar-close {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 22px;
  height: 22px;
  padding: 0;
  border: var(--border-w) solid transparent;
  border-radius: var(--radius-control);
  background: transparent;
  color: var(--fg-muted);
  cursor: pointer;
  transition: color var(--dur-hover), background-color var(--dur-hover);
}
.style-switch:hover,
.sidebar-close:hover {
  color: var(--fg-primary);
  background: var(--bg-sidebar-hover);
}
.style-switch.active {
  color: var(--accent);
}

.sidebar-body {
  flex: 1;
  min-height: 0;
  overflow: hidden;
}
.files-view {
  height: 100%;
}

.sidebar-resizer {
  position: absolute;
  top: 0;
  right: 0;
  width: 6px;
  height: 100%;
  cursor: col-resize;
  z-index: var(--z-sidebar);
}
.sidebar-resizer::after {
  content: "";
  position: absolute;
  top: 0;
  right: 0;
  width: var(--border-w);
  height: 100%;
  background: transparent;
  transition: background-color var(--dur-hover);
}
.sidebar-resizer:hover::after {
  background: var(--accent);
}
</style>
