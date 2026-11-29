<script setup lang="ts">
/*
 * P-03 Git 面板：在 CR-45 只读 diff 浮层上增加仓库操作。
 * - 状态区：分支 / 上游 / ahead-behind / 更改列表；
 * - 写操作：逐文件暂存、全部暂存、填写说明后提交、--ff-only 拉取、推送；
 * - 提交只提交已暂存内容，不自动 stage；失败原因原样展示；
 * - 保留当前文件 vs HEAD 的 diff，仍由 useGitDiff 共享 store 计算。
 */
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { useGitDiff } from "../composables/useGitDiff";
import { useGitRepo } from "../composables/useGitRepo";
import GitDiffPanel from "./GitDiffPanel.vue";

const props = defineProps<{
  text: string;   /* 编辑器当前文本（含未保存修改） */
  path: string;   /* 当前文档绝对路径 */
}>();

const emit = defineEmits<{
  (e: "close"): void;
}>();

const { kind, rows, refreshNow } = useGitDiff();
const { state, busy, message, notice, error, refresh, stage, stageAll, commit, pull, push } =
  useGitRepo();
const root = ref<HTMLElement | null>(null);

const isRepo = computed(() => !!state.value.repo_root && !state.value.error);
const stagedCount = computed(() => state.value.staged_count);
const changedCount = computed(() => state.value.entries.length);
const statusText = computed(() => {
  const raw = error.value || state.value.error || "";
  if (raw === "not-repo") return "当前文件夹不是 Git 仓库";
  if (raw === "no-git") return "未检测到 Git";
  if (raw === "not-file") return "当前文档尚未保存";
  if (raw === "timeout") return "Git 操作超时";
  if (raw === "error") return "读取 Git 状态失败";
  return raw;
});
const canCommit = computed(
  () => isRepo.value && stagedCount.value > 0 && message.value.trim().length > 0 && !busy.value,
);
const upstreamText = computed(() => {
  if (!state.value.upstream) return "未设置上游";
  const parts: string[] = [];
  if (state.value.ahead > 0) parts.push(`↑${state.value.ahead}`);
  if (state.value.behind > 0) parts.push(`↓${state.value.behind}`);
  return parts.length > 0 ? `${state.value.upstream} ${parts.join(" ")}` : state.value.upstream;
});

function statusLabel(code: string, untracked: boolean): string {
  if (untracked) return "未跟踪";
  const trim = code.trim();
  if (trim === "M") return "修改";
  if (trim === "A") return "新增";
  if (trim === "D") return "删除";
  if (trim === "R") return "重命名";
  if (trim === "C") return "复制";
  return trim || "·";
}

async function refreshPanel(): Promise<void> {
  await refresh(props.path);
  await refreshNow(props.text, props.path);
}

async function stageOne(path: string): Promise<void> {
  await stage([path]);
  await refreshNow(props.text, props.path);
}

async function stageEverything(): Promise<void> {
  await stageAll();
  await refreshNow(props.text, props.path);
}

async function submit(): Promise<void> {
  await commit();
  await refreshNow(props.text, props.path);
}

async function pullRemote(): Promise<void> {
  await pull();
  await refreshNow(props.text, props.path);
}

async function pushRemote(): Promise<void> {
  await push();
  await refreshNow(props.text, props.path);
}

/* 挂载即确保有结果（状态栏防抖可能尚未跑完） */
void refreshPanel();
watch(() => props.path, () => { void refreshPanel(); });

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
  <div ref="root" class="git-panel" data-git-panel role="dialog" aria-label="Git 面板">
    <header class="git-head">
      <div class="git-identity">
        <span class="git-branch">{{ state.branch || "Git" }}</span>
        <span class="git-upstream">{{ upstreamText }}</span>
      </div>
      <button class="git-mini" :disabled="busy" title="刷新 Git 状态" data-git-refresh @click="refreshPanel">
        刷新
      </button>
    </header>

    <div v-if="!isRepo" class="git-empty-state" data-git-empty>
      {{ statusText }}
    </div>

    <template v-else>
      <section class="git-changes" aria-label="工作区更改">
        <div class="git-section-head">
          <span>更改 {{ changedCount }}</span>
          <button
            class="git-mini"
            :disabled="busy || changedCount === 0"
            data-git-stage-all
            @click="stageEverything"
          >全部暂存</button>
        </div>
        <div v-if="changedCount === 0" class="git-empty">工作区干净</div>
        <ul v-else class="git-list">
          <li v-for="entry in state.entries" :key="entry.path" class="git-item">
            <span class="git-code" :title="entry.code">{{ statusLabel(entry.code, entry.untracked) }}</span>
            <span class="git-path" :title="entry.path">{{ entry.path }}</span>
            <span v-if="entry.staged" class="git-tag">已暂存</span>
            <button
              v-else
              class="git-mini"
              :disabled="busy"
              :data-git-stage="entry.path"
              @click="stageOne(entry.path)"
            >暂存</button>
          </li>
        </ul>
      </section>

      <div class="git-commit-row">
        <input
          v-model="message"
          class="git-message"
          type="text"
          maxlength="200"
          placeholder="提交说明（只提交已暂存内容）"
          data-git-message
          :disabled="busy"
          @keyup.enter="canCommit && submit()"
        />
        <button
          class="git-primary"
          :disabled="!canCommit"
          data-git-commit
          @click="submit"
        >提交</button>
      </div>

      <div class="git-actions">
        <button class="git-mini" :disabled="busy" data-git-pull @click="pullRemote">拉取</button>
        <button class="git-mini" :disabled="busy" data-git-push @click="pushRemote">推送</button>
        <span class="git-staged">已暂存 {{ stagedCount }}</span>
      </div>

      <div v-if="statusText || notice" class="git-notice" :class="{ 'is-error': !!statusText }" data-git-notice>
        {{ statusText || notice }}
      </div>

      <section class="git-diff-section">
        <div class="git-section-head">
          <span>当前文件对比</span>
          <span class="git-hint">对比 HEAD</span>
        </div>
        <GitDiffPanel :kind="kind" :rows="rows" />
      </section>
    </template>
  </div>
