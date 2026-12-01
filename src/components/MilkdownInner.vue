<script setup lang="ts">
import { onBeforeUnmount, watch } from "vue";
import { Milkdown, useEditor } from "@milkdown/vue";
import { Editor, rootCtx, defaultValueCtx, editorViewCtx, parserCtx } from "@milkdown/kit/core";
import type { EditorView } from "@milkdown/kit/prose/view";
import { TextSelection } from "@milkdown/kit/prose/state";
import { Slice, type Node as PmNode } from "@milkdown/kit/prose/model";
import { commonmark, imageAttr } from "@milkdown/kit/preset/commonmark";
import { gfm } from "@milkdown/kit/preset/gfm";
import { getMarkdown, replaceAll, markdownToSlice } from "@milkdown/kit/utils";
import { history } from "@milkdown/kit/plugin/history";
import { indent } from "@milkdown/kit/plugin/indent";
import { clipboard } from "@milkdown/kit/plugin/clipboard";
import { invoke } from "@tauri-apps/api/core";
import { taskCheckboxPlugin } from "../plugins/taskCheckbox";
import { githubAlertPlugin } from "../plugins/githubAlert";
import { customMarksPlugin, registerStringifyHandlers } from "../plugins/customMarks";
import { embedSafetyPlugin, EMBED_TRUST_EVENT } from "../plugins/embedSafety";
/* CR-81 / P0：公式渲染（KaTeX 视图层装饰，源码仍是标准 Markdown）。 */
import { mathRenderPlugin } from "../plugins/mathRender";
/* CR-94：Mermaid 11.13 图表预览（Worker 解析 + 主线程异步 SVG）。 */
import { mermaidRenderPlugin } from "../plugins/mermaidRender";
/* CR-96 / F-21：英文拼写检查（离线词表装饰，CJK 不参与）。 */
import { spellcheckPlugin } from "../plugins/spellcheckRender";
import { chineseCheckPlugin } from "../plugins/chineseCheck";
/* CR-87：代码块语言选择与语法高亮（视图层 Decoration，不改 Markdown 数据）。 */
import { codeBlockLanguagePlugin } from "../plugins/codeBlockLanguage";
/* UI-F08：表格列宽拖拽；与 GFM tableEditing 共用 prosemirror-tables 状态。 */
import { tableColumnResizePlugin } from "../plugins/tableColumnResize";
import {
  insertImageBlob,
  IMAGE_UPLOAD_NOTICE_EVENT,
} from "../composables/useImageUpload";

/* 不使用 nord 预设主题：视觉由 src/styles/editor.css + tokens.css 接管，
   保证单一事实源，避免两套样式与度量冲突。 */
const props = defineProps<{ modelValue: string; editable?: boolean; docDir?: string }>();

/* CR-51：图片尺寸写入 title（Markdown 标准属性，RT 无损），渲染时由
   imageAttr 注入 width 样式；嵌入内容信任开关由 EMBED_TRUST_EVENT 广播。 */

const emit = defineEmits<{ (e: "update:modelValue", value: string): void }>();

const { get, loading } = useEditor(
  (root) =>
    Editor.make()
      .config((ctx) => {
        ctx.set(rootCtx, root);
        ctx.set(defaultValueCtx, props.modelValue);
        // 注册自定义标记（underline/highlight）的 remark-stringify handler，
        // 必须在 init 异步阶段读取 remarkStringifyOptionsCtx 之前完成。
        registerStringifyHandlers(ctx);
        /* CR-51 / T-069：图片尺寸写入 title（标准 Markdown 属性，RT 无损），
           渲染时由 imageAttr 注入 style；只接受纯数字且有上限（防 CSS 注入）。 */
        ctx.set(imageAttr.key, (node: import("@milkdown/kit/prose/model").Node) => {
          const title = String(node.attrs.title ?? "");
          const match = /(?:^|\s)width=(\d{1,4})(?:px)?(?:\s|$)/i.exec(title);
          const width = match ? Number(match[1]) : 0;
          return width > 0 && width <= 4096 ? { style: `width:${width}px` } : {};
        });
      })
      .use(commonmark)
      .use(gfm)
      .use(history)
      .use(indent)
      .use(clipboard)
      .use(taskCheckboxPlugin)
      .use(githubAlertPlugin)
      .use(customMarksPlugin)
      .use(embedSafetyPlugin)
      .use(mathRenderPlugin)
      .use(mermaidRenderPlugin)
      .use(spellcheckPlugin)
      .use(chineseCheckPlugin)
      .use(codeBlockLanguagePlugin)
      .use(tableColumnResizePlugin)
);

