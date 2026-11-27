<template>
  <div v-if="open" class="recovery-mask" data-recovery-mask>
    <div
      class="recovery-card"
      role="dialog"
      aria-modal="true"
      aria-labelledby="recovery-title"
      aria-describedby="recovery-desc"
      data-recovery-panel
    >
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
          <p id="recovery-desc" class="recovery-desc">
            上次编辑异常结束，以下内容没有写进磁盘。恢复只把内容放回编辑器，<strong>不会自动写盘</strong>；需要时再手动保存。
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
            <!-- 多草稿时页脚无法确定作用于哪一卡，逐卡给低权重文字入口；单草稿仍按原型收进页脚。 -->
            <button
              v-if="drafts.length > 1"
              class="recovery-disk-inline"
              type="button"
              data-recovery="disk"
              @click="emit('use-disk', draft.docId)"
            >
              用磁盘版本
            </button>
          </div>
          <div class="recovery-side">
            <button class="recovery-action is-primary" type="button" data-recovery="restore" @click="emit('restore', draft.docId)">
              恢复草稿
            </button>
            <button class="recovery-action is-danger" type="button" data-recovery="discard" @click="emit('discard', draft.docId)">
              丢弃
            </button>
          </div>
        </li>
      </ul>
      <footer class="recovery-footer">
        <button
          v-if="drafts.length === 1"
          class="recovery-ghost"
          type="button"
          data-recovery="disk"
          @click="emit('use-disk', drafts[0].docId)"
        >
          用磁盘版本
        </button>
        <button class="recovery-ghost" type="button" data-recovery="later" @click="emit('later')">稍后决定</button>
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
/* 按 docs/design/modal-restyle-proposal.html 方案 B「现代卡片」落地：
   图标头部 → 草稿信息卡（名称/元信息上下排 + 竖排动作）→ 页脚弱化动作。
   业务行为与 data-* 钩子沿用 CR-62/S-06（data-recovery 四值不变），本文件只改视觉层。 */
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
  font-weight: var(--fw-heading);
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
/* 条目信息卡：--bg-chrome 浅底 + 柔和描边（方案 B 原型口径）。 */
.recovery-item {
  display: flex;
  align-items: center;
  gap: var(--sp-modal-gap);
  padding: var(--sp-modal-item-pad);
  background: var(--bg-chrome);
  border: var(--border-w) solid var(--divider-soft);
  border-radius: var(--radius-panel);
}
.recovery-info {
  flex: 1 1 auto;
  min-width: 0;
  display: flex;
  flex-direction: column;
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
  margin-top: var(--sp-file-name-margin-y);
  color: var(--fg-muted);
  font-size: var(--fs-statusbar);
}
.recovery-meta-text {
  min-width: 0;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
/* 多草稿兜底入口：元信息下方独立一行文字按钮，权重低于卡上两个动作。 */
.recovery-disk-inline {
  align-self: flex-start;
  margin-top: var(--sp-file-name-margin-y);
  padding: 0;
  border: none;
  background: transparent;
  color: var(--fg-secondary);
  font-family: inherit;
  font-size: var(--fs-statusbar);
  line-height: var(--lh-sidebar);
  cursor: pointer;
  /* 常驻细下划线：与元信息正文区分，明确是可点的动作而不是句子结尾。 */
  text-decoration: underline;
  text-underline-offset: 2px;
}
.recovery-disk-inline:hover {
  color: var(--fg-primary);
  text-decoration: underline;
}
/* 动作竖排贴卡右缘：flex-column 默认 stretch → 两个按钮等宽，无需裸 min-width。 */
.recovery-side {
  flex: 0 0 auto;
  display: flex;
  flex-direction: column;
  gap: var(--sp-btn-gap);
}
.recovery-action {
  height: var(--ui-modal-btn-h);
  padding: 0 var(--sp-modal-gap);
  border: var(--border-w) solid var(--border);
  border-radius: var(--radius-modal-btn);
  background: var(--bg-menu);
  color: var(--fg-primary);
  font-family: inherit;
  font-size: var(--fs-statusbar);
  white-space: nowrap;
  cursor: pointer;
  transition: background-color var(--dur-hover), border-color var(--dur-hover);
}
.recovery-action:hover {
  background: var(--bg-menu-hover);
}
/* 唯一视觉重点：主按钮实心强调底，hover 不改底色（避免 --fg-on-accent 落在浅底）。 */
.recovery-action.is-primary {
  background: var(--accent);
  border-color: var(--accent);
  color: var(--fg-on-accent);
  font-weight: var(--fw-semibold);
}
.recovery-action.is-primary:hover {
  background: var(--accent);
}
/* 破坏性动作：透明底 + 警示红描边（方案 B 原型口径），不与实心主按钮同级抢眼。 */
.recovery-action.is-danger {
  background: transparent;
  border-color: var(--alert-caution);
  color: var(--alert-caution);
}
.recovery-action.is-danger:hover {
  background: var(--bg-menu-hover);
}
.recovery-action:focus-visible,
.recovery-ghost:focus-visible,
.recovery-disk-inline:focus-visible {
  outline: var(--focus-ring);
  outline-offset: 2px;
}
.recovery-footer {
  display: flex;
  justify-content: flex-end;
  align-items: center;
  gap: var(--sp-btn-gap);
  margin-top: var(--sp-modal-gap);
}
/* 页脚弱化档：低风险动作（用磁盘版本 / 稍后决定）无描边无底色。 */
.recovery-ghost {
  height: var(--ui-modal-btn-h);
  padding: 0 var(--sp-modal-gap);
  border: none;
  border-radius: var(--radius-modal-btn);
  background: transparent;
  color: var(--fg-secondary);
  font-family: inherit;
  font-size: var(--fs-statusbar);
  cursor: pointer;
  transition: color var(--dur-hover), background-color var(--dur-hover);
}
.recovery-ghost:hover {
  color: var(--fg-primary);
  background: var(--bg-menu-hover);
}
</style>
