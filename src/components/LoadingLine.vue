<script setup lang="ts">
/*
 * CR-86 / UI-F09：统一的一行加载指示器。
 * - 仅一行占位文字 + 至多一个转圈动画（spinner 用 CSS border 实现，无图片资源）；
 * - 200ms 门控：任务在 200ms 内完成时不显示任何进度反馈（短任务无进度条）；
 * - 全局同一时刻最多一个：由 composable 侧的计数保证，本组件只负责展示。
 * 全 token 样式，无裸色值 / 刻度外间距。
 */
import { computed, onBeforeUnmount, ref, watch } from "vue";

const props = withDefaults(
  defineProps<{ loading: boolean; label?: string }>(),
  { label: "加载中…" }
);

/* 门控阈值取 token --dur-max 的语义值（200ms），与 UI-F09 判据同源。 */
const DELAY_MS = 200;
const show = ref(false);
let timer: ReturnType<typeof setTimeout> | null = null;

function clearTimer(): void {
  if (timer !== null) {
    clearTimeout(timer);
    timer = null;
  }
}

watch(
  () => props.loading,
  (loading) => {
    clearTimer();
    if (!loading) {
      show.value = false;
      return;
    }
    timer = setTimeout(() => {
      show.value = true;
      timer = null;
    }, DELAY_MS);
  },
  { immediate: true }
);

onBeforeUnmount(clearTimer);

const visible = computed(() => props.loading && show.value);
</script>

<template>
  <div v-if="visible" class="loading-line" role="status" aria-live="polite" data-loading-line>
    <span class="loading-spinner" aria-hidden="true"></span>
    <span class="loading-text">{{ label }}</span>
  </div>
</template>

<style scoped>
.loading-line {
  display: flex;
  align-items: center;
  gap: var(--sp-btn-gap);
  min-height: var(--ui-menu-row-h);
  padding: var(--sp-row-pad-y) var(--sp-btn-pad-x);
  color: var(--fg-muted);
  font-family: var(--font-ui);
  font-size: var(--fs-sidebar);
}
.loading-spinner {
  width: var(--fs-statusbar);
  height: var(--fs-statusbar);
  flex: 0 0 auto;
  border: var(--border-w) solid var(--divider-soft);
  border-top-color: var(--fg-secondary);
  border-radius: 50%;
  animation: loading-line-spin var(--dur-spin) linear infinite;
}
.loading-text {
  line-height: var(--lh-sidebar);
}
@keyframes loading-line-spin {
  to { transform: rotate(360deg); }
}
</style>
