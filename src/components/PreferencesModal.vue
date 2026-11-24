<script setup lang="ts">
/*
 * CR-36 偏好设置中心：模态对话框，只接入**已存在的能力**，不创建空面板
 * （UI-F10 口径）。四组偏好：主题、自动保存、Ctrl+滚轮缩放、侧栏默认视图。
 * 全 token 样式；Escape 与遮罩点击关闭；焦点可达（UI-K08）。
 */
import { onBeforeUnmount, ref, watch } from "vue";
import { getStoredTheme, setTheme, type Theme } from "../composables/useTheme";
import { setSidebarDefaultView, useSidebar } from "../composables/useSidebar";

const props = defineProps<{ open: boolean }>();
const emit = defineEmits<{ (e: "close"): void; (e: "readonly-change", value: boolean): void }>();

const { activeView } = useSidebar();

const theme = ref<Theme>(getStoredTheme());
const autosave = ref(localStorage.getItem("xinfeimd-autosave") !== "0");
const wheelZoom = ref(localStorage.getItem("xinfeimd-ctrl-wheel-zoom") !== "0");
const defaultView = ref<"files" | "outline">(activeView.value);
/* CR-37 / T-017：默认导出目录模式（"last"=上次导出目录 / "same"=文档同目录）。 */
const exportDirMode = ref<"last" | "same">(
  localStorage.getItem("xinfeimd-export-dir") === "same" ? "same" : "last"
);
/* CR-42 / T-056：只读模式开关（写入后由 App.vue watch 生效）。 */
const readOnly = ref(localStorage.getItem("xinfeimd-readonly") === "1");
/* CR-50 / T-062：标题自动编号（CSS counter，默认关闭）。 */
const headingNumber = ref(localStorage.getItem("xinfeimd-heading-number") === "1");

watch(
  () => props.open,
  (open) => {
    if (open) {
      theme.value = getStoredTheme();
      autosave.value = localStorage.getItem("xinfeimd-autosave") !== "0";
      wheelZoom.value = localStorage.getItem("xinfeimd-ctrl-wheel-zoom") !== "0";
      defaultView.value = activeView.value;
      exportDirMode.value =
        localStorage.getItem("xinfeimd-export-dir") === "same" ? "same" : "last";
      headingNumber.value = localStorage.getItem("xinfeimd-heading-number") === "1";
      document.addEventListener("keydown", onKeydown);
    } else {
      document.removeEventListener("keydown", onKeydown);
    }
  }
);

function onKeydown(event: KeyboardEvent): void {
  if (event.key === "Escape") {
    event.stopPropagation();
    emit("close");
  }
}

function pickTheme(value: Theme): void {
  theme.value = value;
  setTheme(value);
}

function toggleAutosave(): void {
  autosave.value = !autosave.value;
  if (autosave.value) localStorage.removeItem("xinfeimd-autosave");
  else localStorage.setItem("xinfeimd-autosave", "0");
}

function toggleWheelZoom(): void {
  wheelZoom.value = !wheelZoom.value;
  if (wheelZoom.value) localStorage.removeItem("xinfeimd-ctrl-wheel-zoom");
  else localStorage.setItem("xinfeimd-ctrl-wheel-zoom", "0");
}

function pickDefaultView(view: "files" | "outline"): void {
  defaultView.value = view;
  setSidebarDefaultView(view);
}

function pickExportDirMode(mode: "last" | "same"): void {
  exportDirMode.value = mode;
  localStorage.setItem("xinfeimd-export-dir", mode);
}

function toggleReadOnly(): void {
  readOnly.value = !readOnly.value;
  if (readOnly.value) localStorage.setItem("xinfeimd-readonly", "1");
  else localStorage.removeItem("xinfeimd-readonly");
  /* CR-42：通知 App 同步 editable（编辑器即时生效，不经 reload）。 */
  emit("readonly-change", readOnly.value);
}

