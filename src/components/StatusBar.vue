<script setup lang="ts">
defineProps<{
  wordCount: number;
}>();
</script>

<template>
  <footer class="status-bar" role="contentinfo">
    <!-- 左侧：视图切换等控件待功能阶段接入，暂不占位 -->
    <span class="status-spacer"></span>
    <span class="status-field">{{ wordCount }} 词</span>
  </footer>
</template>

<style scoped>
.status-bar {
  flex: 0 0 var(--ui-statusbar-h);
  height: var(--ui-statusbar-h);
  display: flex;
  align-items: center;
  padding: 0 12px;
  background: var(--bg-chrome);
  border-top: var(--border-w) solid var(--border);
  font-family: var(--font-ui);
  font-size: var(--fs-statusbar);
  color: var(--fg-muted);
  user-select: none;
}

.status-spacer {
  flex: 1;
}

.status-field {
  white-space: nowrap;
}
</style>
