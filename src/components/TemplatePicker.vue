<script setup lang="ts">
/* P-05 模板选择 / 管理：列表、插入、保存、导入、导出。
 * 模板始终是普通 Markdown；插入由 App 追加到当前编辑器内容。 */
import { onMounted, ref, watch } from "vue";
import { invoke } from "@tauri-apps/api/core";

interface TemplateEntry {
  id: string;
  name: string;
  body: string;
}

const props = defineProps<{ open: boolean }>();
const emit = defineEmits<{
  (e: "close"): void;
  (e: "insert", body: string): void;
}>();

const templates = ref<TemplateEntry[]>([]);
const name = ref("");
const body = ref("");
const editingId = ref("");
const notice = ref("");
const busy = ref(false);

async function load(): Promise<void> {
  notice.value = "";
  busy.value = true;
  try {
    templates.value = await invoke<TemplateEntry[]>("list_templates");
  } catch (error) {
    notice.value = String(error);
  } finally {
    busy.value = false;
  }
}

function useTemplate(entry: TemplateEntry): void {
  editingId.value = entry.id;
  name.value = entry.name;
  body.value = entry.body;
  notice.value = `已载入「${entry.name}」，可编辑后保存`;
}

async function save(): Promise<void> {
  if (!name.value.trim() || !body.value.trim()) {
    notice.value = "名称和内容都不能为空";
    return;
  }
  busy.value = true;
  try {
    const saved = await invoke<TemplateEntry>("save_template", { name: name.value, body: body.value });
    editingId.value = saved.id;
    await load();
    notice.value = `已保存「${saved.name}」`;
  } catch (error) {
    notice.value = String(error);
  } finally {
    busy.value = false;
  }
}

async function importOne(): Promise<void> {
  busy.value = true;
  notice.value = "";
  try {
    const imported = await invoke<TemplateEntry | null>("import_template", { path: null });
    if (imported) {
      await load();
      notice.value = `已导入「${imported.name}」`;
    }
  } catch (error) {
    notice.value = String(error);
  } finally {
    busy.value = false;
  }
}

async function exportOne(entry: TemplateEntry): Promise<void> {
  busy.value = true;
  notice.value = "";
  try {
    const saved = await invoke<string | null>("export_template", { id: entry.id, path: null });
    if (saved) notice.value = `已导出到 ${saved}`;
  } catch (error) {
    notice.value = String(error);
  } finally {
    busy.value = false;
  }
}

function insert(entry: TemplateEntry): void {
  emit("insert", entry.body);
}

onMounted(() => { if (props.open) void load(); });
watch(() => props.open, (open) => { if (open) void load(); });
</script>

<template>
  <div v-if="open" class="template-mask" data-template-mask @click.self="emit('close')">
    <section class="template-modal" role="dialog" aria-label="模板" data-template-panel>
      <header class="template-head">
        <span class="template-title">模板</span>
        <button class="template-link" type="button" @click="emit('close')">关闭</button>
      </header>

      <div class="template-list" data-template-list>
        <button
          v-for="entry in templates"
          :key="entry.id"
          class="template-row"
          :class="{ active: editingId === entry.id }"
          type="button"
          :data-template-id="entry.id"
          @click="useTemplate(entry)"
        >
          <span class="template-row-name">{{ entry.name }}</span>
          <span class="template-row-actions">
            <span class="template-mini" role="button" tabindex="0" @click.stop="insert(entry)" @keydown.enter.stop="insert(entry)">插入</span>
            <span class="template-mini" role="button" tabindex="0" @click.stop="exportOne(entry)" @keydown.enter.stop="exportOne(entry)">导出</span>
          </span>
        </button>
        <div v-if="templates.length === 0 && !busy" class="template-empty">暂无模板，可新建或导入</div>
      </div>

      <div class="template-editor">
        <input v-model="name" class="template-name" data-template-name placeholder="模板名称" maxlength="80" />
        <textarea v-model="body" class="template-body" data-template-body placeholder="模板内容（标准 Markdown）"></textarea>
      </div>

      <div v-if="notice" class="template-notice" data-template-notice>{{ notice }}</div>

      <footer class="template-actions">
        <button class="template-btn" type="button" :disabled="busy" data-template-import @click="importOne">导入…</button>
        <button class="template-btn is-primary" type="button" :disabled="busy" data-template-save @click="save">保存模板</button>
      </footer>
    </section>
  </div>
