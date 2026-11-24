<script setup lang="ts">
/*
 * CR-36 偏好设置中心：模态对话框，只接入**已存在的能力**，不创建空面板
 * （UI-F10 口径）。四组偏好：主题、自动保存、Ctrl+滚轮缩放、侧栏默认视图。
 * 全 token 样式；Escape 与遮罩点击关闭；焦点可达（UI-K08）。
 */
import { onBeforeUnmount, ref, watch } from "vue";
import { invoke } from "@tauri-apps/api/core";
import { getStoredTheme, setTheme, type Theme } from "../composables/useTheme";
import { setSidebarDefaultView, useSidebar } from "../composables/useSidebar";

const props = defineProps<{ open: boolean }>();
const emit = defineEmits<{ (e: "close"): void; (e: "readonly-change", value: boolean): void }>();

const { activeView } = useSidebar();

const theme = ref<Theme>(getStoredTheme());
const autosave = ref(localStorage.getItem("xinfeimd-autosave") !== "0");
const wheelZoom = ref(localStorage.getItem("xinfeimd-ctrl-wheel-zoom") !== "0");
const defaultView = ref<"files" | "outline">(activeView.value);
/* CR-37 / T-017：默认导出目录模式（last=上次 / same=文档同目录 / custom=自定义）。 */
const exportDirMode = ref<"last" | "same" | "custom">(
  (localStorage.getItem("xinfeimd-export-dir") as "last" | "same" | "custom") || "last"
);
/* CR-51：自定义目录路径、导出后动作、frontmatter 覆盖开关（默认全关闭/无动作）。 */
const customExportDir = ref(localStorage.getItem("xinfeimd-export-custom-dir") || "");
const exportAfter = ref<"none" | "reveal" | "open">(
  (localStorage.getItem("xinfeimd-export-after") as "none" | "reveal" | "open") || "none"
);
const frontmatterExport = ref(localStorage.getItem("xinfeimd-frontmatter-export") === "1");
/* CR-51 / T-069：图片根目录（相对文档目录，默认 assets）与图片默认宽度（px，0=原尺寸）。 */
const imageRoot = ref(localStorage.getItem("xinfeimd-image-root") || "assets");
const imageWidth = ref(Number(localStorage.getItem("xinfeimd-image-width") || "0") || 0);
/* CR-52 / T-071：图床上传默认关闭；仅显式选择后才调用外部上传器。 */
const imageUpload = ref<"off" | "picgo" | "custom">(
  (localStorage.getItem("xinfeimd-image-upload") as "off" | "picgo" | "custom") || "off"
);
const imageUploadCommand = ref(localStorage.getItem("xinfeimd-image-upload-cmd") || "");
const imageUploadArgs = ref(localStorage.getItem("xinfeimd-image-upload-args") || "upload {file}");
/* CR-51 / T-070：嵌入内容信任开关（默认关闭，F-21 安全模式）。 */
const trustEmbeds = ref(localStorage.getItem("xinfeimd-trust-embeds") === "1");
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
        (localStorage.getItem("xinfeimd-export-dir") as typeof exportDirMode.value) || "last";
      customExportDir.value = localStorage.getItem("xinfeimd-export-custom-dir") || "";
      exportAfter.value =
        (localStorage.getItem("xinfeimd-export-after") as typeof exportAfter.value) || "none";
      frontmatterExport.value = localStorage.getItem("xinfeimd-frontmatter-export") === "1";
      imageRoot.value = localStorage.getItem("xinfeimd-image-root") || "assets";
      imageWidth.value = Number(localStorage.getItem("xinfeimd-image-width") || "0") || 0;
      imageUpload.value =
        (localStorage.getItem("xinfeimd-image-upload") as typeof imageUpload.value) || "off";
      imageUploadCommand.value = localStorage.getItem("xinfeimd-image-upload-cmd") || "";
      imageUploadArgs.value =
        localStorage.getItem("xinfeimd-image-upload-args") || "upload {file}";
      trustEmbeds.value = localStorage.getItem("xinfeimd-trust-embeds") === "1";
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

function pickExportDirMode(mode: "last" | "same" | "custom"): void {
  exportDirMode.value = mode;
  localStorage.setItem("xinfeimd-export-dir", mode);
}

