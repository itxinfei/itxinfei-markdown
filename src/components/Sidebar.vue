<script setup lang="ts">
import { ref } from "vue";
import type { EditorView } from "@milkdown/kit/prose/view";
import { useSidebar } from "../composables/useSidebar";
import OutlinePanel from "./OutlinePanel.vue";
import FileTreePanel from "./FileTreePanel.vue";
import LinkPanel from "./LinkPanel.vue";
import KanbanPanel from "./KanbanPanel.vue";
import AiPanel from "./AiPanel.vue";

defineProps<{
  getEditorView: () => EditorView | null;
  replaceMarkdown: (from: number, to: number, markdown: string) => { ok: boolean; error?: string };
  currentDocPath?: string;
  docContent: string;
}>();
const emit = defineEmits<{
  (e: "open-file", path: string, content: string): void;
  (e: "open-rag-source", path: string, line: number, snippet: string): void;
  (e: "replace-doc", markdown: string): void;
  (e: "command", id: string): void;
}>();

const { effectiveVisible, activeView, width, setSidebarView, setSidebarWidth } = useSidebar();

/* CR-33：头部「文件 / 大纲 / 链接」三个 tab。侧栏开合走原生「视图」菜单，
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
    :class="{ 'is-collapsed': !effectiveVisible, 'is-resizing': resizing }"
    :style="{ width: effectiveVisible ? `${width}px` : '0px' }"
  >
    <div class="sidebar-inner">
      <header class="sidebar-header">
        <div class="sidebar-tabs" role="tablist">
          <button
            class="seg-tab"
            :class="{ active: activeView === 'files' }"
            role="tab"
            :aria-selected="activeView === 'files'"
            aria-label="文件"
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
            aria-label="大纲"
            @click="setSidebarView('outline')"
          >
            <span class="seg-label">大纲</span>
            <span class="seg-border"></span>
          </button>
          <button
            class="seg-tab"
            :class="{ active: activeView === 'links' }"
            role="tab"
            :aria-selected="activeView === 'links'"
            aria-label="链接"
            @click="setSidebarView('links')"
          >
            <span class="seg-label">链接</span>
            <span class="seg-border"></span>
          </button>
          <button
            class="seg-tab"
            :class="{ active: activeView === 'kanban' }"
            role="tab"
            :aria-selected="activeView === 'kanban'"
            aria-label="看板"
            @click="setSidebarView('kanban')"
          >
            <span class="seg-label">看板</span>
            <span class="seg-border"></span>
          </button>
        </div>
      </header>

      <div class="sidebar-body">
        <div v-show="activeView === 'files'" class="files-view">
          <FileTreePanel @open-file="(p, c) => emit('open-file', p, c)" />
        </div>
        <OutlinePanel v-show="activeView === 'outline'" :get-editor-view="getEditorView" />
        <LinkPanel v-show="activeView === 'links'" :doc-path="currentDocPath" @open-file="(p, c) => emit('open-file', p, c)" />
        <KanbanPanel
          v-show="activeView === 'kanban'"
          :content="docContent"
          @change="(markdown) => emit('replace-doc', markdown)"
        />
        <AiPanel
          v-show="activeView === 'ai'"
          :get-editor-view="getEditorView"
          :replace-markdown="replaceMarkdown"
          :current-doc-path="currentDocPath"
          @open-rag-source="(path, line, snippet) => emit('open-rag-source', path, line, snippet)"
        />
      </div>

      <!-- CR-83：底部三入口为特色保留项。主页接快速打开、设置接偏好弹窗；
           AI 切换到侧栏第三视图（离线骨架，不发网络请求）。 -->
      <nav class="sidebar-footer" aria-label="侧栏快捷入口">
        <button class="footer-entry" title="快速打开（Ctrl+P）" @click="emit('command', 'home')">
          <svg class="footer-icon" viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.5 7 8 2.5 13.5 7v6h-4v-4h-3v4h-4z" /></svg><span>主页</span>
        </button>
        <button class="footer-entry" title="偏好设置" @click="emit('command', 'file-preferences')">
          <svg class="footer-icon" viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="8" cy="8" r="2.2" /><path d="M8 1.8v1.5M8 12.7v1.5M1.8 8h1.5M12.7 8h1.5M3.6 3.6l1 1M11.4 11.4l1 1M12.4 3.6l-1 1M4.6 11.4l-1 1" /></svg><span>设置</span>
        </button>
        <button
          class="footer-entry"
          :class="{ active: activeView === 'ai' }"
          title="AI 面板（默认关闭，发送前确认）"
          @click="setSidebarView('ai')"
        >
          <svg class="footer-icon" viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 2.2 9.4 6.6 13.8 8 9.4 9.4 8 13.8 6.6 9.4 2.2 8 6.6 6.6z" /></svg><span>AI</span>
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
  /* CR-85 / UI-S08：折叠态连 1px 分界线一并去掉，实测侧栏宽度真正归 0。 */
  border-right-width: 0;
}

