<script setup lang="ts">
import { Milkdown, useEditor } from "@milkdown/vue";
import { Editor, rootCtx, defaultValueCtx, editorViewCtx } from "@milkdown/kit/core";
import type { EditorView } from "@milkdown/kit/prose/view";
import { commonmark } from "@milkdown/kit/preset/commonmark";
import { gfm } from "@milkdown/kit/preset/gfm";
import { getMarkdown, replaceAll } from "@milkdown/kit/utils";
import { taskCheckboxPlugin } from "../plugins/taskCheckbox";

/* 不使用 nord 预设主题：视觉由 src/styles/editor.css + tokens.css 接管，
   保证单一事实源，避免两套样式与度量冲突。 */
const props = defineProps<{ modelValue: string }>();

const { get } = useEditor((root) =>
  Editor.make()
    .config((ctx) => {
      ctx.set(rootCtx, root);
      ctx.set(defaultValueCtx, props.modelValue);
    })
    .use(commonmark)
    .use(gfm)
    .use(taskCheckboxPlugin)
);

function readMarkdown(): string {
  const editor = get();
  return editor ? editor.action(getMarkdown()) : "";
}

function writeMarkdown(markdown: string): void {
  get()?.action(replaceAll(markdown));
}

/* 暴露原生 ProseMirror 视图，供大纲定位与光标跳转。
   注意：dev 环境下经不同入口可能出现两个 Editor 模块实例，直接访问原型
   getter editor.ctx 会触发私有字段 #ctx 错误；而构造函数内创建的实例箭头
   函数 editor.action 闭包绑定正确，可通过其回调参数拿到真实 Ctx。
   editorViewCtx 初始值是空对象 {}，必须校验 state/dom 确认视图真正就绪。 */
function getView(): EditorView | null {
  const editor = get();
  if (!editor) return null;
  let view: EditorView | null = null;
  try {
    editor.action((ctx) => {
      const candidate = ctx.get(editorViewCtx);
      if (candidate && candidate.state && candidate.dom) {
        view = candidate;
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
