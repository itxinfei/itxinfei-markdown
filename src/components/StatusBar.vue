<script setup lang="ts">
import { computed } from "vue";

const props = defineProps<{
  wordCount: number;
  fileName: string;
  dirty: boolean;
  externalChanged: boolean;
  zoom: number;
  sourceMode: boolean;
  fullscreen: boolean;
}>();

/* UI-L04 / UI-H04 / UI-W10 / UI-F05：状态栏为单行文档状态区；
   未保存、外部已修改等非阻塞提示一律走状态栏文字，不使用 toast 或模态。
   字段集合与 UI-L04 白名单尚未实测对照，相关条目保持未打勾状态。 */

/* 状态文本统一在 computed 里拼接，避免模板换行缩进渲染成多余空白。 */
const statusText = computed(() => {
  let text = props.fileName;
  if (props.dirty) text += "（未保存）";
  if (props.externalChanged) text += "（外部已修改，保存已跳过）";
  if (props.sourceMode) text += " · 源码模式";
  if (props.fullscreen) text += " · 全屏";
  if (props.zoom !== 1) text += ` · ${Math.round(props.zoom * 100)}%`;
  return `${text} · ${props.wordCount} 词`;
});
</script>

<template>
  <footer class="status-bar" role="contentinfo">
    <!-- 左侧：视图切换等控件待功能阶段接入，暂不占位 -->
    <span class="status-spacer"></span>
    <span class="status-field">{{ statusText }}</span>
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
