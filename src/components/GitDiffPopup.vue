<script setup lang="ts">
/*
 * CR-45 Git diff 浮层：状态栏 Git 字段点击展开/收起；点外部自动收起。
 * 简约约束（CR-39 延续）：无阴影，1px 细边框 + 淡底色；无头部、无关闭按钮，
 * 关闭路径只有两个——再点状态栏字段 / 点浮层外任意处。
 * 展开时若统计尚未就绪，立即触发一次计算（refreshNow）。
 */
import { onBeforeUnmount, onMounted, ref } from "vue";
import { useGitDiff } from "../composables/useGitDiff";
import GitDiffPanel from "./GitDiffPanel.vue";

const props = defineProps<{
  text: string;   /* 编辑器当前文本（含未保存修改） */
  path: string;   /* 当前文档绝对路径 */
}>();

const emit = defineEmits<{
  (e: "close"): void;
}>();

const { kind, rows, refreshNow } = useGitDiff();
const root = ref<HTMLElement | null>(null);

/* 挂载即确保有结果（状态栏防抖可能尚未跑完） */
void refreshNow(props.text, props.path);

/* 点外部收起：pointerdown 捕获阶段，浮层内部点击不冒泡误关。
   状态栏 Git 字段（.status-git）不在此收起——它的 click 交给 App toggle 翻转，
   否则先关后开会互相打架。 */
function onDocPointerDown(ev: PointerEvent): void {
  const target = ev.target as Element | Node | null;
  if (target instanceof Element && target.closest(".status-git")) return;
  if (root.value && target && !root.value.contains(target)) emit("close");
}

onMounted(() => document.addEventListener("pointerdown", onDocPointerDown, true));
onBeforeUnmount(() => document.removeEventListener("pointerdown", onDocPointerDown, true));
</script>

<template>
  <div ref="root" class="git-diff-popup" data-git-diff-popup role="dialog" aria-label="Git 变更对比">
    <GitDiffPanel :kind="kind" :rows="rows" />
  </div>
</template>

<style scoped>
/* 锚定状态栏右段上方；宽高克制，不遮编辑器主体 */
.git-diff-popup {
  position: fixed;
  right: 12px;
  bottom: calc(var(--ui-statusbar-h) + 8px);
  width: 400px;
  max-width: calc(100vw - 24px);
  height: 45vh;
  min-height: 180px;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  background: var(--bg-chrome);
  border: var(--border-w) solid var(--divider-soft);
  border-radius: var(--radius-control);
  z-index: 60;
}
</style>
