<script setup lang="ts">
/* P-11：从远程仓库只读拉取。应用不接收 token，私有仓库交给系统 Git 凭据管理器；
   克隆完成后把目录交给文件树，不自动推送。 */
import { ref, watch } from "vue";
import { invoke } from "@tauri-apps/api/core";

const props = defineProps<{ open: boolean }>();
const emit = defineEmits<{ close: []; cloned: [path: string] }>();

const url = ref("");
const dest = ref("");
const busy = ref(false);
const message = ref("");

watch(
  () => props.open,
  (open) => {
    if (!open) return;
    message.value = "";
    busy.value = false;
  },
  { immediate: true },
);

async function chooseDest(): Promise<void> {
  const picked = await invoke<string | null>("pick_directory");
  if (picked) dest.value = picked;
}

async function clone(): Promise<void> {
  if (busy.value) return;
  message.value = "";
  if (!url.value.trim()) {
    message.value = "请填写仓库地址";
    return;
  }
  if (!dest.value) {
    message.value = "请选择存放目录";
    return;
  }
  busy.value = true;
  try {
    const report = await invoke<{ path: string; name: string; head: string }>("git_clone_remote", {
      url: url.value.trim(),
      destDir: dest.value,
    });
    message.value = `已拉取 ${report.name}${report.head ? ` · ${report.head}` : ""}`;
    emit("cloned", report.path);
  } catch (error) {
    message.value = String(error);
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <div v-if="open" class="clone-mask" @click.self="emit('close')">
    <section class="clone-dialog" role="dialog" aria-modal="true" aria-labelledby="clone-title">
      <header class="clone-header">
        <h2 id="clone-title" class="clone-title">从远程仓库拉取</h2>
        <button class="clone-close" type="button" aria-label="关闭" @click="emit('close')">
          <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
            <path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" fill="none" />
          </svg>
        </button>
      </header>

      <div class="clone-body">
        <label class="clone-field">
          <span>仓库地址</span>
          <input
            v-model="url"
            class="clone-input"
            type="text"
            spellcheck="false"
            placeholder="https://gitee.com/owner/repo.git"
            @keydown.enter.prevent="clone"
          />
        </label>
        <label class="clone-field">
          <span>存放目录</span>
          <div class="clone-dest">
            <input v-model="dest" class="clone-input" type="text" readonly placeholder="选择本地目录" />
            <button class="clone-browse" type="button" @click="chooseDest">选择…</button>
          </div>
        </label>
        <p class="clone-hint">只读克隆（--depth 1），不会推送。私有仓库使用系统 Git 凭据管理器，应用不接收、不保存任何 token。</p>
        <p v-if="message" class="clone-message">{{ message }}</p>
      </div>

      <footer class="clone-footer">
        <button class="clone-secondary" type="button" :disabled="busy" @click="emit('close')">取消</button>
        <button class="clone-primary" type="button" :disabled="busy" @click="clone">
          {{ busy ? "正在拉取…" : "开始拉取" }}
        </button>
      </footer>
    </section>
  </div>
</template>

<style scoped>
.clone-mask {
  position: fixed;
  inset: 0;
  z-index: 200;
  display: flex;
  align-items: center;
  justify-content: center;
  background: var(--bg-mask);
}
.clone-dialog {
  width: 560px;
  max-width: calc(100vw - 64px);
  background: var(--bg-menu);
  border: var(--border-w) solid var(--divider-soft);
  border-radius: var(--radius-modal);
  box-shadow: var(--shadow-modal);
  font-family: var(--font-ui);
  font-size: var(--fs-sidebar);
  color: var(--fg-primary);
}
.clone-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: var(--sp-modal-item-pad) var(--sp-modal-gap) var(--sp-modal-item-pad) var(--sp-modal-pad);
  border-bottom: var(--border-w) solid var(--divider-soft);
}
.clone-title {
  margin: 0;
  font-size: var(--fs-dialog-title);
  font-weight: var(--fw-semibold);
}
.clone-close {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 26px;
  height: 26px;
  padding: 0;
  border: none;
  border-radius: var(--radius-modal-btn);
  background: transparent;
  color: var(--fg-muted);
  cursor: pointer;
}
.clone-close:hover {
  color: var(--fg-primary);
  background: var(--bg-sidebar-hover);
}
.clone-body {
  padding: var(--sp-modal-pad);
}
.clone-field {
  display: flex;
  flex-direction: column;
  gap: var(--sp-btn-gap);
  margin-bottom: var(--sp-modal-gap);
}
.clone-field > span {
  color: var(--fg-secondary);
  font-size: var(--fs-statusbar);
}
.clone-input {
  width: 100%;
  height: var(--ui-modal-btn-h);
  padding: 0 var(--sp-btn-pad-x);
  border: var(--border-w) solid var(--divider-soft);
  border-radius: var(--radius-modal-btn);
  background: var(--bg-chrome);
  color: var(--fg-primary);
  font: inherit;
}
.clone-dest {
  display: flex;
  gap: var(--sp-btn-gap);
}
.clone-browse {
  flex: 0 0 auto;
  height: var(--ui-modal-btn-h);
  padding: 0 var(--sp-modal-item-pad);
  border: var(--border-w) solid var(--divider-soft);
  border-radius: var(--radius-modal-btn);
  background: var(--bg-chrome);
  color: var(--fg-primary);
  font: inherit;
  cursor: pointer;
}
.clone-hint,
.clone-message {
  margin: 0;
  color: var(--fg-muted);
  font-size: var(--fs-statusbar);
  line-height: 1.6;
}
.clone-message {
  margin-top: var(--sp-btn-gap);
  color: var(--fg-secondary);
  overflow-wrap: anywhere;
}
.clone-footer {
  display: flex;
  justify-content: flex-end;
  gap: var(--sp-btn-gap);
  padding: var(--sp-btn-gap) var(--sp-modal-pad) var(--sp-modal-pad);
}
.clone-secondary,
.clone-primary {
  height: var(--ui-modal-btn-h);
  padding: 0 var(--sp-modal-item-pad);
  border-radius: var(--radius-modal-btn);
  font: inherit;
  cursor: pointer;
}
.clone-secondary {
  border: var(--border-w) solid var(--divider-soft);
  background: var(--bg-chrome);
  color: var(--fg-primary);
}
.clone-primary {
  border: var(--border-w) solid var(--accent);
  background: var(--accent);
  color: var(--fg-on-accent);
}
.clone-secondary:disabled,
.clone-primary:disabled {
  opacity: 0.6;
  cursor: default;
}
</style>
