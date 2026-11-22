<script setup lang="ts">
/*
 * 文件列表面板（对齐 Typora #file-library-list / .file-list-item）：
 * 平铺当前文件夹内所有 .md 文件，每项显示文件名（加粗）+ 三行内容摘要。
 * 数据来自 Rust open_folder_list，摘要为文件开头原始 markdown 文本。
 */
import { ref } from "vue";
import { invoke } from "@tauri-apps/api/core";

interface FileListItemData {
  name: string;
  path: string;
  summary: string;
}

const emit = defineEmits<{
  (e: "open-file", path: string, content: string): void;
}>();

const items = ref<FileListItemData[]>([]);
const selectedPath = ref<string | null>(null);
const loading = ref(false);
const notice = ref("");

function isTauri(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

/* 拆分主文件名与扩展名，扩展名弱化显示。 */
function splitName(name: string): { base: string; ext: string } {
  const idx = name.lastIndexOf(".");
  if (idx > 0) return { base: name.slice(0, idx), ext: name.slice(idx) };
  return { base: name, ext: "" };
}

async function openFolder(): Promise<void> {
  notice.value = "";
  if (!isTauri()) {
    notice.value = "文件列表需在 Tauri 桌面窗口中使用";
    return;
  }
  loading.value = true;
  try {
    const list = await invoke<FileListItemData[] | null>("open_folder_list");
    if (list) {
      items.value = list;
      selectedPath.value = null;
    }
  } catch (error) {
    notice.value = String(error);
  } finally {
    loading.value = false;
  }
}

async function selectFile(item: FileListItemData): Promise<void> {
  notice.value = "";
  selectedPath.value = item.path;
  try {
    const content = await invoke<string>("read_text_file", { path: item.path });
    emit("open-file", item.path, content);
  } catch (error) {
    notice.value = String(error);
  }
}

defineExpose({ openFolder });
</script>

<template>
  <div class="filelist-panel">
    <div class="filelist-toolbar">
      <button class="open-btn" type="button" :disabled="loading" @click="openFolder">
        <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round">
          <path d="M1.5 4.5v7A1.5 1.5 0 0 0 3 13h10a1.5 1.5 0 0 0 1.5-1.5V6A1.5 1.5 0 0 0 13 4.5H8L6.2 2.8H3A1.5 1.5 0 0 0 1.5 4.5z" />
        </svg>
        <span>{{ items.length ? "切换文件夹" : "打开文件夹" }}</span>
      </button>
    </div>

    <p v-if="notice" class="filelist-notice">{{ notice }}</p>

    <ul v-if="items.length" class="filelist">
      <li
        v-for="item in items"
        :key="item.path"
        class="file-list-item"
        :class="{ active: selectedPath === item.path }"
        tabindex="0"
        role="button"
        :aria-label="`打开 ${item.name}`"
        @click="selectFile(item)"
        @keydown.enter="selectFile(item)"
        @keydown.space.prevent="selectFile(item)"
      >
        <p class="file-list-item-file-name">
          {{ splitName(item.name).base }}<span
            v-if="splitName(item.name).ext"
            class="file-list-item-file-ext-part"
            >{{ splitName(item.name).ext }}</span
          >
        </p>
        <p class="file-list-item-summary">{{ item.summary }}</p>
      </li>
    </ul>
    <p v-else-if="!notice" class="filelist-empty">尚未打开文件夹</p>
  </div>
</template>

<style scoped>
.filelist-panel {
  height: 100%;
  display: flex;
  flex-direction: column;
}

.filelist-toolbar {
  flex: 0 0 auto;
  padding: 8px 8px 4px;
}

.open-btn {
  display: inline-flex;
  align-items: center;
  gap: var(--sp-btn-gap);
  height: var(--ui-control-h);
  padding: 0 var(--sp-btn-pad-x);
  font-family: var(--font-ui);
  font-size: var(--fs-sidebar);
  color: var(--fg-secondary);
  background: var(--bg-menu);
  border: 1px solid transparent;
  border-radius: var(--radius-control);
  cursor: pointer;
  transition: color var(--dur-hover), background-color var(--dur-hover),
    box-shadow var(--dur-hover);
}
.open-btn:hover:not(:disabled) {
  color: var(--fg-selected);
  background: var(--bg-menu-hover);
}
.open-btn:disabled {
  opacity: 0.6;
  cursor: default;
}

.filelist {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  margin: 0;
  padding: 2px 6px 8px;
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

/* CR-21：去掉逐项硬分隔线，改为圆润行 + 柔和选中态，靠间距形成呼吸感 */
.file-list-item {
  padding: 8px 10px;
  border-radius: var(--radius-panel);
  cursor: pointer;
  color: var(--fg-secondary);
  transition: background-color var(--dur-hover), color var(--dur-hover),
    box-shadow var(--dur-hover);
}
.file-list-item:hover {
  background: var(--bg-sidebar-hover);
  color: var(--fg-primary);
}
.file-list-item.active {
  background: var(--bg-selected);
  color: var(--fg-selected);
  /* CR-28：柔和抬升替代 accent 硬竖条 */
  box-shadow: var(--shadow-panel);
}
.file-list-item:focus-visible {
  outline: var(--focus-ring);
  outline-offset: 1px;
}

.file-list-item-file-name {
  margin: 0 0 var(--sp-file-name-margin-y);
  font-size: var(--fs-sidebar);
  font-weight: var(--fw-heading);
  line-height: var(--lh-sidebar);
  color: inherit;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
/* .md 扩展名弱化 */
.file-list-item-file-ext-part {
  font-weight: var(--fw-body);
  opacity: 0.2;
}

/* 三行摘要：54px / 18px，13px，0.7 透明 */
.file-list-item-summary {
  height: var(--ui-filelist-summary-h);
  margin: 0;
  font-size: var(--fs-sidebar);
  line-height: var(--ui-filelist-summary-lh);
  color: inherit;
  opacity: 0.65;
  overflow: hidden;
  display: -webkit-box;
  -webkit-line-clamp: 3;
  -webkit-box-orient: vertical;
  word-break: break-word;
}

.filelist-notice {
  margin: 4px 8px 0;
  padding: 8px 10px;
  border-radius: var(--radius-control);
  background: var(--bg-menu-hover);
  font-size: var(--fs-sidebar);
  color: var(--fg-secondary);
}
.filelist-empty {
  margin: 8px;
  padding: 16px 12px;
  border-radius: var(--radius-control);
  font-size: var(--fs-sidebar);
  color: var(--fg-muted);
  text-align: center;
}

.filelist::-webkit-scrollbar {
  width: 8px;
}
.filelist::-webkit-scrollbar-thumb {
  background: var(--border);
  border-radius: var(--radius-float);
}
.filelist::-webkit-scrollbar-track {
  background: transparent;
}
</style>
