<script setup lang="ts">
/*
 * 顶部下拉菜单（CR-21）：
 * 文件/编辑/段落/格式/视图 五个分组，覆盖 App.vue dispatchMenu 已实现的 45 个命令。
 * - 每个菜单项带快捷键提示（与 Rust 原生加速器一致）。
 * - 键盘可达：Tab/左右切分组、上下切项、Enter 执行、Esc 关闭。
 * - 点击菜单外区域或窗口失焦自动关闭，避免菜单"粘住"。
 * - 只发命令 id，不直接操作编辑器，复用既有分发器（无新增逻辑分支）。
 */
import { nextTick, onBeforeUnmount, onMounted, ref } from "vue";

const emit = defineEmits<{ (e: "command", id: string): void }>();

interface MenuItem {
  id: string;
  label: string;
  shortcut?: string;
  divider?: boolean;
}

interface MenuGroup {
  key: string;
  label: string;
  items: MenuItem[];
}

const groups: MenuGroup[] = [
  {
    key: "file",
    label: "文件",
    items: [
      { id: "file-new", label: "新建", shortcut: "Ctrl+N" },
      { id: "file-open", label: "打开…", shortcut: "Ctrl+O" },
      { id: "file-quick-open", label: "快速打开", shortcut: "Ctrl+P" },
      { id: "file-save", label: "保存", shortcut: "Ctrl+S", divider: true },
      { id: "file-save-as", label: "另存为…", shortcut: "Ctrl+Shift+S" },
    ],
  },
  {
    key: "edit",
    label: "编辑",
    items: [
      { id: "edit-undo", label: "撤销", shortcut: "Ctrl+Z" },
      { id: "edit-redo", label: "重做", shortcut: "Ctrl+Y" },
      { id: "edit-cut", label: "剪切", shortcut: "Ctrl+X", divider: true },
      { id: "edit-copy", label: "复制", shortcut: "Ctrl+C" },
      { id: "edit-paste", label: "粘贴", shortcut: "Ctrl+V" },
      { id: "edit-delete", label: "删除", shortcut: "Del" },
      { id: "edit-select-all", label: "全选", shortcut: "Ctrl+A", divider: true },
      { id: "edit-find", label: "查找", shortcut: "Ctrl+F" },
      { id: "edit-replace", label: "替换", shortcut: "Ctrl+H" },
    ],
  },
  {
    key: "para",
    label: "段落",
    items: [
      { id: "para-text", label: "正文", shortcut: "Ctrl+0" },
      { id: "para-h1", label: "一级标题", shortcut: "Ctrl+1", divider: true },
      { id: "para-h2", label: "二级标题", shortcut: "Ctrl+2" },
      { id: "para-h3", label: "三级标题", shortcut: "Ctrl+3" },
      { id: "para-h4", label: "四级标题", shortcut: "Ctrl+4" },
      { id: "para-h5", label: "五级标题", shortcut: "Ctrl+5" },
      { id: "para-h6", label: "六级标题", shortcut: "Ctrl+6" },
      { id: "para-blockquote", label: "引用", shortcut: "", divider: true },
      { id: "para-code", label: "代码块", shortcut: "" },
      { id: "para-math", label: "公式块", shortcut: "" },
      { id: "para-ul", label: "无序列表", shortcut: "", divider: true },
      { id: "para-ol", label: "有序列表", shortcut: "" },
      { id: "para-task", label: "任务列表", shortcut: "" },
      { id: "para-indent", label: "缩进", shortcut: "Tab" },
      { id: "para-outdent", label: "取消缩进", shortcut: "Shift+Tab" },
    ],
  },
  {
    key: "fmt",
    label: "格式",
    items: [
      { id: "fmt-bold", label: "粗体", shortcut: "Ctrl+B" },
      { id: "fmt-italic", label: "斜体", shortcut: "Ctrl+I" },
      { id: "fmt-underline", label: "下划线", shortcut: "Ctrl+U" },
      { id: "fmt-code", label: "行内代码", shortcut: "Ctrl+`" },
      { id: "fmt-strike", label: "删除线", shortcut: "" },
      { id: "fmt-mark", label: "高亮", shortcut: "" },
      { id: "fmt-link", label: "链接", shortcut: "Ctrl+K", divider: true },
    ],
  },
  {
    key: "view",
    label: "视图",
    items: [
      { id: "view-sidebar", label: "侧边栏", shortcut: "Ctrl+Shift+L" },
      { id: "view-files", label: "文件列表", shortcut: "" },
      { id: "view-outline", label: "大纲", shortcut: "" },
      { id: "view-source", label: "源码模式", shortcut: "Ctrl+/", divider: true },
      { id: "view-focus", label: "专注模式", shortcut: "F8" },
      { id: "view-typewriter", label: "打字机模式", shortcut: "F9" },
      { id: "view-fullscreen", label: "全屏", shortcut: "F11", divider: true },
      { id: "view-zoom-in", label: "放大", shortcut: "Ctrl+=" },
      { id: "view-zoom-out", label: "缩小", shortcut: "Ctrl+-" },
    ],
  },
];

