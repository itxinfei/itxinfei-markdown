/*
 * 代码块语言选择 + 语法高亮（视图层）。
 *
 * 设计边界：
 * - 语言写在 code_block 的 language 属性里，随 Markdown 序列化为 ```lang；
 * - 高亮只生成 Decoration，不替换文档文本，编辑/撤销/复制/保存仍走 ProseMirror；
 * - 每个代码块右上角有一个原生 select，change 时只 setNodeMarkup，不重排正文；
 * - math 代码块由 mathRender 插件接管，这里不加语言选择器，避免破坏公式渲染。
 */
import { Plugin, PluginKey } from "@milkdown/kit/prose/state";
import { Decoration, DecorationSet } from "@milkdown/kit/prose/view";
import { $prose } from "@milkdown/kit/utils";
import type { Node as PMNode } from "@milkdown/kit/prose/model";
import hljs from "highlight.js/lib/common";
import dockerfile from "highlight.js/lib/languages/dockerfile";
import powershell from "highlight.js/lib/languages/powershell";
import dart from "highlight.js/lib/languages/dart";
import scala from "highlight.js/lib/languages/scala";
import ini from "highlight.js/lib/languages/ini";

hljs.registerLanguage("dockerfile", dockerfile);
hljs.registerLanguage("powershell", powershell);
hljs.registerLanguage("dart", dart);
hljs.registerLanguage("scala", scala);
/* highlight.js 没有独立 toml 语法；TOML 的 key/value、注释与 INI 足够接近，
   复用 ini 语法并保留 ```toml 语言标识。 */
hljs.registerLanguage("toml", ini);

const CODE_LANG_PLUGIN_KEY = new PluginKey("xinfeimd-code-language");
const MAX_HIGHLIGHT_CHARS = 20000;

/** select 里的语言集合；空值表示无语言（``` 后不写标识）。 */
export const CODE_LANGUAGES: ReadonlyArray<{ id: string; label: string }> = [
  { id: "", label: "纯文本" },
  { id: "javascript", label: "JavaScript" },
  { id: "typescript", label: "TypeScript" },
  { id: "html", label: "HTML" },
  { id: "css", label: "CSS" },
  { id: "scss", label: "SCSS" },
  { id: "less", label: "Less" },
  { id: "json", label: "JSON" },
  { id: "yaml", label: "YAML" },
  { id: "toml", label: "TOML" },
  { id: "markdown", label: "Markdown" },
  { id: "xml", label: "XML" },
  { id: "sql", label: "SQL" },
  { id: "graphql", label: "GraphQL" },
  { id: "mermaid", label: "Mermaid" },
  { id: "bash", label: "Bash" },
  { id: "shell", label: "Shell" },
  { id: "powershell", label: "PowerShell" },
  { id: "python", label: "Python" },
  { id: "java", label: "Java" },
  { id: "kotlin", label: "Kotlin" },
  { id: "scala", label: "Scala" },
  { id: "go", label: "Go" },
  { id: "rust", label: "Rust" },
  { id: "c", label: "C" },
  { id: "cpp", label: "C++" },
  { id: "csharp", label: "C#" },
  { id: "php", label: "PHP" },
  { id: "ruby", label: "Ruby" },
  { id: "swift", label: "Swift" },
  { id: "dart", label: "Dart" },
  { id: "r", label: "R" },
  { id: "lua", label: "Lua" },
  { id: "perl", label: "Perl" },
  { id: "objectivec", label: "Objective-C" },
  { id: "dockerfile", label: "Dockerfile" },
  { id: "makefile", label: "Makefile" },
  { id: "ini", label: "INI" },
  { id: "diff", label: "Diff" },
  { id: "plaintext", label: "Plain Text" },
];

const ALIASES: Record<string, string> = {
  js: "javascript",
  mjs: "javascript",
  cjs: "javascript",
  ts: "typescript",
  tsx: "typescript",
  html: "xml",
  htm: "xml",
  svg: "xml",
  sh: "bash",
  zsh: "bash",
  yml: "yaml",
  md: "markdown",
  py: "python",
  rb: "ruby",
  rs: "rust",
  cs: "csharp",
  kt: "kotlin",
  kts: "kotlin",
  objc: "objectivec",
  ps1: "powershell",
  pwsh: "powershell",
  docker: "dockerfile",
  text: "plaintext",
  txt: "plaintext",
};

/** 把 ```js / ```ts 这类常见别名收敛到 canonical id，便于 select 命中。 */
export function canonicalLanguage(value: unknown): string {
  const raw = String(value ?? "").trim().toLowerCase();
  if (!raw || raw === "math") return "";
  return ALIASES[raw] ?? raw;
}

/* 选择器展示用的语言 id：html 仍需显示为 HTML（高亮引擎才收敛到 xml），
   其余别名照常收敛到下拉里的 canonical 项。 */