function readMarkdown(): string {
  const editor = get();
  const md = editor ? editor.action(getMarkdown()) : "";
  /* T-037（CR-41）：remark-stringify 会把 `[!NOTE]` 转义为 `\[!NOTE]`（防链接歧义），
     但 GitHub/Typora 不认转义形式；此处有界还原五种 Alert 标记，其余 `[` 转义保留。 */
  return md.replace(/\\(\[!(?:NOTE|TIP|IMPORTANT|WARNING|CAUTION)\])/g, "$1");
}

function writeMarkdown(markdown: string): void {
  /* CR-44：程序性写入期间的 DOM 变更不视为用户编辑（抑制 emit，防「打开即脏」）。
     大文档 replaceAll 的 MutationObserver 回调可能晚于 80ms，故延长到 500ms；
     真实 input 事件单独放行，用户在这段时间内键入仍会正常置脏。 */
  suppressContentEmit = true;
  if (contentEmitTimer) {
    clearTimeout(contentEmitTimer);
    contentEmitTimer = null;
  }
  get()?.action(replaceAll(markdown));
  setTimeout(() => { suppressContentEmit = false; }, 500);
}

/* CR-44：内容变化向上 emit 的统一通道。此前只挂 view.dom 的 input 事件——
   ProseMirror 在部分键入路径（beforeinput 被 PM preventDefault）下不再派发
   input 事件，导致 emit 丢失；补 MutationObserver 双通道兜底，80ms 合并。
   `fromInput=true` 的输入事件不受程序性写入抑制，避免吞掉用户键入。 */
let contentEmitTimer: ReturnType<typeof setTimeout> | null = null;
let suppressContentEmit = false;
function emitContentChanged(fromInput = false): void {
  if (suppressContentEmit && !fromInput) return;
  if (contentEmitTimer) clearTimeout(contentEmitTimer);
  contentEmitTimer = setTimeout(() => {
    contentEmitTimer = null;
    emit("update:modelValue", readMarkdown());
  }, 80);
}

/* UI-F05 / UI-L04：编辑器就绪后在 ProseMirror 视图上监听 input 事件，
   内容变化时向上 emit update:modelValue，为文档管理提供响应式脏状态来源，
   自动保存与状态栏提示共用这一条事件链。
   用 dataset 标记避免重复绑定。 */
/* CR-21：loading 完成时把真实 view 缓存到实例变量，供 getView 同步返回。
   部分 Milkdown 版本下 editor.action 回调非同步，直接 action 取 view 会拿到 null。 */
let cachedView: EditorView | null = null;
let contentObserver: MutationObserver | null = null;

/* F-21 / CR-96：拼写检查走 WebView2 系统能力，中文不参与。
   - 默认开启，偏好键 xinfeimd-spellcheck=0 可关；
   - 只加 spellcheck/lang 属性，不注入自定义词典，也不读取正文外发；
   - lang=en-US：系统词典只检英文，CJK 文本按浏览器规则跳过。 */
const SPELLCHECK_EVENT = "xinfeimd:spellcheck-change";
function applySpellcheck(view: EditorView): void {
  const enabled = localStorage.getItem("xinfeimd-spellcheck") !== "0";
  /* 本机 WebView2 未安装英文词典时原生拼写检查不产生标记；
     这里关闭原生，统一由 CR-96 离线词表装饰负责，避免双重下划线。 */
  view.dom.setAttribute("spellcheck", "false");
  view.dom.setAttribute("lang", "en-US");
  view.dom.dataset.spellcheck = enabled ? "offline" : "off";
}
function onSpellcheckChange(): void {
  const view = getView();
  if (view) applySpellcheck(view);
}

/* UI-F08：文件/图片拖入正文时的插入线。固定定位在视口，1px --accent，
   同一时刻只保留一条；drop 后立即隐藏。 */
