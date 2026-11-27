/*
 * CR-81 / P0 公式渲染。
 *
 * 只做「视图层装饰」，不改 schema、不改 remark/Markdown 序列化：
 * - 行内：`$...$`
 * - 块级：整段 `$$...$$`，以及「段落 → 公式块」插入的 ```math 代码块
 *
 * 磁盘内容永远是原始 Markdown；光标进入公式范围时撤掉装饰、回到源码，
 * 保证可编辑且 RT（round-trip）零风险。KaTeX 只负责渲染，trust=false，
 * 不执行公式里的 \href / \includegraphics 等外部指令。
 *
 * 说明：prosemirror-view 1.42 起不再提供 Decoration.replace / WidgetType，
 * 因此这里用「KaTeX 组件 + 源码折叠」组合：源码节点加 math-source-hidden
 * （display:none，仅视觉折叠），同位置放 widget 展示渲染结果。源码仍在文档里，
 * 复制/保存/撤销都走 ProseMirror 的文档模型，不受折叠影响。
 */
import type { Node as PMNode } from "@milkdown/kit/prose/model";
import { Plugin, PluginKey, TextSelection } from "@milkdown/kit/prose/state";
import { Decoration, DecorationSet } from "@milkdown/kit/prose/view";
import { $prose } from "@milkdown/kit/utils";
import { renderToString } from "katex";

const MATH_PLUGIN_KEY = new PluginKey("xinfeimd-math");
const SOURCE_HIDDEN_CLASS = "math-source-hidden";

interface InlineHit {
  start: number;
  end: number;
  tex: string;
}

/* 行内公式扫描：`\$` 跳过，`$$` 留给块级，换行内不跨行匹配。 */
function scanInlineMath(text: string): InlineHit[] {
  const hits: InlineHit[] = [];
  let i = 0;
  while (i < text.length) {
    if (text[i] !== "$") {
      i += 1;
      continue;
    }
    if (i > 0 && text[i - 1] === "\\") {
      i += 1;
      continue;
    }
    if (text[i + 1] === "$") {
      i += 2;
      continue;
    }
    let close = -1;
    for (let j = i + 1; j < text.length; j += 1) {
      if (text[j] === "\\") {
        j += 1;
        continue;
      }
      if (text[j] === "\n") break;
      if (text[j] === "$") {
        close = j;
        break;
      }
    }
    if (close < 0) break;
    const tex = text.slice(i + 1, close).trim();
    if (tex.length > 0) {
      hits.push({ start: i, end: close + 1, tex });
      i = close + 1;
    } else {
      i = close + 1;
    }
  }
  return hits;
}

function createMathDom(tex: string, display: boolean, from: number, to: number): HTMLElement {
  const wrap = document.createElement(display ? "div" : "span");
  wrap.className = display ? "math-widget math-block" : "math-widget math-inline";
  wrap.dataset.mathFrom = String(from);
  wrap.dataset.mathTo = String(to);
  try {
    wrap.innerHTML = renderToString(tex, {
      displayMode: display,
      throwOnError: false,
      strict: "ignore",
      trust: false,
      output: "html",
    });
  } catch {
    /* KaTeX 自身异常（非语法错误）时退回源码文本，不让编辑区出现空白。 */
    wrap.classList.add("math-fallback");
    wrap.textContent = display ? `$$${tex}$$` : `$${tex}$`;
  }
  return wrap;
}

function overlaps(from: number, to: number, selFrom: number, selTo: number): boolean {
  return selFrom < to && selTo > from;
}

function buildDecorations(doc: PMNode, selFrom: number, selTo: number): DecorationSet {
  const decos: Decoration[] = [];

  function pushMath(from: number, to: number, tex: string, display: boolean): void {
    decos.push(
      Decoration.widget(from, () => createMathDom(tex, display, from, to), {
        /* key 让同公式重绘时复用 DOM；side -1 让源码折叠后光标仍落在公式之前。 */
        key: `math:${display ? "b" : "i"}:${from}:${to}:${tex}`,
        side: -1,
        ignoreSelection: true,
      })
    );
    decos.push(
      display
        ? Decoration.node(from, to, { class: SOURCE_HIDDEN_CLASS })
        : Decoration.inline(from, to, { class: SOURCE_HIDDEN_CLASS })
    );
  }

  doc.descendants((node, pos) => {
    /* 块级公式一：「段落 → 公式块」插入的 ```math 代码块。 */
    if (node.type.name === "code_block" && node.attrs.language === "math") {
      const from = pos;
      const to = pos + node.nodeSize;
      const tex = node.textContent.trim();
      if (tex.length === 0 || overlaps(from, to, selFrom, selTo)) return false;
      pushMath(from, to, tex, true);
      return false;
    }

    /* 块级公式二：整段就是 $$...$$ 的段落。 */
    if (node.type.name === "paragraph") {
      const text = node.textContent;
      const trimmed = text.trim();
      if (
        trimmed.length > 4 &&
        trimmed.startsWith("$$") &&
        trimmed.endsWith("$$") &&
        !trimmed.slice(2, -2).includes("$$")
      ) {
        const from = pos;
        const to = pos + node.nodeSize;
        const tex = trimmed.slice(2, -2).trim();
        if (tex.length > 0 && !overlaps(from, to, selFrom, selTo)) {
          pushMath(from, to, tex, true);
          return false;
        }
      }
    }

    /* 行内公式：按文本节点扫描，代码标记内不渲染。 */
    if (node.isText && node.text) {
      if (node.marks.some((mark) => mark.type.name === "inlineCode")) return false;
      const hits = scanInlineMath(node.text);
      for (const hit of hits) {
        const from = pos + hit.start;
        const to = pos + hit.end;
        if (overlaps(from, to, selFrom, selTo)) continue;
        pushMath(from, to, hit.tex, false);
      }
    }
    return undefined;
  });

  return DecorationSet.create(doc, decos);
}

export const mathRenderPlugin = $prose(
  () =>
    new Plugin({
      key: MATH_PLUGIN_KEY,
      props: {
        decorations(state) {
          return buildDecorations(state.doc, state.selection.from, state.selection.to);
        },
        handleDOMEvents: {
          mousedown(view, event) {
            const target = event.target as HTMLElement | null;
            const widget = target?.closest?.(".math-widget") as HTMLElement | null;
            if (!widget) return false;
            const from = Number(widget.dataset.mathFrom);
            const to = Number(widget.dataset.mathTo);
            if (!Number.isFinite(from) || !Number.isFinite(to) || from >= to) return false;
            if (from < 0 || to > view.state.doc.content.size) return false;
            event.preventDefault();
            view.dispatch(
              view.state.tr
                .setSelection(TextSelection.create(view.state.doc, from + 1))
                .scrollIntoView()
            );
            view.focus();
            return true;
          },
        },
      },
    })
);
