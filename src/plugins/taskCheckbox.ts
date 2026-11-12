/*
 * 任务列表复选框：点击交互
 * 依据：preset-gfm 只输出 li[data-item-type="task"] 数据结构，不提供复选框视觉与交互。
 * 本插件在左侧热区拦截点击，切换 list_item 的 checked 属性；
 * 视觉方框由 src/styles/editor.css 用伪元素绘制，二者热区宽度保持一致。
 */
import { $prose } from "@milkdown/kit/utils";
import { Plugin, PluginKey } from "@milkdown/kit/prose/state";
import type { EditorView } from "@milkdown/kit/prose/view";

const taskCheckboxKey = new PluginKey("xinfeimd-task-checkbox");

/* 与 editor.css 中任务项预留的左侧空间一致（px）。 */
const CHECKBOX_HIT_WIDTH = 24;

export const taskCheckboxPlugin = $prose(
  () =>
    new Plugin({
      key: taskCheckboxKey,
      props: {
        handleClick(view: EditorView, pos: number, event: MouseEvent): boolean {
          const target = event.target as HTMLElement | null;
          if (!target || typeof target.closest !== "function") return false;

          const item = target.closest(
            'li[data-item-type="task"]'
          ) as HTMLElement | null;
          if (!item) return false;

          // 仅拦截左侧复选框热区，文字区域保持正常编辑行为。
          const rect = item.getBoundingClientRect();
          if (event.clientX - rect.left > CHECKBOX_HIT_WIDTH) return false;

          const { state } = view;
          const $at = state.doc.resolve(pos);
          let itemPos = -1;
          for (let depth = $at.depth; depth > 0; depth--) {
            const node = $at.node(depth);
            if (
              node.type.name === "list_item" &&
              node.attrs.checked != null
            ) {
              itemPos = $at.before(depth);
              break;
            }
          }
          if (itemPos < 0) return false;

          const listItem = state.doc.nodeAt(itemPos);
          if (!listItem) return false;

          const tr = state.tr.setNodeMarkup(itemPos, undefined, {
            ...listItem.attrs,
            checked: !listItem.attrs.checked,
          });
          view.dispatch(tr);
          return true;
        },
      },
    })
);
