<script setup lang="ts">
import { computed } from "vue";

const props = defineProps<{
  wordCount: number;
  fileName: string;
  dirty: boolean;
  externalChanged: boolean;
  zoom: number;
  sourceMode: boolean;
  fullscreen: boolean;
  sidebarVisible: boolean;
  focus: boolean;
  typewriter: boolean;
  /* UI-L04：编码 / 语法 / 字数 / 行列 / 光标位置。
     当前 read_text_file 仅支持 UTF-8，编码字段按实现事实展示；GBK 解码属后端改造，
     未实现前不得显示未经验证的编码结论。 */
  encoding: string;
  syntax: string;
  line: number;
  column: number;
  cursorOffset: number;
  /** 一次性非阻塞提示（UI-W10 / UI-F05），不弹 toast。 */
  notice: string;
  /* CR-66 / F-25：插件贡献的状态栏只读文本；notice 优先级更高，插件文本为常驻兜底。 */
  pluginNote: string;
  /* CR-45：Git 统计字段——null = 非 Git 仓库/无文档，不渲染（零占用）；
     hasChanges=false 淡色「Git」，true 显示 +N -M。 */
  git: { add: number; del: number; hasChanges: boolean } | null;
  /* 浮层展开中：字段高亮 */
  gitActive: boolean;
}>();

const emit = defineEmits<{
  (e: "command", id: string): void;
}>();

/* UI-L04 / UI-H04 / UI-W10 / UI-F05：状态栏为单行文档状态区；
   未保存、外部已修改等非阻塞提示一律走状态栏文字，不使用 toast 或模态。

   CR-68（走查 BUG 修复）：此前 pluginNote 在优先级链中位于文档信息之前，
   样例插件常驻激活导致文件名 /（未保存）/ 缩放百分比 /「无标题」被永久顶掉。
   现在 note 字段只承载 notice（一次性提示，优先）与文档信息；
   插件贡献文本改为独立字段渲染，不再抢占文档信息。字数在 metrics 已有，
   note 不再重复拼接「· N 词」。 */
/* Typora 0.9.x 底栏（base-control.css #footer{height:50px}）左侧有一组视图开关：
   侧栏 / 源码模式 / 专注 / 打字机。左侧图标点击走 menu-command，
   复用 App 已有命令分发（view-sidebar / view-source / view-focus / view-typewriter），
   不新增第二套逻辑。 */

const statusText = computed(() => {
  if (props.notice) return props.notice;
  let text = props.fileName;
  if (props.dirty) text += "（未保存）";
  if (props.externalChanged) text += "（外部已修改，保存已跳过）";
  if (props.sourceMode) text += " · 源码模式";
  if (props.fullscreen) text += " · 全屏";
  if (props.zoom !== 1) text += ` · ${Math.round(props.zoom * 100)}%`;
  return text;
});

/* UI-L04：五个字段固定顺序、右对齐；字段之间只放分隔点，不加彩色徽章。 */
const fields = computed(() => [
  props.encoding,
  props.syntax,
  `${props.wordCount} 词`,
  `${props.line}:${props.column}`,
  `光标 ${props.cursorOffset}`,
]);

const tools = computed(() => [
  { id: "view-sidebar", title: "切换侧边栏 (Ctrl+Shift+L)", active: props.sidebarVisible, d: "M2 3h12v10H2z M6 3v10" },
  { id: "view-source", title: "切换源码模式 (Ctrl+/)", active: props.sourceMode, d: "m6 4-3 4 3 4 M10 4l3 4-3 4" },
  { id: "view-focus", title: "专注模式 (Ctrl+Shift+F)", active: props.focus, d: "M8 2.5a5.5 5.5 0 1 0 0 11 5.5 5.5 0 0 0 0-11z M8 5.2a2.8 2.8 0 1 0 0 5.6 2.8 2.8 0 0 0 0-5.6z" },
  { id: "view-typewriter", title: "打字机模式", active: props.typewriter, d: "M2 8h3l2-3 2 6 2-3h3" },
]);
</script>

