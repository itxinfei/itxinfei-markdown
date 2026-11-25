<template>
  <div v-if="open" class="recovery-mask" data-recovery-mask>
    <div class="recovery-card" role="dialog" aria-modal="true" aria-labelledby="recovery-title" data-recovery-panel>
      <h2 id="recovery-title" class="recovery-title">发现未保存的编辑内容</h2>
      <p class="recovery-desc">
        上次编辑异常结束（编辑器进程崩溃），下面这些内容没有写进磁盘。恢复只把内容放回编辑器，
        <strong>不会自动写盘</strong>；需要时再手动保存。
      </p>
      <ul class="recovery-list">
        <li v-for="draft in drafts" :key="draft.docId" class="recovery-item" :data-draft-id="draft.docId">
          <div class="recovery-head">
            <span class="recovery-name" :title="draft.path">{{ draft.fileName }}</span>
            <span class="recovery-meta">
              {{ draft.chars }} 字 · {{ ageText(draft.ageMs) }} · 磁盘版本{{ draft.diskChanged ? "已变更" : "未变" }}
            </span>
          </div>
          <div class="recovery-actions">
            <button class="recovery-action is-primary" type="button" data-recovery="restore" @click="emit('restore', draft.docId)">
              恢复草稿
            </button>
            <button class="recovery-action" type="button" data-recovery="disk" @click="emit('use-disk', draft.docId)">
              用磁盘版本
            </button>
            <button class="recovery-action is-danger" type="button" data-recovery="discard" @click="emit('discard', draft.docId)">
              丢弃草稿
            </button>
          </div>
        </li>
      </ul>
      <div class="recovery-footer">
        <button class="recovery-cancel" type="button" data-recovery="later" @click="emit('later')">稍后决定</button>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import type { DraftMeta } from "../composables/useDraft";

defineProps<{
  open: boolean;
  drafts: (DraftMeta & { diskChanged?: boolean })[];
}>();

const emit = defineEmits<{
  (e: "restore", docId: string): void;
  (e: "use-disk", docId: string): void;
  (e: "discard", docId: string): void;
  (e: "later"): void;
}>();

/** 草稿年龄只用分钟/小时/天表达，不显示绝对时间（避免时区与时钟差干扰）。 */
function ageText(ageMs: number): string {
  const minutes = Math.max(1, Math.round(ageMs / 60_000));
  if (minutes < 60) return `${minutes} 分钟前`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} 小时前`;
  return `${Math.round(hours / 24)} 天前`;
}
</script>

<style scoped>
/* CR-62 / S-06：崩溃恢复面板。与 ConflictDialog 同一族（遮罩 + 卡片），
   尺寸按内容自适应，条目多时列表内部滚动，卡片不溢出窗口。 */
.recovery-mask {
  position: fixed;
  inset: 0;
  z-index: 220;
  display: flex;
  align-items: center;
  justify-content: center;
  background: var(--bg-mask);
}
.recovery-card {
  width: 560px;
  max-width: calc(100vw - 64px);
  max-height: calc(100vh - 96px);
  display: flex;
  flex-direction: column;
  padding: var(--sp-btn-pad-x);
  background: var(--bg-menu);
  border: var(--border-w) solid var(--border);
  border-radius: var(--radius-panel);
  box-shadow: var(--shadow-float);
  font-family: var(--font-ui);
  color: var(--fg-primary);
}
.recovery-title {
  margin: 0;
  font-size: var(--fs-menu);
  font-weight: var(--fw-semibold);
}
.recovery-desc {
  margin: var(--sp-panel-pad-y) 0 var(--sp-btn-gap);
  color: var(--fg-secondary);
  font-size: var(--fs-statusbar);
  line-height: var(--lh-sidebar);
}
.recovery-list {
  margin: 0;
  padding: 0;
  list-style: none;
  overflow-y: auto;
}
.recovery-item {
  padding: var(--sp-row-pad-y) 0;
  border-top: var(--border-w) solid var(--border);
}
.recovery-head {
  display: flex;
  flex-direction: column;
  gap: var(--sp-row-pad-y);
  margin-bottom: var(--sp-row-pad-y);
}
.recovery-name {
  font-weight: var(--fw-semibold);
  font-size: var(--fs-menu);
}
.recovery-meta {
  color: var(--fg-secondary);
  font-size: var(--fs-statusbar);
}
.recovery-actions {
  display: flex;
  gap: var(--sp-btn-gap);
}
.recovery-action {
  padding: var(--sp-row-pad-y) var(--sp-btn-pad-x);
  border: var(--border-w) solid var(--border);
  border-radius: var(--radius-control);
  background: var(--bg-chrome);
  color: var(--fg-primary);
  font: inherit;
  font-size: var(--fs-statusbar);
  cursor: pointer;
  transition: background-color var(--dur-hover), border-color var(--dur-hover);
}
.recovery-action:hover {
  background: var(--bg-menu-hover);
}
.recovery-action.is-primary {
  border-color: var(--accent);
}
.recovery-action.is-danger {
  border-color: var(--alert-caution);
}
.recovery-footer {
  display: flex;
  justify-content: flex-end;
  margin-top: var(--sp-btn-gap);
}
.recovery-cancel {
  padding: var(--sp-row-pad-y) var(--sp-btn-pad-x);
  border: none;
  border-radius: var(--radius-control);
  background: transparent;
  color: var(--fg-secondary);
  font: inherit;
  cursor: pointer;
}
.recovery-cancel:hover {
  color: var(--fg-primary);
  background: var(--bg-menu-hover);
}
</style>