/* CR-50 / T-062：切换标题编号，即时挂 <html data-heading-number>。 */
function toggleHeadingNumber(): void {
  headingNumber.value = !headingNumber.value;
  if (headingNumber.value) {
    localStorage.setItem("xinfeimd-heading-number", "1");
    document.documentElement.setAttribute("data-heading-number", "1");
  } else {
    localStorage.removeItem("xinfeimd-heading-number");
    document.documentElement.removeAttribute("data-heading-number");
  }
}

onBeforeUnmount(() => document.removeEventListener("keydown", onKeydown));
</script>

<template>
  <div v-if="open" class="prefs-mask" @click.self="emit('close')">
    <div class="prefs-dialog" role="dialog" aria-modal="true" aria-label="偏好设置">
      <header class="prefs-header">
        <span class="prefs-title">偏好设置</span>
        <button class="prefs-close" type="button" title="关闭" @click="emit('close')">
          <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8" /></svg>
        </button>
      </header>

      <div class="prefs-body">
        <section class="prefs-group">
          <h3 class="prefs-label">主题</h3>
          <div class="prefs-options" role="radiogroup" aria-label="主题">
            <button class="prefs-option" :class="{ active: theme === 'light' }" type="button" role="radio" :aria-checked="theme === 'light'" @click="pickTheme('light')">浅色</button>
            <button class="prefs-option" :class="{ active: theme === 'dark' }" type="button" role="radio" :aria-checked="theme === 'dark'" @click="pickTheme('dark')">深色</button>
          </div>
        </section>

        <section class="prefs-group">
          <h3 class="prefs-label">自动保存</h3>
          <button class="prefs-switch" :class="{ on: autosave }" type="button" role="switch" :aria-checked="autosave" @click="toggleAutosave">
            <span class="prefs-switch-text">{{ autosave ? "已开启（30 秒防抖）" : "已关闭" }}</span>
            <span class="prefs-knob"></span>
          </button>
        </section>

        <section class="prefs-group">
          <h3 class="prefs-label">编辑区</h3>
          <button class="prefs-switch" :class="{ on: wheelZoom }" type="button" role="switch" :aria-checked="wheelZoom" @click="toggleWheelZoom">
            <span class="prefs-switch-text">按住 Ctrl 并滚动鼠标滚轮缩放</span>
            <span class="prefs-knob"></span>
          </button>
          <button class="prefs-switch" :class="{ on: readOnly }" type="button" role="switch" :aria-checked="readOnly" @click="toggleReadOnly">
            <span class="prefs-switch-text">{{ readOnly ? "已开启（内容不可编辑，链接可点击）" : "已关闭" }}</span>
            <span class="prefs-knob"></span>
          </button>
          <button class="prefs-switch" :class="{ on: headingNumber }" type="button" role="switch" :aria-checked="headingNumber" @click="toggleHeadingNumber">
            <span class="prefs-switch-text">{{ headingNumber ? "已开启（标题显示自动编号）" : "已关闭" }}</span>
            <span class="prefs-knob"></span>
          </button>
        </section>

        <section class="prefs-group">
          <h3 class="prefs-label">侧栏默认视图</h3>
          <div class="prefs-options" role="radiogroup" aria-label="侧栏默认视图">
            <button class="prefs-option" :class="{ active: defaultView === 'files' }" type="button" role="radio" :aria-checked="defaultView === 'files'" @click="pickDefaultView('files')">文件</button>
            <button class="prefs-option" :class="{ active: defaultView === 'outline' }" type="button" role="radio" :aria-checked="defaultView === 'outline'" @click="pickDefaultView('outline')">大纲</button>
          </div>
        </section>

        <section class="prefs-group">
          <h3 class="prefs-label">默认导出目录</h3>
          <div class="prefs-options" role="radiogroup" aria-label="默认导出目录">
            <button class="prefs-option" :class="{ active: exportDirMode === 'last' }" type="button" role="radio" :aria-checked="exportDirMode === 'last'" @click="pickExportDirMode('last')">上次导出目录</button>
            <button class="prefs-option" :class="{ active: exportDirMode === 'same' }" type="button" role="radio" :aria-checked="exportDirMode === 'same'" @click="pickExportDirMode('same')">文档同目录</button>
          </div>
        </section>
      </div>
    </div>
  </div>
