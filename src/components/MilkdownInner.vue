<script setup lang="ts">
import { watch } from "vue";
import { Milkdown, useEditor } from "@milkdown/vue";
import { Editor, rootCtx, defaultValueCtx, editorViewCtx } from "@milkdown/kit/core";
import type { EditorView } from "@milkdown/kit/prose/view";
import { commonmark } from "@milkdown/kit/preset/commonmark";
import { gfm } from "@milkdown/kit/preset/gfm";
import { getMarkdown, replaceAll } from "@milkdown/kit/utils";
import { history } from "@milkdown/kit/plugin/history";
import { indent } from "@milkdown/kit/plugin/indent";
import { clipboard } from "@milkdown/kit/plugin/clipboard";
import { taskCheckboxPlugin } from "../plugins/taskCheckbox";
import { githubAlertPlugin } from "../plugins/githubAlert";
import { customMarksPlugin, registerStringifyHandlers } from "../plugins/customMarks";

/* 不使用 nord 预设主题：视觉由 src/styles/editor.css + tokens.css 接管，
   保证单一事实源，避免两套样式与度量冲突。 */
const props = defineProps<{ modelValue: string }>();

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
      })
      .use(commonmark)
      .use(gfm)
      .use(history)
      .use(indent)
      .use(clipboard)
      .use(taskCheckboxPlugin)
      .use(githubAlertPlugin)
      .use(customMarksPlugin)
);

function readMarkdown(): string {
  const editor = get();
  const md = editor ? editor.action(getMarkdown()) : "";
  /* T-037（CR-41）：remark-stringify 会把 `[!NOTE]` 转义为 `\[!NOTE]`（防链接歧义），
     但 GitHub/Typora 不认转义形式；此处有界还原五种 Alert 标记，其余 `[` 转义保留。 */
  return md.replace(/\\(\[!(?:NOTE|TIP|IMPORTANT|WARNING|CAUTION)\])/g, "$1");
}

function writeMarkdown(markdown: string): void {
  get()?.action(replaceAll(markdown));
}

/* UI-F05 / UI-L04：编辑器就绪后在 ProseMirror 视图上监听 input 事件，
   内容变化时向上 emit update:modelValue，为文档管理提供响应式脏状态来源，
   自动保存与状态栏提示共用这一条事件链。
   用 dataset 标记避免重复绑定。 */
/* CR-21：loading 完成时把真实 view 缓存到实例变量，供 getView 同步返回。
   部分 Milkdown 版本下 editor.action 回调非同步，直接 action 取 view 会拿到 null。 */
let cachedView: EditorView | null = null;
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
        if (!view.dom.dataset.xinfeiContentBound) {
          view.dom.dataset.xinfeiContentBound = "1";
          view.dom.addEventListener("input", () => {
            emit("update:modelValue", readMarkdown());
          });
        }
      }
    });
  },
  { immediate: true }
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

defineExpose({ readMarkdown, writeMarkdown, getView });
</script>

<template>
  <Milkdown class="milkdown-host" />
</template>
