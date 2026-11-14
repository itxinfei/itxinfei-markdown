<script setup lang="ts">
import { ref } from "vue";
import { MilkdownProvider } from "@milkdown/vue";
import type { EditorView } from "@milkdown/kit/prose/view";
import MilkdownInner from "./MilkdownInner.vue";

defineProps<{ modelValue: string }>();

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

defineExpose({ readMarkdown, writeMarkdown, getView });
</script>

<template>
  <MilkdownProvider>
    <MilkdownInner
      ref="inner"
      :model-value="modelValue"
      @update:model-value="emit('update:modelValue', $event)"
    />
  </MilkdownProvider>
</template>
