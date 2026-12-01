<script setup lang="ts">
/* P-12：写作统计与目标。统计口径复用 textStats，与状态栏字数一致；
   目标存本地 localStorage，导出为 Markdown 报告，不写任何远端。 */
import { computed, ref, watch } from "vue";
import { invoke } from "@tauri-apps/api/core";
import { analyzeText, formatLocalDate } from "../utils/textStats";

const props = defineProps<{ open: boolean; content: string; docPath?: string }>();
const emit = defineEmits<{ close: [] }>();

const TARGET_KEY = "xinfeimd-writing-target";
const target = ref(1000);
const message = ref("");

const stats = computed(() => analyzeText(props.content));

watch(
  () => props.open,
  (open) => {
    if (!open) return;
    message.value = "";
    const saved = Number(localStorage.getItem(TARGET_KEY) || "1000");
    target.value = Number.isFinite(saved) && saved > 0 ? Math.floor(saved) : 1000;
  },
  { immediate: true },
);

watch(target, (value) => {
  if (Number.isFinite(value) && value > 0) {
    localStorage.setItem(TARGET_KEY, String(Math.floor(value)));
  }
});

const percent = computed(() =>
  target.value > 0 ? Math.min(100, Math.round((stats.value.words / target.value) * 100)) : 0,
);

const fileName = computed(() => {
  const path = props.docPath || "";
  const name = path.split(/[\\/]/).pop();
  return name || "未保存文档";
});

async function exportReport(): Promise<void> {
  const picked = await invoke<string | null>("pick_save_path");
  if (!picked) return;
  const path = picked.toLowerCase().endsWith(".md") ? picked : `${picked}.md`;
  const report = [
    "# 写作统计",
    "",
    `- 文档：${fileName.value}`,
    `- 日期：${formatLocalDate()}`,
    `- 字数：${stats.value.words}`,
    `- 字符数：${stats.value.chars}`,
    `- 去空白字符：${stats.value.charsNoSpace}`,
    `- 行数：${stats.value.lines}`,
    `- 段落：${stats.value.paragraphs}`,
    `- 标题：${stats.value.headings}`,
    `- 预计阅读：${stats.value.readingMinutes} 分钟`,
    `- 目标：${target.value} 字（完成 ${percent.value}%）`,
    "",
  ].join("\n");
  try {
    await invoke("save_text_file", { path, content: report });
    message.value = "已导出";
  } catch (error) {
    message.value = `导出失败：${String(error)}`;
  }
}
</script>

<template>
  <div v-if="open" class="stats-mask" @click.self="emit('close')">
    <section class="stats-dialog" role="dialog" aria-modal="true" aria-labelledby="stats-title">
      <header class="stats-header">
        <h2 id="stats-title" class="stats-title">写作统计</h2>
        <button class="stats-close" type="button" aria-label="关闭" @click="emit('close')">
          <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
            <path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" fill="none" />
          </svg>
        </button>
      </header>

      <div class="stats-body">
        <p class="stats-doc">{{ fileName }}</p>
        <div class="stats-grid">
          <div class="stats-cell"><span class="stats-label">字数</span><strong>{{ stats.words }}</strong></div>
          <div class="stats-cell"><span class="stats-label">字符数</span><strong>{{ stats.chars }}</strong></div>
          <div class="stats-cell"><span class="stats-label">行数</span><strong>{{ stats.lines }}</strong></div>
          <div class="stats-cell"><span class="stats-label">段落</span><strong>{{ stats.paragraphs }}</strong></div>
          <div class="stats-cell"><span class="stats-label">标题</span><strong>{{ stats.headings }}</strong></div>
          <div class="stats-cell"><span class="stats-label">预计阅读</span><strong>{{ stats.readingMinutes }} 分钟</strong></div>
        </div>

        <label class="stats-target">
          <span>目标字数</span>
          <input v-model.number="target" type="number" min="1" step="100" />
        </label>
        <div class="stats-progress" aria-label="目标完成度">
          <div class="stats-progress-track">
            <div class="stats-progress-fill" :style="{ width: `${percent}%` }"></div>
          </div>
          <span class="stats-progress-text">{{ percent }}%</span>
        </div>
        <p v-if="message" class="stats-message">{{ message }}</p>
      </div>

      <footer class="stats-footer">
        <button class="stats-secondary" type="button" @click="exportReport">导出报告</button>
        <button class="stats-primary" type="button" @click="emit('close')">关闭</button>
      </footer>
    </section>
  </div>
