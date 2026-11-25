/*
 * 偏好设置（T-010 / T-061）：字号、行高、正文宽度、自动保存、图片落盘方式。
 * 状态持久化在 localStorage，生效方式是在根元素覆盖同名 CSS 变量，
 * 不新增并行样式表，保证 tokens.css 仍是单一事实源（UI-K04）。
 */
import { ref } from "vue";

export interface Preferences {
  fontSize: number;
  lineHeight: number;
  contentWidth: number;
  autoSave: boolean;
  imageAssets: boolean;
}

const STORAGE_KEY = "xinfeimd-preferences";

export const DEFAULT_PREFERENCES: Preferences = {
  fontSize: 16,
  lineHeight: 1.6,
  contentWidth: 860,
  autoSave: true,
  imageAssets: true,
};

function clamp(value: number, min: number, max: number, fallback: number): number {
  return Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback;
}

function load(): Preferences {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const parsed = raw ? (JSON.parse(raw) as Partial<Preferences>) : {};
    return {
      fontSize: clamp(parsed.fontSize ?? 16, 12, 24, 16),
      lineHeight: clamp(parsed.lineHeight ?? 1.6, 1.3, 2.2, 1.6),
      contentWidth: clamp(parsed.contentWidth ?? 860, 480, 1400, 860),
      autoSave: parsed.autoSave ?? true,
      imageAssets: parsed.imageAssets ?? true,
    };
  } catch {
    return { ...DEFAULT_PREFERENCES };
  }
}

const preferences = ref<Preferences>(load());

/** 把偏好写进根元素的 CSS 变量，深浅主题共用。 */
export function applyPreferences(value: Preferences = preferences.value): void {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  root.style.setProperty("--fs-content", `${value.fontSize}px`);
  root.style.setProperty("--lh-content", String(value.lineHeight));
  root.style.setProperty("--ui-content-max-w", `${value.contentWidth}px`);
}

export function usePreferences() {
  function update(patch: Partial<Preferences>): void {
    preferences.value = { ...preferences.value, ...patch };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(preferences.value));
    applyPreferences();
  }
  function reset(): void {
    preferences.value = { ...DEFAULT_PREFERENCES };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(preferences.value));
    applyPreferences();
  }
  return { preferences, update, reset, applyPreferences };
}

applyPreferences();
