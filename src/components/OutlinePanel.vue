<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from "vue";
import type { EditorView } from "@milkdown/kit/prose/view";
import { TextSelection } from "@milkdown/kit/prose/state";

const props = defineProps<{ getEditorView: () => EditorView | null }>();

interface HeadingItem {
  level: number;
  text: string;
  pos: number;
}

const headings = ref<HeadingItem[]>([]);
const activePos = ref<number | null>(null);

let view: EditorView | null = null;
let observer: MutationObserver | null = null;
let scrollContainer: HTMLElement | null = null;
let collectFrame = 0;
let scrollFrame = 0;
let pollTimer: ReturnType<typeof setTimeout> | null = null;
let stopped = false;

function collectHeadings(): void {
  if (!view || !view.state) return;
  try {
    const items: HeadingItem[] = [];
    view.state.doc.descendants((node, pos) => {
      if (node.type.name === "heading") {
        items.push({
          level: node.attrs.level as number,
          text: node.textContent,
          pos,
        });
      }
      return true;
    });
    headings.value = items;
  } catch {
    // 视图处于更新中间态时忽略本次提取，下一次 MutationObserver 会重试。
  }
}

function scheduleCollect(): void {
  if (collectFrame) cancelAnimationFrame(collectFrame);
  collectFrame = requestAnimationFrame(() => {
    collectFrame = 0;
    collectHeadings();
    updateActive();
  });
}

/* 点击大纲：定位光标到标题并滚动到该位置。 */
function jumpTo(item: HeadingItem): void {
  if (!view || !view.state) return;
  try {
    const selection = TextSelection.near(view.state.doc.resolve(item.pos));
    view.dispatch(view.state.tr.setSelection(selection));
    const dom = view.nodeDOM(item.pos);
    if (dom instanceof HTMLElement) {
      dom.scrollIntoView({ block: "start" });
    }
    view.focus();
    activePos.value = item.pos;
  } catch {
    // 中间态忽略，不破坏当前编辑。
  }
}

/* 滚动跟随：取最后一个已越过容器顶部的标题作为当前项。 */
function updateActive(): void {
  if (!view || !scrollContainer || headings.value.length === 0) {
    activePos.value = null;
    return;
  }
  const containerTop = scrollContainer.getBoundingClientRect().top;
  let current: number | null = null;
  for (const heading of headings.value) {
    const dom = view.nodeDOM(heading.pos);
    if (dom instanceof HTMLElement) {
      if (dom.getBoundingClientRect().top - containerTop <= 24) {
        current = heading.pos;
      } else {
        break;
      }
    }
  }
  // 文档顶部留白期：第一个标题尚未越过阈值时，默认高亮第一个标题。
  if (current === null) {
    const firstDom = view.nodeDOM(headings.value[0].pos);
    if (firstDom instanceof HTMLElement) {
      current = headings.value[0].pos;
    }
  }
  activePos.value = current;
}

function onScroll(): void {
  if (scrollFrame) cancelAnimationFrame(scrollFrame);
  scrollFrame = requestAnimationFrame(() => {
    scrollFrame = 0;
    updateActive();
  });
}

/* 等待编辑器视图就绪：100ms 间隔轮询，最长 30 秒。
   编辑器创建在不同环境耗时不一，固定帧数的 rAF 等待可能过早放弃。 */
function init(attempts = 0): void {
  if (stopped) return;
  view = props.getEditorView();
  if (view) {
    connect();
    return;
  }
  if (attempts < 300) {
    pollTimer = setTimeout(() => init(attempts + 1), 100);
  }
}

function connect(): void {
  if (!view) return;
  scrollContainer = view.dom.closest(".editor-wrap");
  // 先绑定观察器，确保后续内容变化一定能触发重新提取。
  observer = new MutationObserver(scheduleCollect);
  observer.observe(view.dom, {
    childList: true,
    subtree: true,
    characterData: true,
  });
  scrollContainer?.addEventListener("scroll", onScroll, { passive: true });
  collectHeadings();
  updateActive();
}

onMounted(() => init());

onBeforeUnmount(() => {
  stopped = true;
  if (pollTimer) clearTimeout(pollTimer);
  observer?.disconnect();
  if (scrollContainer) scrollContainer.removeEventListener("scroll", onScroll);
  if (collectFrame) cancelAnimationFrame(collectFrame);
  if (scrollFrame) cancelAnimationFrame(scrollFrame);
});
</script>

<template>
  <div class="outline-panel">
    <p v-if="headings.length === 0" class="outline-empty">暂无标题</p>
    <ul v-else class="outline-list">
      <li
        v-for="item in headings"
        :key="item.pos"
        class="outline-item"
        :class="{ active: activePos === item.pos }"
        :style="{ paddingLeft: `${8 + (item.level - 1) * 12}px` }"
        @click="jumpTo(item)"
      >
        <span class="outline-text">{{ item.text || "（空标题）" }}</span>
      </li>
    </ul>
  </div>
</template>

<style scoped>
.outline-panel {
  height: 100%;
  overflow-y: auto;
  padding: var(--sp-panel-pad-y) 0;
}

.outline-list {
  margin: 0;
  padding: 0;
  list-style: none;
}

.outline-item {
  display: flex;
  align-items: center;
  min-height: var(--ui-sidebar-row-h);
  padding-top: var(--sp-row-pad-y);
  padding-right: 8px;
  padding-bottom: var(--sp-row-pad-y);
  font-size: var(--fs-sidebar);
  line-height: var(--lh-sidebar);
  color: var(--fg-secondary);
  cursor: pointer;
  border-radius: var(--radius-control);
  transition: background-color var(--dur-hover), color var(--dur-hover);
}
.outline-item:hover {
  background: var(--bg-sidebar-hover);
  color: var(--fg-primary);
}
.outline-item.active {
  background: var(--bg-sidebar-active);
  color: var(--fg-primary);
  font-weight: var(--fw-semibold);
}

.outline-text {
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.outline-empty {
  margin: 0;
  padding: 16px 12px;
  font-size: var(--fs-sidebar);
  color: var(--fg-muted);
}

.outline-panel::-webkit-scrollbar {
  width: 8px;
}
.outline-panel::-webkit-scrollbar-thumb {
  background: var(--border);
  border-radius: var(--radius-float);
}
.outline-panel::-webkit-scrollbar-track {
  background: transparent;
}
</style>
