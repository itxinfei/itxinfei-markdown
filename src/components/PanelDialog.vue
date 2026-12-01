<script setup lang="ts">
/* 辅助面板独立弹窗：链接关系 / 看板从侧栏顶部标签移出后，统一在原生「视图」
   菜单打开。只负责壳与尺寸，内容由调用方插槽提供；Esc 由 App 统一分发。 */
import { computed } from "vue";

const props = withDefaults(
  defineProps<{ open: boolean; title: string; width?: number }>(),
  { width: 780 },
);
const emit = defineEmits<{ close: [] }>();
const boxStyle = computed(() => ({ width: `${props.width}px` }));
</script>

<template>
  <div v-if="open" class="panel-mask" @click.self="emit('close')">
    <section class="panel-dialog" role="dialog" aria-modal="true" :aria-label="title" :style="boxStyle">
      <header class="panel-head">
        <h2 class="panel-title">{{ title }}</h2>
        <button class="panel-close" type="button" aria-label="关闭" @click="emit('close')">
          <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
            <path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" fill="none" />
          </svg>
        </button>
      </header>
      <div class="panel-body">
        <slot />
      </div>
    </section>
  </div>
</template>

<style scoped>
.panel-mask {
  position: fixed;
  inset: 0;
  z-index: 201;
  display: flex;
  align-items: center;
  justify-content: center;
  background: var(--bg-mask);
}
.panel-dialog {
  max-width: calc(100vw - 64px);
  max-height: calc(100vh - 96px);
  display: flex;
  flex-direction: column;
  background: var(--bg-menu);
  border: var(--border-w) solid var(--divider-soft);
  border-radius: var(--radius-modal);
  box-shadow: var(--shadow-modal);
  overflow: hidden;
}
.panel-head {
  flex: 0 0 auto;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: var(--sp-modal-item-pad) var(--sp-modal-gap) var(--sp-modal-item-pad) var(--sp-modal-pad);
  border-bottom: var(--border-w) solid var(--divider-soft);
}
.panel-title {
  margin: 0;
  font-family: var(--font-ui);
  font-size: var(--fs-dialog-title);
  font-weight: var(--fw-semibold);
  color: var(--fg-primary);
}
.panel-close {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 26px;
  height: 26px;
  padding: 0;
  border: none;
  border-radius: var(--radius-modal-btn);
  background: transparent;
  color: var(--fg-muted);
  cursor: pointer;
}
.panel-close:hover {
  color: var(--fg-primary);
  background: var(--bg-sidebar-hover);
}
.panel-body {
  flex: 1 1 auto;
  min-height: 0;
  height: 620px;
  max-height: 70vh;
  overflow: auto;
  font-family: var(--font-ui);
  font-size: var(--fs-sidebar);
  color: var(--fg-primary);
}
</style>