/* CR-51 / T-017：自定义目录经原生选择器（无手填路径，避免越界输入）。 */
async function chooseCustomDir(): Promise<void> {
  try {
    const picked = await invoke<string | null>("pick_directory");
    if (!picked) return;
    customExportDir.value = picked;
    localStorage.setItem("xinfeimd-export-custom-dir", picked);
    pickExportDirMode("custom");
  } catch {
    /* 纯浏览器环境（headless 验证）无此命令，保持原值。 */
  }
}

function pickExportAfter(value: "none" | "reveal" | "open"): void {
  exportAfter.value = value;
  localStorage.setItem("xinfeimd-export-after", value);
}

function toggleFrontmatterExport(): void {
  frontmatterExport.value = !frontmatterExport.value;
  if (frontmatterExport.value) localStorage.setItem("xinfeimd-frontmatter-export", "1");
  else localStorage.removeItem("xinfeimd-frontmatter-export");
}

/* CR-51 / T-069：图片根目录与默认宽度。根目录只接受安全相对路径，
   与 Rust save_image_file 同一白名单口径，双重防护。 */
function onImageRootInput(value: string): void {
  const safe = value.length <= 120 && !value.includes("..") &&
    !/^[a-zA-Z]:[\\/]/.test(value) && !/^[\\/]/.test(value) &&
    (value === "" || /^[\w/-]+$/.test(value));
  if (!safe) return;
  imageRoot.value = value;
  if (value) localStorage.setItem("xinfeimd-image-root", value);
  else localStorage.removeItem("xinfeimd-image-root");
}

function onImageWidthInput(value: string): void {
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0 || n > 4096) return;
  imageWidth.value = Math.floor(n);
  if (n > 0) localStorage.setItem("xinfeimd-image-width", String(Math.floor(n)));
  else localStorage.removeItem("xinfeimd-image-width");
}

/* CR-52 / T-071：上传器三档，默认 off；命令与参数只做前端同步校验，
   真正拦截在 Rust upload_image（无 shell、控制字符与元字符拒绝）。 */
function pickImageUploadProvider(value: "off" | "picgo" | "custom"): void {
  imageUpload.value = value;
  localStorage.setItem("xinfeimd-image-upload", value);
}