let dropLine: HTMLDivElement | null = null;
function ensureDropLine(): HTMLDivElement {
  if (!dropLine) {
    dropLine = document.createElement("div");
    dropLine.className = "drop-insert-line";
    dropLine.setAttribute("aria-hidden", "true");
    document.body.appendChild(dropLine);
  }
  return dropLine;
}
function hideDropLine(): void {
  if (dropLine) dropLine.style.display = "none";
}
function dropPos(view: EditorView, event: DragEvent): number | null {
  const coords = view.posAtCoords({ left: event.clientX, top: event.clientY });
  if (!coords) return null;
  return Math.max(1, Math.min(coords.pos, view.state.doc.content.size));
}
function positionDropLine(view: EditorView, event: DragEvent): number | null {
  const pos = dropPos(view, event);
  if (pos == null) {
    hideDropLine();
    return null;
  }
  const line = ensureDropLine();
  const caret = view.coordsAtPos(pos);
  const dom = view.dom.getBoundingClientRect();
  const style = getComputedStyle(view.dom);
  const padLeft = Number.parseFloat(style.paddingLeft) || 0;
  const padRight = Number.parseFloat(style.paddingRight) || 0;
  line.style.left = `${Math.round(dom.left + padLeft)}px`;
  line.style.width = `${Math.max(1, Math.round(dom.width - padLeft - padRight))}px`;
  line.style.top = `${Math.round(caret.top - 1)}px`;
  line.style.display = "block";
  return pos;
}
function setDropCaret(view: EditorView, pos: number): void {
  const selection = TextSelection.near(view.state.doc.resolve(pos));
  view.dispatch(view.state.tr.setSelection(selection));
}

/* UI-F08：表格列宽拖拽只用一条自绘 1px 竖线。
   prosemirror-tables 会在每个单元格内各放一个 handle，视觉重复且 DOM 目标 >1；
   这里隐藏它的 handle，只保留插件负责的拖拽逻辑与 resize-cursor。 */
let tableResizeLine: HTMLDivElement | null = null;
function ensureTableResizeLine(): HTMLDivElement {
  if (!tableResizeLine) {
    tableResizeLine = document.createElement("div");
    tableResizeLine.className = "table-resize-line";
    tableResizeLine.setAttribute("aria-hidden", "true");
    document.body.appendChild(tableResizeLine);
  }
  return tableResizeLine;
}
function hideTableResizeLine(): void {
  if (tableResizeLine) tableResizeLine.style.display = "none";
}
function positionTableResizeLine(view: EditorView, event: MouseEvent): void {
  const target = event.target as HTMLElement | null;
  const cell = target?.closest("th, td") as HTMLElement | null;
  const resizing = view.dom.classList.contains("resize-cursor") && event.buttons > 0;
  const table = (cell?.closest("table") ?? view.dom.querySelector("table")) as HTMLElement | null;
  if (!table) {
    hideTableResizeLine();
    return;
  }
  const tableRect = table.getBoundingClientRect();
  if (!resizing) {
    if (!cell) {
      hideTableResizeLine();
      return;
    }
    const cellRect = cell.getBoundingClientRect();
    if (Math.abs(event.clientX - cellRect.right) > 5) {
      hideTableResizeLine();
      return;
    }
  }
  const line = ensureTableResizeLine();
  line.style.left = `${Math.round(resizing ? event.clientX : (cell?.getBoundingClientRect().right ?? event.clientX) - 1)}px`;
  line.style.top = `${Math.round(tableRect.top)}px`;
  line.style.height = `${Math.max(1, Math.round(tableRect.height))}px`;
  line.style.display = "block";
}

