<script setup lang="ts">
import { ref, nextTick, onBeforeUnmount } from "vue";
import { invoke } from "@tauri-apps/api/core";
import FileTreeNode from "./FileTreeNode.vue";
/* CR-86 / UI-F09：200ms 门控的一行加载指示器（短任务无进度反馈）。 */
import LoadingLine from "./LoadingLine.vue";
import { WORKSPACE_ROOT_KEY, type WorkspaceLinksData } from "../composables/useWorkspaceLinks";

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

/* CR-30：右键菜单状态（上下文菜单是文件树局部浮层，非顶部工具区，不违反 UI-W01）。 */
interface MenuState {
  visible: boolean;
  x: number;
  y: number;
  node: FileNodeData | null;
  mode: "idle" | "create" | "rename";
  createIsDir: boolean;
  draft: string;
}
const menu = ref<MenuState>({
  visible: false, x: 0, y: 0, node: null, mode: "idle", createIsDir: false, draft: "",
});
const treeEl = ref<HTMLElement | null>(null);
const draftInput = ref<HTMLInputElement | null>(null);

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
      applyTree(node);
    }
  } catch (error) {
    notice.value = String(error);
  } finally {
    loading.value = false;
  }
}

/* P-11：远程拉取后直接按指定目录建立树，不再弹目录选择。 */
async function openFolderAt(path: string): Promise<void> {
  notice.value = "";
  if (!isTauri()) {
    notice.value = "文件树需在 Tauri 桌面窗口中使用";
    return;
  }
  loading.value = true;
  try {
    const node = await invoke<FileNodeData | null>("open_folder_tree_at", { path });
    if (node) {
      applyTree(node);
    }
  } catch (error) {
    notice.value = String(error);
  } finally {
    loading.value = false;
  }
}

/* 统一应用新树：保留已展开集合（根始终展开），清空失效选中。 */
function applyTree(node: FileNodeData): void {
  root.value = node;
  /* P-04：让双链面板与快速打开共享同一工作区根。 */
  localStorage.setItem(WORKSPACE_ROOT_KEY, node.path);
  const kept = new Set([...expandedPaths.value].filter((p) => p !== node.path));
  kept.add(node.path);
  expandedPaths.value = kept;
  if (selectedPath.value && !findNode(node, selectedPath.value)) selectedPath.value = null;
}

