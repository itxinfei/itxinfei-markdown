<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue";

export interface DocumentTabView {
  id: number;
  fileName: string;
  filePath: string;
  dirty: boolean;
}

const props = defineProps<{
  tabs: DocumentTabView[];
  activeId: number;
}>();

const emit = defineEmits<{
  (e: "activate", id: number): void;
  (e: "close", id: number): void;
}>();

/* UI-L06：标签栏最多同时铺 6 枚；第 7 枚起收进「更多」菜单，避免顶部被大量文档挤满。
   活动标签始终留在可见区；若它原本在隐藏段，则用第 6 个槽位替换展示。 */
const MAX_VISIBLE = 6;
const root = ref<HTMLElement | null>(null);
const menuOpen = ref(false);

const visibleTabs = computed(() => {
  if (props.tabs.length <= MAX_VISIBLE) return props.tabs;
  const activeIndex = props.tabs.findIndex((tab) => tab.id === props.activeId);
  if (activeIndex >= 0 && activeIndex < MAX_VISIBLE) return props.tabs.slice(0, MAX_VISIBLE);
  const first = props.tabs.slice(0, MAX_VISIBLE - 1);
  const active = activeIndex >= 0 ? props.tabs[activeIndex] : props.tabs[0];
  return active ? [...first, active] : first;
});

const hiddenTabs = computed(() => {
  const visibleIds = new Set(visibleTabs.value.map((tab) => tab.id));
  return props.tabs.filter((tab) => !visibleIds.has(tab.id));
});

function selectFromMenu(id: number): void {
  emit("activate", id);
  menuOpen.value = false;
}

function closeFromMenu(id: number): void {
  emit("close", id);
}

function onDocumentPointerDown(event: PointerEvent): void {
  if (!menuOpen.value) return;
  if (root.value && event.target instanceof Node && !root.value.contains(event.target)) {
    menuOpen.value = false;
  }
}

function onKeydown(event: KeyboardEvent): void {
  if (event.key === "Escape") menuOpen.value = false;
}

watch(() => props.activeId, () => { menuOpen.value = false; });
watch(() => hiddenTabs.value.length, (count) => { if (count === 0) menuOpen.value = false; });

onMounted(() => {
  document.addEventListener("pointerdown", onDocumentPointerDown);
  document.addEventListener("keydown", onKeydown);
});
onBeforeUnmount(() => {
  document.removeEventListener("pointerdown", onDocumentPointerDown);
  document.removeEventListener("keydown", onKeydown);
});
</script>

<template>
  <nav ref="root" class="tabbar" role="tablist" aria-label="打开的文档">
    <div class="tab-scroll">
      <div
        v-for="tab in visibleTabs"
        :key="tab.id"
        class="doc-tab"
        :class="{ active: tab.id === activeId }"
        :data-tab-id="tab.id"
        :data-tab-path="tab.filePath"
      >
        <button
          class="doc-tab-title"
          type="button"
          role="tab"
          :aria-selected="tab.id === activeId"
          :title="tab.filePath || tab.fileName"
          @click="emit('activate', tab.id)"
        >
          <span class="doc-tab-name">{{ tab.fileName }}</span>
          <span v-if="tab.dirty" class="doc-tab-dirty" aria-hidden="true">*</span>
        </button>
        <button
          class="doc-tab-close"
          type="button"
          :aria-label="`关闭 ${tab.fileName}`"
          title="关闭"
          @click.stop="emit('close', tab.id)"
        >×</button>
      </div>
    </div>

    <button
      v-if="hiddenTabs.length"
      class="tab-more"
      type="button"
      aria-haspopup="menu"
      :aria-expanded="menuOpen"
      :title="`还有 ${hiddenTabs.length} 个文档`"
      @click.stop="menuOpen = !menuOpen"
    >更多 {{ hiddenTabs.length }}</button>

    <div v-if="menuOpen && hiddenTabs.length" class="tab-more-menu" role="menu" aria-label="其他打开的文档">
      <div class="tab-menu-head">其他文档 · {{ hiddenTabs.length }}</div>
      <div v-for="tab in hiddenTabs" :key="tab.id" class="tab-menu-row">
        <button
          class="tab-menu-item"
          type="button"
          role="menuitem"
          :data-tab-id="tab.id"
          :title="tab.filePath || tab.fileName"
          @click="selectFromMenu(tab.id)"
        >
          <span class="tab-menu-name">{{ tab.fileName }}</span>
          <span v-if="tab.dirty" class="tab-menu-dirty" aria-hidden="true">*</span>
        </button>
        <button
          class="tab-menu-close"
          type="button"
          role="menuitem"
          :aria-label="`关闭 ${tab.fileName}`"
          title="关闭"
          @click.stop="closeFromMenu(tab.id)"
        >×</button>
      </div>
    </div>
  </nav>
