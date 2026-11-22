import type { EditorView } from "@milkdown/kit/prose/view";
import { TextSelection, type Command } from "@milkdown/kit/prose/state";
import {
  toggleMark,
  setBlockType,
  wrapIn,
  selectAll,
  deleteSelection,
  lift,
} from "@milkdown/kit/prose/commands";
import { undo, redo } from "@milkdown/kit/prose/history";

/**
 * 编辑器命令集合：把 ProseMirror 命令原语封装为菜单可直接调用的方法。
 * 通过 getView 拿到当前 EditorView，从 view.state.schema 取节点/标记类型，
 * 不依赖 Milkdown $command 包装层（后者需经 command manager 调用，菜单直接触发更繁琐）。
 */
export interface EditorCommands {
  // 历史
  undo: () => void;
  redo: () => void;
  // 剪贴板
  cut: () => Promise<void>;
  copy: () => Promise<void>;
  paste: () => Promise<void>;
  selectAll: () => void;
  remove: () => void;
  // 行内标记
  bold: () => void;
  italic: () => void;
  underline: () => void;
  highlight: () => void;
  inlineCode: () => void;
  strike: () => void;
  link: () => void;
  insertLink: (href: string) => void;
  // 块级
  heading: (level: number) => void;
  text: () => void;
  blockquote: () => void;
  codeBlock: () => void;
  mathBlock: () => void;
  bulletList: () => void;
  orderedList: () => void;
  taskList: () => void;
  indent: () => void;
  outdent: () => void;
  /** T-030：在当前父节点内交换相邻块（段落/标题/列表项等）。 */
  moveLineUp: () => void;
  moveLineDown: () => void;
}

/** 在视图上执行一条 ProseMirror 命令。 */
function run(view: EditorView | null, cmd: Command): void {
  if (!view) return;
  cmd(view.state, view.dispatch, view);
}

/** 取标记类型，视图为空或 schema 缺项时返回 null，避免菜单命令抛错。 */
function mark(view: EditorView | null, name: string) {
  return view ? view.state.schema.marks[name] ?? null : null;
}

/** 取节点类型，视图为空或 schema 缺项时返回 null。 */
function node(view: EditorView | null, name: string) {
  return view ? view.state.schema.nodes[name] ?? null : null;
}

/**
 * T-030：在选区所在的同一父节点内交换当前块与相邻块。
 * 只移动完整块（段落/标题/列表项等），不拆文本节点；边界无相邻块时返回 false，
 * 由调用方保持文档不变。撤销依赖 ProseMirror 默认 history。
 */
function moveSiblingBlock(view: EditorView | null, delta: -1 | 1): boolean {
  if (!view) return false;
  const { state } = view;
  const { selection } = state;
  const $from = selection.$from;
  if ($from.depth < 1) return false;

  const current = $from.node($from.depth);
  if (!current.isTextblock && current.type.name !== "list_item") return false;
  const parent = $from.node($from.depth - 1);
  const index = $from.index($from.depth - 1);
  const targetIndex = index + delta;
  if (targetIndex < 0 || targetIndex >= parent.childCount) return false;

  /* depth===1 时父节点是 doc，$from.before(0) 会抛
     "There is no position before the top-level node"；顶层起点固定为 0。
     嵌套场景用 before(depth-1) 得到父容器的文档内起始位置。 */
  const parentStart = $from.depth === 1 ? 0 : $from.before($from.depth - 1);
  let currentPos = parentStart;
  for (let i = 0; i < index; i += 1) currentPos += parent.child(i).nodeSize;
  let targetPos = parentStart;
  for (let i = 0; i < targetIndex; i += 1) targetPos += parent.child(i).nodeSize;
  const target = parent.child(targetIndex);

  const offset = Math.min(
    Math.max(selection.from - currentPos, 0),
    Math.max(current.nodeSize - 2, 0)
  );

  /* 用 mapping 跟踪 current 在删除 target 后的新位置，避免手写坐标在
     相邻/嵌套节点下算错；insert 同时进行映射，最终选区落回 current 内等距位置。 */
  const tr = state.tr;
  const map = tr.mapping;
  if (delta < 0) {
    tr.delete(targetPos, targetPos + target.nodeSize);
    const insertAt = map.map(currentPos + current.nodeSize);
    tr.insert(insertAt, target);
  } else {
    tr.delete(targetPos, targetPos + target.nodeSize);
    tr.insert(map.map(currentPos), target);
  }
  const nextPos = Math.min(
    Math.max(map.map(currentPos) + offset, 0),
    tr.doc.content.size
  );
  tr.setSelection(TextSelection.create(tr.doc, nextPos));
  view.dispatch(tr);
  return true;
}

