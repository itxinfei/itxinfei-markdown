<script setup lang="ts">
/* UI-W01 / T-010 / T-061：偏好设置面板。设置即时生效并持久化，
   字号 / 行高 / 正文宽度通过覆盖根元素 CSS 变量实现，主题走 useTheme。 */
import { ref } from "vue";
import ModalFrame from "./ModalFrame.vue";
import {
  usePreferences,
  DEFAULT_PREFERENCES,
  type Preferences,
} from "../composables/usePreferences";
import { getStoredTheme, setTheme, type Theme } from "../composables/useTheme";

const emit = defineEmits<{
  (e: "close"): void;
  (e: "theme", theme: Theme): void;
}>();

const { preferences, update, reset } = usePreferences();
const activeTheme = ref<Theme>(getStoredTheme());

type NumericKey = "fontSize" | "lineHeight" | "contentWidth";
function onNumber(key: NumericKey, event: Event): void {
  update({ [key]: Number((event.target as HTMLSelectElement).value) } as Partial<Preferences>);
}
function onBool(key: "autoSave" | "imageAssets", event: Event): void {
  update({ [key]: (event.target as HTMLInputElement).checked } as Partial<Preferences>);
}
function onTheme(theme: Theme): void {
  setTheme(theme);
  activeTheme.value = theme;
  emit("theme", theme);
}
function onReset(): void {
  reset();
  onTheme("light");
}

const fontSizes = [12, 14, 16, 18, 20, 22];
const lineHeights = [1.4, 1.6, 1.8, 2];
const widths = [640, 720, 860, 1020, 1200];
</script>

<template>
  <ModalFrame title="偏好设置" @close="emit('close')">
    <div class="dialog-form prefs-form">
      <div class="prefs-group-title">外观</div>
      <label class="dialog-label" for="xf-pref-theme">主题</label>
      <div class="prefs-inline">
        <button
          type="button"
          class="dialog-btn"
          :class="{ primary: activeTheme === 'light' }"
          @click="onTheme('light')"
        >浅色</button>
        <button
          type="button"
          class="dialog-btn"
          :class="{ primary: activeTheme === 'dark' }"
          @click="onTheme('dark')"
        >深色</button>
      </div>

      <label class="dialog-label" for="xf-pref-font">正文字号</label>
      <select
        id="xf-pref-font"
        class="dialog-input"
        :value="preferences.fontSize"
        @change="onNumber('fontSize', $event)"
      >
        <option v-for="size in fontSizes" :key="size" :value="size">{{ size }} px</option>
      </select>

      <label class="dialog-label" for="xf-pref-lh">行高</label>
      <select
        id="xf-pref-lh"
        class="dialog-input"
        :value="preferences.lineHeight"
        @change="onNumber('lineHeight', $event)"
      >
        <option v-for="lh in lineHeights" :key="lh" :value="lh">{{ lh }}</option>
      </select>

      <label class="dialog-label" for="xf-pref-width">正文最大宽度</label>
      <select
        id="xf-pref-width"
        class="dialog-input"
        :value="preferences.contentWidth"
        @change="onNumber('contentWidth', $event)"
      >
        <option v-for="width in widths" :key="width" :value="width">{{ width }} px</option>
      </select>

      <div class="prefs-group-title">编辑</div>
      <label class="prefs-check">
        <input
          type="checkbox"
          :checked="preferences.autoSave"
          @change="onBool('autoSave', $event)"
        />
        <span>自动保存（停止输入 30 秒后写入已打开的文档）</span>
      </label>
      <label class="prefs-check">
        <input
          type="checkbox"
          :checked="preferences.imageAssets"
          @change="onBool('imageAssets', $event)"
        />
        <span>插入图片时写入文档同目录 assets/（预览模式固定内嵌）</span>
      </label>
      <p class="dialog-hint">默认值：{{ DEFAULT_PREFERENCES.fontSize }} px / {{ DEFAULT_PREFERENCES.lineHeight }} / {{ DEFAULT_PREFERENCES.contentWidth }} px。</p>
    </div>
    <template #footer>
      <button type="button" class="dialog-btn" @click="onReset">恢复默认</button>
      <button type="button" class="dialog-btn primary" @click="emit('close')">完成</button>
    </template>
  </ModalFrame>
</template>