onBeforeUnmount(() => {
  window.removeEventListener(EMBED_TRUST_EVENT, onEmbedTrustChange);
  window.removeEventListener(SPELLCHECK_EVENT, onSpellcheckChange);
  contentObserver?.disconnect();
  contentObserver = null;
  dropLine?.remove();
  dropLine = null;
  tableResizeLine?.remove();
  tableResizeLine = null;
  if (contentEmitTimer) { clearTimeout(contentEmitTimer); contentEmitTimer = null; }
});
watch(
  loading,
  (isLoading) => {
    if (isLoading) return;
    const editor = get();
    if (!editor) return;
    editor.action((ctx) => {
      const view = ctx.get(editorViewCtx);
      if (view && view.dom) {
        cachedView = view;
        applySpellcheck(view);
        /* F-21：偏好切换即时应用，不重建编辑器。 */
        window.removeEventListener(SPELLCHECK_EVENT, onSpellcheckChange);
        window.addEventListener(SPELLCHECK_EVENT, onSpellcheckChange);
        /* CR-42：编辑器就绪晚于父组件 onMounted，只读初值在此兜底应用。 */
        if (props.editable === false) setEditable(false);
        if (!view.dom.dataset.xinfeiContentBound) {
          view.dom.dataset.xinfeiContentBound = "1";
          view.dom.addEventListener("input", () => emitContentChanged(true));
          /* CR-44：DOM 变更观察兜底（覆盖 input 事件被 PM 拦截的场景） */
          contentObserver = new MutationObserver(() => emitContentChanged(false));
          contentObserver.observe(view.dom, { childList: true, characterData: true, subtree: true });
          /* CR-43：粘贴图片落盘。clipboardData 含图片时拦截，经后端
             save_image_file 存「文档同目录/assets」，插入 image 节点相对链接；
             无图片或未保存文档时不拦截（后者由命令返回错误提示）。 */
          view.dom.addEventListener("paste", (event: ClipboardEvent) => {
            const item = [...(event.clipboardData?.items ?? [])].find((i) =>
              i.type.startsWith("image/")
            );
            if (!item) return;
            const blob = item.getAsFile();
            if (!blob) return;
            event.preventDefault();
            void handleImagePaste(view, blob, item.type);
          });
          /* CR-51 / T-069+T-070 + UI-F08：拖入本地文件/图片/视频时显示 1px 插入线；
             仅线本身，不做整块高亮。drop 时把光标落到落点，图片/视频插到该处。 */
          view.dom.addEventListener("dragover", (event: DragEvent) => {
            const dt = event.dataTransfer;
            if (!dt) return;
            const hasFiles = dt.types.includes("Files");
            const url = dt.getData("text/uri-list") || dt.getData("text/plain");
            if (!hasFiles && !/^https?:\/\//i.test(url.trim())) return;
            event.preventDefault();
            positionDropLine(view, event);
          });
          view.dom.addEventListener("dragleave", (event: DragEvent) => {
            const next = event.relatedTarget as Node | null;
            if (!next || !view.dom.contains(next)) hideDropLine();
          });
          view.dom.addEventListener("drop", (event: DragEvent) => {
            const dt = event.dataTransfer;
            if (!dt) return;
            const file = [...(dt.files ?? [])][0];
            const url = dt.getData("text/uri-list") || dt.getData("text/plain");
            const pos = positionDropLine(view, event);
            if (pos == null) {
              hideDropLine();
              return;
            }
            setDropCaret(view, pos);
            const isTextFile = file && /\.(md|markdown)$/i.test(file.name);
            if (file?.type.startsWith("image/")) {
              event.preventDefault();
              hideDropLine();
              void handleImagePaste(view, file, file.type);
            } else if (file?.type.startsWith("video/")) {
              event.preventDefault();
              hideDropLine();
              void handleVideoDrop(view, file);
            } else if (isTextFile) {
              event.preventDefault();
              hideDropLine();
              void file.text().then((text) => {
                window.dispatchEvent(new CustomEvent("xinfeimd:drop-markdown", {
                  detail: { name: file.name, text },
                }));
              });
            } else if (/^https?:\/\//i.test(url.trim())) {
              event.preventDefault();
              hideDropLine();
              void handleNetworkImage(view, url.trim());
            } else {
              hideDropLine();
            }
          });
          view.dom.addEventListener("mousemove", (event: MouseEvent) => {
            positionTableResizeLine(view, event);
          });
          view.dom.addEventListener("mouseleave", hideTableResizeLine);
          view.dom.addEventListener("mouseup", () => {
            setTimeout(hideTableResizeLine, 0);
          });
          /* CR-51 / T-070：信任切换广播——重绘装饰，不改变文档内容。 */
          window.addEventListener(EMBED_TRUST_EVENT, onEmbedTrustChange);
        }
      }
    });
  },
  { immediate: true }
);

/* CR-43 / CR-52：粘贴/拖入图片走统一上传链路；本地落盘失败或上传失败
   都由 composable 回退本地引用并派发状态栏提示，这里只负责文档内容 emit。 */
async function handleImagePaste(
  view: EditorView,
  blob: Blob,
  mime: string
): Promise<void> {
  try {
    await insertImageBlob(view, blob, mime, `image-${Date.now()}`, props.docDir ?? "");
    emit("update:modelValue", readMarkdown());
  } catch (error) {
    console.warn("[xinfeimd] 粘贴图片失败", error);
    window.dispatchEvent(
      new CustomEvent(IMAGE_UPLOAD_NOTICE_EVENT, {
        detail: `插入图片失败：${String(error)}`,
      })
    );
  }
}

/* CR-51 / T-069：网络图片下载——前端 fetch 转 bytes，复用 save_image_file 落盘。
   仅 http(s)；失败静默（状态栏由上层统一提示），不产生空链接。 */
async function handleNetworkImage(view: EditorView, url: string): Promise<void> {
  try {
    const response = await fetch(url);
    if (!response.ok) return;
    const type = response.headers.get("content-type") || "";
    if (!type.startsWith("image/")) return;
    const blob = await response.blob();
    await handleImagePaste(view, blob, type);
  } catch {
    /* 跨域/CORS/离线失败：保留原链接文本，不插入空节点。 */
  }
}

/* CR-51 / T-070：拖入视频文件落盘并以标准 Markdown 链接插入（RT 无损、不注入可执行 DOM）。
   src 为相对路径，仅当「信任嵌入内容」开启时由 CSS 呈现可控 video 预览。 */
async function handleVideoDrop(view: EditorView, file: File): Promise<void> {
  try {
    const ext = (file.type.split("/")[1] || "mp4").replace(/[^a-z0-9]/g, "") || "mp4";
    const fileName = `video-${Date.now()}.${ext}`;
    const bytes = new Uint8Array(await file.arrayBuffer());
    const rel = await invoke<string>("save_image_file", {
      bytes: Array.from(bytes),
      docDir: props.docDir ?? "",
      fileName,
      imageRoot: localStorage.getItem("xinfeimd-image-root") || "assets",
    });
    const node = view.state.schema.nodes.image?.create({
      src: rel,
      alt: file.name,
      title: "video",
    });
    if (!node) return;
    view.dispatch(view.state.tr.replaceSelectionWith(node).scrollIntoView());
    emit("update:modelValue", readMarkdown());
  } catch (error) {
    console.warn("[xinfeimd] 拖入视频失败", error);
  }
}

/* CR-51 / T-070：信任切换——触发视图刷新，装饰与预览样式随 data 属性生效。 */
function onEmbedTrustChange(): void {
  const view = getView();
  if (!view) return;
  view.dispatch(view.state.tr);
}

/* T-056（CR-42）：只读模式。ProseMirror setEditable 切换内容可编辑性；
   只读下单击链接经后端 open_external 打开（Typora 口径），编辑态维持默认。 */
function setEditable(value: boolean): void {
  const view = getView();
  if (!view) return;
  /* Milkdown 内部 host 插件的 props.editable 恒返回 editableCtx（true），
     仅 view.setEditable 会在下一次 updateState 时被覆盖回可编辑；
     用 setProps 直接接管 editable 提议，PM 立即重算 contenteditable。 */
  view.setProps({ editable: () => value });
  if (view.dom.dataset.xinfeiLinkBound !== "1") {
    view.dom.dataset.xinfeiLinkBound = "1";
    view.dom.addEventListener("click", (event: Event) => {
      if (view.editable) return;
      const target = event.target as HTMLElement | null;
      const anchor = target?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!anchor) return;
      event.preventDefault();
      void invoke("open_external", { url: anchor.getAttribute("href") ?? "" });
    });
  }
}

