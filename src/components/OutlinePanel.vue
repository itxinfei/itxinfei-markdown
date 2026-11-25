<script setup lang="ts">
/*
 * 大纲面板（CR-21 重写）：
 * 直接从编辑区 DOM 的 h1~h6 提取标题，不依赖 ProseMirror EditorView。
 * 背景：Milkdown 的 editor.action 回调在部分环境（headless / 异步 init）下拿不到
 * view，导致旧实现大纲恒为「暂无标题」。DOM 是渲染后的确定事实，用它更健壮。
 * 能力：点击跳转 + 滚动高亮 + 光标跟随（均基于 DOM，rAF 合并降低开销）。
 */
import { onBeforeUnmount, onMounted, ref } from "vue";

defineProps<{ getEditorView?: () => unknown }>();

interface HeadingItem {
  level: number;
  text: string;
  id: string;
}

const headings = ref<HeadingItem[]>([]);
const activeId = ref<string | null>(null);

let host: HTMLElement | null = null; // 标题容器 .milkdown-host / .ProseMirror
let scrollContainer: HTMLElement | null = null;
let observer: MutationObserver | null = null;
let collectFrame = 0;
let scrollFrame = 0;
let activityFrame = 0;
let stopped = false;
/* 点击跳转后短暂抑制滚动跟随，避免文档无法滚到位时高亮被回退到上一项。 */
let suppressScrollUntil = 0;

function collect(): void {
  if (!host) return;
  try {
    const nodes = Array.from(host.querySelectorAll("h1, h2, h3, h4, h5, h6"));
    const items: HeadingItem[] = nodes.map((el) => {
      let id = el.id;
      if (!id) {
        id = `outline-${items.length}-${(el.textContent || "").slice(0, 8)}`;
        el.id = id;
      }
      return { level: Number(el.tagName[1]), text: el.textContent || "", id };
    });
    headings.value = items;
    if (items.length) activeId.value = activeId.value || items[0].id;
  } catch {
    /* 渲染中间态忽略，下一次观察回调重试 */
  }
}

function scheduleCollect(): void {
  if (collectFrame) cancelAnimationFrame(collectFrame);
  collectFrame = requestAnimationFrame(() => {
    collectFrame = 0;
    collect();
    updateActiveByScroll();
  });
}

/* 点击大纲：滚动目标标题到视口顶部并高亮。 */
function jumpTo(item: HeadingItem): void {
  const el = host?.querySelector(`[id="${CSS.escape(item.id)}"]`);
  if (!(el instanceof HTMLElement)) return;
  activeId.value = item.id;
  suppressScrollUntil = Date.now() + 600; // 覆盖 smooth scroll 时长
  el.scrollIntoView({ block: "start", behavior: "smooth" });
}

/* 滚动跟随：取最后一个越过容器顶部 24px 的标题。 */
function updateActiveByScroll(): void {
  if (!host || !scrollContainer || headings.value.length === 0) return;
  const top = scrollContainer.getBoundingClientRect().top;
  let current = headings.value[0].id;
  for (const item of headings.value) {
    const el = host.querySelector(`[id="${CSS.escape(item.id)}"]`);
    if (el && el.getBoundingClientRect().top - top <= 24) current = item.id;
    else break;
  }
  activeId.value = current;
}

/* 光标跟随：光标所在/之前最近的标题高亮。基于 DOM Selection，不依赖 ProseMirror。 */
function updateActiveByCaret(): void {
  if (!host || headings.value.length === 0) return;
  const sel = window.getSelection();
  if (!sel || sel.rangeCount === 0 || !sel.anchorNode) return;
  let node: Node | null = sel.anchorNode;
  const anchor = node.nodeType === Node.TEXT_NODE ? node.parentElement : (node as HTMLElement);
  if (!anchor) return;
  const heading = anchor.closest("h1,h2,h3,h4,h5,h6") as HTMLElement | null;
  if (heading && heading.id) {
    activeId.value = heading.id;
    return;
  }
  // 光标在普通段落：取 DOM 顺序中最后一个位于其之前的标题
  const all = Array.from(host.querySelectorAll("h1,h2,h3,h4,h5,h6")) as HTMLElement[];
  for (const h of all) {
    if (!anchor.compareDocumentPosition(h) || (h.compareDocumentPosition(anchor) & Node.DOCUMENT_POSITION_FOLLOWING)) {
      if (h.id) activeId.value = h.id;
    }
  }
}

function scheduleActivity(): void {
  if (activityFrame) cancelAnimationFrame(activityFrame);
  activityFrame = requestAnimationFrame(() => {
    activityFrame = 0;
    updateActiveByCaret();
  });
}

