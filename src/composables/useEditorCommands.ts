import type { EditorView } from "@milkdown/kit/prose/view";
import type { Command } from "@milkdown/kit/prose/state";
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
  };
}
