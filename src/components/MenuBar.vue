<script setup lang="ts">
/*
 * UI-L03 / UI-W01 / UI-K04 / UI-H04 / UI-F05：
 * 菜单栏与文档标题区是页面内的常驻 chrome，取代对原生菜单事件的单一依赖；
 * 所有条目直接调用命令分发器，桌面窗口与浏览器预览共用同一套入口。
 * 尺寸、颜色、间距全部引用 design token；相关条目尚无真实窗口度量证据，保持未打勾。
 */
import { computed, onBeforeUnmount, onMounted, ref } from "vue";

interface MenuEntry {
  id: string;
  label: string;
  shortcut?: string;
  separator?: boolean;
}
interface MenuGroup {
  label: string;
  entries: MenuEntry[];
}

const props = defineProps<{
  command: (id: string) => void;
  fileName: string;
  dirty: boolean;
  theme: "light" | "dark";
  sidebarVisible: boolean;
  sourceMode: boolean;
  focusMode: boolean;
  zoom: number;
}>();

const s = (id: string, label: string, shortcut?: string): MenuEntry => ({ id, label, shortcut });
const sep = (): MenuEntry => ({ id: "", label: "", separator: true });

const groups: MenuGroup[] = [
  {
    label: "文件",
    entries: [
      s("file-new", "新建", "Ctrl+N"),
      s("file-new-window", "新建窗口", "Ctrl+Shift+N"),
      sep(),
      s("file-open", "打开…", "Ctrl+O"),
      s("file-open-folder", "打开文件夹…"),
      s("file-quick-open", "快速打开", "Ctrl+P"),
      sep(),
      s("file-save", "保存", "Ctrl+S"),
      s("file-save-as", "另存为…", "Ctrl+Shift+S"),
      sep(),
      s("file-export-html", "导出 HTML"),
      s("file-export-html-plain", "导出无样式 HTML"),
      s("file-export-pdf", "打印 / 另存为 PDF…"),
      sep(),
      s("file-preferences", "偏好设置", "Ctrl+,"),
    ],
  },
  {
    label: "编辑",
    entries: [
      s("edit-undo", "撤销", "Ctrl+Z"),
      s("edit-redo", "重做", "Ctrl+Y"),
      sep(),
      s("edit-cut", "剪切", "Ctrl+X"),
      s("edit-copy", "复制", "Ctrl+C"),
      s("edit-paste", "粘贴", "Ctrl+V"),
      s("edit-delete", "删除"),
      sep(),
      s("edit-select-all", "全选", "Ctrl+A"),
      sep(),
      s("edit-find", "查找", "Ctrl+F"),
      s("edit-replace", "替换", "Ctrl+H"),
      sep(),
      s("fmt-clear", "清除格式", "Ctrl+\\"),
    ],
  },
  {
    label: "段落",
    entries: [
      s("para-text", "正文", "Ctrl+0"),
      s("para-h1", "标题 1", "Ctrl+1"),
      s("para-h2", "标题 2", "Ctrl+2"),
      s("para-h3", "标题 3", "Ctrl+3"),
      s("para-h4", "标题 4", "Ctrl+4"),
      s("para-h5", "标题 5", "Ctrl+5"),
      s("para-h6", "标题 6", "Ctrl+6"),
      sep(),
      s("para-blockquote", "引用", "Ctrl+Shift+Q"),
      s("para-code", "代码块", "Ctrl+Shift+K"),
      s("para-math", "公式块", "Ctrl+Shift+M"),
      sep(),
      s("para-ul", "无序列表"),
      s("para-ol", "有序列表"),
      s("para-task", "任务列表"),
      sep(),
      s("para-indent", "增加缩进", "Tab"),
      s("para-outdent", "减少缩进", "Shift+Tab"),
    ],
  },
  {
    label: "格式",
    entries: [
      s("fmt-bold", "粗体", "Ctrl+B"),
      s("fmt-italic", "斜体", "Ctrl+I"),
      s("fmt-underline", "下划线", "Ctrl+U"),
      s("fmt-code", "行内代码"),
      s("fmt-strike", "删除线"),
      s("fmt-mark", "高亮"),
      s("fmt-link", "超链接", "Ctrl+K"),
    ],
  },
  {
    label: "插入",
    entries: [
      s("insert-image", "图片…", "Ctrl+Shift+I"),
      s("insert-table", "表格…", "Ctrl+T"),
      s("insert-hr", "水平分割线"),
      sep(),
      s("table-add-row", "在下方插入表格行"),
      s("table-add-column", "在右侧插入表格列"),
      s("table-delete-row", "删除当前表格行"),
      s("table-delete-column", "删除当前表格列"),
      s("table-delete", "删除整个表格"),
    ],
  },
  {
    label: "视图",
    entries: [
      s("view-sidebar", "切换侧边栏", "Ctrl+Shift+L"),
      s("view-outline", "大纲"),
      s("view-files", "文件列表"),
      sep(),
      s("view-focus", "专注模式", "F8"),
      s("view-typewriter", "打字机模式", "F9"),
      s("view-fullscreen", "全屏", "F11"),
      s("view-source", "源码模式", "Ctrl+/"),
      sep(),
      s("view-zoom-in", "放大", "Ctrl+="),
      s("view-zoom-out", "缩小", "Ctrl+-"),
      s("view-zoom-reset", "恢复 100%"),
    ],
  },
  {
    label: "主题",
    entries: [s("theme-light", "浅色"), s("theme-dark", "深色")],
  },
  {
    label: "帮助",
    entries: [s("help-docs", "使用文档"), s("help-about", "关于 xinfeimd")],
  },
];