function findNode(node: FileNodeData, path: string): FileNodeData | null {
  if (node.path === path) return node;
  for (const child of node.children) {
    const hit = findNode(child, path);
    if (hit) return hit;
  }
  return null;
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

/* ============ CR-30 键盘导航 ============
 * 方向键在「当前可见的行」之间移动焦点，左右键折叠/展开目录。
 * 可见行由 DOM 的 [data-tree-row] 顺序决定（折叠节点不渲染，天然排除）。 */
function visibleRows(): HTMLElement[] {
  return treeEl.value ? Array.from(treeEl.value.querySelectorAll<HTMLElement>("[data-tree-row]")) : [];
}

function onTreeKeydown(event: KeyboardEvent): void {
  if (menu.value.visible) return;
  const rows = visibleRows();
  if (!rows.length) return;
  const active = document.activeElement as HTMLElement | null;
  const idx = active ? rows.indexOf(active) : -1;
  let next = -1;
  if (event.key === "ArrowDown") next = idx < 0 ? 0 : Math.min(idx + 1, rows.length - 1);
  else if (event.key === "ArrowUp") next = idx < 0 ? rows.length - 1 : Math.max(idx - 1, 0);
  else if (event.key === "Home") next = 0;
  else if (event.key === "End") next = rows.length - 1;
  if (next >= 0) {
    event.preventDefault();
    rows[next].focus();
    return;
  }
  if (idx < 0 || !active) return;
  const path = active.dataset.treeRow;
  if (!path) return;
  const node = root.value ? findNode(root.value, path) : null;
  if (!node) return;
  if ((event.key === "ArrowRight" || event.key === "ArrowLeft") && node.isDir) {
    event.preventDefault();
    const expanded = expandedPaths.value.has(path);
    if (event.key === "ArrowRight" && !expanded) toggle(path);
    else if (event.key === "ArrowLeft" && expanded) toggle(path);
  } else if (event.key === "Delete") {
    event.preventDefault();
    openMenu(node, active.getBoundingClientRect().left, active.getBoundingClientRect().bottom);
  }
}

/* ============ CR-30 右键菜单 ============ */
function openMenu(node: FileNodeData, x: number, y: number): void {
  selectedPath.value = node.path;
  menu.value = { visible: true, x, y, node, mode: "idle", createIsDir: false, draft: "" };
}

function closeMenu(): void {
  menu.value.visible = false;
  menu.value.mode = "idle";
}

function startCreate(isDir: boolean): void {
  menu.value.mode = "create";
  menu.value.createIsDir = isDir;
  menu.value.draft = isDir ? "新建文件夹" : "未命名.md";
  nextTick(() => draftInput.value?.select());
}

function startRename(): void {
  if (!menu.value.node) return;
  menu.value.mode = "rename";
  menu.value.draft = menu.value.node.name;
  nextTick(() => draftInput.value?.select());
}

/* 目标父目录：根目录本身，或选中节点（文件夹用自身，文件用其父目录）。 */
function targetParent(): string {
  if (!root.value) return "";
  const node = menu.value.node;
  if (!node) return root.value.path;
  if (node.isDir) return node.path;
  const parts = node.path.split(/[/\\]/);
  parts.pop();
  return parts.join("\\") || root.value.path;
}

/* 操作成功后整树重扫，保证视图与磁盘一致（F-05 验收）。 */
async function refreshTree(): Promise<boolean> {
  if (!root.value) return false;
  try {
    const fresh = await invoke<FileNodeData>("rescan_folder_tree", { root: root.value.path });
    applyTree(fresh);
    return true;
  } catch (error) {
    notice.value = String(error);
    return false;
  }
}

async function submitDraft(): Promise<void> {
  if (!root.value) return;
  const draft = menu.value.draft.trim();
  if (!draft) return;
  try {
    if (menu.value.mode === "create") {
      await invoke("create_file_entry", {
        root: root.value.path,
        parent: targetParent(),
        name: draft,
        isDir: menu.value.createIsDir,
      });
      notice.value = `已新建${menu.value.createIsDir ? "文件夹" : "文件"}：${draft}`;
    } else if (menu.value.mode === "rename" && menu.value.node) {
      const oldNode = menu.value.node;
      const oldStem = oldNode.name.replace(/\.md$/i, "");
      const newPath = await invoke<string>("rename_file_entry", {
        root: root.value.path,
        oldPath: oldNode.path,
        newName: draft,
      });
      selectedPath.value = newPath;
      let warning = "";
      if (oldNode.name.toLowerCase().endsWith(".md") && draft.toLowerCase().endsWith(".md")) {
        try {
          const links = await invoke<WorkspaceLinksData>("workspace_links", {
            root: root.value.path,
            docPath: newPath,
          });
          const stale = links.unresolved.filter((link) => {
            const target = link.target.toLowerCase();
            return target === oldStem.toLowerCase() || target.startsWith(`${oldStem.toLowerCase()}#`);
          });
          if (stale.length > 0) {
            warning = `；警告：${stale.length} 处 [[${oldStem}]] 引用未同步，请手动更新`;
          }
        } catch {
          warning = "；警告：双链扫描失败，请手动检查旧名引用";
        }
      }
      notice.value = `已重命名：${draft}${warning}`;
    }
    await refreshTree();
    closeMenu();
  } catch (error) {
    notice.value = String(error);
  }
}

async function doTrash(): Promise<void> {
  if (!root.value || !menu.value.node) return;
  const node = menu.value.node;
  /* F-05：删除为不可逆目录操作，先二次确认；删除走回收站可找回。 */
  if (!window.confirm(`确定删除「${node.name}」？文件将移入系统回收站，可找回。`)) return;
  try {
    await invoke("trash_file_entry", { root: root.value.path, path: node.path });
    notice.value = `已移入回收站：${node.name}`;
    selectedPath.value = null;
    await refreshTree();
    closeMenu();
  } catch (error) {
    notice.value = String(error);
  }
}

async function doCopyPath(): Promise<void> {
  if (!menu.value.node) return;
  try {
    await navigator.clipboard.writeText(menu.value.node.path);
    notice.value = "已复制路径到剪贴板";
  } catch {
    notice.value = "复制路径失败，请检查剪贴板权限";
  }
  closeMenu();
}

function onGlobalClick(event: MouseEvent): void {
  if (!menu.value.visible) return;
  const target = event.target as HTMLElement;
  if (target.closest(".tree-context-menu")) return;
  closeMenu();
}

/* CR-33：打开/切换文件夹的唯一全局入口是「文件 → 打开文件夹」菜单
   （经 App 转发 xinfeimd:folder-open 事件）与面板空状态的文字按钮。
   自动化验证入口：桌面窗口 CDP 无法操作原生目录对话框，
   通过派发 xinfeimd:tree-load 事件直接加载已知路径（生产用户仍走按钮弹窗）。 */
async function onProgrammaticLoad(event: Event): Promise<void> {
  const path = (event as CustomEvent<string>).detail;
  if (!path || !isTauri()) return;
  try {
    const fresh = await invoke<FileNodeData>("rescan_folder_tree", { root: path });
    applyTree(fresh);
    notice.value = "";
  } catch (error) {
    notice.value = String(error);
  }
}
function onFolderOpen(event: Event): void {
  const path = (event as CustomEvent<string | undefined>).detail;
  if (typeof path === "string" && path.trim()) {
    void openFolderAt(path);
  } else {
    void openFolder();
  }
}
window.addEventListener("click", onGlobalClick);
window.addEventListener("xinfeimd:tree-load", onProgrammaticLoad);
window.addEventListener("xinfeimd:folder-open", onFolderOpen);
onBeforeUnmount(() => {
  window.removeEventListener("click", onGlobalClick);
  window.removeEventListener("xinfeimd:tree-load", onProgrammaticLoad);
  window.removeEventListener("xinfeimd:folder-open", onFolderOpen);
});</script>

<template>
  <div class="file-panel">
    <p v-if="notice" class="file-notice">{{ notice }}</p>

    <div v-if="root" ref="treeEl" class="file-tree" @keydown="onTreeKeydown">
      <FileTreeNode
        :node="root"
        :depth="0"
        :expanded-paths="expandedPaths"
        :selected-path="selectedPath"
        @toggle="toggle"
        @select="selectFile"
        @context="openMenu"
      />
    </div>
    <LoadingLine v-if="loading && !root" :loading="true" label="正在打开文件夹…" />
    <div v-else-if="!root && !notice" class="panel-empty">
      <svg class="panel-empty-icon" viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="M2.5 6.5v11A1.5 1.5 0 0 0 4 19h16a1.5 1.5 0 0 0 1.5-1.5V9A1.5 1.5 0 0 0 20 7.5h-7.5l-2.2-2.2H4A1.5 1.5 0 0 0 2.5 6.5z" />
      </svg>
      <p class="panel-empty-title">尚未打开文件夹</p>
      <p class="panel-empty-hint">打开后可用方向键浏览、右键管理文件</p>
      <button class="panel-empty-action" type="button" :disabled="loading" @click="openFolder">打开文件夹</button>
    </div>

    <div
      v-if="menu.visible"
      class="tree-context-menu"
      :style="{ left: `${menu.x}px`, top: `${menu.y}px` }"
      role="menu"
      @click.stop
    >
      <template v-if="menu.mode === 'idle'">
        <button class="ctx-item" type="button" role="menuitem" @click="startCreate(false)">新建文件</button>
        <button class="ctx-item" type="button" role="menuitem" @click="startCreate(true)">新建文件夹</button>
        <button class="ctx-item" type="button" role="menuitem" @click="startRename">重命名</button>
        <button class="ctx-item" type="button" role="menuitem" @click="doCopyPath">复制路径</button>
        <div class="ctx-sep"></div>
        <button class="ctx-item ctx-danger" type="button" role="menuitem" @click="doTrash">删除（移入回收站）</button>
      </template>
      <template v-else>
        <div class="ctx-form">
          <label class="ctx-label">{{ menu.mode === 'create' ? (menu.createIsDir ? '新建文件夹' : '新建文件') : '重命名' }}</label>
          <input
            ref="draftInput"
            v-model="menu.draft"
            class="ctx-input"
            type="text"
            @keydown.enter.prevent="submitDraft"
            @keydown.esc.prevent="closeMenu"
          />
          <div class="ctx-form-actions">
            <button class="ctx-btn" type="button" @click="closeMenu">取消</button>
            <button class="ctx-btn ctx-btn-primary" type="button" @click="submitDraft">确定</button>
          </div>
        </div>
      </template>
    </div>
  </div>
</template>

<style scoped>
.file-panel {
  height: 100%;
  display: flex;
  flex-direction: column;
}

/* CR-33：「打开文件夹」入口在「文件」菜单与本面板空状态的文字按钮，
   面板内不放大按钮行、侧栏头部不放图标。 */

.file-tree {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  /* CR-32：左右 8px 内边距，行色块不贴侧栏边缘，与大纲面板一致 */
  padding: var(--sp-row-pad-y) 8px var(--sp-btn-pad-x);
}

.file-notice {
  margin: var(--sp-panel-pad-y) 8px 0;
  padding: var(--sp-panel-pad-y) var(--sp-btn-pad-x);
  border-radius: var(--radius-control);
  background: var(--bg-menu-hover);
  font-size: var(--fs-statusbar);
  color: var(--fg-secondary);
}

/* CR-32：空状态与大纲面板同一体系——图标 + 主文案 + 引导 + 文字按钮 CTA */
.panel-empty {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: var(--sp-btn-gap);
  padding: 16px 12px;
  text-align: center;
}
.panel-empty-icon {
  color: var(--fg-muted);
  opacity: 0.7;
}
.panel-empty-title {
  margin: 0;
  font-size: var(--fs-sidebar);
  color: var(--fg-secondary);
}
.panel-empty-hint {
  margin: 0;
  font-size: var(--fs-statusbar);
  line-height: var(--lh-sidebar);
  color: var(--fg-muted);
}
.panel-empty-action {
  margin-top: var(--sp-btn-gap);
  padding: 4px 12px;
  border: none;
  border-radius: var(--radius-control);
  background: transparent;
  color: var(--accent);
  font-family: var(--font-ui);
  font-size: var(--fs-sidebar);
  cursor: pointer;
  transition: background-color var(--dur-hover), color var(--dur-hover);
}
.panel-empty-action:hover {
  background: var(--bg-sidebar-hover);
  color: var(--fg-primary);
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

/* CR-30 右键菜单：fixed 浮层，样式取既有 token，不新增裸色值或刻度外间距。 */
.tree-context-menu {
  position: fixed;
  z-index: 100;
  /* CR-86 / UI-W08：与编辑器右键菜单同一宽度档位 token。 */
  min-width: var(--ui-menu-min-w);
  padding: var(--sp-row-pad-y) 0;
  background: var(--bg-menu);
  border: var(--border-w) solid var(--border);
  border-radius: var(--radius-float);
  box-shadow: var(--shadow-float);
  font-family: var(--font-ui);
  font-size: var(--fs-sidebar);
  color: var(--fg-primary);
}
.ctx-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--sp-btn-gap);
  width: 100%;
  min-height: var(--ui-menu-row-h);
  padding: var(--sp-row-pad-y) var(--sp-btn-pad-x);
  border: 0;
  background: transparent;
  color: inherit;
  font: inherit;
  text-align: left;
  cursor: pointer;
}
.ctx-item:hover {
  background: var(--bg-menu-hover);
}
.ctx-danger {
  color: var(--fg-danger, var(--fg-primary));
}
.ctx-sep {
  height: var(--border-w);
  margin: var(--sp-row-pad-y) 0;
  background: var(--border);
}
.ctx-form {
  padding: var(--sp-btn-pad-x);
}
.ctx-label {
  display: block;
  margin-bottom: var(--sp-row-pad-y);
  color: var(--fg-secondary);
}
.ctx-input {
  width: 100%;
  height: var(--ui-control-h);
  padding: 0 var(--sp-row-pad-y);
  border: var(--border-w) solid var(--border);
  border-radius: var(--radius-control);
  background: var(--bg-chrome);
  color: var(--fg-primary);
  font: inherit;
}
.ctx-form-actions {
  display: flex;
  justify-content: flex-end;
  gap: var(--sp-btn-gap);
  margin-top: var(--sp-row-pad-y);
}
.ctx-btn {
  height: var(--ui-control-h);
  padding: 0 var(--sp-btn-pad-x);
  border: var(--border-w) solid var(--border);
  border-radius: var(--radius-control);
  background: var(--bg-menu);
  color: var(--fg-secondary);
  font: inherit;
  cursor: pointer;
}
.ctx-btn-primary {
  color: var(--fg-primary);
  background: var(--bg-sidebar-hover);
}
</style>
