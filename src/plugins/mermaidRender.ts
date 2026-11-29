/*
 * CR-94 / F-10：Mermaid 11.13 图表渲染（视图层装饰）。
 *
 * - 只处理 ```mermaid 代码块；磁盘仍是标准 Markdown 源码；
 * - 选区进入代码块时撤掉预览、露出源码，保证可编辑；
 * - 语法解析放 Web Worker，主线程动态 import mermaid 后异步渲染 SVG；
 * - 渲染结果按「主题 + 源码」缓存，失败只在当前块显示错误与源码；
 * - 不启用 HTML 标签/点击链接，securityLevel=strict。
 */
import type { Node as PMNode } from "@milkdown/kit/prose/model";
import { Plugin, PluginKey, TextSelection } from "@milkdown/kit/prose/state";
import { Decoration, DecorationSet } from "@milkdown/kit/prose/view";
import { $prose } from "@milkdown/kit/utils";

const MERMAID_PLUGIN_KEY = new PluginKey("xinfeimd-mermaid");
const SOURCE_HIDDEN_CLASS = "mermaid-source-hidden";
const MAX_CACHE = 32;

type RenderResult = { svg?: string; error?: string };
const renderCache = new Map<string, RenderResult>();
const inflight = new Map<string, Promise<RenderResult>>();
let mermaidModule: Promise<typeof import("mermaid")> | null = null;
let renderQueue: Promise<void> = Promise.resolve();
let worker: Worker | null = null;
let workerSeq = 0;
const workerPending = new Map<number, (result: { ok: boolean; error?: string }) => void>();

function currentTheme(): "default" | "dark" {
  return document.documentElement.getAttribute("data-theme") === "dark" ? "dark" : "default";
}

function cacheKey(code: string): string {
  return `${currentTheme()}::${code}`;
}

function trimCache(): void {
  while (renderCache.size > MAX_CACHE) {
    const first = renderCache.keys().next().value as string | undefined;
    if (!first) return;
    renderCache.delete(first);
  }
}

function loadMermaid(): Promise<typeof import("mermaid")> {
  if (!mermaidModule) mermaidModule = import("mermaid");
  return mermaidModule;
}

function parseWithWorker(code: string): Promise<{ ok: boolean; error?: string }> {
  if (!worker) {
    worker = new Worker(new URL("../workers/mermaid.worker.ts", import.meta.url), { type: "module" });
    worker.onmessage = (event: MessageEvent<{ id: number; ok: boolean; error?: string }>) => {
      const pending = workerPending.get(event.data.id);
      if (pending) {
        workerPending.delete(event.data.id);
        pending(event.data);
      }
    };
    worker.onerror = () => {
      /* Worker 自身失败时让主线程 parse 兜底；旧请求统一失败。 */
      for (const [id, resolve] of workerPending) {
        workerPending.delete(id);
        resolve({ ok: false, error: "worker-failed" });
      }
    };
  }
  return new Promise((resolve) => {
    const id = ++workerSeq;
    const timeout = setTimeout(() => {
      workerPending.delete(id);
      resolve({ ok: false, error: "worker-timeout" });
    }, 8000);
    workerPending.set(id, (result) => {
      clearTimeout(timeout);
      resolve(result);
    });
    worker?.postMessage({ id, code });
  });
}

