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
  sidebarVisible: boolean;
  focus: boolean;
  typewriter: boolean;
}>();

const emit = defineEmits<{
  (e: "command", id: string): void;
}>();

/* UI-L04 / UI-H04 / UI-W10 / UI-F05：状态栏为单行文档状态区；
   未保存、外部已修改等非阻塞提示一律走状态栏文字，不使用 toast 或模态。

   Typora 0.9.x 底栏（base-control.css #footer{height:50px}）左侧有一组视图开关：
   侧栏 / 源码模式 / 专注 / 打字机，右侧为字数。左侧图标点击走 menu-command，
   复用 App 已有命令分发（view-sidebar / view-source / view-focus / view-typewriter），
   不新增第二套逻辑。相关条目尚未采集真实窗口证据，保持未打勾状态。 */

const statusText = computed(() => {
  let text = props.fileName;
  if (props.dirty) text += "（未保存）";
  if (props.externalChanged) text += "（外部已修改，保存已跳过）";
  if (props.sourceMode) text += " · 源码模式";
  if (props.fullscreen) text += " · 全屏";
  if (props.zoom !== 1) text += ` · ${Math.round(props.zoom * 100)}%`;
  return `${text} · ${props.wordCount} 词`;
});

const tools = computed(() => [
  { id: "view-sidebar", title: "切换侧边栏 (Ctrl+Shift+L)", active: props.sidebarVisible, d: "M2 3h12v10H2z M6 3v10" },
  { id: "view-source", title: "切换源码模式 (Ctrl+/)", active: props.sourceMode, d: "m6 4-3 4 3 4 M10 4l3 4-3 4" },
  { id: "view-focus", title: "专注模式 (Ctrl+Shift+F)", active: props.focus, d: "M8 2.5a5.5 5.5 0 1 0 0 11 5.5 5.5 0 0 0 0-11z M8 5.2a2.8 2.8 0 1 0 0 5.6 2.8 2.8 0 0 0 0-5.6z" },
  { id: "view-typewriter", title: "打字机模式 (Ctrl+Shift+T)", active: props.typewriter, d: "M2 8h3l2-3 2 6 2-3h3" },
]);
</script>

<template>
  <footer class="status-bar" role="contentinfo">
    <div class="status-tools">
      <button
        v-for="tool in tools"
        :key="tool.id"
        class="status-tool"
        :class="{ active: tool.active }"
        :title="tool.title"
        :aria-label="tool.title"
        :aria-pressed="tool.active"
        type="button"
        @click="emit('command', tool.id)"
      >
        <svg viewBox="0 0 16 16" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round">
          <path :d="tool.d" />
        </svg>
      </button>
    </div>
    <span class="status-field">{{ statusText }}</span>
  </footer>
</template>

<style scoped>
.status-bar {
  flex: 0 0 var(--ui-statusbar-h);
  height: var(--ui-statusbar-h);
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0 12px;
  background: var(--bg-chrome);
  border-top: var(--border-w) solid var(--border);
  font-family: var(--font-ui);
  font-size: var(--fs-statusbar);
  color: var(--fg-muted);
  user-select: none;
}

.status-tools {
  display: flex;
  align-items: center;
  gap: 2px;
}

.status-tool {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 26px;
  height: 26px;
  padding: 0;
  border: 0;
  border-radius: var(--radius-control);
  background: transparent;
  color: var(--fg-muted);
  cursor: pointer;
}

.status-tool:hover {
  background: var(--item-hover-bg, rgba(0, 0, 0, 0.06));
  color: var(--fg-primary);
}

.status-tool.active {
  background: var(--item-hover-bg, rgba(0, 0, 0, 0.06));
  color: var(--accent);
}

.status-field {
  white-space: nowrap;
}
</style>
