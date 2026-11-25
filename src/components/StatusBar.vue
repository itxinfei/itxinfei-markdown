<script setup lang="ts">
/*
 * UI-L04 / UI-H04 / UI-W10 / UI-F05 / T-057：状态栏为单行文档状态区；
 * 操作反馈、未保存、外部变更等非阻塞提示一律走状态栏文字，不用弹窗。
 * 统计口径可点击循环切换（字数 / 字符 / 行数 / 阅读时长），与导出内容同源。
 * 字段集合与 UI-L04 白名单尚未实测对照，相关条目保持未打勾状态。
 */
import { computed, ref } from "vue";

const props = defineProps<{
  content: string;
  fileName: string;
  dirty: boolean;
  externalChanged: boolean;
  zoom: number;
  sourceMode: boolean;
  fullscreen: boolean;
  notice: string;
}>();

type StatMode = "words" | "chars" | "lines" | "reading";
const MODES: StatMode[] = ["words", "chars", "lines", "reading"];
const modeIndex = ref(0);

function countWords(md: string): number {
  const cjk = (md.match(/[一-鿿㐀-䶿]/g) || []).length;
  const words = (md.match(/[A-Za-z0-9]+(?:['-][A-Za-z0-9]+)*/g) || []).length;
  return cjk + words;
}

const stats = computed<Record<StatMode, string>>(() => {
  const md = props.content;
  const words = countWords(md);
  const chars = md.replace(/\s/g, "").length;
  const lines = md ? md.split(/\r\n|\r|\n/).length : 0;
  const minutes = Math.max(1, Math.ceil(words / 300));
  return {
    words: `${words} 词`,
    chars: `${chars} 字符`,
    lines: `${lines} 行`,
    reading: `约 ${minutes} 分钟`,
  };
});

const statText = computed(() => stats.value[MODES[modeIndex.value]]);
function cycleStat(): void {
  modeIndex.value = (modeIndex.value + 1) % MODES.length;
}

const statusText = computed(() => {
  let text = props.fileName;
  if (props.dirty) text += "（未保存）";
  if (props.externalChanged) text += "（外部已修改，保存已跳过）";
  if (props.sourceMode) text += " · 源码模式";
  if (props.fullscreen) text += " · 全屏";
  if (props.zoom !== 1) text += ` · ${Math.round(props.zoom * 100)}%`;
  return text;
});
</script>

<template>
  <footer class="status-bar" role="contentinfo">
    <span class="status-notice">{{ notice }}</span>
    <span class="status-spacer"></span>
    <span class="status-field">{{ statusText }}</span>
    <button type="button" class="status-stat" title="点击切换统计口径" @click="cycleStat">
      {{ statText }}
    </button>
  </footer>
</template>

<style scoped>
.status-bar {
  flex: 0 0 var(--ui-statusbar-h);
  height: var(--ui-statusbar-h);
  display: flex;
  align-items: center;
  gap: var(--sp-btn-pad-x);
  padding: 0 12px;
  background: var(--bg-chrome);
  border-top: var(--border-w) solid var(--border);
  font-family: var(--font-ui);
  font-size: var(--fs-statusbar);
  color: var(--fg-muted);
  user-select: none;
}

.status-notice {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--fg-secondary);
}

.status-spacer {
  flex: 1;
}

.status-field {
  white-space: nowrap;
}

.status-stat {
  height: var(--ui-control-h);
  padding: 0 var(--sp-btn-gap);
  border: var(--border-w) solid transparent;
  border-radius: var(--radius-control);
  background: transparent;
  color: var(--fg-secondary);
  font-family: var(--font-ui);
  font-size: var(--fs-statusbar);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
  cursor: pointer;
}
.status-stat:hover {
  background: var(--bg-sidebar-hover);
  color: var(--fg-primary);
}
</style>