</template>

<style scoped>
.template-mask {
  position: fixed;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  background: color-mix(in srgb, var(--bg-app) 55%, transparent);
  z-index: 80;
}
.template-modal {
  width: 540px;
  max-width: calc(100vw - var(--sp-actions-pad-x) * 2);
  max-height: 78vh;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  background: var(--bg-chrome);
  border: var(--border-w) solid var(--divider-soft);
  border-radius: var(--radius-panel);
  font-family: var(--font-ui);
  font-size: var(--fs-sidebar);
}

.template-head,
.template-actions {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: var(--sp-panel-pad-y) var(--sp-actions-pad-x);
  border-bottom: var(--border-w) solid var(--divider-soft);
}
.template-title { font-weight: var(--fw-heading); color: var(--fg-primary); }
.template-link {
  border: 0; background: transparent; color: var(--fg-secondary); font: inherit; cursor: pointer;
}
.template-link:hover { color: var(--fg-primary); }

.template-list {
  max-height: calc(var(--ui-control-h) * 5);
  overflow: auto;
  border-bottom: var(--border-w) solid var(--divider-soft);
}
.template-row {
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--sp-btn-gap);
  min-height: var(--ui-control-h);
  padding: 0 var(--sp-actions-pad-x);
  border: 0;
  background: transparent;
  color: var(--fg-primary);
  font: inherit;
  text-align: left;
  cursor: pointer;
}
.template-row:hover,
.template-row.active { background: var(--bg-sidebar-hover); }
.template-row-name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.template-row-actions { display: flex; gap: var(--sp-btn-gap); flex: 0 0 auto; }
.template-mini {
  padding: var(--sp-btn-gap) var(--sp-btn-pad-x);
  border: var(--border-w) solid var(--divider-soft);
  border-radius: var(--radius-control);
  color: var(--fg-secondary);
  font-size: var(--fs-statusbar);
}
.template-mini:hover { color: var(--fg-primary); background: var(--bg-chrome); }

.template-editor { display: flex; flex-direction: column; gap: var(--sp-btn-gap); padding: var(--sp-panel-pad-y) var(--sp-actions-pad-x); min-height: 0; }
.template-name,
.template-body {
  color: var(--fg-primary);
  background: var(--bg-app);
  border: var(--border-w) solid var(--divider-soft);
  border-radius: var(--radius-control);
  font: inherit;
}
.template-name { height: var(--ui-control-h); padding: 0 var(--sp-btn-pad-x); }
.template-body {
  min-height: calc(var(--ui-control-h) * 4);
  resize: vertical;
  padding: var(--sp-btn-gap) var(--sp-btn-pad-x);
  font-family: var(--font-mono);
  line-height: var(--lh-code);
}
.template-name:focus,
.template-body:focus { outline: var(--focus-ring); outline-offset: 1px; }
.template-notice {
  padding: 0 var(--sp-actions-pad-x) var(--sp-panel-pad-y);
  color: var(--fg-secondary);
  font-size: var(--fs-statusbar);
  white-space: pre-wrap;
}
.template-actions { border-top: var(--border-w) solid var(--divider-soft); border-bottom: 0; }
.template-btn {
  height: var(--ui-control-h);
  padding: 0 var(--sp-btn-pad-x);
  border: var(--border-w) solid var(--divider-soft);
  border-radius: var(--radius-control);
  background: transparent;
  color: var(--fg-primary);
  font: inherit;
  cursor: pointer;
}
.template-btn:disabled { opacity: 0.5; cursor: default; }
.template-btn.is-primary { background: var(--accent); border-color: var(--accent); color: var(--bg-app); }
.template-empty { padding: var(--sp-actions-pad-x); color: var(--fg-secondary); }
</style>