const barRef = ref<HTMLElement | null>(null);
const openIndex = ref(-1);

function toggleGroup(index: number): void {
  openIndex.value = openIndex.value === index ? -1 : index;
}
function hoverGroup(index: number): void {
  if (openIndex.value !== -1) openIndex.value = index;
}
function run(entry: MenuEntry): void {
  openIndex.value = -1;
  props.command(entry.id);
}
function onDocumentClick(event: MouseEvent): void {
  if (barRef.value && !barRef.value.contains(event.target as Node)) openIndex.value = -1;
}
function onDocumentKeydown(event: KeyboardEvent): void {
  if (event.key === "Escape") openIndex.value = -1;
}
onMounted(() => {
  document.addEventListener("click", onDocumentClick);
  document.addEventListener("keydown", onDocumentKeydown);
});
onBeforeUnmount(() => {
  document.removeEventListener("click", onDocumentClick);
  document.removeEventListener("keydown", onDocumentKeydown);
});

const zoomLabel = computed(() => `${Math.round(props.zoom * 100)}%`);
const modeLabel = computed(() =>
  props.sourceMode ? "源码模式" : props.focusMode ? "专注模式" : "所见即所得"
);
const themeLabel = computed(() => (props.theme === "dark" ? "浅色" : "深色"));
</script>

<template>
  <header ref="barRef" class="menu-bar">
    <nav class="menu-groups" aria-label="主菜单">
      <div
        v-for="(group, index) in groups"
        :key="group.label"
        class="menu-group"
        @mouseenter="hoverGroup(index)"
      >
        <button
          type="button"
          class="menu-group-btn"
          :class="{ active: openIndex === index }"
          :aria-expanded="openIndex === index"
          @click.stop="toggleGroup(index)"
        >
          {{ group.label }}
        </button>
        <div v-if="openIndex === index" class="menu-dropdown" role="menu">
          <template v-for="(entry, entryIndex) in group.entries" :key="`${group.label}-${entryIndex}`">
            <div v-if="entry.separator" class="menu-separator"></div>
            <button
              v-else
              type="button"
              class="menu-item"
              role="menuitem"
              @click.stop="run(entry)"
            >
              <span class="menu-label">{{ entry.label }}</span>
              <span v-if="entry.shortcut" class="menu-shortcut">{{ entry.shortcut }}</span>
            </button>
          </template>
        </div>
      </div>
    </nav>

    <div class="title-area">
      <span class="doc-name" :title="fileName">{{ fileName }}</span>
      <span v-if="dirty" class="dirty-dot" title="未保存"></span>
      <span class="doc-mode">{{ modeLabel }}</span>
    </div>

    <div class="title-tools">
      <button type="button" class="tool-btn" :class="{ on: sidebarVisible }" title="切换侧边栏" @click="command('view-sidebar')">侧栏</button>
      <button type="button" class="tool-btn" title="切换主题" @click="command('theme-toggle')">{{ themeLabel }}</button>
      <button type="button" class="tool-btn" :class="{ on: sourceMode }" title="源码模式" @click="command('view-source')">源码</button>
      <button type="button" class="tool-btn zoom-btn" title="恢复 100%" @click="command('view-zoom-reset')">{{ zoomLabel }}</button>
    </div>
  </header>
