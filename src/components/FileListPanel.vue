<script setup lang="ts">
/*
 * 文件列表面板（对齐 Typora #file-library-list / .file-list-item）：
 * 平铺当前文件夹内所有 .md 文件，每项显示文件名（加粗）+ 三行内容摘要。
 * 数据来自 Rust open_folder_list，摘要为文件开头原始 markdown 文本。
 */
import { onBeforeUnmount, onMounted, ref } from "vue";
import { pickFolderMd, readDocument } from "../composables/platform";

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

/* 拆分主文件名与扩展名，扩展名弱化显示。 */
function splitName(name: string): { base: string; ext: string } {
  const idx = name.lastIndexOf(".");
  if (idx > 0) return { base: name.slice(0, idx), ext: name.slice(idx) };
  return { base: name, ext: "" };
}

async function openFolder(): Promise<void> {
  notice.value = "";
  loading.value = true;
  try {
    const result = await pickFolderMd();
    if (result) {
      items.value = result.files;
      selectedPath.value = null;
      if (!result.files.length) notice.value = "该文件夹下没有 .md 文件";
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
  const content = await readDocument(item.path);
  if (content === null) {
    notice.value = `读取失败：${item.name}`;
    return;
  }
  emit("open-file", item.path, content);
}

/* 菜单「文件 → 打开文件夹」经全局事件转到这里，避免菜单与面板各存一份状态。 */
const onOpenFolderEvent = (event: Event): void => {
  if ((event as CustomEvent<string>).detail === "list") void openFolder();
};
onMounted(() => window.addEventListener("xf-open-folder", onOpenFolderEvent));
onBeforeUnmount(() => window.removeEventListener("xf-open-folder", onOpenFolderEvent));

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
        @click="selectFile(item)"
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
  padding: 8px;
  border-bottom: var(--border-w) solid var(--border);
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
  background: var(--bg-app);
  border: var(--border-w) solid var(--border);
  border-radius: var(--radius-control);
  cursor: pointer;
  transition: color var(--dur-hover), border-color var(--dur-hover),
    background-color var(--dur-hover);
}
.open-btn:hover:not(:disabled) {
  color: var(--accent);
  border-color: var(--accent);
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
  padding: 0;
  list-style: none;
}

/* 对齐 Typora .file-list-item：padding 12/8/12/24，底部分隔线，非选中 0.8 透明 */
.file-list-item {
  padding: var(--ui-filelist-item-pad);
  border-bottom: var(--border-w) solid var(--border);
  cursor: pointer;
  opacity: 0.8;
  transition: background-color var(--dur-hover), opacity var(--dur-hover);
}
.file-list-item:hover {
  opacity: 1;
  background: var(--bg-sidebar-hover);
}
.file-list-item.active {
  opacity: 1;
  background: var(--bg-sidebar-active);
}

.file-list-item-file-name {
  margin: 0 0 var(--sp-file-name-margin-y);
  font-size: var(--fs-sidebar);
  font-weight: var(--fw-heading);
  line-height: 20px;
  color: var(--fg-primary);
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
  color: var(--fg-primary);
  opacity: 0.7;
  overflow: hidden;
  display: -webkit-box;
  -webkit-line-clamp: 3;
  -webkit-box-orient: vertical;
  word-break: break-word;
}

.filelist-notice {
  margin: 0;
  padding: 8px 12px;
  font-size: var(--fs-sidebar);
  color: var(--fg-muted);
}
.filelist-empty {
  margin: 0;
  padding: 16px 12px;
  font-size: var(--fs-sidebar);
  color: var(--fg-muted);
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