export function useEditorCommands(getView: () => EditorView | null): EditorCommands {
  /* 插入链接：给当前选区套 link 标记。URL 输入交互后续接原生输入控件，
     当前由调用方提供 href，不弹网页对话框（UI 铁律）。 */
  const insertLink = (href: string): void => {
    const m = mark(getView(), "link");
    if (m) run(getView(), toggleMark(m, { href }));
  };

  /* 公式块：以 code_block + language=math 承载；公式引擎在 S0-7 裁决后换实现。 */
  const mathBlock = (): void => {
    const n = node(getView(), "code_block");
    if (n) run(getView(), setBlockType(n, { language: "math" }));
  };

  return {
    undo: () => run(getView(), undo),
    redo: () => run(getView(), redo),

    cut: async () => {
      const view = getView();
      if (!view) return;
      const { from, to } = view.state.selection;
      if (from === to) return;
      const text = view.state.doc.textBetween(from, to, "\n");
      await navigator.clipboard.writeText(text);
      run(view, deleteSelection);
    },

    copy: async () => {
      const view = getView();
      if (!view) return;
      const { from, to } = view.state.selection;
      if (from === to) return;
      const text = view.state.doc.textBetween(from, to, "\n");
      await navigator.clipboard.writeText(text);
    },

    paste: async () => {
      const view = getView();
      if (!view) return;
      const text = await navigator.clipboard.readText();
      if (!text) return;
      view.dispatch(view.state.tr.insertText(text, view.state.selection.from));
    },

    selectAll: () => run(getView(), selectAll),
    remove: () => run(getView(), deleteSelection),

    bold: () => {
      const m = mark(getView(), "strong");
      if (m) run(getView(), toggleMark(m));
    },
    italic: () => {
      const m = mark(getView(), "emphasis");
      if (m) run(getView(), toggleMark(m));
    },
    underline: () => {
      const m = mark(getView(), "underline");
      if (m) run(getView(), toggleMark(m));
    },
    highlight: () => {
      const m = mark(getView(), "highlight");
      if (m) run(getView(), toggleMark(m));
    },
    inlineCode: () => {
      const m = mark(getView(), "inlineCode");
      if (m) run(getView(), toggleMark(m));
    },
    strike: () => {
      const m = mark(getView(), "strike_through");
      if (m) run(getView(), toggleMark(m));
    },
    link: () => insertLink("https://"),
    insertLink,

    heading: (level: number) => {
      const n = node(getView(), "heading");
      if (n) run(getView(), setBlockType(n, { level }));
    },
    text: () => {
      const n = node(getView(), "paragraph");
      if (n) run(getView(), setBlockType(n));
    },
    blockquote: () => {
      const n = node(getView(), "blockquote");
      if (n) run(getView(), setBlockType(n));
    },
    codeBlock: () => {
      const n = node(getView(), "code_block");
      if (n) run(getView(), setBlockType(n));
    },
    mathBlock,

    bulletList: () => {
      const n = node(getView(), "bullet_list");
      if (n) run(getView(), wrapIn(n));
    },
    orderedList: () => {
      const n = node(getView(), "ordered_list");
      if (n) run(getView(), wrapIn(n));
    },
    taskList: () => {
      // 任务列表项复用 list_item 节点，checked 属性由 gfm 扩展注入
      const n = node(getView(), "list_item");
      if (n) run(getView(), wrapIn(n, { checked: false }));
    },

    // 减少缩进：lift 把当前块从父节点中提出
    outdent: () => run(getView(), lift),
    // 增加缩进：sinkListItem 在 prosemirror-commands 1.7.2 未导出，
    // 用 wrapIn(list_item) 嵌套当前块作为近似（菜单触发场景足够）
    indent: () => {
      const n = node(getView(), "list_item");
      if (n) run(getView(), wrapIn(n));
    },

    moveLineUp: () => {
      moveSiblingBlock(getView(), -1);
    },
    moveLineDown: () => {
      moveSiblingBlock(getView(), 1);
    },
  };
}