function onScroll(): void {
  if (Date.now() < suppressScrollUntil) return;
  if (scrollFrame) cancelAnimationFrame(scrollFrame);
  scrollFrame = requestAnimationFrame(() => {
    scrollFrame = 0;
    updateActiveByScroll();
  });
}

function init(attempts = 0): void {
  if (stopped) return;
  host = document.querySelector(".milkdown-host .ProseMirror") || document.querySelector(".ProseMirror");
  if (host) {
    scrollContainer = document.querySelector(".editor-wrap");
    observer = new MutationObserver(scheduleCollect);
    observer.observe(host, { childList: true, subtree: true, characterData: true });
    scrollContainer?.addEventListener("scroll", onScroll, { passive: true });
    document.addEventListener("selectionchange", scheduleActivity);
    collect();
    updateActiveByScroll();
    return;
  }
  if (attempts < 100) window.setTimeout(() => init(attempts + 1), 100);
}

onMounted(() => init());

onBeforeUnmount(() => {
  stopped = true;
  observer?.disconnect();
  if (scrollContainer) scrollContainer.removeEventListener("scroll", onScroll);
  document.removeEventListener("selectionchange", scheduleActivity);
  if (collectFrame) cancelAnimationFrame(collectFrame);
  if (scrollFrame) cancelAnimationFrame(scrollFrame);
  if (activityFrame) cancelAnimationFrame(activityFrame);
});
</script>

<template>
  <div class="outline-panel">
    <div v-if="headings.length === 0" class="panel-empty">
      <svg class="panel-empty-icon" viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="M4 5h16M4 10h16M4 15h10M4 20h7" />
      </svg>
      <p class="panel-empty-title">暂无标题</p>
      <p class="panel-empty-hint">在编辑器中写入 标题 后自动生成</p>
    </div>
    <ul v-else class="outline-list">
      <li
        v-for="item in headings"
        :key="item.id"
        class="outline-item"
        :class="[`lv-${item.level}`, { active: activeId === item.id }]"
        :style="{ paddingLeft: `${6 + (item.level - 1) * 14}px` }"
        tabindex="0"
        role="button"
        :aria-label="`跳转到 ${item.text}`"
        @click="jumpTo(item)"
        @keydown.enter="jumpTo(item)"
        @keydown.space.prevent="jumpTo(item)"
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
  /* CR-32：左右 8px 内边距，行色块不再贴侧栏边缘 */
  padding: var(--sp-panel-pad-y) 8px var(--sp-btn-pad-x);
}

.outline-list {
  margin: 0;
  padding: 0;
  list-style: none;
  display: flex;
  flex-direction: column;
}

.outline-item {
  display: flex;
  align-items: center;
  min-height: var(--ui-sidebar-row-h);
  /* CR-32：色块左右收进由 panel padding 承担；CR-57：去掉 1px 行间隙，行连续 */
  padding-top: var(--sp-row-pad-y);
  padding-right: 8px;
  padding-bottom: var(--sp-row-pad-y);
  font-size: var(--fs-sidebar);
  line-height: var(--lh-sidebar);
  color: var(--fg-primary);
  cursor: pointer;
  /* CR-31：紧凑行用 6px 控件圆角，10px 面板圆角只留给药丸容器 */
  border-radius: var(--radius-control);
  transition: background-color var(--dur-hover), color var(--dur-hover),
    box-shadow var(--dur-hover);
}

/* CR-32：标题层级视觉——级别越高越重；CR-47（用户反馈「不要设计过度的颜色」）：
   层级只靠字重区分，文字统一正文黑，不再多级灰阶 */
.outline-item.lv-1 {
  color: var(--fg-primary);
  font-weight: var(--fw-semibold);
}
.outline-item.lv-2 {
  color: var(--fg-primary);
}
.outline-item.lv-3,
.outline-item.lv-4 {
  color: var(--fg-primary);
}
.outline-item.lv-5,
.outline-item.lv-6 {
  color: var(--fg-primary);
}

.outline-item:hover {
  background: var(--bg-sidebar-hover);
  color: var(--fg-primary);
}
.outline-item.active {
  background: var(--bg-selected);
  color: var(--fg-primary);
  font-weight: var(--fw-semibold);
  /* CR-28：柔和抬升替代 accent 硬竖条 */
  box-shadow: var(--shadow-panel);
}
.outline-item:focus-visible {
  outline: var(--focus-ring);
  outline-offset: 1px;
}

.outline-text {
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}

/* CR-32：空状态与文件面板同一体系——图标 + 主文案 + 引导文案 */
.panel-empty {
  height: 100%;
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