</template>

<style scoped>
.prefs-mask {
  position: fixed;
  inset: 0;
  z-index: 200;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(0, 0, 0, 0.25);
}
.prefs-dialog {
  width: 360px;
  max-height: 70vh;
  overflow-y: auto;
  background: var(--bg-menu);
  border: var(--border-w) solid var(--border);
  border-radius: var(--radius-panel);
  box-shadow: var(--shadow-float);
  font-family: var(--font-ui);
  color: var(--fg-primary);
}
.prefs-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: var(--sp-btn-pad-x) var(--sp-btn-pad-x) var(--sp-row-pad-y);
}
.prefs-title {
  font-size: var(--fs-sidebar);
  font-weight: var(--fw-semibold);
}
.prefs-close {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 22px;
  height: 22px;
  padding: 0;
  border: none;
  border-radius: var(--radius-control);
  background: transparent;
  color: var(--fg-muted);
  cursor: pointer;
  transition: color var(--dur-hover), background-color var(--dur-hover);
}
.prefs-close:hover {
  color: var(--fg-primary);
  background: var(--bg-sidebar-hover);
}
.prefs-body {
  padding: 0 var(--sp-btn-pad-x) var(--sp-btn-pad-x);
  display: flex;
  flex-direction: column;
  gap: var(--sp-btn-gap);
}
.prefs-group {
  display: flex;
  flex-direction: column;
  gap: var(--sp-row-pad-y);
}
.prefs-label {
  margin: 0;
  font-size: var(--fs-statusbar);
  color: var(--fg-secondary);
  font-weight: var(--fw-semibold);
}
.prefs-options {
  display: flex;
  gap: var(--sp-row-pad-y);
}
.prefs-option {
  padding: var(--sp-row-pad-y) var(--sp-btn-pad-x);
  border: var(--border-w) solid var(--border);
  border-radius: var(--radius-control);
  background: var(--bg-chrome);
  color: var(--fg-secondary);
  font: inherit;
  cursor: pointer;
  transition: color var(--dur-hover), background-color var(--dur-hover), border-color var(--dur-hover);
}
.prefs-option:hover {
  color: var(--fg-primary);
  background: var(--bg-sidebar-hover);
}
.prefs-option.active {
  color: var(--fg-selected);
  background: var(--bg-selected);
  border-color: transparent;
}
.prefs-switch {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--sp-btn-gap);
  padding: var(--sp-row-pad-y) var(--sp-btn-pad-x);
  border: var(--border-w) solid var(--border);
  border-radius: var(--radius-control);
  background: var(--bg-chrome);
  color: var(--fg-secondary);
  font: inherit;
  cursor: pointer;
  transition: color var(--dur-hover), background-color var(--dur-hover);
}
.prefs-switch:hover {
  color: var(--fg-primary);
  background: var(--bg-sidebar-hover);
}
.prefs-knob {
  flex: 0 0 auto;
  width: 22px;
  height: 12px;
  border-radius: var(--radius-float);
  background: var(--border);
  position: relative;
  transition: background-color var(--dur-hover);
}
.prefs-knob::after {
  content: "";
  position: absolute;
  top: 1px;
  left: 1px;
  width: 10px;
  height: 10px;
  border-radius: 50%;
  background: var(--bg-menu);
  transition: transform var(--dur-hover);
}
.prefs-switch.on .prefs-knob {
  background: var(--accent);
}
.prefs-switch.on .prefs-knob::after {
  transform: translateX(10px);
}
</style>
