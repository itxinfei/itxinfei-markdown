<script setup lang="ts">
/* UI-L03 / UI-K04：查找替换条为编辑区内的浮层，不新增常驻面板。
   尺寸、颜色、间距全部由 styles.css 引用 design token，本组件不写数值。 */
import { computed, nextTick, ref, watch } from "vue";
import type { FindReplace } from "../composables/useFindReplace";

const props = defineProps<{ model: FindReplace; sourceMode: boolean }>();
const emit = defineEmits<{ (e: "close"): void }>();

const {
  visible,
  replaceMode,
  query,
  replacement,
  regex,
  caseSensitive,
  wholeWord,
  matchCount,
  currentIndex,
  focusToken,
  patternError,
} = props.model;

const findInput = ref<HTMLInputElement | null>(null);
const replaceInput = ref<HTMLInputElement | null>(null);

const countText = computed(() => {
  if (!query.value) return "0 / 0";
  const position = currentIndex.value >= 0 ? currentIndex.value + 1 : 0;
  return `${position} / ${matchCount.value}`;
});

/* 打开、切换「替换」行、或再次按 Ctrl+F 时把焦点交还输入框，
   保证连续按 Enter / F3 有效；focusToken 让 visible 不变时也能重新聚焦。 */
watch([visible, replaceMode, focusToken], ([isVisible]) => {
  if (!isVisible) return;
  void nextTick(() => {
    if (replaceMode.value && replaceInput.value) {
      replaceInput.value.focus();
    } else if (findInput.value) {
      findInput.value.focus();
      findInput.value.select();
    }
  });
});

function onFindKeydown(event: KeyboardEvent): void {
  if (event.key === "Enter") {
    event.preventDefault();
    if (event.shiftKey) props.model.findPrev();
    else props.model.findNext();
  } else if (event.key === "Escape") {
    event.preventDefault();
    emit("close");
  }
}
</script>

<template>
  <div v-if="visible" class="find-bar" role="dialog" aria-label="查找与替换">
    <div class="find-row">
      <input
        ref="findInput"
        v-model="query"
        class="find-input"
        type="text"
        placeholder="查找"
        spellcheck="false"
        @keydown="onFindKeydown"
      />
      <span class="find-count">{{ countText }}</span>
      <button class="find-btn" type="button" title="上一个 (Shift+Enter / Shift+F3)" @click="model.findPrev()">
        <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round">
          <path d="M8 12V4M4.5 7.5 8 4l3.5 3.5" />
        </svg>
      </button>
      <button class="find-btn" type="button" title="下一个 (Enter / F3)" @click="model.findNext()">
        <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round">
          <path d="M8 4v8M4.5 8.5 8 12l3.5-3.5" />
        </svg>
      </button>
      <span class="find-divider"></span>
      <button
        class="find-opt"
        :class="{ active: caseSensitive }"
        type="button"
        title="区分大小写"
        :aria-pressed="caseSensitive"
        @click="caseSensitive = !caseSensitive"
      >Aa</button>
      <button
        class="find-opt"
        :class="{ active: wholeWord }"
        type="button"
        title="全词匹配"
        :aria-pressed="wholeWord"
        @click="wholeWord = !wholeWord"
      >W</button>
      <button
        class="find-opt"
        :class="{ active: regex }"
        type="button"
        title="正则表达式"
        :aria-pressed="regex"
        @click="regex = !regex"
      >.*</button>
      <button class="find-btn" type="button" title="关闭 (Esc)" @click="emit('close')">
        <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round">
          <path d="M4 4l8 8M12 4l-8 8" />
        </svg>
      </button>
    </div>

    <div v-if="replaceMode" class="find-row">
      <input
        ref="replaceInput"
        v-model="replacement"
        class="find-input"
        type="text"
        placeholder="替换为"
        spellcheck="false"
        @keydown.enter.prevent="model.replaceCurrent()"
        @keydown.esc.prevent="emit('close')"
      />
      <button class="find-text-btn" type="button" @click="model.replaceCurrent()">替换</button>
      <button class="find-text-btn" type="button" @click="model.replaceAll()">全部替换</button>
    </div>

    <div v-if="patternError" class="find-hint">正则表达式无效，请检查后重试</div>
    <div v-else-if="sourceMode" class="find-hint">源码模式下查找不可用，请切回正常视图（Ctrl+/）</div>
    <div v-else-if="query && matchCount === 0" class="find-hint">没有匹配项</div>
  </div>
</template>
