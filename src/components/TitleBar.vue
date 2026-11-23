<script setup lang="ts">
import { computed } from "vue";

/* Typora 0.9.x 顶部标题栏（UI-L10）：24px 高、距顶 4px、贯穿编辑区上方。
   顶部菜单为 Tauri 原生菜单（Rust build_menu，7 分组 49 项），由系统菜单栏渲染，
   不在网页内重建（UI-W01：DOM 中顶部工具区元素数 = 0）。CR-26 移除 CR-21 误加的
   DOM 假菜单——它与原生菜单并存且挤在标题栏里，位置错误。
   CR-29 移除自绘的最小化/最大化/关闭按钮：窗口 decorations 保持系统默认，
   Windows 原生标题栏已提供同一组按钮，自绘副本造成两套并存。本标题栏只保留文件名拖拽区。
   证据：window.css #top-titlebar{height:24px;top:4px;position:absolute;left:0;right:0}。 */

const props = defineProps<{
  fileName: string;
  dirty: boolean;
  fullscreen: boolean;
}>();

const titleText = computed(() => `${props.fileName || "无标题"}${props.dirty ? " •" : ""}`);
</script>

<template>
  <header class="title-bar" role="banner">
    <div class="title-drag" data-tauri-drag-region>
      <span class="title-name">{{ titleText }}</span>
    </div>
  </header>
</template>

<style scoped>
.title-bar {
  height: var(--ui-titlebar-h);
  display: flex;
  align-items: center;
  justify-content: space-between;
  background: var(--bg-chrome);
  color: var(--fg-muted);
  font-family: var(--font-ui);
  font-size: 12px;
  user-select: none;
  -webkit-user-select: none;
  /* CR-39（用户反馈「模糊特效删除掉」）：柔和阴影晕染改回 1px 细分界线，清晰不模糊 */
  border-bottom: var(--border-w) solid var(--divider-soft);
  overflow: hidden;
}

.title-drag {
  flex: 1;
  min-width: 0;
  height: 100%;
  display: flex;
  align-items: center;
  gap: 4px;
  padding-left: 6px;
  -webkit-app-region: drag;
  app-region: drag;
}

.title-name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  opacity: 0.85;
}
</style>