.sidebar-inner {
  width: 100%;
  height: 100%;
  display: flex;
  flex-direction: column;
}

/* tab 固定宽、纯文字，选中只加粗 + 底部当前色细横线；不铺底色块、不用圆角。
   CR-86（用户「文件和大纲靠左了，我要求的居中」）：tab 组在侧栏头部水平居中，
   不再左对齐；每枚 tab 内文字仍各自居中，按光学居中验收（UI 规范 8.2 规则 7）。 */
.sidebar-header {
  flex: 0 0 auto;
  height: 36px;
  display: flex;
  align-items: stretch;
  justify-content: center;
  padding: 0 8px;
  border-bottom: var(--border-w) solid var(--divider-soft);
}

.sidebar-tabs {
  display: flex;
  align-items: stretch;
  min-width: 0;
  gap: var(--sp-seg-gap);
}
.seg-tab {
  position: relative;
  flex: 0 0 var(--ui-sidebar-tab-w);
  min-width: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 0;
  border: none;
  border-radius: var(--radius-content);
  background: transparent;
  color: var(--fg-secondary);
  font-family: var(--font-ui);
  font-size: var(--fs-sidebar);
  cursor: pointer;
  transition: color var(--dur-hover), background-color var(--dur-hover);
}
.seg-tab:hover {
  color: var(--fg-primary);
  background: transparent;
}
.seg-tab:active {
  color: var(--fg-primary);
  background: var(--bg-selected);
}
.seg-tab:disabled {
  opacity: 0.4;
  cursor: default;
}
.seg-tab.active {
  color: var(--fg-primary);
  background: transparent;
  font-weight: var(--fw-heading);
}
.seg-border {
  position: absolute;
  left: 0;
  right: 0;
  bottom: -1px;
  height: 2px;
  background: currentColor;
  opacity: 0;
}
.seg-tab.active .seg-border {
  opacity: 1;
}

.sidebar-body {
  flex: 1;
  min-height: 0;
  overflow: hidden;
}

/* CR-82：底部三入口为特色保留项；等分宽度、图标文字间距走 btn-gap，
   视觉语言与侧栏极简原生一致，无彩色徽章。 */
.sidebar-footer {
  flex: 0 0 auto;
  display: flex;
  align-items: center;
  gap: var(--sp-actions-gap);
  padding: var(--sp-row-pad-y) var(--sp-actions-pad-x);
  border-top: var(--border-w) solid var(--divider-soft);
}

.footer-entry {
  flex: 1 1 0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: var(--sp-btn-gap);
  min-width: 0;
  height: var(--ui-control-h);
  padding: 0 var(--sp-actions-pad-x);
  border: none;
  border-radius: var(--radius-control);
  background: transparent;
  color: var(--fg-secondary);
  font-family: var(--font-ui);
  font-size: var(--fs-sidebar);
  cursor: pointer;
  transition: color var(--dur-hover), background-color var(--dur-hover);
}
.footer-icon {
  flex: 0 0 auto;
}
.footer-entry:hover,
.footer-entry:active,
.footer-entry:focus-visible,
.footer-entry.active {
  color: var(--fg-primary);
  background: var(--bg-sidebar-hover);
  outline: none;
}
.footer-entry:disabled {
  opacity: 0.4;
  cursor: default;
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