function identityLanguage(value: unknown): string {
  const raw = String(value ?? "").trim().toLowerCase();
  if (!raw || raw === "math") return "";
  if (raw === "htm") return "html";
  if (raw === "svg") return "xml";
  if (CODE_LANGUAGES.some((item) => item.id === raw)) return raw;
  return ALIASES[raw] ?? raw;
}

function languageLabel(id: string): string {
  return CODE_LANGUAGES.find((item) => item.id === id)?.label ?? id;
}

interface TokenRange {
  from: number;
  to: number;
  classes: string;
}

/**
 * 把 highlight.js 输出的 HTML 还原成「文本 offset -> token class」区间。
 * highlight.js 只转义 HTML、不裁剪字符，因此 DOM textContent 与源码逐字符对齐；
 * 这里按 TreeWalker 的文本节点累计 offset，避免再用正则解析标签。
 */
function tokenize(code: string, language: string): TokenRange[] {
  const resolved = canonicalLanguage(language);
  if (!resolved || code.length > MAX_HIGHLIGHT_CHARS || !hljs.getLanguage(resolved)) return [];

  let html = "";
  try {
    html = hljs.highlight(code, { language: resolved, ignoreIllegals: true }).value;
  } catch {
    return [];
  }

  const template = document.createElement("template");
  template.innerHTML = html;
  const walker = document.createTreeWalker(template.content, NodeFilter.SHOW_TEXT);
  const ranges: TokenRange[] = [];
  let offset = 0;
  let node = walker.nextNode();
  while (node) {
    const text = node.nodeValue ?? "";
    if (text.length > 0) {
      const classes: string[] = [];
      let parent = node.parentElement;
      while (parent) {
        for (const name of parent.classList) {
          if (name.startsWith("hljs-") && !classes.includes(name)) classes.push(name);
        }
        parent = parent.parentElement;
      }
      if (classes.length > 0) {
        ranges.push({ from: offset, to: offset + text.length, classes: classes.join(" ") });
      }
    }
    offset += text.length;
    node = walker.nextNode();
  }
  return ranges;
}

function createPicker(node: PMNode, pos: number): HTMLElement {
  const wrap = document.createElement("span");
  wrap.className = "code-lang-picker";
  wrap.contentEditable = "false";

  const select = document.createElement("select");
  select.className = "code-lang-select";
  select.dataset.codeBlockPos = String(pos);
  select.setAttribute("aria-label", "代码块语言");
  select.title = "切换代码块语言";

  const current = identityLanguage(node.attrs.language);
  const known = CODE_LANGUAGES.some((item) => item.id === current);
  if (current && !known) {
    const extra = document.createElement("option");
    extra.value = current;
    extra.textContent = languageLabel(current);
    select.append(extra);
  }
  for (const item of CODE_LANGUAGES) {
    const option = document.createElement("option");
    option.value = item.id;
    option.textContent = item.label;
    select.append(option);
  }
  select.value = current;
  wrap.append(select);
  return wrap;
}

function buildDecorations(doc: PMNode): DecorationSet {
  const decorations: Decoration[] = [];
  doc.descendants((node, pos) => {
    if (node.type.name !== "code_block") return;
    const language = canonicalLanguage(node.attrs.language);
    const identity = identityLanguage(node.attrs.language);
    /* 公式块由 mathRender 负责，保持原样。 */
    if (String(node.attrs.language ?? "").trim().toLowerCase() === "math") return;

    const contentStart = pos + 1;
    decorations.push(Decoration.node(pos, pos + node.nodeSize, { class: "has-code-lang" }));
    decorations.push(
      Decoration.widget(contentStart, () => createPicker(node, pos), {
        side: -1,
        key: `code-lang-${pos}-${identity}`,
        stopEvent: () => true,
      })
    );

    if (!language) return;
    for (const token of tokenize(node.textContent, language)) {
      const from = contentStart + token.from;
      const to = contentStart + token.to;
      if (from >= to || to > pos + node.nodeSize - 1) continue;
      decorations.push(Decoration.inline(from, to, { class: token.classes }));
    }
  });
  return DecorationSet.create(doc, decorations);
}

export const codeBlockLanguagePlugin = $prose(
  () =>
    new Plugin({
      key: CODE_LANG_PLUGIN_KEY,
      props: {
        decorations(state) {
          return buildDecorations(state.doc);
        },
        handleDOMEvents: {
          change(view, event) {
            const target = event.target as HTMLSelectElement | null;
            if (!target?.classList?.contains("code-lang-select")) return false;
            const pos = Number(target.dataset.codeBlockPos);
            const node = Number.isFinite(pos) ? view.state.doc.nodeAt(pos) : null;
            if (!node || node.type.name !== "code_block") return false;
            const next = target.value;
            if (String(node.attrs.language ?? "") === next) return true;
            view.dispatch(
              view.state.tr.setNodeMarkup(pos, undefined, { ...node.attrs, language: next })
            );
            return true;
          },
        },
      },
    })
);
