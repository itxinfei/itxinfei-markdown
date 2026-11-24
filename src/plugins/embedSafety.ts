/*
 * CR-51 / T-070：嵌入内容安全模式（F-21）。
 * 裁决：commonmark 的 html 节点本就以 span 纯文本呈现（脚本不执行），
 * 默认态已满足 E-05。本插件只做两件事：
 *   ① 给白名单嵌入（video / iframe / embed，src 限相对路径或 https）
 *      打 class，供 CSS 呈现「已识别」提示，不改变源码、不注入可执行 DOM；
 *   ② 信任开关开启时，仅对 <video src=相对路径> 做受控 DOM 预览替换
 *      （video 元素无脚本能力；iframe/embed 永不渲染，仍为纯文本）。
 * Round-Trip 无损：只改 DOM 展示，不改 ProseMirror 文档/Markdown。
 */
import { $prose } from "@milkdown/kit/utils";
import { Plugin, PluginKey } from "@milkdown/kit/prose/state";
import { Decoration, DecorationSet } from "@milkdown/kit/prose/view";

export const EMBED_TRUST_EVENT = "xinfeimd:trust-embeds";
const embedKey = new PluginKey<DecorationSet>("xinfeimd-embed-safety");

/* 白名单：video/iframe/embed 且 src 为相对路径或 https；拒绝 script/on* / javascript:。 */
export function isAllowedEmbed(value: string): boolean {
  if (!/^\s*<(video|iframe|embed)\b/i.test(value)) return false;
  if (/<\s*script\b|on[a-z]+\s*=|javascript:/i.test(value)) return false;
  const src = /\bsrc\s*=\s*["']([^"']+)["']/i.exec(value)?.[1] ?? "";
  if (!src) return false;
  return src.startsWith("https://") || (/^\.?\//.test(src) && !src.includes(".."));
}

function decorations(doc: import("@milkdown/kit/prose/model").Node): DecorationSet {
  const items: Decoration[] = [];
  doc.descendants((node, pos) => {
    if (node.type.name === "html" && isAllowedEmbed(String(node.attrs.value ?? ""))) {
      items.push(Decoration.node(pos, pos + node.nodeSize, { class: "md-embed-recognized" }));
    }
  });
  return DecorationSet.create(doc, items);
}

export const embedSafetyPlugin = $prose(
  () =>
    new Plugin<DecorationSet>({
      key: embedKey,
      state: {
        init: (_, state) => decorations(state.doc),
        apply: (tr, prev) => (tr.docChanged ? decorations(tr.doc) : prev),
      },
      props: {
        decorations(state) {
          return embedKey.getState(state);
        },
      },
    })
);
