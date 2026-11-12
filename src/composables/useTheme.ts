/*
 * 主题管理：浅色 / 深色切换
 * 纯前端逻辑，不依赖 Tauri 运行时，可在 headless 环境直接验证；
 * Tauri 原生「主题」菜单经 Rust emit 事件，由 bindThemeMenu 接到此模块。
 */
import { listen } from "@tauri-apps/api/event";

export type Theme = "light" | "dark";

const STORAGE_KEY = "xinfeimd-theme";
const THEME_EVENT = "theme-changed";

declare global {
  interface Window {
    __TAURI_INTERNALS__?: unknown;
  }
}

function applyTheme(theme: Theme): void {
  document.documentElement.setAttribute("data-theme", theme);
}

export function getStoredTheme(): Theme {
  const saved = localStorage.getItem(STORAGE_KEY);
  return saved === "dark" || saved === "light" ? saved : "light";
}

export function setTheme(theme: Theme): void {
  applyTheme(theme);
  localStorage.setItem(STORAGE_KEY, theme);
}

/* 启动时恢复已保存主题并落到 <html data-theme>。 */
export function initTheme(): Theme {
  const theme = getStoredTheme();
  applyTheme(theme);
  return theme;
}

function isTauri(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

/* 绑定原生主题菜单事件；非 Tauri 环境（headless 浏览器）无 internals，直接跳过。 */
export async function bindThemeMenu(): Promise<void> {
  if (!isTauri()) return;
  await listen<Theme>(THEME_EVENT, (event) => {
    if (event.payload === "dark" || event.payload === "light") {
      setTheme(event.payload);
    }
  });
}