const openKey = ref<string | null>(null);
const rootEl = ref<HTMLElement | null>(null);
const activeIndex = ref(-1);
const itemRefs: HTMLElement[][] = [];

function isOpen(key: string): boolean {
  return openKey.value === key;
}

function toggle(key: string): void {
  if (openKey.value === key) {
    close();
    return;
  }
  openKey.value = key;
  activeIndex.value = -1;
}

function close(): void {
  openKey.value = null;
  activeIndex.value = -1;
}

function run(item: MenuItem): void {
  emit("command", item.id);
  close();
}

function onEnter(index: number): void {
  activeIndex.value = index;
}

function onLeave(): void {
  activeIndex.value = -1;
}

function setItemRef(gi: number, ii: number, el: unknown): void {
  if (!el || typeof el !== "object") return;
  if (!itemRefs[gi]) itemRefs[gi] = [];
  itemRefs[gi][ii] = el as HTMLElement;
}

function focusItem(groupIndex: number, index: number): void {
  void nextTick(() => itemRefs[groupIndex]?.[index]?.focus());
}

function groupButton(groupIndex: number): HTMLElement | undefined {
  return rootEl.value?.querySelectorAll(".menu-group-btn")[groupIndex] as HTMLElement | undefined;
}

/* 键盘导航：在分组按钮上按 ↓/Enter/空格打开并聚焦第一项；左右切分组；Esc 关闭。 */
function onGroupKeydown(event: KeyboardEvent, groupIndex: number): void {
  const g = groups[groupIndex];
  if (event.key === "ArrowDown" || event.key === "Enter" || event.key === " ") {
    event.preventDefault();
    openKey.value = g.key;
    activeIndex.value = 0;
    focusItem(groupIndex, 0);
  } else if (event.key === "ArrowRight") {
    event.preventDefault();
    groupButton((groupIndex + 1) % groups.length)?.focus();
  } else if (event.key === "ArrowLeft") {
    event.preventDefault();
    groupButton((groupIndex - 1 + groups.length) % groups.length)?.focus();
  } else if (event.key === "Escape") {
    close();
  }
}

/* 菜单项键盘：上下移动、Enter/空格执行、Esc 关闭并返回分组按钮、左右切分组。 */
function onItemKeydown(event: KeyboardEvent, groupIndex: number, index: number): void {
  const items = groups[groupIndex].items;
  if (event.key === "ArrowDown") {
    event.preventDefault();
    activeIndex.value = (index + 1) % items.length;
    focusItem(groupIndex, activeIndex.value);
  } else if (event.key === "ArrowUp") {
    event.preventDefault();
    activeIndex.value = (index - 1 + items.length) % items.length;
    focusItem(groupIndex, activeIndex.value);
  } else if (event.key === "Enter" || event.key === " ") {
    event.preventDefault();
    run(items[index]);
  } else if (event.key === "Escape") {
    event.preventDefault();
    close();
    groupButton(groupIndex)?.focus();
  } else if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
    event.preventDefault();
    const step = event.key === "ArrowRight" ? 1 : -1;
    const next = (groupIndex + step + groups.length) % groups.length;
    openKey.value = groups[next].key;
    activeIndex.value = -1;
    groupButton(next)?.focus();
  }
}

function onDocumentPointerDown(event: PointerEvent): void {
  if (!rootEl.value) return;
  if (!rootEl.value.contains(event.target as Node)) close();
}

