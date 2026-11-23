/*
 * T-037 GitHub Alert：blockquote 首段以 [!NOTE]/[!TIP]/[!IMPORTANT]/[!WARNING]/[!CAUTION]
 * 开头时，给 blockquote 节点打 md-alert + alert-<type> 类（NodeDecoration），
 * 视觉由 src/styles/editor.css 接管。标记文本保留为字面内容，
 * Markdown 序列化/解析天然 Round-Trip 不丢（> [!NOTE] 是纯文本行）。
 */
import { $prose } from "@milkdown/kit/utils";
import { Plugin, PluginKey } from "@milkdown/kit/prose/state";
import { Decoration, DecorationSet } from "@milkdown/kit/prose/view";

/* 兼容带转义的形式 `\[!NOTE]`（其他工具写出的文件）。 */
const ALERT_RE = /^\\?\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]/i;
const githubAlertKey = new PluginKey("xinfeimd-github-alert");

function findAlertDecorations(doc: import("@milkdown/kit/prose/model").Node): DecorationSet {
  const decos: Decoration[] = [];
  doc.descendants((node, pos) => {
    if (node.type.name !== "blockquote") return;
    const first = node.firstChild;
    if (!first || first.type.name !== "paragraph") return;
    const match = ALERT_RE.exec(first.textContent.trimStart());
    if (match) {
      decos.push(
        Decoration.node(pos, pos + node.nodeSize, {
          class: `md-alert alert-${match[1].toLowerCase()}`,
        })
      );
    }
  });
  return DecorationSet.create(doc, decos);
}

export const githubAlertPlugin = $prose(
  () =>
    new Plugin<DecorationSet>({
      key: githubAlertKey,
      state: {
        init: (_, state) => findAlertDecorations(state.doc),
        apply: (tr, prev) => (tr.docChanged ? findAlertDecorations(tr.doc) : prev),
      },
      props: {
        decorations(state) {
          return githubAlertKey.getState(state);
        },
      },
    })
);
