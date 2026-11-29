<script setup lang="ts">
/*
 * P-04 双链面板：
 * - 反向链接：哪些文档引用了当前文档；
 * - 出链：当前文档引用了谁；
 * - 未解析：目标不存在或同名歧义，明确列出；
 * - 关系图：工作区内已解析链接的轻量 SVG 视图，点击节点打开文档。
 */
import { computed, onMounted, ref, watch } from "vue";
import { invoke } from "@tauri-apps/api/core";
import { useWorkspaceLinks, type WikiLink } from "../composables/useWorkspaceLinks";

const props = defineProps<{ docPath?: string }>();
const emit = defineEmits<{
  (e: "open-file", path: string, content: string): void;
}>();

const { data, loading, error, refresh } = useWorkspaceLinks();
const notice = ref("");
const showGraph = ref(false);

const unresolved = computed(() => data.value.unresolved);
const hasDoc = computed(() => Boolean(props.docPath));

async function reload(): Promise<void> {
  notice.value = "";
  await refresh(props.docPath ?? "");
}

function pathLabel(link: WikiLink): string {
  return `${link.sourceName}:${link.line}`;
}

async function openPath(path: string): Promise<void> {
  notice.value = "";
  try {
    const content = await invoke<string>("read_text_file", { path });
    emit("open-file", path, content);
  } catch (reason) {
    notice.value = String(reason);
  }
}

const nodeList = computed(() => {
  const degree = new Map<string, number>();
  for (const edge of data.value.edges) {
    degree.set(edge.source, (degree.get(edge.source) ?? 0) + 1);
    degree.set(edge.target, (degree.get(edge.target) ?? 0) + 1);
  }
  return data.value.nodes
    .filter((node) => (degree.get(node.id) ?? 0) > 0)
    .slice(0, 24)
    .map((node, index, all) => {
      const angle = (Math.PI * 2 * index) / Math.max(all.length, 1) - Math.PI / 2;
      return {
        ...node,
        x: 50 + 34 * Math.cos(angle),
        y: 50 + 34 * Math.sin(angle),
      };
    });
});
const nodeMap = computed(() => new Map(nodeList.value.map((node) => [node.id, node])));
const edgeList = computed(() =>
  data.value.edges
    .map((edge) => {
      const from = nodeMap.value.get(edge.source);
      const to = nodeMap.value.get(edge.target);
      return from && to ? { from, to } : null;
    })
    .filter((edge): edge is NonNullable<typeof edge> => edge !== null),
);

onMounted(() => { void reload(); });
watch(() => props.docPath, () => { void reload(); });
</script>

<template>
  <section class="link-panel" data-link-panel>
    <header class="link-head">
      <span class="link-title">双链</span>
      <button class="link-refresh" :disabled="loading" title="重新扫描工作区" data-link-refresh @click="reload">
        {{ loading ? "扫描中…" : "刷新" }}
      </button>
    </header>

    <div v-if="!hasDoc" class="link-empty">先打开一篇文档，再查看双链。</div>
    <div v-else-if="error" class="link-error" data-link-error>{{ error }}</div>

    <template v-else>
      <div v-if="notice" class="link-notice">{{ notice }}</div>
      <section class="link-section" data-link-backlinks>
        <div class="link-section-head">
          <span>反向链接</span><span class="link-count">{{ data.backlinks.length }}</span>
        </div>
        <div v-if="data.backlinks.length === 0" class="link-empty">暂无文档引用当前页</div>
        <ul v-else class="link-list">
          <li v-for="link in data.backlinks" :key="`${link.source}-${link.line}-${link.column}`" class="link-item">
            <button class="link-open" :title="link.source" @click="openPath(link.source)">
              <span class="link-name">{{ pathLabel(link) }}</span>
              <span class="link-target">引用 [[{{ link.target }}]]</span>
            </button>
          </li>
        </ul>
      </section>

      <section class="link-section" data-link-outgoing>
        <div class="link-section-head">
          <span>本页出链</span><span class="link-count">{{ data.outgoing.length }}</span>
        </div>
        <div v-if="data.outgoing.length === 0" class="link-empty">当前页没有 [[链接]]</div>
        <ul v-else class="link-list">
          <li v-for="link in data.outgoing" :key="`${link.line}-${link.column}`" class="link-item">
            <button
              class="link-open"
              :class="{ 'is-broken': !link.resolved }"
              :title="link.resolved || '未解析'"
              :disabled="!link.resolved"
              @click="link.resolved && openPath(link.resolved)"
            >
              <span class="link-name">第 {{ link.line }} 行</span>
              <span class="link-target">[[{{ link.raw }}]]</span>
            </button>
          </li>
        </ul>
      </section>

      <section v-if="unresolved.length > 0" class="link-section" data-link-unresolved>
        <div class="link-section-head">
          <span>未解析</span><span class="link-count">{{ unresolved.length }}</span>
        </div>
        <ul class="link-list">
          <li v-for="link in unresolved" :key="`u-${link.source}-${link.line}-${link.column}`" class="link-item">
            <span class="link-open is-broken">
              <span class="link-name">{{ pathLabel(link) }}</span>
              <span class="link-target">[[{{ link.raw }}]]</span>
            </span>
          </li>
        </ul>
      </section>

      <section class="link-section">
        <div class="link-section-head">
          <span>关系图</span>
          <button class="link-graph-toggle" data-link-graph-toggle @click="showGraph = !showGraph">
            {{ showGraph ? "收起" : "展开" }}
          </button>
        </div>
        <div v-if="showGraph" class="link-graph" data-link-graph>
          <svg v-if="nodeList.length > 0" viewBox="0 0 100 100" role="img" aria-label="双链关系图">
            <line
              v-for="(edge, index) in edgeList"
              :key="`e-${index}`"
              :x1="edge.from.x" :y1="edge.from.y" :x2="edge.to.x" :y2="edge.to.y"
              class="graph-edge"
            />
            <g
              v-for="node in nodeList"
              :key="node.id"
              class="graph-node"
              tabindex="0"
              role="button"
              :aria-label="node.label"
              @click="openPath(node.path)"
              @keydown.enter="openPath(node.path)"
            >
              <circle :cx="node.x" :cy="node.y" r="3.4" />
              <text v-if="nodeList.length <= 12" :x="node.x" :y="node.y - 5" text-anchor="middle">{{ node.label }}</text>
            </g>
          </svg>
          <div v-else class="link-empty">暂无可绘制的已解析链接</div>
        </div>
      </section>
    </template>
  </section>