</template>

<style scoped>
/* UI-L06：仅 ≥2 个文档时由父组件挂载；单行 32px，文字 + 关闭，无彩色高亮/图标。 */
.tabbar {
  position: relative;
  display: flex;
  align-items: center;
  flex: 0 0 var(--ui-tabbar-h);
  height: var(--ui-tabbar-h);
  min-width: 0;
  background: var(--bg-chrome);
  border-bottom: 1px solid var(--border);
}
.tab-scroll {
  display: flex;
  flex: 1;
  align-items: center;
  gap: 4px;
  height: 100%;
  min-width: 0;
  padding: 0 8px;
  overflow-x: auto;
  overflow-y: hidden;
  scrollbar-width: none;
}
.tab-scroll::-webkit-scrollbar {
  display: none;
}
.doc-tab {
  display: flex;
  flex: 0 0 auto;
  align-items: center;
  max-width: 180px;
  height: 24px;
  border-radius: var(--radius-control);
  color: var(--fg-secondary);
}
.doc-tab.active {
  background: var(--bg-sidebar-active);
  color: var(--fg-primary);
}
.doc-tab-title {
  display: flex;
  align-items: center;
  gap: 4px;
  min-width: 0;
  height: 24px;
  padding: 0 4px 0 8px;
  border: 0;
  border-radius: var(--radius-control) 0 0 var(--radius-control);
  background: transparent;
  color: inherit;
  font: inherit;
  font-size: 12px;
  cursor: pointer;
}
.doc-tab-name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.doc-tab-dirty {
  color: var(--fg-muted);
}
.doc-tab-close {
  width: 16px;
  height: 16px;
  padding: 0;
  border: 0;
  border-radius: var(--radius-control);
  background: transparent;
  color: var(--fg-muted);
  font-size: 12px;
  line-height: 1;
  cursor: pointer;
}
.doc-tab-close:hover {
  background: var(--bg-menu-hover);
  color: var(--fg-primary);
}
.tab-more {
  flex: 0 0 auto;
  height: 24px;
  margin-right: 8px;
  padding: 0 var(--sp-btn-pad-x);
  border: var(--border-w) solid var(--border);
  border-radius: var(--radius-control);
  background: var(--bg-menu);
  color: var(--fg-secondary);
  font: inherit;
  font-size: 12px;
  cursor: pointer;
}
.tab-more:hover,
.tab-more[aria-expanded="true"] {
  background: var(--bg-menu-hover);
  color: var(--fg-primary);
}
.tab-more-menu {
  position: absolute;
  top: calc(100% + 4px);
  right: 8px;
  z-index: 30;
  width: 220px;
  max-height: 280px;
  padding: 4px;
  overflow-y: auto;
  background: var(--bg-menu);
  border: var(--border-w) solid var(--border);
  border-radius: var(--radius-modal-btn);
  box-shadow: var(--shadow-modal);
}
.tab-menu-head {
  padding: 4px 8px;
  color: var(--fg-muted);
  font-size: 11px;
}
.tab-menu-row {
  display: flex;
  align-items: center;
  border-radius: var(--radius-control);
}
.tab-menu-row:hover {
  background: var(--bg-menu-hover);
}
.tab-menu-item {
  display: flex;
  align-items: center;
  gap: 4px;
  min-width: 0;
  flex: 1;
  height: 28px;
  padding: 0 8px;
  border: 0;
  background: transparent;
  color: var(--fg-primary);
  font: inherit;
  font-size: 12px;
  text-align: left;
  cursor: pointer;
}
.tab-menu-name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.tab-menu-dirty {
  color: var(--fg-muted);
}
.tab-menu-close {
  width: 20px;
  height: 20px;
  margin-right: 4px;
  padding: 0;
  border: 0;
  border-radius: var(--radius-control);
  background: transparent;
  color: var(--fg-muted);
  font-size: 12px;
  line-height: 1;
  cursor: pointer;
}
.tab-menu-close:hover {
  background: var(--bg-sidebar-active);
  color: var(--fg-primary);
}
.doc-tab-title:focus-visible,
.doc-tab-close:focus-visible,
.tab-more:focus-visible,
.tab-menu-item:focus-visible,
.tab-menu-close:focus-visible {
  outline: var(--focus-ring-w, 2px) solid var(--accent);
  outline-offset: 2px;
}
</style>