</template>

<style scoped>
.stats-mask {
  position: fixed;
  inset: 0;
  z-index: 200;
  display: flex;
  align-items: center;
  justify-content: center;
  background: var(--bg-mask);
}
.stats-dialog {
  width: 520px;
  max-width: calc(100vw - 64px);
  background: var(--bg-menu);
  border: var(--border-w) solid var(--divider-soft);
  border-radius: var(--radius-modal);
  box-shadow: var(--shadow-modal);
  font-family: var(--font-ui);
  font-size: var(--fs-sidebar);
  color: var(--fg-primary);
}
.stats-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: var(--sp-modal-item-pad) var(--sp-modal-gap) var(--sp-modal-item-pad) var(--sp-modal-pad);
  border-bottom: var(--border-w) solid var(--divider-soft);
}
.stats-title {
  margin: 0;
  font-size: var(--fs-dialog-title);
  font-weight: var(--fw-semibold);
}
.stats-close {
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
.stats-close:hover {
  color: var(--fg-primary);
  background: var(--bg-sidebar-hover);
}
.stats-body {
  padding: var(--sp-modal-pad);
}
.stats-doc {
  margin: 0 0 var(--sp-modal-gap);
  color: var(--fg-secondary);
  overflow-wrap: anywhere;
}
.stats-grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: var(--sp-btn-gap);
}
.stats-cell {
  display: flex;
  flex-direction: column;
  gap: var(--sp-actions-gap);
  padding: var(--sp-btn-gap) var(--sp-modal-item-pad);
  border-radius: var(--radius-modal-btn);
  background: var(--bg-chrome);
}
.stats-label {
  color: var(--fg-muted);
  font-size: var(--fs-statusbar);
}
.stats-cell strong {
  font-size: var(--fs-dialog-title);
  font-weight: var(--fw-semibold);
}
.stats-target {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--sp-btn-gap);
  margin-top: var(--sp-modal-gap);
}
.stats-target input {
  width: 120px;
  height: var(--ui-modal-btn-h);
  padding: 0 var(--sp-btn-pad-x);
  border: var(--border-w) solid var(--divider-soft);
  border-radius: var(--radius-modal-btn);
  background: var(--bg-chrome);
  color: var(--fg-primary);
  font: inherit;
}
.stats-progress {
  display: flex;
  align-items: center;
  gap: var(--sp-btn-gap);
  margin-top: var(--sp-btn-gap);
}
.stats-progress-track {
  flex: 1;
  height: 6px;
  overflow: hidden;
  border-radius: var(--radius-modal-btn);
  background: var(--bg-chrome);
}
.stats-progress-fill {
  height: 100%;
  background: var(--accent);
  transition: width var(--dur-hover);
}
.stats-progress-text {
  min-width: 40px;
  text-align: right;
  color: var(--fg-secondary);
  font-size: var(--fs-statusbar);
}
.stats-message {
  margin: var(--sp-btn-gap) 0 0;
  color: var(--fg-muted);
  font-size: var(--fs-statusbar);
}
.stats-footer {
  display: flex;
  justify-content: flex-end;
  gap: var(--sp-btn-gap);
  padding: var(--sp-btn-gap) var(--sp-modal-pad) var(--sp-modal-pad);
}
.stats-secondary,
.stats-primary {
  height: var(--ui-modal-btn-h);
  padding: 0 var(--sp-modal-item-pad);
  border-radius: var(--radius-modal-btn);
  font-family: inherit;
  font-size: var(--fs-statusbar);
  cursor: pointer;
}
.stats-secondary {
  border: var(--border-w) solid var(--divider-soft);
  background: var(--bg-chrome);
  color: var(--fg-primary);
}
.stats-primary {
  border: var(--border-w) solid var(--accent);
  background: var(--accent);
  color: var(--fg-on-accent);
}
</style>
