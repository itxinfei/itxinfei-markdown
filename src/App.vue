<script setup lang="ts">
import { computed, ref } from "vue";
import MilkdownEditor from "./components/MilkdownEditor.vue";
import StatusBar from "./components/StatusBar.vue";
import Sidebar from "./components/Sidebar.vue";
import { initTheme, bindThemeMenu } from "./composables/useTheme";
import { bindSidebarMenu } from "./composables/useSidebar";

/* 恢复主题、绑定原生菜单事件（主题 + 侧边栏）。 */
initTheme();
void bindThemeMenu();
void bindSidebarMenu();

const initial = `# xinfeimd 骨架验证

这是一个 **Tauri 2 + Vue 3 + Milkdown** 的最小可运行原型。

## 验证点

1. 即时渲染（输入 Markdown 语法后自动渲染）
2. 编辑区居中限宽、留白与状态栏对齐 Typora
3. GFM 支持：表格、删除线、任务列表
4. 左侧导航：大纲与文件树（Ctrl+Shift+L）

| 列 A | 列 B |
| --- | --- |
| 1 | 2 |

- [x] 已完成
- [ ] 待办

> 引用块测试

\`\`\`ts
const hello = "world";
\`\`\`
`;

const editorRef = ref<InstanceType<typeof MilkdownEditor> | null>(null);
const currentDoc = ref<string>(initial);

/* 供侧边栏大纲获取原生 ProseMirror 视图。 */
function getEditorView() {
  return editorRef.value?.getView() ?? null;
}

/* 文件树打开 .md：经编辑器替换内容，并同步当前文档与字数。 */
function onOpenFile(_path: string, content: string): void {
  currentDoc.value = content;
  editorRef.value?.writeMarkdown(content);
}

/* 字数口径：中文字符各计 1，连续英文/数字串各计 1。 */
function countWords(md: string): number {
  const cjk = (md.match(/[一-鿿㐀-䶿]/g) || []).length;
  const words = (md.match(/[A-Za-z0-9]+(?:['-][A-Za-z0-9]+)*/g) || []).length;
  return cjk + words;
}

const wordCount = computed(() => countWords(currentDoc.value));
</script>

<template>
  <main class="app">
    <div class="workspace">
      <Sidebar :get-editor-view="getEditorView" @open-file="onOpenFile" />
      <div class="editor-wrap">
        <MilkdownEditor ref="editorRef" :model-value="initial" />
      </div>
    </div>
    <StatusBar :word-count="wordCount" />
  </main>
</template>
