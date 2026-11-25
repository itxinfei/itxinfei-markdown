<script setup lang="ts">
/* UI-W01 / T-042：链接输入浮层，替代原来固定 https:// 的占位实现。
   选中文字作为显示文本；无选区时可手填文本，由 App 在同一事务里写入。 */
import { onMounted, ref } from "vue";
import ModalFrame from "./ModalFrame.vue";

const props = defineProps<{ initialText: string }>();
const emit = defineEmits<{
  (e: "close"): void;
  (e: "submit", href: string, text: string): void;
}>();

const href = ref("https://");
const text = ref(props.initialText);
const inputRef = ref<HTMLInputElement | null>(null);

onMounted(() => {
  inputRef.value?.focus();
  inputRef.value?.select();
});

function submit(): void {
  const url = href.value.trim();
  if (!url) return;
  emit("submit", url, text.value.trim());
}
</script>

<template>
  <ModalFrame title="插入超链接" @close="emit('close')">
    <div class="dialog-form">
      <label class="dialog-label" for="xf-link-url">链接地址</label>
      <input
        id="xf-link-url"
        ref="inputRef"
        v-model="href"
        class="dialog-input"
        type="text"
        spellcheck="false"
        placeholder="https://example.com"
        @keydown.enter.prevent="submit"
      />
      <label class="dialog-label" for="xf-link-text">显示文字</label>
      <input
        id="xf-link-text"
        v-model="text"
        class="dialog-input"
        type="text"
        placeholder="留空则使用链接地址"
        @keydown.enter.prevent="submit"
      />
      <p class="dialog-hint">支持 http(s)、mailto、相对路径；脚本类地址会被忽略。</p>
    </div>
    <template #footer>
      <button type="button" class="dialog-btn" @click="emit('close')">取消</button>
      <button type="button" class="dialog-btn primary" @click="submit">插入</button>
    </template>
  </ModalFrame>
</template>