/* CR-42：编辑器异步就绪晚于父组件 onMounted，editable prop 变化（含初值）
   在就绪后（loading 完成）也要应用一次，避免只读初值丢失。 */
watch(
  () => props.editable,
  (value) => {
    if (value === undefined) return;
    if (loading.value) return; /* 就绪后由 loading watch 兜底应用 */
    setEditable(value);
  }
);
watch(
  () => props.editable,
  (value) => {
    if (value === undefined) return;
    if (loading.value) return; /* 未就绪时由 loading watch 兜底应用 */
    setEditable(value);
  }
);

/* 暴露原生 ProseMirror 视图，供大纲定位与光标跳转。
   注意：dev 环境下经不同入口可能出现两个 Editor 模块实例，直接访问原型
   getter editor.ctx 会触发私有字段 #ctx 错误；而构造函数内创建的实例箭头
   函数 editor.action 闭包绑定正确，可通过其回调参数拿到真实 Ctx。
   editorViewCtx 初始值是空对象 {}，必须校验 state/dom 确认视图真正就绪。 */
function getView(): EditorView | null {
  /* CR-21：优先返回 loading 完成时缓存的 view（同步可靠），
     缓存未就绪时再尝试 action 读取作为兜底。 */
  if (cachedView && cachedView.state && cachedView.dom) return cachedView;
  const editor = get();
  if (!editor) return null;
  let view: EditorView | null = null;
  try {
    editor.action((ctx) => {
      const candidate = ctx.get(editorViewCtx);
      if (candidate && candidate.state && candidate.dom) {
        view = candidate;
        cachedView = candidate;
      }
    });
  } catch {
    return null;
  }
  return view;
}

