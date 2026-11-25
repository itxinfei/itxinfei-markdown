<script setup lang="ts">
/* UI-W01 / UI-K04：页面内对话框统一外壳，尺寸与颜色全部引用 design token，
   不使用浏览器原生 alert / prompt（UI 铁律），也不复制任何官方对话框样式。 */
defineProps<{ title: string }>();
const emit = defineEmits<{ (e: "close"): void }>();
</script>

<template>
  <div class="dialog-mask" @click.self="emit('close')">
    <section class="dialog-card" role="dialog" aria-modal="true">
      <header class="dialog-head">
        <span class="dialog-title">{{ title }}</span>
        <button type="button" class="dialog-close" aria-label="关闭" @click="emit('close')">×</button>
      </header>
      <div class="dialog-body"><slot></slot></div>
      <footer class="dialog-foot"><slot name="footer"></slot></footer>
    </section>
  </div>
</template>