</template>

<style scoped>
.link-panel {
  height: 100%;
  display: flex;
  flex-direction: column;
  overflow: auto;
  font-family: var(--font-ui);
  font-size: var(--fs-sidebar);
  color: var(--fg-primary);
}
.link-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: var(--sp-panel-pad-y) var(--sp-actions-pad-x);
  border-bottom: var(--border-w) solid var(--divider-soft);
}
.link-title { font-weight: var(--fw-heading); }
.link-refresh,
.link-graph-toggle {
  height: calc(var(--ui-control-h) - var(--sp-btn-gap));
  padding: 0 var(--sp-btn-pad-x);
  border: var(--border-w) solid var(--divider-soft);
  border-radius: var(--radius-control);
  background: transparent;
  color: var(--fg-secondary);
  font: inherit;
  cursor: pointer;
}
.link-refresh:hover:not(:disabled),
.link-graph-toggle:hover { background: var(--bg-sidebar-hover); color: var(--fg-primary); }
.link-refresh:disabled { opacity: 0.5; cursor: default; }
.link-section { border-bottom: var(--border-w) solid var(--divider-soft); }
.link-section-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: var(--sp-panel-pad-y) var(--sp-actions-pad-x);
  color: var(--fg-secondary);
}
.link-count { color: var(--fg-primary); }
.link-list { margin: 0; padding: 0; list-style: none; }
.link-item { padding: 0 var(--sp-actions-pad-x); }
.link-open {
  width: 100%;
  display: flex;
  flex-direction: column;
  gap: var(--sp-btn-gap);
  padding: var(--sp-btn-gap) 0;
  border: 0;
  background: transparent;
  color: inherit;
  text-align: left;
  font: inherit;
  cursor: pointer;
}
.link-open:hover:not(:disabled) .link-name { color: var(--accent); }
.link-open:disabled,
.link-open.is-broken { cursor: default; color: var(--fg-secondary); }
.link-name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.link-target { color: var(--fg-secondary); font-size: var(--fs-statusbar); }
.link-empty,
.link-notice,
.link-error {
  padding: var(--sp-panel-pad-y) var(--sp-actions-pad-x);
  color: var(--fg-secondary);
  font-size: var(--fs-statusbar);
}
.link-error { color: var(--danger); }
.link-graph { padding: 0 var(--sp-actions-pad-x) var(--sp-panel-pad-y); }
.link-graph svg { width: 100%; height: calc(var(--ui-control-h) * 5); display: block; }
.graph-edge { stroke: var(--divider-soft); stroke-width: 0.6; }
.graph-node circle { fill: var(--accent); opacity: 0.75; cursor: pointer; }
.graph-node circle:hover { opacity: 1; }
.graph-node text { fill: var(--fg-secondary); font-size: calc(var(--fs-statusbar) / 2.5); pointer-events: none; }
</style>