/* F-28：AI 建议按 Markdown 解析后替换选区，不再把 `## 标题`、`- 要点`
   当普通字符插进段落。行内建议（单段落）插入 inline Slice，保留加粗/斜体/链接；
   块级建议（标题、列表、代码、多段）替换整个文本块，避免块节点塞进段落。
   仍走 ProseMirror 事务，历史插件可撤销；不自动写盘。 */
function replaceMarkdown(from: number, to: number, markdown: string): { ok: boolean; error?: string } {
  const editor = get();
  if (!editor) return { ok: false, error: "编辑器未就绪" };
  if (!markdown.trim()) return { ok: false, error: "建议为空" };
  let outcome: { ok: boolean; error?: string } = { ok: false, error: "替换未执行" };
  try {
    editor.action((ctx) => {
      const view = ctx.get(editorViewCtx);
      const doc = view.state.doc;
      if (from < 0 || to > doc.content.size || from > to) {
        outcome = { ok: false, error: "选区已失效，请重新生成" };
        return;
      }
      const parsed = ctx.get(parserCtx)(markdown) as PmNode | null;
      if (!parsed) {
        outcome = { ok: false, error: "建议无法解析为 Markdown" };
        return;
      }
      const $from = doc.resolve(from);
      const $to = doc.resolve(to);
      const sameTextblock = $from.sameParent($to) && $from.parent.isTextblock;
      const inlineParagraph = parsed.childCount === 1 && parsed.firstChild?.type.name === "paragraph";
      if (sameTextblock && inlineParagraph) {
        view.dispatch(
          view.state.tr
            .replace(from, to, new Slice(parsed.firstChild!.content, 0, 0))
            .scrollIntoView()
        );
        outcome = { ok: true };
        return;
      }
      let blockFrom = from;
      let blockTo = to;
      if (sameTextblock && from === $from.start() && to === $to.end()) {
        blockFrom = $from.before();
        blockTo = $to.after();
      } else if (!sameTextblock && from === $from.start() && to === $to.end()) {
        blockFrom = $from.before();
        blockTo = $to.after();
      } else {
        outcome = { ok: false, error: "该建议含标题或列表，请整段选中后再应用" };
        return;
      }
      view.dispatch(
        view.state.tr.replace(blockFrom, blockTo, markdownToSlice(markdown)(ctx)).scrollIntoView()
      );
      outcome = { ok: true };
    });
  } catch (error) {
    return { ok: false, error: String(error) };
  }
  if (outcome.ok) {
    if (contentEmitTimer) clearTimeout(contentEmitTimer);
    contentEmitTimer = setTimeout(() => {
      contentEmitTimer = null;
      emit("update:modelValue", readMarkdown());
    }, 80);
  }
  return outcome;
}

defineExpose({ readMarkdown, writeMarkdown, getView, setEditable, replaceMarkdown });
</script>

<template>
  <!-- CR-80 / UI-C06、C07：editor-content 是用户 CSS / 平台预设的唯一作用域根 -->
  <Milkdown class="milkdown-host editor-content" />
</template>
