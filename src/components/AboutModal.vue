<script setup lang="ts">
/**
 * CR-77：帮助 → 关于。
 * 原实现用 Tauri 系统预定义 about 项：metadata 为空时在 Windows 上点击无反应（muda
 * 只处理 About(Some) 分支），填了 metadata 弹框标题与字段名又是 muda 写死的英文
 * （About {name} / Version: ...）。改为自研弹窗，文案全中文且可随产品迭代。
 * 视觉复用项目模态 token（CR-67 卡片规范），不新增色值与刻度外间距。
 */
import { ref, watch } from "vue";
import { getVersion } from "@tauri-apps/api/app";

const props = defineProps<{ open: boolean }>();
const emit = defineEmits<{ close: [] }>();

const version = ref("");

watch(
  () => props.open,
  async (open) => {
    if (!open || version.value) return;
    try {
      version.value = await getVersion();
    } catch {
      /* 非 Tauri 环境（浏览器预览）取不到版本时不阻塞弹窗 */
      version.value = "";
    }
  },
  { immediate: true },
);
</script>

<template>
  <div v-if="open" class="about-mask" @click.self="emit('close')">
    <section class="about-dialog" role="dialog" aria-modal="true" aria-labelledby="about-title">
      <header class="about-header">
        <h2 id="about-title" class="about-title">关于 xinfeimd</h2>
        <button class="about-close" type="button" aria-label="关闭" @click="emit('close')">
          <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
            <path
              d="M4 4l8 8M12 4l-8 8"
              stroke="currentColor"
              stroke-width="1.4"
              stroke-linecap="round"
              fill="none"
            />
          </svg>
        </button>
      </header>

      <div class="about-body">
        <p class="about-name">xinfeimd</p>
        <p class="about-meta">版本 {{ version || "—" }}</p>
        <p class="about-desc">本地 Markdown 写作工具，文档保存在你自己的磁盘上。</p>
        <p class="about-meta">Apache-2.0 许可</p>
      </div>

      <footer class="about-footer">
        <button class="about-ok" type="button" @click="emit('close')">关闭</button>
      </footer>
    </section>
  </div>
</template>

<style scoped>
.about-mask {
  position: fixed;
  inset: 0;
  z-index: 200;
  display: flex;
  align-items: center;
  justify-content: center;
  background: var(--bg-mask);
}
.about-dialog {
  width: 380px;
  max-width: calc(100vw - 64px);
  background: var(--bg-menu);
  border: var(--border-w) solid var(--divider-soft);
  border-radius: var(--radius-modal);
  box-shadow: var(--shadow-modal);
  font-family: var(--font-ui);
  font-size: var(--fs-sidebar);
  color: var(--fg-primary);
}
.about-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: var(--sp-modal-item-pad) var(--sp-modal-gap) var(--sp-modal-item-pad) var(--sp-modal-pad);
  border-bottom: var(--border-w) solid var(--divider-soft);
}
.about-title {
  margin: 0;
  font-size: var(--fs-dialog-title);
  font-weight: var(--fw-semibold);
}
.about-close {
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
  transition: color var(--dur-hover), background-color var(--dur-hover);
}
.about-close:hover {
  color: var(--fg-primary);
  background: var(--bg-sidebar-hover);
}
.about-body {
  padding: var(--sp-modal-pad);
}
.about-name {
  margin: 0;
  font-size: var(--fs-dialog-title);
  font-weight: var(--fw-semibold);
}
.about-meta {
  margin: var(--sp-btn-gap) 0 0;
  color: var(--fg-secondary);
}
.about-desc {
  margin: var(--sp-modal-gap) 0;
  color: var(--fg-secondary);
  line-height: 1.6;
}
.about-footer {
  display: flex;
  justify-content: flex-end;
  padding: var(--sp-btn-gap) var(--sp-modal-pad) var(--sp-modal-pad);
}
.about-ok {
  height: var(--ui-modal-btn-h);
  padding: 0 var(--sp-modal-item-pad);
  border: var(--border-w) solid var(--divider-soft);
  border-radius: var(--radius-modal-btn);
  background: var(--bg-chrome);
  color: var(--fg-primary);
  font-family: inherit;
  font-size: var(--fs-statusbar);
  cursor: pointer;
  transition: background-color var(--dur-hover);
}
.about-ok:hover {
  background: var(--bg-sidebar-hover);
}
</style>
