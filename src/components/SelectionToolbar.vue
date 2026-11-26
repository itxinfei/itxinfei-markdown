<script setup lang="ts">
/*
 * CR-80 / UI-W02、UI-W03：选中浮动工具栏。
 * 仅在有选区且开关开启时由父级 v-if 挂载（不选区时 DOM 中不存在该节点）；
 * 定位在选区上方 8px，单行 32px 高，16px 线性单色图标，
 * 按钮逐项映射功能清单第 4 章「格式」行快捷键，不新增编辑能力。
 */
const props = defineProps<{ x: number; y: number }>();
const emit = defineEmits<{ (e: "command", id: string): void }>();

/* 键表「格式」行 6 个格式动作（图片属插入类，不放进本栏；无「清除格式」命令不虚构）。 */
const ITEMS: { id: string; label: string; key: string; path: string }[] = [
  { id: "fmt-bold", label: "加粗", key: "Ctrl+B", path: "M4.2 3.2h4.1a2.4 2.4 0 0 1 0 4.8H4.2zm0 4.8h4.6a2.5 2.5 0 0 1 0 5H4.2z" },
  { id: "fmt-italic", label: "斜体", key: "Ctrl+I", path: "M6.2 3.2h4.2M5.6 12.8h4.2M9.6 3.2 6.4 12.8" },
  { id: "fmt-underline", label: "下划线", key: "Ctrl+U", path: "M4.6 3.4v4.8a3.4 3.4 0 0 0 6.8 0V3.4M3.8 13h8.4" },
  { id: "fmt-strike", label: "删除线", key: "Alt+Shift+5", path: "M4.4 5.2a3.8 3.8 0 0 1 7.2 0M4.4 10.8a3.8 3.8 0 0 0 7.2 0M2.8 8h10.4" },
  { id: "fmt-code", label: "行内代码", key: "Ctrl+Shift+`", path: "M5.8 4.6 2.6 8l3.2 3.4M10.2 4.6 13.4 8l-3.2 3.4" },
  { id: "fmt-link", label: "超链接", key: "Ctrl+K", path: "M6.4 9.6 9.6 6.4M7.2 4.6l1-1a2.6 2.6 0 0 1 3.7 3.7l-1 1M8.8 11.4l-1 1a2.6 2.6 0 0 1-3.7-3.7l1-1" },
];

const point = () => ({ left: `${props.x}px`, top: `${props.y}px` });
</script>

<template>
  <div
    class="selection-toolbar"
    role="toolbar"
    aria-label="选中格式"
    :style="point()"
    @mousedown.prevent
  >
    <button
      v-for="item in ITEMS"
      :key="item.id"
      class="selection-toolbar-btn"
      type="button"
      :data-tool="item.id"
      :title="`${item.label} (${item.key})`"
      :aria-label="`${item.label} (${item.key})`"
      @click="emit('command', item.id)"
    >
      <svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path :d="item.path" />
      </svg>
    </button>
  </div>
</template>

<style scoped>
.selection-toolbar {
  position: fixed;
  z-index: var(--z-float);
  display: flex;
  align-items: center;
  gap: var(--sp-actions-gap);
  height: var(--ui-float-toolbar-h);
  padding: var(--sp-actions-gap) var(--sp-actions-pad-x);
  transform: translate(-50%, -100%);
  border: var(--border-w) solid var(--border);
  border-radius: var(--radius-float);
  background: var(--bg-chrome);
  box-shadow: var(--shadow-float);
  color: var(--fg-primary);
  user-select: none;
  /* UI-F04：仅 opacity 出现动画，≤100ms，无缩放、不改正文布局。 */
  animation: selection-toolbar-in var(--dur-fade) linear;
}
@keyframes selection-toolbar-in {
  from { opacity: 0; }
  to { opacity: 1; }
}
.selection-toolbar-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: var(--ui-control-h);
  height: var(--ui-control-h);
  padding: 0;
  border: none;
  border-radius: var(--radius-control);
  background: transparent;
  color: inherit;
  cursor: pointer;
}
.selection-toolbar-btn:hover {
  background: var(--bg-sidebar-hover);
}
/* 零描边零底色默认态（UI-W04）；focus 环复用全局 :focus-visible 规则。 */
</style>
