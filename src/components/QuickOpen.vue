<script setup lang="ts">
/* UI-L03 / UI-K04：快速打开为居中浮层，不新增常驻面板。
   P-02：同一浮层内提供「文件 / 正文」两种检索，正文结果由 Rust 倒排索引返回。
   样式统一落在 styles.css，全部引用 design token。 */
import { nextTick, ref, watch } from "vue";
import type { QuickOpen } from "../composables/useQuickOpen";

const props = defineProps<{ model: QuickOpen }>();
const emit = defineEmits<{ (e: "close"): void }>();

const {
  visible,
  mode,
  query,
  filtered,
  contentResults,
  contentMeta,
  activeIndex,
  activeCount,
  notice,
  busy,
  root,
} = props.model;
const input = ref<HTMLInputElement | null>(null);

watch(visible, (isVisible) => {
  if (isVisible) void nextTick(() => input.value?.focus());
});

watch(mode, () => {
  void nextTick(() => input.value?.focus());
});

function relativePath(path: string): string {
  const base = root.value;
  if (!base) return path;
  const normalizedBase = base.replace(/\\/g, "/").replace(/\/$/, "");
  const normalizedPath = path.replace(/\\/g, "/");
  return normalizedPath.startsWith(normalizedBase + "/")
    ? normalizedPath.slice(normalizedBase.length + 1)
    : path;
}

function onKeydown(event: KeyboardEvent): void {
  switch (event.key) {
    case "ArrowDown":
      event.preventDefault();
      props.model.move(1);
      break;
    case "ArrowUp":
      event.preventDefault();
      props.model.move(-1);
      break;
    case "Enter":
      event.preventDefault();
      void props.model.choose(activeIndex.value);
      break;
    case "Escape":
      event.preventDefault();
      emit("close");
      break;
    default:
      break;
  }
}
</script>

<template>
  <div v-if="visible" class="quick-open-mask" @click.self="emit('close')">
    <div class="quick-open" role="dialog" aria-label="快速打开">
      <div class="quick-open-head">
        <div class="quick-open-tabs" role="tablist" aria-label="检索类型">
          <button
            class="quick-open-tab"
            :class="{ active: mode === 'files' }"
            type="button"
            role="tab"
            :aria-selected="mode === 'files'"
            @click="model.setMode('files')"
          >
            文件
          </button>
          <button
            class="quick-open-tab"
            :class="{ active: mode === 'content' }"
            type="button"
            role="tab"
            :aria-selected="mode === 'content'"
            @click="model.setMode('content')"
          >
            正文
          </button>
        </div>
        <span v-if="contentMeta" class="quick-open-meta">{{ contentMeta }}</span>
      </div>

      <div class="quick-open-input-row">
        <input
          ref="input"
          v-model="query"
          class="quick-open-input"
          type="text"
          :placeholder="mode === 'content' ? '搜索工作区正文…' : '按文件名搜索当前文件夹…'"
          spellcheck="false"
          @keydown="onKeydown"
        />
        <button
          v-if="mode === 'files'"
          class="quick-open-btn"
          type="button"
          :disabled="busy"
          @click="model.rescan()"
        >
          切换文件夹
        </button>
        <button
          v-else
          class="quick-open-btn"
          type="button"
          :disabled="busy"
          @click="model.rebuildIndex()"
        >
          重建索引
        </button>
      </div>

      <div v-if="notice" class="quick-open-notice">{{ notice }}</div>
      <div
        v-else-if="mode === 'content' && !query.trim()"
        class="quick-open-notice"
      >
        输入关键词搜索工作区正文
      </div>

      <ul v-if="mode === 'files'" class="quick-open-list">
        <li
          v-for="(file, index) in filtered"
          :key="file.path"
          class="quick-open-item"
          :class="{ active: index === activeIndex }"
          @mousemove="activeIndex = index"
          @click="model.choose(index)"
        >
          <span class="quick-open-name">{{ file.name }}</span>
          <span class="quick-open-path">{{ relativePath(file.path) }}</span>
          <span v-if="file.summary" class="quick-open-summary">{{ file.summary }}</span>
        </li>
      </ul>

      <ul v-else class="quick-open-list">
        <li
          v-for="(hit, index) in contentResults"
          :key="`${hit.path}:${hit.line}`"
          class="quick-open-item"
          :class="{ active: index === activeIndex }"
          @mousemove="activeIndex = index"
          @click="model.choose(index)"
        >
          <span class="quick-open-name">
            {{ hit.name }}
            <span class="quick-open-line">第 {{ hit.line }} 行</span>
          </span>
          <span
            v-if="relativePath(hit.path) !== hit.name"
            class="quick-open-path"
          >{{ relativePath(hit.path) }}</span>
          <span class="quick-open-snippet">{{ hit.snippet }}</span>
        </li>
      </ul>

      <div class="quick-open-foot">
        <span>↑↓ 选择 · Enter 打开 · Esc 关闭</span>
        <span class="quick-open-root">
          {{ activeCount }} 项 · {{ root || "未选择文件夹" }}
        </span>
      </div>
    </div>
  </div>
</template>
