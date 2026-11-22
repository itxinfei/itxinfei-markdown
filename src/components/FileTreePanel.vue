<script setup lang="ts">
import { ref } from "vue";
import { invoke } from "@tauri-apps/api/core";
import FileTreeNode from "./FileTreeNode.vue";

interface FileNodeData {
  name: string;
  path: string;
  isDir: boolean;
  children: FileNodeData[];
}

const emit = defineEmits<{
  (e: "open-file", path: string, content: string): void;
}>();

const root = ref<FileNodeData | null>(null);
const expandedPaths = ref<Set<string>>(new Set());
const selectedPath = ref<string | null>(null);
const loading = ref(false);
const notice = ref("");

function isTauri(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

async function openFolder(): Promise<void> {
  notice.value = "";
  if (!isTauri()) {
    notice.value = "文件树需在 Tauri 桌面窗口中使用";
    return;
  }
  loading.value = true;
  try {
    const node = await invoke<FileNodeData | null>("open_folder_tree");
    if (node) {
      root.value = node;
      expandedPaths.value = new Set([node.path]);
      selectedPath.value = null;
    }
  } catch (error) {
    notice.value = String(error);
  } finally {
    loading.value = false;
  }
}

function toggle(path: string): void {
  const next = new Set(expandedPaths.value);
  if (next.has(path)) {
    next.delete(path);
  } else {
    next.add(path);
  }
  expandedPaths.value = next;
}

async function selectFile(node: FileNodeData): Promise<void> {
  if (node.isDir) {
    toggle(node.path);
    return;
  }
  if (!node.name.toLowerCase().endsWith(".md")) {
    notice.value = "当前仅支持打开 .md 文件";
    return;
  }
  notice.value = "";
  selectedPath.value = node.path;
  try {
    const content = await invoke<string>("read_text_file", { path: node.path });
    emit("open-file", node.path, content);
  } catch (error) {
    notice.value = String(error);
  }
}
</script>

<template>
  <div class="file-panel">
    <div class="file-toolbar">
      <button class="open-btn" type="button" :disabled="loading" @click="openFolder">
        <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round">
          <path d="M1.5 4.5v7A1.5 1.5 0 0 0 3 13h10a1.5 1.5 0 0 0 1.5-1.5V6A1.5 1.5 0 0 0 13 4.5H8L6.2 2.8H3A1.5 1.5 0 0 0 1.5 4.5z" />
        </svg>
        <span>{{ root ? "切换文件夹" : "打开文件夹" }}</span>
      </button>
    </div>

    <p v-if="notice" class="file-notice">{{ notice }}</p>

    <div v-if="root" class="file-tree">
      <FileTreeNode
        :node="root"
        :depth="0"
        :expanded-paths="expandedPaths"
        :selected-path="selectedPath"
        @toggle="toggle"
        @select="selectFile"
      />
    </div>
    <p v-else-if="!notice" class="file-empty">尚未打开文件夹</p>
  </div>
</template>

<style scoped>
.file-panel {
  height: 100%;
  display: flex;
  flex-direction: column;
}

.file-toolbar {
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

.file-tree {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 2px 6px 8px;
}

.file-notice {
  margin: 4px 8px 0;
  padding: 8px 10px;
  border-radius: var(--radius-control);
  background: var(--bg-menu-hover);
  font-size: var(--fs-sidebar);
  color: var(--fg-secondary);
}

.file-empty {
  margin: 8px;
  padding: 16px 12px;
  border-radius: var(--radius-control);
  font-size: var(--fs-sidebar);
  color: var(--fg-muted);
  text-align: center;
}

.file-tree::-webkit-scrollbar {
  width: 8px;
}
.file-tree::-webkit-scrollbar-thumb {
  background: var(--border);
  border-radius: var(--radius-float);
}
.file-tree::-webkit-scrollbar-track {
  background: transparent;
}
</style>
