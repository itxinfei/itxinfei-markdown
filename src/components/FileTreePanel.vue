<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from "vue";
import { invoke } from "@tauri-apps/api/core";
import FileTreeNode from "./FileTreeNode.vue";
import { isTauri, pickFolderMd, readDocument, type PickedDoc } from "../composables/platform";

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

/** 浏览器目录选择只给出扁平列表，按相对路径还原成树节点。 */
function buildTree(rootName: string, docs: PickedDoc[]): FileNodeData {
  const rootNode: FileNodeData = {
    name: rootName,
    path: rootName,
    isDir: true,
    children: [],
  };
  for (const doc of docs) {
    const parts = doc.path.split(/[/\\]/).filter(Boolean);
    let parent = rootNode;
    let prefix = rootName;
    parts.forEach((part, index) => {
      const isFile = index === parts.length - 1;
      const nodePath = `${prefix}/${part}`;
      let node = parent.children.find((child) => child.path === nodePath);
      if (!node) {
        node = { name: part, path: nodePath, isDir: !isFile, children: [] };
        parent.children.push(node);
      }
      if (!isFile) {
        parent = node;
        prefix = nodePath;
      }
    });
  }
  return rootNode;
}

async function openFolder(): Promise<void> {
  notice.value = "";
  loading.value = true;
  try {
    if (isTauri()) {
      const node = await invoke<FileNodeData | null>("open_folder_tree");
      if (node) {
        root.value = node;
        expandedPaths.value = new Set([node.path]);
        selectedPath.value = null;
      }
    } else {
      const result = await pickFolderMd();
      if (result) {
        root.value = buildTree(result.root, result.files);
        expandedPaths.value = new Set([root.value.path]);
        selectedPath.value = null;
        if (!result.files.length) notice.value = "该文件夹下没有 .md 文件";
      }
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
  const content = await readDocument(node.path);
  if (content === null) {
    notice.value = `读取失败：${node.name}`;
    return;
  }
  emit("open-file", node.path, content);
}

/* 菜单「文件 → 打开文件夹」经全局事件转到这里。 */
const onOpenFolderEvent = (event: Event): void => {
  if ((event as CustomEvent<string>).detail === "tree") void openFolder();
};
onMounted(() => window.addEventListener("xf-open-folder", onOpenFolderEvent));
onBeforeUnmount(() => window.removeEventListener("xf-open-folder", onOpenFolderEvent));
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

.file-tree {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: var(--sp-panel-pad-y) 4px;
}

.file-notice {
  margin: 0;
  padding: 8px 12px;
  font-size: var(--fs-sidebar);
  color: var(--fg-muted);
}

.file-empty {
  margin: 0;
  padding: 16px 12px;
  font-size: var(--fs-sidebar);
  color: var(--fg-muted);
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
