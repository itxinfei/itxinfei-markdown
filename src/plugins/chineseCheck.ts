/*
 * P-10：中文拼写与标点检查（视图层装饰，不改 Markdown）。
 * - 只用本地规则：常见错别字、叠字、连续标点、用户自定义词表；
 * - 不进入 code/math/link，不误标 Markdown 标记；
 * - 偏好键 xinfeimd-cncheck=0 关闭；自定义词表存 xinfeimd-cncheck-extra，一行一条（错词=建议）。
 */
import { Plugin, PluginKey } from "@milkdown/kit/prose/state";
import type { Node as PMNode } from "@milkdown/kit/prose/model";
import { Decoration, DecorationSet } from "@milkdown/kit/prose/view";
import { $prose } from "@milkdown/kit/utils";

const KEY = "xinfeimd-cncheck";
const EXTRA_KEY = "xinfeimd-cncheck-extra";
const EVENT = "xinfeimd:cncheck-change";

const COMMON: Array<[string, string]> = [
  ["在次", "再次"],
  ["以经", "已经"],
  ["因该", "应该"],
  ["做为", "作为"],
  ["既使", "即使"],
  ["按装", "安装"],
  ["装做", "装作"],
  ["辩认", "辨认"],
  ["渲泄", "宣泄"],
  ["凑和", "凑合"],
];

const REPEATED = /(的的|了了|是是|在在|地地|得得)/g;
const PUNCT = /([，。；：])\1/g;

function enabled(): boolean {
  return localStorage.getItem("xinfeimd-cncheck") === "1";
}

function customRules(): Array<[string, string]> {
  return localStorage
    .getItem(EXTRA_KEY)
    ?.split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const [word, hint] = line.split("=");
      return [word.trim(), (hint || "自定义疑似错词").trim()] as [string, string];
    })
    .filter(([word]) => word.length > 0) || [];
}

function buildDecorations(doc: PMNode): DecorationSet | null {
  if (!enabled()) return null;
  const decos: Decoration[] = [];
  const rules = [...COMMON, ...customRules()];
  doc.descendants((node, pos) => {
    if (node.type.name === "code_block" || node.type.name === "math_block") return false;
    if (!node.isText) return;
    if (node.marks.some((mark) => mark.type.name === "code" || mark.type.name === "link")) return;
    const text = node.text ?? "";
    for (const [wrong, hint] of rules) {
      let start = 0;
      while (wrong && (start = text.indexOf(wrong, start)) >= 0) {
        decos.push(
          Decoration.inline(pos + start, pos + start + wrong.length, {
            class: "spell-error",
            title: `建议：${hint}`,
          })
        );
        start += wrong.length;
      }
    }
    for (const re of [REPEATED, PUNCT]) {
      re.lastIndex = 0;
      let match: RegExpExecArray | null;
      while ((match = re.exec(text))) {
        decos.push(
          Decoration.inline(pos + match.index, pos + match.index + match[0].length, {
            class: "spell-error",
            title: "重复字词或标点",
          })
        );
      }
    }
  });
  return decos.length ? DecorationSet.create(doc, decos) : null;
}

export const chineseCheckPlugin = $prose(
  () =>
    new Plugin({
      key: new PluginKey(KEY),
      props: {
        decorations(state) {
          return buildDecorations(state.doc);
        },
      },
      view(editorView) {
        const refresh = (): void => {
          editorView.dispatch(editorView.state.tr.setMeta(KEY, true));
        };
        window.addEventListener(EVENT, refresh);
        return {
          destroy() {
            window.removeEventListener(EVENT, refresh);
          },
        };
      },
    })
);