async function renderMermaid(code: string): Promise<RenderResult> {
  const key = cacheKey(code);
  const cached = renderCache.get(key);
  if (cached) return cached;
  const running = inflight.get(key);
  if (running) return running;

  const task = (async (): Promise<RenderResult> => {
    const workerResult = await parseWithWorker(code);
    /* Worker 只做语法门禁；worker 不可用时主线程 parse 再兜底一次。 */
    const mermaid = (await loadMermaid()).default;
    if (!workerResult.ok && workerResult.error !== "worker-failed" && workerResult.error !== "worker-timeout") {
      return { error: workerResult.error || "Mermaid 语法错误" };
    }
    mermaid.initialize({
      startOnLoad: false,
      securityLevel: "strict",
      theme: currentTheme(),
      suppressErrorRendering: true,
    });
    await new Promise<void>((resolve) => { renderQueue = renderQueue.then(resolve); });
    try {
      const { svg } = await mermaid.render(`xinfeimd-mermaid-${Math.random().toString(36).slice(2)}`, code);
      return { svg };
    } catch (error) {
      return { error: error instanceof Error ? error.message : String(error) };
    }
  })();

  inflight.set(key, task);
  try {
    const result = await task;
    renderCache.set(key, result);
    trimCache();
    return result;
  } finally {
    inflight.delete(key);
  }
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function createMermaidDom(code: string, from: number, to: number): HTMLElement {
  const wrap = document.createElement("div");
  wrap.className = "mermaid-widget";
  wrap.dataset.mermaidFrom = String(from);
  wrap.dataset.mermaidTo = String(to);
  const body = document.createElement("div");
  body.className = "mermaid-body";
  body.innerHTML = '<div class="mermaid-placeholder">Mermaid 图表渲染中…</div>';
  wrap.append(body);

  const key = cacheKey(code);
  void renderMermaid(code).then((result) => {
    if (!wrap.isConnected) return;
    if (result.svg) {
      body.innerHTML = result.svg;
      wrap.dataset.state = "ready";
      return;
    }
    wrap.dataset.state = "error";
    body.innerHTML =
      `<div class="mermaid-error">Mermaid 图表语法错误：${escapeHtml(result.error || "无法解析")}</div>` +
      `<pre class="mermaid-fallback-source">${escapeHtml(code)}</pre>`;
    /* 错误态同时露出原始源码，避免用户只看到错误看不到可修文本。 */
    body.querySelector(".mermaid-fallback-source")?.setAttribute("data-key", key);
  });
  return wrap;
}

function overlaps(from: number, to: number, selFrom: number, selTo: number): boolean {
  return selFrom < to && selTo > from;
}

function buildDecorations(doc: PMNode, selFrom: number, selTo: number): DecorationSet {
  const decos: Decoration[] = [];
  doc.descendants((node, pos) => {
    if (node.type.name !== "code_block") return;
    if (String(node.attrs.language ?? "").trim().toLowerCase() !== "mermaid") return;
    const from = pos;
    const to = pos + node.nodeSize;
    if (overlaps(from, to, selFrom, selTo)) return false;
    const code = node.textContent;
    if (!code.trim()) return false;
    decos.push(
      Decoration.widget(from, () => createMermaidDom(code, from, to), {
        key: `mermaid:${from}:${to}:${code.length}`,
        side: -1,
        ignoreSelection: true,
      })
    );
    decos.push(Decoration.node(from, to, { class: SOURCE_HIDDEN_CLASS }));
    return false;
  });
  return DecorationSet.create(doc, decos);
}

export const mermaidRenderPlugin = $prose(
  () =>
    new Plugin({
      key: MERMAID_PLUGIN_KEY,
      props: {
        decorations(state) {
          return buildDecorations(state.doc, state.selection.from, state.selection.to);
        },
        handleDOMEvents: {
          mousedown(view, event) {
            const target = (event.target as HTMLElement | null)?.closest?.(".mermaid-widget") as HTMLElement | null;
            if (!target) return false;
            const from = Number(target.dataset.mermaidFrom);
            const to = Number(target.dataset.mermaidTo);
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
      view(editorView) {
        const refresh = () => {
          renderCache.clear();
          inflight.clear();
          editorView.updateState(editorView.state);
        };
        window.addEventListener("theme-changed", refresh);
        return {
          update(view, prevState) {
            if (view.state.doc !== prevState.doc) return;
          },
          destroy() {
            window.removeEventListener("theme-changed", refresh);
            worker?.terminate();
            worker = null;
            workerPending.clear();
          },
        };
      },
    })
);
