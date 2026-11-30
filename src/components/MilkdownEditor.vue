<script setup lang="ts">
import { ref } from "vue";
import { MilkdownProvider } from "@milkdown/vue";
import type { EditorView } from "@milkdown/kit/prose/view";
import MilkdownInner from "./MilkdownInner.vue";

defineProps<{ modelValue: string; editable?: boolean; docDir?: string }>();

/* UI-F05 / UI-L04：内容变更事件向上透传，驱动自动保存与状态栏脏标记。 */
const emit = defineEmits<{ (e: "update:modelValue", value: string): void }>();

const inner = ref<InstanceType<typeof MilkdownInner> | null>(null);

function readMarkdown(): string {
  return inner.value?.readMarkdown() ?? "";
}

function writeMarkdown(markdown: string): void {
  inner.value?.writeMarkdown(markdown);
}

function getView(): EditorView | null {
  return inner.value?.getView() ?? null;
}

function setEditable(value: boolean): void {
  inner.value?.setEditable(value);
}

function replaceMarkdown(from: number, to: number, markdown: string): { ok: boolean; error?: string } {
  return inner.value?.replaceMarkdown(from, to, markdown) ?? { ok: false, error: "编辑器未就绪" };
}

defineExpose({ readMarkdown, writeMarkdown, getView, setEditable, replaceMarkdown });
</script>

<template>
  <MilkdownProvider>
    <MilkdownInner
      ref="inner"
      :model-value="modelValue"
      :editable="editable"
      :doc-dir="docDir"
      @update:model-value="emit('update:modelValue', $event)"
    />
  </MilkdownProvider>
</template>
