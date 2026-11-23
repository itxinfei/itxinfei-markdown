<script setup lang="ts">
/*
 * CR-44 Git diff 视图（v1.3 简约稿）：
 * - 顶部一行轻提示；正文只有三种行样式（上下文无底色 / 删除淡红 / 新增淡绿）；
 * - 空态收敛为三种：不是 Git 仓库 / 未检测到 Git / 文件过大跳过；
 * - 未跟踪文件或仓库无 HEAD → 旧文本为空 → 整篇显示为新增；
 * - 内容一律作为文本节点渲染（XSS 面与 CR-42 同口径）。
 */
import { computed, watch } from "vue";
import { useGitDiff } from "../composables/useGitDiff";

const props = defineProps<{
  active: boolean;      /* Git 标签是否在前台（不可见时零开销） */
  text: string;         /* 编辑器当前文本（含未保存修改） */
  path: string;         /* 当前文档绝对路径 */
}>();

const { kind, rows, refresh, scheduleRefresh, reset } = useGitDiff();

/* 打开标签 / 切换文档时拉取；标签不可见时重置（不计算） */
watch(
  () => [props.active, props.path] as const,
  ([active]) => {
    if (!active) { reset(); return; }
    void refresh(props.text, props.path);
  },
  { immediate: true },
);

/* 编辑器变更防抖 1s 重算（仅当标签可见时） */
watch(
  () => props.text,
  () => {
    if (!props.active) return;
    scheduleRefresh(props.text, props.path);
  },
);

const hintText = computed(() => {
  if (kind.value === "ok" || kind.value === "empty" || kind.value === "rewritten") {
    return "对比上次提交 · 含未保存修改";
  }
  return "";
});

const emptyText = computed(() => {
  switch (kind.value) {
    case "not-repo": return "当前文件夹不是 Git 仓库";
    case "no-git": return "未检测到 Git";
    case "too-large": return "文件过大，已跳过对比";
    case "loading": return "正在对比…";
    case "error": return "对比失败";
    default: return "";
  }
});
</script>

<template>
  <div class="git-diff-panel" data-git-diff>
    <div v-if="hintText" class="diff-hint">{{ hintText }}</div>
    <div v-if="emptyText" class="diff-empty">{{ emptyText }}</div>
    <div v-else-if="rows.length > 0" class="diff-body">
      <div
        v-for="(row, i) in rows"
        :key="i"
        class="diff-row"
        :class="`is-${row.type}`"
      >{{ row.text }}</div>
    </div>
    <div v-else-if="kind === 'ok'" class="diff-empty">与上次提交一致</div>
  </div>
</template>

<style scoped>
.git-diff-panel {
  height: 100%;
  display: flex;
  flex-direction: column;
  font-family: var(--font-ui);
  font-size: var(--fs-sidebar);
  color: var(--fg-primary);
  background: var(--bg-chrome);
}

/* v1.3：顶部一行轻提示，无 hash 无时间 */
.diff-hint {
  flex: 0 0 auto;
  padding: var(--sp-actions-pad-x);
  color: var(--fg-secondary);
  border-bottom: var(--border-w) solid var(--divider-soft);
}

.diff-body {
  flex: 1;
  min-height: 0;
  overflow: auto;
  font-family: var(--font-mono);
  line-height: var(--lh-code);
}

/* 只有三种行样式（v1.3 简约稿） */
.diff-row {
  padding: 0 var(--sp-actions-pad-x);
  white-space: pre-wrap;
  word-break: break-all;
}
.diff-row.is-del { background: var(--diff-del-bg); }
.diff-row.is-add { background: var(--diff-add-bg); }
.diff-row.is-context { background: transparent; }

.diff-empty {
  padding: var(--sp-actions-pad-x);
  color: var(--fg-secondary);
}
</style>