<template>
  <footer class="status-bar" role="contentinfo">
    <div class="status-tools">
      <button
        v-for="tool in tools"
        :key="tool.id"
        class="status-tool"
        :class="{ active: tool.active }"
        :title="tool.title"
        :aria-label="tool.title"
        :aria-pressed="tool.active"
        type="button"
        @click="emit('command', tool.id)"
      >
        <svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round">
          <path :d="tool.d" />
        </svg>
      </button>
    </div>
    <div class="status-right">
      <span class="status-field status-note">{{ statusText }}</span>
      <!-- CR-68：插件贡献文本独立字段，不再抢占文档信息 -->
      <span
        v-if="pluginNote && !notice"
        class="status-field status-plugin"
        :title="pluginNote"
      >{{ pluginNote }}</span>
      <!-- CR-45：Git 统计常驻字段，点击开关 diff 浮层 -->
      <button
        v-if="git"
        class="status-field status-git"
        :class="{ 'has-changes': git.hasChanges, active: gitActive }"
        type="button"
        :title="gitActive ? '收起 Git 变更 (Ctrl+Shift+G)' : '查看 Git 变更 (Ctrl+Shift+G)'"
        :aria-expanded="gitActive"
        @click="emit('command', 'toggle-git-diff')"
      >
        <span v-if="git.hasChanges" class="git-changes">+{{ git.add }} <span class="git-del">-{{ git.del }}</span></span>
        <span v-else>Git</span>
      </button>
      <span class="status-field status-metrics">{{ fields.join(" · ") }}</span>
    </div>
  </footer>
</template>

<style scoped>
.status-bar {
  flex: 0 0 var(--ui-statusbar-h);
  height: var(--ui-statusbar-h);
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0 12px;
  background: var(--bg-chrome);
  /* CR-39：柔和阴影晕染改回 1px 细分界线 */
  border-top: var(--border-w) solid var(--divider-soft);
  font-family: var(--font-ui);
  font-size: var(--fs-statusbar);
  color: var(--fg-muted);
  user-select: none;
}

.status-tools {
  display: flex;
  align-items: center;
  gap: var(--sp-actions-gap);
}

.status-tool {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 26px;
  height: 26px;
  padding: 0;
  border: 0;
  border-radius: var(--radius-control);
  background: transparent;
  color: var(--fg-muted);
  cursor: pointer;
}

.status-tool:hover {
  background: var(--bg-sidebar-hover);
  color: var(--fg-primary);
}

.status-tool.active {
  background: var(--bg-sidebar-hover);
  color: var(--accent);
}

.status-right {
  display: flex;
  align-items: center;
  min-width: 0;
  gap: var(--sp-actions-gap);
}

.status-field {
  white-space: nowrap;
}

.status-note {
  overflow: hidden;
  text-overflow: ellipsis;
}

/* CR-68：插件贡献独立字段——淡色辅助信息，过长截断，不与文档信息争夺空间 */
.status-plugin {
  flex: 0 1 auto;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  color: var(--fg-muted);
}

.status-metrics {
  flex: 0 0 auto;
  color: var(--fg-secondary);
}

/* CR-45：Git 统计字段——按钮化但视觉融入状态栏，无底色；有改动才上色 */
.status-git {
  flex: 0 0 auto;
  padding: var(--sp-actions-gap) var(--sp-actions-pad-x);
  border: 0;
  border-radius: var(--radius-control);
  background: transparent;
  color: var(--fg-muted);
  font: inherit;
  cursor: pointer;
  white-space: nowrap;
}

.status-git:hover,
.status-git.active {
  background: var(--bg-sidebar-hover);
  color: var(--fg-primary);
}

.status-git.has-changes {
  /* CR-56 / UI-L04 / UI-C01：状态栏属 chrome，禁止彩色徽章与强调色；
     增删改用灰阶层级 + 符号（+/-）表达，不占用 accent 的四个允许位置。 */
  color: var(--fg-secondary);
}

.status-git .git-del {
  color: var(--fg-muted);
}
</style>