function onImageUploadCommandInput(value: string): void {
  const safe = value.length <= 260 && !value.includes("..") &&
    !/[\r\n\0&|;<>$`'"\u0000-\u001f]/.test(value) &&
    (value === "" || value.startsWith("/") || value.startsWith("\\") ||
      /^[a-zA-Z]:[\\/]/.test(value) || /^[\w.-]+$/.test(value));
  if (!safe) return;
  imageUploadCommand.value = value;
  if (value) localStorage.setItem("xinfeimd-image-upload-cmd", value);
  else localStorage.removeItem("xinfeimd-image-upload-cmd");
}

function onImageUploadArgsInput(value: string): void {
  const tokens = value.trim().split(/\s+/).filter(Boolean);
  const safe = value.length <= 600 && tokens.length <= 12 &&
    tokens.every((token) => token.length <= 300) &&
    !/[\r\n\0&|;<>$`'"\u0000-\u001f]/.test(value);
  if (!safe) return;
  imageUploadArgs.value = value;
  localStorage.setItem("xinfeimd-image-upload-args", value);
}

/* CR-51 / T-070：切换信任即时广播给编辑器（html 节点视图订阅同源事件）。 */
function toggleTrustEmbeds(): void {
  trustEmbeds.value = !trustEmbeds.value;
  if (trustEmbeds.value) {
    localStorage.setItem("xinfeimd-trust-embeds", "1");
    document.documentElement.setAttribute("data-trust-embeds", "1");
  } else {
    localStorage.removeItem("xinfeimd-trust-embeds");
    document.documentElement.removeAttribute("data-trust-embeds");
  }
  window.dispatchEvent(new CustomEvent("xinfeimd:trust-embeds", { detail: trustEmbeds.value }));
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
            <button class="prefs-option" :class="{ active: exportDirMode === 'custom' }" type="button" role="radio" :aria-checked="exportDirMode === 'custom'" @click="chooseCustomDir">自定义目录…</button>
          </div>
          <p v-if="exportDirMode === 'custom' && customExportDir" class="prefs-hint">{{ customExportDir }}</p>
        </section>

        <section class="prefs-group">
          <h3 class="prefs-label">导出后动作</h3>
          <div class="prefs-options" role="radiogroup" aria-label="导出后动作">
            <button class="prefs-option" :class="{ active: exportAfter === 'none' }" type="button" role="radio" :aria-checked="exportAfter === 'none'" @click="pickExportAfter('none')">不打开</button>
            <button class="prefs-option" :class="{ active: exportAfter === 'reveal' }" type="button" role="radio" :aria-checked="exportAfter === 'reveal'" @click="pickExportAfter('reveal')">打开所在目录</button>
            <button class="prefs-option" :class="{ active: exportAfter === 'open' }" type="button" role="radio" :aria-checked="exportAfter === 'open'" @click="pickExportAfter('open')">打开文件</button>
          </div>
        </section>

        <section class="prefs-group">
          <h3 class="prefs-label">导出高级</h3>
          <button class="prefs-switch" :class="{ on: frontmatterExport }" type="button" role="switch" :aria-checked="frontmatterExport" @click="toggleFrontmatterExport">
            <span class="prefs-switch-text">{{ frontmatterExport ? "已开启（文档 YAML frontmatter 可覆盖导出设置）" : "已关闭（忽略 frontmatter 导出字段）" }}</span>
            <span class="prefs-knob"></span>
          </button>
        </section>

        <section class="prefs-group">
          <h3 class="prefs-label">图片</h3>
          <label class="prefs-field">
            <span>根目录（相对文档）</span>
            <input class="prefs-input" type="text" :value="imageRoot" placeholder="assets" @change="onImageRootInput(($event.target as HTMLInputElement).value)" />
          </label>
          <label class="prefs-field">
            <span>默认宽度（px，0 = 原尺寸）</span>
            <input class="prefs-input" type="number" min="0" max="4096" :value="imageWidth" @change="onImageWidthInput(($event.target as HTMLInputElement).value)" />
          </label>
          <div class="prefs-options" role="radiogroup" aria-label="图床上传">
            <button class="prefs-option" :class="{ active: imageUpload === 'off' }" type="button" role="radio" :aria-checked="imageUpload === 'off'" @click="pickImageUploadProvider('off')">关闭</button>
            <button class="prefs-option" :class="{ active: imageUpload === 'picgo' }" type="button" role="radio" :aria-checked="imageUpload === 'picgo'" @click="pickImageUploadProvider('picgo')">PicGo/PicList</button>
            <button class="prefs-option" :class="{ active: imageUpload === 'custom' }" type="button" role="radio" :aria-checked="imageUpload === 'custom'" @click="pickImageUploadProvider('custom')">自定义命令</button>
          </div>
          <p v-if="imageUpload === 'picgo'" class="prefs-hint">使用 PATH 中的 picgo upload；失败自动回退本地图片</p>
          <template v-if="imageUpload === 'custom'">
            <label class="prefs-field">
              <span>可执行文件</span>
              <input class="prefs-input" type="text" :value="imageUploadCommand" placeholder="picgo 或上传器路径" @change="onImageUploadCommandInput(($event.target as HTMLInputElement).value)" />
            </label>
            <label class="prefs-field">
              <span>参数（{file} = 本地图片）</span>
              <input class="prefs-input" type="text" :value="imageUploadArgs" placeholder="upload {file}" @change="onImageUploadArgsInput(($event.target as HTMLInputElement).value)" />
            </label>
          </template>
        </section>

        <section class="prefs-group">
          <h3 class="prefs-label">嵌入内容安全</h3>
          <button class="prefs-switch" :class="{ on: trustEmbeds }" type="button" role="switch" :aria-checked="trustEmbeds" @click="toggleTrustEmbeds">
            <span class="prefs-switch-text">{{ trustEmbeds ? "已信任（渲染白名单视频/嵌入）" : "未信任（嵌入内容仅显示源码）" }}</span>
            <span class="prefs-knob"></span>
          </button>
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
/* CR-51：自定义目录只读回显（长路径截断，不新增视觉层级）。 */
.prefs-hint {
  margin: 0;
  overflow: hidden;
  color: var(--fg-secondary);
  font-size: var(--fs-statusbar);
  text-overflow: ellipsis;
  white-space: nowrap;
}
/* CR-51：偏好输入行（沿用控件 token，无裸值）。 */
.prefs-field {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--sp-row-pad-y);
  color: var(--fg-primary);
  font-size: var(--fs-statusbar);
}
.prefs-input {
  width: 140px;
  padding: var(--sp-row-pad-y) var(--sp-btn-pad-x);
  border: var(--border-w) solid var(--border);
  border-radius: var(--radius-control);
  background: var(--bg-app);
  color: var(--fg-primary);
  font-family: var(--font-ui);
  font-size: var(--fs-statusbar);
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