</template>

<style scoped>
.menu-bar {
  position: relative;
  z-index: var(--z-float);
  flex: 0 0 var(--ui-menubar-h);
  height: var(--ui-menubar-h);
  display: flex;
  align-items: stretch;
  background: var(--bg-chrome);
  border-bottom: var(--border-w) solid var(--border);
  color: var(--fg-primary);
  font-family: var(--font-ui);
  font-size: var(--fs-menu);
  user-select: none;
}

.menu-groups {
  display: flex;
  align-items: stretch;
  padding-inline-start: var(--sp-btn-pad-x);
}

.menu-group {
  position: relative;
  display: flex;
  align-items: stretch;
}

.menu-group-btn {
  padding: 0 var(--sp-btn-pad-x);
  border: none;
  background: transparent;
  color: var(--fg-primary);
  font-family: var(--font-ui);
  font-size: var(--fs-menu);
  cursor: pointer;
  transition: background-color var(--dur-hover);
}
.menu-group-btn:hover,
.menu-group-btn.active {
  background: var(--bg-sidebar-hover);
}

.menu-dropdown {
  position: absolute;
  top: 100%;
  left: 0;
  min-width: var(--ui-menu-min-w);
  max-height: calc(var(--ui-content-max-w) / 2);
  overflow-y: auto;
  padding: var(--sp-row-pad-y) 0;
  background: var(--bg-chrome);
  border: var(--border-w) solid var(--border);
  border-radius: var(--radius-float);
  box-shadow: var(--shadow-float);
  z-index: var(--z-modal);
}

.menu-item {
  width: 100%;
  height: var(--ui-menu-row-h);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--sp-btn-pad-x);
  padding: 0 var(--sp-btn-pad-x);
  border: none;
  background: transparent;
  color: var(--fg-primary);
  font-family: var(--font-ui);
  font-size: var(--fs-menu);
  text-align: left;
  cursor: pointer;
  white-space: nowrap;
}
.menu-item:hover {
  background: var(--bg-sidebar-hover);
  color: var(--accent);
}
.menu-label {
  flex: 1;
}
.menu-shortcut {
  color: var(--fg-muted);
  font-size: var(--fs-statusbar);
}
.menu-separator {
  height: var(--border-w);
  margin: var(--sp-row-pad-y) 0;
  background: var(--border);
}

.title-area {
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: var(--sp-btn-gap);
  color: var(--fg-secondary);
  font-size: var(--fs-statusbar);
}
.doc-name {
  max-width: 40%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.dirty-dot {
  width: var(--sp-arrow-margin-x);
  height: var(--sp-arrow-margin-x);
  border-radius: 50%;
  background: var(--accent);
}
.doc-mode {
  color: var(--fg-muted);
}

.title-tools {
  display: flex;
  align-items: center;
  gap: var(--sp-actions-gap);
  padding: 0 var(--sp-actions-pad-x);
}
.tool-btn {
  height: var(--ui-control-h);
  padding: 0 var(--sp-btn-gap);
  border: var(--border-w) solid transparent;
  border-radius: var(--radius-control);
  background: transparent;
  color: var(--fg-secondary);
  font-family: var(--font-ui);
  font-size: var(--fs-statusbar);
  cursor: pointer;
  white-space: nowrap;
  transition: background-color var(--dur-hover), color var(--dur-hover);
}
.tool-btn:hover {
  background: var(--bg-sidebar-hover);
  color: var(--fg-primary);
}
.tool-btn.on {
  color: var(--accent);
  background: var(--bg-sidebar-active);
}
.zoom-btn {
  font-variant-numeric: tabular-nums;
}
</style>
