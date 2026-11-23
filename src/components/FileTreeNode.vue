<script setup lang="ts">
/* 递归树节点：文件夹可展开/折叠，文件可选中。 */

interface FileNodeData {
  name: string;
  path: string;
  isDir: boolean;
  children: FileNodeData[];
}

defineProps<{
  node: FileNodeData;
  depth: number;
  expandedPaths: Set<string>;
  selectedPath: string | null;
}>();

const emit = defineEmits<{
  (e: "toggle", path: string): void;
  (e: "select", node: FileNodeData): void;
  (e: "context", node: FileNodeData, x: number, y: number): void;
}>();
</script>

<template>
  <div class="tree-node">
    <div
      class="tree-row"
      :class="{ selected: !node.isDir && selectedPath === node.path }"
      :style="{ paddingLeft: `${4 + depth * 12}px` }"
      tabindex="0"
      role="button"
      :data-tree-row="node.path"
      :aria-expanded="node.isDir ? expandedPaths.has(node.path) : undefined"
      :aria-label="node.name"
      @click="node.isDir ? emit('toggle', node.path) : emit('select', node)"
      @keydown.enter="node.isDir ? emit('toggle', node.path) : emit('select', node)"
      @keydown.space.prevent="node.isDir ? emit('toggle', node.path) : emit('select', node)"
      @contextmenu.prevent="emit('context', node, $event.clientX, $event.clientY)"
    >
      <span
        class="tree-arrow"
        :class="{
          expanded: expandedPaths.has(node.path),
          placeholder: !node.isDir,
        }"
      >
        <svg viewBox="0 0 10 10" width="10" height="10" fill="currentColor">
          <path d="M3 2l4 3-4 3V2z" />
        </svg>
      </span>

      <svg
        v-if="node.isDir"
        class="tree-icon"
        viewBox="0 0 16 16"
        width="15"
        height="15"
        fill="none"
        stroke="currentColor"
        stroke-width="1.4"
        stroke-linecap="round"
        stroke-linejoin="round"
      >
        <path d="M1.5 4.5v7A1.5 1.5 0 0 0 3 13h10a1.5 1.5 0 0 0 1.5-1.5V6A1.5 1.5 0 0 0 13 4.5H8L6.2 2.8H3A1.5 1.5 0 0 0 1.5 4.5z" />
      </svg>
      <svg
        v-else
        class="tree-icon"
        viewBox="0 0 16 16"
        width="15"
        height="15"
        fill="none"
        stroke="currentColor"
        stroke-width="1.4"
        stroke-linecap="round"
        stroke-linejoin="round"
      >
        <path d="M3.5 1.5h6L13 5v8a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V2.5a1 1 0 0 1 .5-1z" />
        <path d="M9.5 1.5V5H13" />
      </svg>

      <span class="tree-name">{{ node.name }}</span>
    </div>

    <template v-if="node.isDir && expandedPaths.has(node.path)">
      <FileTreeNode
        v-for="child in node.children"
        :key="child.path"
        :node="child"
        :depth="depth + 1"
        :expanded-paths="expandedPaths"
        :selected-path="selectedPath"
        @toggle="(path) => emit('toggle', path)"
        @select="(node) => emit('select', node)"
        @context="(node, x, y) => emit('context', node, x, y)"
      />
    </template>
  </div>
</template>

<style scoped>
.tree-row {
  display: flex;
  align-items: center;
  min-height: var(--ui-sidebar-row-h);
  margin: 1px 0;
  padding-top: var(--sp-row-pad-y);
  padding-right: 8px;
  padding-bottom: var(--sp-row-pad-y);
  font-size: var(--fs-sidebar);
  line-height: var(--lh-sidebar);
  color: var(--fg-secondary);
  cursor: pointer;
  /* CR-31：紧凑行用 6px 控件圆角，与大纲行一致 */
  border-radius: var(--radius-control);
  transition: background-color var(--dur-hover), color var(--dur-hover),
    box-shadow var(--dur-hover);
}
.tree-row:hover {
  background: var(--bg-sidebar-hover);
  color: var(--fg-primary);
}
.tree-row.selected {
  background: var(--bg-selected);
  color: var(--fg-selected);
  font-weight: var(--fw-semibold);
  /* CR-28：柔和抬升替代 accent 硬竖条 */
  box-shadow: var(--shadow-panel);
}
.tree-row:focus-visible {
  outline: var(--focus-ring);
  outline-offset: 1px;
}

.tree-arrow {
  flex: 0 0 12px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  margin-right: var(--sp-arrow-margin-x);
  color: var(--fg-muted);
  transition: transform var(--dur-hover);
}
.tree-arrow.expanded {
  transform: rotate(90deg);
}
.tree-arrow.placeholder {
  visibility: hidden;
}

.tree-icon {
  flex: 0 0 auto;
  margin-right: 4px;
  color: var(--fg-secondary);
}

.tree-name {
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}
</style>
