<script setup lang="ts">
/* UI-W01 / T-033：页面内行列选择器，不弹原生对话框。首行固定为表头，
   hoverRow 表示数据行数，hoverCol 表示列数。 */
import { ref } from "vue";
import ModalFrame from "./ModalFrame.vue";

const emit = defineEmits<{
  (e: "close"): void;
  (e: "pick", rows: number, cols: number): void;
}>();

const MAX_ROWS = 6;
const MAX_COLS = 8;
const hoverRow = ref(0);
const hoverCol = ref(0);

function pick(): void {
  if (hoverRow.value && hoverCol.value) emit("pick", hoverRow.value, hoverCol.value);
}
function clear(): void {
  hoverRow.value = 0;
  hoverCol.value = 0;
}
</script>

<template>
  <ModalFrame title="插入表格" @close="emit('close')">
    <div class="table-picker">
      <div class="table-picker-grid" @mouseleave="clear">
        <div v-for="row in MAX_ROWS" :key="row" class="table-picker-row">
          <button
            v-for="col in MAX_COLS"
            :key="col"
            type="button"
            class="table-picker-cell"
            :class="{ on: row <= hoverRow && col <= hoverCol }"
            :aria-label="`${col} 列 ${row} 行`"
            @mouseenter="hoverRow = row; hoverCol = col"
            @focus="hoverRow = row; hoverCol = col"
            @click="pick"
          ></button>
        </div>
      </div>
      <p class="dialog-hint">
        {{ hoverCol ? `${hoverCol} 列 × ${hoverRow} 行` : "移动鼠标选择行列，单击插入" }}
        （首行固定为表头）
      </p>
    </div>
    <template #footer>
      <button type="button" class="dialog-btn" @click="emit('close')">取消</button>
      <button type="button" class="dialog-btn primary" :disabled="!hoverRow || !hoverCol" @click="pick">
        插入表格
      </button>
    </template>
  </ModalFrame>
</template>