onMounted(() => {
  document.addEventListener("pointerdown", onDocumentPointerDown, true);
  window.addEventListener("blur", close);
});
onBeforeUnmount(() => {
  document.removeEventListener("pointerdown", onDocumentPointerDown, true);
  window.removeEventListener("blur", close);
});

defineExpose({ close });
</script>

<template>
  <div ref="rootEl" class="menu-bar" role="menubar">
    <div v-for="(group, gi) in groups" :key="group.key" class="menu-group">
      <button
        class="menu-group-btn"
        :class="{ open: isOpen(group.key) }"
        type="button"
        role="menuitem"
        :aria-haspopup="'menu'"
        :aria-expanded="isOpen(group.key)"
        @click="toggle(group.key)"
        @mouseenter="openKey && !isOpen(group.key) && toggle(group.key)"
        @keydown="onGroupKeydown($event, gi)"
      >{{ group.label }}</button>

      <div
        v-if="isOpen(group.key)"
        class="menu-popup"
        role="menu"
        @mouseleave="onLeave"
      >
        <template v-for="(item, ii) in group.items" :key="item.id + '-' + ii">
          <div v-if="item.divider" class="menu-divider" role="separator"></div>
          <button
            :ref="(el) => setItemRef(gi, ii, el)"
            class="menu-item"
            :class="{ active: activeIndex === ii }"
            type="button"
            role="menuitem"
            tabindex="-1"
            @mouseenter="onEnter(ii)"
            @click="run(item)"
            @keydown="onItemKeydown($event, gi, ii)"
          >
            <span class="menu-item-label">{{ item.label }}</span>
            <span v-if="item.shortcut" class="menu-item-shortcut">{{ item.shortcut }}</span>
          </button>
        </template>
      </div>
    </div>
  </div>
</template>

<style scoped>
.menu-bar {
  display: flex;
  align-items: center;
  gap: 1px;
  height: 100%;
  -webkit-app-region: no-drag;
  app-region: no-drag;
}

.menu-group {
  position: relative;
  height: 100%;
  display: flex;
  align-items: center;
}

.menu-group-btn {
  height: 20px;
  padding: 0 8px;
  border: none;
  border-radius: calc(var(--radius-control) - 2px);
  background: transparent;
  color: inherit;
  font-family: var(--font-ui);
  font-size: 12px;
  cursor: pointer;
  transition: background-color var(--dur-hover), color var(--dur-hover);
}
.menu-group-btn:hover,
.menu-group-btn.open {
  background: var(--bg-menu-hover);
  color: var(--fg-primary);
}
.menu-group-btn:focus-visible {
  outline: var(--focus-ring);
  outline-offset: -1px;
}

.menu-popup {
  position: absolute;
  top: calc(100% + 2px);
  left: 0;
  min-width: var(--ui-menu-min-w);
  padding: 5px;
  border-radius: var(--radius-float);
  background: var(--bg-menu);
  border: 1px solid var(--divider-soft);
  box-shadow: var(--shadow-menu);
  z-index: var(--z-modal);
  animation: menu-in var(--dur-fade) ease-out;
  -webkit-app-region: no-drag;
  app-region: no-drag;
}
@keyframes menu-in {
  from { opacity: 0; transform: translateY(-2px); }
  to { opacity: 1; transform: translateY(0); }
}

.menu-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 18px;
  width: 100%;
  min-height: var(--ui-menu-row-h);
  padding: 0 8px;
  border: none;
  border-radius: calc(var(--radius-control) - 1px);
  background: transparent;
  color: var(--fg-primary);
  font-family: var(--font-ui);
  font-size: var(--fs-menu);
  text-align: left;
  cursor: pointer;
  white-space: nowrap;
  transition: background-color var(--dur-hover), color var(--dur-hover);
}
.menu-item:hover,
.menu-item.active {
  background: var(--bg-menu-hover);
  color: var(--fg-selected);
}
.menu-item:focus-visible {
  outline: var(--focus-ring);
  outline-offset: -1px;
}

.menu-item-label { flex: 1; }
.menu-item-shortcut {
  color: var(--fg-muted);
  font-size: calc(var(--fs-menu) - 1px);
  opacity: 0.85;
}

.menu-divider {
  height: 1px;
  margin: 4px 4px;
  background: var(--divider-soft);
  border-radius: 1px;
}
</style>
