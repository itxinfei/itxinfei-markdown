<template>
  <div v-if="open" class="recovery-mask" data-recovery-mask>
    <div class="recovery-card" role="dialog" aria-modal="true" aria-labelledby="recovery-title" data-recovery-panel>
      <header class="recovery-head">
        <span class="recovery-icon" aria-hidden="true">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
            <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
            <path d="M14 2v6h6" />
            <path d="M12 18v-6" />
            <path d="M9 15l3 3 3-3" />
          </svg>
        </span>
        <div class="recovery-heading">
          <h2 id="recovery-title" class="recovery-title">发现未保存的编辑内容</h2>
          <p class="recovery-desc">
            上次编辑异常结束，下面这些内容没有写进磁盘。恢复只把内容放回编辑器，<strong>不会自动写盘</strong>；需要时再手动保存。
          </p>
        </div>
      </header>
      <ul class="recovery-list">
        <li v-for="draft in drafts" :key="draft.docId" class="recovery-item" :data-draft-id="draft.docId">
          <div class="recovery-info">
            <span class="recovery-name" :title="draft.path">{{ draft.fileName }}</span>
            <span class="recovery-meta">
              <span class="recovery-meta-text">
                {{ draft.chars }} 字 · {{ ageText(draft.ageMs) }} · 磁盘版本{{ draft.diskChanged ? "已变更" : "未变" }}
              </span>
            </span>
          </div>
          <div class="recovery-side">
            <button class="recovery-discard" type="button" data-recovery="discard" @click="emit('discard', draft.docId)">
              丢弃
            </button>
            <button class="recovery-action" type="button" data-recovery="disk" @click="emit('use-disk', draft.docId)">
              用磁盘版本
            </button>
            <button class="recovery-action is-primary" type="button" data-recovery="restore" @click="emit('restore', draft.docId)">
              恢复草稿
            </button>
          </div>
        </li>
      </ul>
      <footer class="recovery-footer">
        <button class="recovery-quiet" type="button" data-recovery="later" @click="emit('later')">稍后决定</button>
      </footer>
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
/* CR-67 方案 B「现代卡片」重做：图标头部 + 草稿信息卡 + 右侧主按钮。
   CR-69 按钮分级：卡上只留一个视觉重点（主按钮「恢复草稿」），
   丢弃降级为元信息行内的红色文字链接；页脚两个动作均弱化。
   CR-62 / S-06 的业务行为与 data-* 钩子不变，只改视觉层。 */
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
  width: var(--ui-modal-w-default);
  max-width: calc(100vw - 64px);
  max-height: calc(100vh - 96px);
  display: flex;
  flex-direction: column;
  padding: var(--sp-modal-pad);
  background: var(--bg-menu);
  border: var(--border-w) solid var(--divider-soft);
  border-radius: var(--radius-modal);
  box-shadow: var(--shadow-modal);
  font-family: var(--font-ui);
  color: var(--fg-primary);
}
.recovery-head {
  display: flex;
  align-items: flex-start;
  gap: var(--sp-modal-gap);
}
.recovery-icon {
  flex: 0 0 auto;
  width: var(--ui-modal-icon);
  height: var(--ui-modal-icon);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: var(--bg-selected);
  border-radius: var(--radius-panel);
  color: var(--fg-selected);
}
.recovery-icon svg {
  width: var(--icon-modal);
  height: var(--icon-modal);
}
.recovery-heading {
  min-width: 0;
}
.recovery-title {
  margin: 0;
  font-size: var(--fs-dialog-title);
  font-weight: var(--fw-semibold);
  line-height: var(--lh-heading);
}
.recovery-desc {
  margin: var(--sp-btn-gap) 0 0;
  color: var(--fg-secondary);
  font-size: var(--fs-statusbar);
  line-height: var(--lh-sidebar);
}
.recovery-list {
  margin: var(--sp-modal-gap) 0 0;
  padding: 0;
  list-style: none;
  overflow-y: auto;
  min-height: 0;
  display: flex;
  flex-direction: column;
  gap: var(--sp-btn-gap);
}
/* CR-70：草稿信息卡与冲突弹窗「推荐卡」同语言——--bg-selected 浅蓝底 +
   --fg-selected 强调描边，整卡即视觉重点（用户 2026-11-25 选定第二张风格）。 */
.recovery-item {
  display: flex;
  align-items: center;
  gap: var(--sp-modal-gap);
  padding: var(--sp-modal-item-pad);
  background: var(--bg-selected);
  border: var(--border-w) solid var(--fg-selected);
  border-radius: var(--radius-panel);
}
.recovery-info {
  flex: 1 1 auto;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: var(--sp-btn-gap);
}
.recovery-name {
  font-weight: var(--fw-semibold);
  font-size: var(--fs-menu);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.recovery-meta {
  display: flex;
  align-items: center;
  gap: var(--sp-btn-gap);
  color: var(--fg-muted);
  font-size: var(--fs-statusbar);
}
.recovery-meta-text {
  min-width: 0;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
/* CR-69 弱化破坏性动作：丢弃降级为红色文字链接（无描边无底色），
   视觉唯一重点是主按钮「恢复草稿」；data-recovery 钩子不变。
   CR-71 与主按钮同处一个横向动作组、垂直居中，落在同一条水平线上。 */
.recovery-discard {
  flex: 0 0 auto;
  padding: 0;
  border: none;
  background: transparent;
  color: var(--alert-caution);
  font-family: inherit;
  font-size: var(--fs-statusbar);
  line-height: 1;
  cursor: pointer;
}
.recovery-discard:hover {
  text-decoration: underline;
}
/* CR-71 动作组横排 + 垂直居中：丢弃文字与恢复按钮基线一致。 */
.recovery-side {
  flex: 0 0 auto;
  display: flex;
  flex-direction: row;
  align-items: center;
  gap: var(--sp-modal-gap);
}
.recovery-action {
  height: var(--ui-modal-btn-h);
  padding: 0 var(--sp-modal-item-pad);
  border: var(--border-w) solid var(--border);
  border-radius: var(--radius-modal-btn);
  background: var(--bg-menu);
  color: var(--fg-primary);
  font-family: inherit;
  font-size: var(--fs-statusbar);
  min-width: 84px;
  cursor: pointer;
  transition: background-color var(--dur-hover), border-color var(--dur-hover);
}
.recovery-action:hover {
  background: var(--bg-menu-hover);
}
/* primary 保持强调底，hover 不改底色，避免 --fg-on-accent 白字落在浅底上。 */
.recovery-action.is-primary {
  background: var(--accent);
  border-color: var(--accent);
  color: var(--fg-on-accent);
  font-weight: var(--fw-semibold);
}
.recovery-action.is-primary:hover {
  background: var(--accent);
}
.recovery-footer {
  display: flex;
  justify-content: flex-end;
  align-items: center;
  gap: var(--sp-btn-gap);
  margin-top: var(--sp-modal-gap);
}
.recovery-quiet {
  height: var(--ui-modal-btn-h);
  padding: 0 var(--sp-modal-item-pad);
  border: none;
  border-radius: var(--radius-modal-btn);
  background: transparent;
  color: var(--fg-secondary);
  font-family: inherit;
  font-size: var(--fs-statusbar);
  cursor: pointer;
  transition: color var(--dur-hover), background-color var(--dur-hover);
}
.recovery-quiet:hover {
  color: var(--fg-primary);
  background: var(--bg-menu-hover);
}
</style>
