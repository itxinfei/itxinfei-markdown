<template>
  <div v-if="visible" class="conflict-mask" data-conflict-mask>
    <div class="conflict-card" role="dialog" aria-modal="true" aria-labelledby="conflict-title" data-conflict-dialog>
      <header class="conflict-head">
        <span class="conflict-icon" aria-hidden="true">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
            <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
            <path d="M14 2v6h6" />
            <path d="M12 11v4" />
            <path d="M12 18h.01" />
          </svg>
        </span>
        <div class="conflict-heading">
          <h2 id="conflict-title" class="conflict-title">文件已在编辑器之外被修改</h2>
          <p class="conflict-desc">
            {{ fileName }} 在磁盘上被其他程序改动，本地还有未保存的内容。请选择处理方式——不会自动覆盖任何一方。
          </p>
        </div>
      </header>
      <div class="conflict-actions">
        <button class="conflict-action" type="button" data-conflict="use-disk" @click="emit('use-disk')">
          <span class="conflict-action-label">采用磁盘版本</span>
          <span class="conflict-action-hint">放弃本地未保存内容，以磁盘当前内容为准</span>
        </button>
        <button class="conflict-action" type="button" data-conflict="save-as" @click="emit('save-as')">
          <span class="conflict-action-label">另存为新文件</span>
          <span class="conflict-action-hint">本地内容另存一份，磁盘原文件保持不动</span>
        </button>
        <button class="conflict-action is-danger" type="button" data-conflict="keep-local" @click="emit('keep-local')">
          <span class="conflict-action-label">保留本地并覆盖磁盘</span>
          <span class="conflict-action-hint">用本地内容替换磁盘版本，外部改动会丢失</span>
        </button>
      </div>
      <footer class="conflict-footer">
        <button class="conflict-cancel" type="button" data-conflict="cancel" @click="emit('cancel')">稍后决定</button>
      </footer>
    </div>
  </div>
</template>

<script setup lang="ts">
defineProps<{ visible: boolean; fileName: string }>();

const emit = defineEmits<{
  (e: "use-disk"): void;
  (e: "save-as"): void;
  (e: "keep-local"): void;
  (e: "cancel"): void;
}>();
</script>

<style scoped>
/* CR-58 / E-02 + CR-64 + CR-67 方案 B「现代卡片」重做 + 规范 3.1：外部变更三选一。
   S-04 要求三个结果都正确，因此三个动作必须各自显式触发，不设 primary 暗示首选；
   只改视觉，data-* 钩子不变。 */
.conflict-mask {
  position: fixed;
  inset: 0;
  z-index: 210;
  display: flex;
  align-items: center;
  justify-content: center;
  background: var(--bg-mask);
}
.conflict-card {
  width: var(--ui-modal-w-compact);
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
.conflict-head {
  display: flex;
  align-items: flex-start;
  gap: var(--sp-modal-gap);
}
/* 警示图标容器用淡红底（复用 diff 删除行底色 token），与恢复面板的信息蓝区分。 */
.conflict-icon {
  flex: 0 0 auto;
  width: var(--ui-modal-icon);
  height: var(--ui-modal-icon);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: var(--diff-del-bg);
  border-radius: var(--radius-panel);
  color: var(--alert-caution);
}
.conflict-icon svg {
  width: var(--icon-modal);
  height: var(--icon-modal);
}
.conflict-heading {
  min-width: 0;
}
.conflict-title {
  margin: 0;
  font-size: var(--fs-dialog-title);
  font-weight: var(--fw-semibold);
  line-height: var(--lh-heading);
}
.conflict-desc {
  margin: var(--sp-btn-gap) 0 0;
  color: var(--fg-secondary);
  font-size: var(--fs-statusbar);
  line-height: var(--lh-sidebar);
}
.conflict-actions {
  display: flex;
  flex-direction: column;
  gap: var(--sp-btn-gap);
  margin-top: var(--sp-modal-gap);
  overflow-y: auto;
  min-height: 0;
}
.conflict-action {
  display: flex;
  flex-direction: column;
  gap: var(--sp-btn-gap);
  padding: var(--sp-modal-item-pad);
  border: var(--border-w) solid var(--divider-soft);
  border-radius: var(--radius-panel);
  background: var(--bg-chrome);
  color: var(--fg-primary);
  font-family: inherit;
  text-align: left;
  cursor: pointer;
  transition: background-color var(--dur-hover), border-color var(--dur-hover);
}
.conflict-action:hover {
  background: var(--bg-menu-hover);
}
.conflict-action-label {
  font-weight: var(--fw-semibold);
  font-size: var(--fs-menu);
}
.conflict-action-hint {
  color: var(--fg-secondary);
  font-size: var(--fs-statusbar);
  line-height: var(--lh-sidebar);
}
/* 唯一带风险色的动作：覆盖会丢外部改动。透明底 + 警示描边与文字，不用大面积红底。 */
.conflict-action.is-danger {
  background: transparent;
  border-color: var(--alert-caution);
}
.conflict-action.is-danger .conflict-action-label {
  color: var(--alert-caution);
}
.conflict-footer {
  display: flex;
  justify-content: flex-end;
  margin-top: var(--sp-modal-gap);
}
.conflict-cancel {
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
.conflict-cancel:hover {
  color: var(--fg-primary);
  background: var(--bg-menu-hover);
}
</style>
