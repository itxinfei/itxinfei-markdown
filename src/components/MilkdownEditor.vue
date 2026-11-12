<script setup lang="ts">
import { ref } from "vue";
import { MilkdownProvider } from "@milkdown/vue";
import type { EditorView } from "@milkdown/kit/prose/view";
import MilkdownInner from "./MilkdownInner.vue";

defineProps<{ modelValue: string }>();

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
    <MilkdownInner ref="inner" :model-value="modelValue" />
  </MilkdownProvider>
</template>
