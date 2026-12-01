<script setup lang="ts">
/* P-07：Markdown 表格看板。拖动卡片改写状态单元格，改标题写回表格；
   所有改动仍是同一份 .md，无 JSON/SQLite 私有副本。 */
import { computed } from "vue";
import {
  BOARD_TEMPLATE,
  addBoardCard,
  boardStatuses,
  parseBoard,
  setBoardCell,
} from "../utils/board";

const props = defineProps<{ content: string }>();
const emit = defineEmits<{ change: [markdown: string] }>();

const board = computed(() => parseBoard(props.content));
const statuses = computed(() => (board.value ? boardStatuses(board.value) : []));

const grouped = computed(() =>
  statuses.value.map((status) => ({
    status,
    cards: (board.value?.rows || [])
      .map((row, index) => ({ index, title: row[board.value!.titleCol] || "未命名" }))
      .filter((card) => (board.value!.rows[card.index][board.value!.statusCol] || "") === status),
  })),
);

function updateTitle(rowIndex: number, event: Event): void {
  const value = (event.target as HTMLInputElement).value.trim() || "未命名";
  if (!board.value) return;
  emit("change", setBoardCell(props.content, rowIndex, board.value.titleCol, value));
}

function onDrop(status: string, event: DragEvent): void {
  event.preventDefault();
  if (!board.value) return;
  const rowIndex = Number(event.dataTransfer?.getData("text/plain") || "-1");
  if (rowIndex < 0 || rowIndex >= board.value.rows.length) return;
  emit("change", setBoardCell(props.content, rowIndex, board.value.statusCol, status));
}

function addCard(status: string): void {
  emit("change", addBoardCard(props.content, status));
}

function insertBoard(): void {
  const body = props.content.trimEnd();
  emit("change", body ? `${body}\n\n${BOARD_TEMPLATE}\n` : `${BOARD_TEMPLATE}\n`);
}
</script>

<template>
  <div class="kanban-panel">
    <div v-if="!board" class="kanban-empty">
      <p>当前文档还没有看板表格。</p>
      <p class="kanban-hint">插入一张「状态 / 任务 / 负责人」表格即可切换为看板。</p>
      <button class="kanban-primary" type="button" @click="insertBoard">插入看板表格</button>
    </div>

    <div v-else class="kanban-board">
      <section
        v-for="column in grouped"
        :key="column.status"
        class="kanban-column"
        @dragover.prevent
        @drop="onDrop(column.status, $event)"
      >
        <header class="kanban-column-head">
          <span class="kanban-status">{{ column.status }}</span>
          <span class="kanban-count">{{ column.cards.length }}</span>
        </header>
        <div class="kanban-cards">
          <article
            v-for="card in column.cards"
            :key="`${card.index}-${card.title}`"
            class="kanban-card"
            draggable="true"
            @dragstart="$event.dataTransfer?.setData('text/plain', String(card.index))"
          >
            <input
              class="kanban-card-title"
              :value="card.title"
              aria-label="任务标题"
              @change="updateTitle(card.index, $event)"
            />
            <span class="kanban-card-index">#{{ card.index + 1 }}</span>
          </article>
          <button class="kanban-add" type="button" @click="addCard(column.status)">+ 新建卡片</button>
        </div>
      </section>
    </div>
  </div>
</template>

<style scoped>
.kanban-panel {
  height: 100%;
  overflow: auto;
  padding: var(--sp-row-pad-y) var(--sp-actions-pad-x);
  font-size: var(--fs-sidebar);
  color: var(--fg-primary);
}
.kanban-empty {
  padding: var(--sp-modal-gap) 0;
  color: var(--fg-secondary);
}
.kanban-empty p {
  margin: 0 0 var(--sp-btn-gap);
}
.kanban-hint {
  color: var(--fg-muted);
  font-size: var(--fs-statusbar);
  line-height: 1.6;
}
.kanban-primary {
  height: var(--ui-modal-btn-h);
  padding: 0 var(--sp-modal-item-pad);
  border: var(--border-w) solid var(--accent);
  border-radius: var(--radius-modal-btn);
  background: var(--accent);
  color: var(--fg-on-accent);
  font: inherit;
  cursor: pointer;
}
.kanban-board {
  display: grid;
  grid-template-columns: repeat(3, minmax(110px, 1fr));
  gap: var(--sp-btn-gap);
  min-width: 360px;
}
.kanban-column {
  display: flex;
  flex-direction: column;
  min-height: 200px;
  border: var(--border-w) solid var(--divider-soft);
  border-radius: var(--radius-modal-btn);
  background: var(--bg-chrome);
}
.kanban-column-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: var(--sp-btn-gap) var(--sp-btn-pad-x);
  border-bottom: var(--border-w) solid var(--divider-soft);
}
.kanban-status {
  font-weight: var(--fw-semibold);
}
.kanban-count {
  color: var(--fg-muted);
  font-size: var(--fs-statusbar);
}
.kanban-cards {
  display: flex;
  flex-direction: column;
  gap: var(--sp-btn-gap);
  padding: var(--sp-btn-gap);
}
.kanban-card {
  padding: var(--sp-btn-gap);
  border: var(--border-w) solid var(--divider-soft);
  border-radius: var(--radius-modal-btn);
  background: var(--bg-menu);
  cursor: grab;
}
.kanban-card:active {
  cursor: grabbing;
}
.kanban-card-title {
  width: 100%;
  padding: 0;
  border: none;
  background: transparent;
  color: var(--fg-primary);
  font: inherit;
  font-weight: var(--fw-semibold);
}
.kanban-card-title:focus {
  outline: none;
  box-shadow: 0 0 0 var(--border-w) var(--accent);
}
.kanban-card-index {
  color: var(--fg-muted);
  font-size: var(--fs-statusbar);
}
.kanban-add {
  height: var(--ui-modal-btn-h);
  border: var(--border-w) dashed var(--divider-soft);
  border-radius: var(--radius-modal-btn);
  background: transparent;
  color: var(--fg-secondary);
  font: inherit;
  cursor: pointer;
}
</style>
