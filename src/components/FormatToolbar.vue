<script setup lang="ts">
/* UI-W01 / T-043：选中文字时浮出格式工具栏。位置取选区矩形，
   容器上 mousedown.prevent 保持编辑器选区不丢失，命令统一交给 App 分发。 */
import { onBeforeUnmount, onMounted, ref } from "vue";
import type { EditorView } from "@milkdown/kit/prose/view";

const props = defineProps<{
  getEditorView: () => EditorView | null;
  command: (id: string) => void;
  sourceMode: boolean;
}>();

interface ToolbarItem {
  id: string;
  label: string;
  title: string;
  className?: string;
}

const items: ToolbarItem[] = [
  { id: "fmt-bold", label: "B", title: "粗体", className: "is-bold" },
  { id: "fmt-italic", label: "I", title: "斜体", className: "is-italic" },
  { id: "fmt-underline", label: "U", title: "下划线", className: "is-underline" },
  { id: "fmt-strike", label: "S", title: "删除线", className: "is-strike" },
  { id: "fmt-code", label: "</>", title: "行内代码", className: "is-mono" },
  { id: "fmt-mark", label: "马克", title: "高亮" },
  { id: "fmt-link", label: "链接", title: "超链接" },
  { id: "fmt-clear", label: "清除", title: "清除格式" },
];

const visible = ref(false);
const left = ref(0);
const top = ref(0);

function update(): void {
  const view = props.sourceMode ? null : props.getEditorView();
  const dom = view?.dom;
  if (!dom) {
    visible.value = false;
    return;
  }
  const selection = window.getSelection();
  if (!selection || selection.isCollapsed || selection.rangeCount === 0) {
    visible.value = false;
    return;
  }
  const range = selection.getRangeAt(0);
  if (!dom.contains(range.commonAncestorContainer)) {
    visible.value = false;
    return;
  }
  const rect = range.getBoundingClientRect();
  if (!rect.width && !rect.height) {
    visible.value = false;
    return;
  }
  left.value = Math.max(0, rect.left + rect.width / 2 - 120);
  top.value = Math.max(0, rect.top - 40);
  visible.value = true;
}

onMounted(() => document.addEventListener("selectionchange", update));
onBeforeUnmount(() => document.removeEventListener("selectionchange", update));
</script>

<template>
  <div
    v-if="visible && !sourceMode"
    class="format-toolbar"
    :style="{ left: left + 'px', top: top + 'px' }"
    @mousedown.prevent
  >
    <button
      v-for="item in items"
      :key="item.id"
      type="button"
      class="format-tool"
      :class="item.className"
      :title="item.title"
      @click="command(item.id)"
    >{{ item.label }}</button>
  </div>
</template>
