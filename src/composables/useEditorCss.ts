/*
 * CR-80 / UI-C06、UI-C07：编辑区作用域 CSS 注入。
 * 用户 CSS 经 CSSOM 解析后逐条选择器重绑到 .editor-content（非 @scope），
 * 平台预设直接以 .editor-content 为前缀；两者都不触及 chrome。
 * 用户自备 CSS 与平台预设只作用于 .editor-content（Milkdown 根），
 * 菜单 / 侧栏 / 状态栏 / 设置页 / 插件面板不受污染（chrome 红色像素 = 0）。
 * 单一 <style id> 承载全部注入，切换时只替换文本，不重建 DOM、不改 data-theme。
 */
export type CssPreset = "default" | "github" | "gitee";

const PRESET_KEY = "xinfeimd-css-preset";
const USER_CSS_KEY = "xinfeimd-user-css";
const THEME_NAME_KEY = "xinfeimd-theme-name";
const STYLE_ID = "xinfeimd-scoped-editor-css";
const EVENT = "xinfeimd:editor-css-change";
const MAX_CSS = 64_000;

/* 自研轻量预设：只改编辑内容容器的派生变量与局部样式，不分发任何第三方主题资产。
   所有声明走 var(--token)，不写裸色值 / 裸字体（UI-K04）。 */
const PRESETS: Record<CssPreset, string> = {
  default: "",
  github: `.editor-content .ProseMirror h1,
.editor-content .ProseMirror h2 { border-bottom-color: var(--border-table); }
.editor-content .ProseMirror blockquote { color: var(--fg-secondary); }
.editor-content .ProseMirror pre { border-radius: var(--radius-code); }`,
  gitee: `.editor-content .ProseMirror h1,
.editor-content .ProseMirror h2 { border-bottom-color: var(--border-heading); }
.editor-content .ProseMirror table th,
.editor-content .ProseMirror table td { border-color: var(--border-table); }
.editor-content .ProseMirror a { color: var(--accent); }`,
};

export function getCssPreset(): CssPreset {
  const v = localStorage.getItem(PRESET_KEY);
  return v === "github" || v === "gitee" ? v : "default";
}

export function getUserCss(): string {
  return localStorage.getItem(USER_CSS_KEY) ?? "";
}

export function getImportedThemeName(): string {
  return localStorage.getItem(THEME_NAME_KEY) ?? "";
}

/* F-15：Typora 自备主题选择器兼容层。
   Typora 以 #write / body / .md-fences / .md-table 等结构命名，Milkdown 对应
   .ProseMirror / .editor-content / pre / table；只做选择器别名映射，不复制官方资产。 */
function mapTyporaSelector(selector: string): string {
  return selector
    .replace(/#write\b/g, ".ProseMirror")
    .replace(/\.markdown-body\b/g, ".ProseMirror")
    .replace(/\.md-fences\s+\.CodeMirror\b/g, ".ProseMirror pre code")
    .replace(/\.md-fences\b/g, ".ProseMirror pre")
    .replace(/\.md-table\b/g, ".ProseMirror table")
    .replace(/\.md-task-list\b/g, ".ProseMirror")
    .replace(/\.md-list\b/g, ".ProseMirror");
}

/* 把任意用户 CSS 重作用域到 .editor-content：
   1) 丢掉 @import / @font-face / @keyframes / 嵌套条件以外的 at-rule（防网络资产与全局污染）；
   2) 每条选择器前置 .editor-content，声明加 !important（否则压不过 editor.css 的基础规则）；
   3) 输出由 CSSOM 序列化，原始 </style> 之类文本不会进入 style 节点。 */
function scopeUserCss(raw: string): string {
  const css = raw.slice(0, MAX_CSS);
  if (!css.trim()) return "";
  let sheet: CSSStyleSheet;
  try {
    sheet = new CSSStyleSheet();
    sheet.replaceSync(css);
  } catch {
    return "";
  }
  const out: string[] = [];
  const walk = (rules: CSSRuleList): void => {
    for (let i = 0; i < rules.length; i += 1) {
      const rule = rules[i];
      if (rule instanceof CSSStyleRule && rule.selectorText) {
        const selectors = rule.selectorText
          .split(",")
          .map((s) => {
            /* 根选择器重绑到编辑区容器，兼容用户自备主题常见的 body/:root 写法；
               重绑后仍只作用于 .editor-content 子树，chrome 不受影响。 */
            const scoped = mapTyporaSelector(s.trim())
              .replace(/^(:root|html|body)(?=[\s>+~]|$)/, ".editor-content");
            return scoped.startsWith(".editor-content") ? scoped : `.editor-content ${scoped}`;
          })
          .join(", ");
        const decls: string[] = [];
        for (let j = 0; j < rule.style.length; j += 1) {
          const prop = rule.style[j];
          const value = rule.style.getPropertyValue(prop);
          if (value) decls.push(`${prop}: ${value} !important`);
        }
        if (decls.length) out.push(`${selectors} { ${decls.join("; ")} }`);
      } else if (
        rule instanceof CSSMediaRule ||
        (typeof CSSSupportsRule !== "undefined" && rule instanceof CSSSupportsRule)
      ) {
        /* 条件块内的样式规则提升到顶层；条件本身不保留，避免误判作用域。 */
        walk(rule.cssRules);
      }
    }
  };
  walk(sheet.cssRules);
  return out.join("\n");
}

function applyEditorCss(): void {
  let style = document.getElementById(STYLE_ID) as HTMLStyleElement | null;
  if (!style) {
    style = document.createElement("style");
    style.id = STYLE_ID;
    document.head.appendChild(style);
  }
  const preset = getCssPreset();
  style.textContent = `${PRESETS[preset]}\n${scopeUserCss(getUserCss())}`.trim();
}

export function setCssPreset(preset: CssPreset): void {
  localStorage.setItem(PRESET_KEY, preset);
  applyEditorCss();
}

export function setUserCss(css: string): void {
  localStorage.setItem(USER_CSS_KEY, css.slice(0, MAX_CSS));
  localStorage.removeItem(THEME_NAME_KEY);
  applyEditorCss();
}

/* F-15：导入的用户自备主题。正文仍以用户 CSS 通道注入，
   额外记住来源名；导入即替换当前自定义 CSS，避免两套规则互相覆盖。 */
export function setImportedTheme(name: string, css: string): void {
  localStorage.setItem(USER_CSS_KEY, css.slice(0, MAX_CSS));
  localStorage.setItem(THEME_NAME_KEY, name.slice(0, 80));
  applyEditorCss();
}

export function clearImportedTheme(): void {
  localStorage.setItem(USER_CSS_KEY, "");
  localStorage.removeItem(THEME_NAME_KEY);
  applyEditorCss();
}

/* 启动时创建 style 节点；自动化夹具改 localStorage 后发同名事件即可即时生效。 */
export function initEditorCss(): void {
  applyEditorCss();
  window.addEventListener(EVENT, applyEditorCss);
}