</template>

<style scoped>
.git-panel {
  position: fixed;
  right: var(--sp-actions-pad-x);
  bottom: calc(var(--ui-statusbar-h) + var(--sp-btn-gap));
  width: 480px;
  max-width: calc(100vw - var(--sp-actions-pad-x) * 2);
  height: 66vh;
  min-height: calc(var(--ui-control-h) * 10);
  display: flex;
  flex-direction: column;
  overflow: hidden;
  background: var(--bg-chrome);
  border: var(--border-w) solid var(--divider-soft);
  border-radius: var(--radius-panel);
  z-index: 60;
}

.git-head,
.git-section-head,
.git-actions,
.git-commit-row {
  display: flex;
  align-items: center;
  gap: var(--sp-btn-gap);
  padding: var(--sp-panel-pad-y) var(--sp-actions-pad-x);
  border-bottom: var(--border-w) solid var(--divider-soft);
  font-family: var(--font-ui);
  font-size: var(--fs-sidebar);
}

.git-head { justify-content: space-between; }
.git-section-head { justify-content: space-between; border-bottom: 0; }
.git-identity { display: flex; align-items: center; gap: var(--sp-btn-gap); min-width: 0; }
.git-branch { font-weight: 700; color: var(--fg-primary); }
.git-upstream,
.git-hint,
.git-staged { color: var(--fg-secondary); font-size: var(--fs-statusbar); }
.git-upstream { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

.git-changes {
  flex: 0 1 auto;
  min-height: 0;
  max-height: calc(var(--ui-control-h) * 5);
  overflow: auto;
  border-bottom: var(--border-w) solid var(--divider-soft);
}

.git-list { margin: 0; padding: 0; list-style: none; }
.git-item {
  display: flex;
  align-items: center;
  gap: var(--sp-btn-gap);
  min-height: var(--ui-control-h);
  padding: 0 var(--sp-actions-pad-x);
}
.git-item:hover { background: var(--bg-sidebar-hover); }
.git-code {
  flex: 0 0 auto;
  min-width: calc(var(--sp-btn-pad-x) * 3);
  color: var(--fg-selected);
  font-size: var(--fs-statusbar);
}
.git-path {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--fg-primary);
}
.git-tag { color: var(--fg-selected); font-size: var(--fs-statusbar); }

.git-commit-row { border-bottom: 0; }
.git-message {
  flex: 1;
  min-width: 0;
  height: var(--ui-control-h);
  padding: 0 var(--sp-btn-pad-x);
  color: var(--fg-primary);
  background: var(--bg-app);
  border: var(--border-w) solid var(--divider-soft);
  border-radius: var(--radius-control);
  font: inherit;
}
.git-message::placeholder { color: var(--fg-secondary); }
.git-message:focus { outline: var(--focus-ring); outline-offset: 1px; }

.git-primary {
  flex: 0 0 auto;
  height: var(--ui-control-h);
  padding: 0 var(--sp-btn-pad-x);
  color: var(--bg-app);
  background: var(--accent);
  border: 0;
  border-radius: var(--radius-control);
  font: inherit;
  cursor: pointer;
}
.git-primary:disabled,
.git-mini:disabled { opacity: 0.5; cursor: default; }

.git-actions { border-top: var(--border-w) solid var(--divider-soft); border-bottom: 0; }
.git-mini {
  flex: 0 0 auto;
  height: var(--ui-control-h);
  padding: 0 var(--sp-btn-pad-x);
  color: var(--fg-primary);
  background: transparent;
  border: var(--border-w) solid var(--divider-soft);
  border-radius: var(--radius-control);
  font: inherit;
  cursor: pointer;
}
.git-mini:hover:not(:disabled) { background: var(--bg-sidebar-hover); }

.git-notice {
  padding: var(--sp-panel-pad-y) var(--sp-actions-pad-x);
  color: var(--fg-secondary);
  border-bottom: var(--border-w) solid var(--divider-soft);
  font-size: var(--fs-statusbar);
  white-space: pre-wrap;
}
.git-notice.is-error { color: var(--danger); }

.git-diff-section {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
}
.git-diff-section :deep(.git-diff-panel) { flex: 1; min-height: 0; }

.git-empty,
.git-empty-state {
  padding: var(--sp-actions-pad-x);
  color: var(--fg-secondary);
  font-family: var(--font-ui);
  font-size: var(--fs-sidebar);
}
</style>
