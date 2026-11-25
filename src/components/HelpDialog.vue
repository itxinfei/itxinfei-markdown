<script setup lang="ts">
/* UI-W01 / T-010：页面内使用文档，替代原来只给「暂未实现」提示的菜单项。 */
import ModalFrame from "./ModalFrame.vue";

const emit = defineEmits<{ (e: "close"): void }>();

const sections: { title: string; rows: [string, string][] }[] = [
  {
    title: "文件",
    rows: [
      ["新建 / 打开 / 保存", "Ctrl+N / Ctrl+O / Ctrl+S"],
      ["另存为 / 快速打开", "Ctrl+Shift+S / Ctrl+P"],
      ["打开文件夹", "文件 → 打开文件夹，或侧栏按钮"],
      ["导出 HTML / 打印 PDF", "文件 → 导出"],
      ["新建窗口 / 偏好设置", "Ctrl+Shift+N / Ctrl+,"],
    ],
  },
  {
    title: "编辑与查找",
    rows: [
      ["查找 / 替换", "Ctrl+F / Ctrl+H"],
      ["上一个 / 下一个", "Shift+F3 / F3"],
      ["撤销 / 重做", "Ctrl+Z / Ctrl+Y"],
      ["清除格式", "Ctrl+\\"],
    ],
  },
  {
    title: "内容与排版",
    rows: [
      ["插入图片 / 插入表格", "Ctrl+Shift+I / Ctrl+T"],
      ["公式块 / 代码块", "Ctrl+Shift+M / Ctrl+Shift+K"],
      ["超链接 / 清除格式", "Ctrl+K / Ctrl+\\"],
      ["标题 1–6 / 正文", "Ctrl+1…6 / Ctrl+0"],
      ["粗体 / 斜体 / 下划线", "Ctrl+B / Ctrl+I / Ctrl+U"],
      ["引用 / 源码模式", "Ctrl+Shift+Q / Ctrl+/"],
    ],
  },
  {
    title: "视图",
    rows: [
      ["侧边栏 / 缩放", "Ctrl+Shift+L / Ctrl+= / Ctrl+-"],
      ["专注 / 打字机 / 全屏", "F8 / F9 / F11"],
      ["切换主题", "标题栏「浅色 / 深色」按钮"],
    ],
  },
];
</script>

<template>
  <ModalFrame title="使用文档" @close="emit('close')">
    <div class="help-doc">
      <p class="help-intro">
        xinfeimd 是本地优先的 Markdown 编辑器：磁盘上永远是标准 .md 文件，
        没有私有格式、不强制云同步、不需要账号。选中文字会浮出格式工具栏，
        图片与表格都可以直接插入。
      </p>
      <section v-for="section in sections" :key="section.title" class="help-section">
        <h3 class="help-title">{{ section.title }}</h3>
        <div v-for="row in section.rows" :key="row[0]" class="help-row">
          <span>{{ row[0] }}</span>
          <kbd>{{ row[1] }}</kbd>
        </div>
      </section>
      <section class="help-section">
        <h3 class="help-title">关于</h3>
        <p class="help-intro">
          桌面窗口里的保存、导出、图片落盘走本机文件系统；浏览器预览里的
          「保存 / 导出」以同名下载实现。主题、快捷键与界面布局在两种环境里一致。
        </p>
      </section>
    </div>
    <template #footer>
      <button type="button" class="dialog-btn primary" @click="emit('close')">知道了</button>
    </template>
  </ModalFrame>
</template>
