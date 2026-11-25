<template>
  <div v-if="visible" class="conflict-mask" data-conflict-mask>
    <div class="conflict-card" role="dialog" aria-modal="true" aria-labelledby="conflict-title" data-conflict-dialog>
      <h2 id="conflict-title" class="conflict-title">文件已在编辑器之外被修改</h2>
      <p class="conflict-desc">
        {{ fileName }} 在磁盘上被其他程序改动，本地还有未保存的内容。请选择处理方式——不会自动覆盖任何一方。
      </p>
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
      <div class="conflict-footer">
        <button class="conflict-cancel" type="button" data-conflict="cancel" @click="emit('cancel')">稍后决定</button>
      </div>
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
/* CR-58 / E-02：外部变更三选一（S-04 判定要求三个结果都正确，
   因此三个动作必须各自显式触发，任何一方都不被静默覆盖）。 */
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
  width: 480px;
  max-width: calc(100vw - 64px);
  padding: var(--sp-btn-pad-x);
  background: var(--bg-menu);
  border: var(--border-w) solid var(--border);
  border-radius: var(--radius-panel);
  box-shadow: var(--shadow-float);
  font-family: var(--font-ui);
  color: var(--fg-primary);
}
.conflict-title {
  margin: 0;
  font-size: var(--fs-menu);
  font-weight: var(--fw-semibold);
}
.conflict-desc {
  margin: var(--sp-panel-pad-y) 0 var(--sp-btn-gap);
  color: var(--fg-secondary);
  font-size: var(--fs-statusbar);
  line-height: var(--lh-sidebar);
}
.conflict-actions {
  display: flex;
  flex-direction: column;
  gap: var(--sp-row-pad-y);
}
.conflict-action {
  display: flex;
  flex-direction: column;
  gap: var(--sp-row-pad-y);
  padding: var(--sp-row-pad-y) var(--sp-btn-pad-x);
  border: var(--border-w) solid var(--border);
  border-radius: var(--radius-control);
  background: var(--bg-chrome);
  color: var(--fg-primary);
  font: inherit;
  text-align: left;
  cursor: pointer;
  transition: background-color var(--dur-hover), border-color var(--dur-hover);
}
.conflict-action:hover {
  background: var(--bg-menu-hover);
}
.conflict-action-label {
  font-weight: var(--fw-semibold);
}
.conflict-action-hint {
  color: var(--fg-secondary);
  font-size: var(--fs-statusbar);
}
/* 唯一带风险色的动作：覆盖会丢外部改动，用 alert 色描边走中立提示，不用大面积红底。 */
.conflict-action.is-danger {
  border-color: var(--alert-caution);
}
.conflict-footer {
  display: flex;
  justify-content: flex-end;
  margin-top: var(--sp-btn-gap);
}
.conflict-cancel {
  padding: var(--sp-row-pad-y) var(--sp-btn-pad-x);
  border: none;
  border-radius: var(--radius-control);
  background: transparent;
  color: var(--fg-secondary);
  font: inherit;
  cursor: pointer;
}
.conflict-cancel:hover {
  color: var(--fg-primary);
  background: var(--bg-menu-hover);
}
</style>
