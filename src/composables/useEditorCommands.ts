import type { EditorView } from "@milkdown/kit/prose/view";
import type { Command } from "@milkdown/kit/prose/state";
import type { Node as ProseNode } from "@milkdown/kit/prose/model";
import {
  toggleMark,
  setBlockType,
  wrapIn,
  selectAll,
  deleteSelection,
  lift,
} from "@milkdown/kit/prose/commands";
import { undo, redo } from "@milkdown/kit/prose/history";
import {
  addRowAfter,
  addColumnAfter,
  deleteRow,
  deleteColumn,
  deleteTable,
  isInTable,
} from "@milkdown/kit/prose/tables";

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
  clearFormat: () => void;
  // 行内标记
  bold: () => void;
  italic: () => void;
  underline: () => void;
  highlight: () => void;
  inlineCode: () => void;
  strike: () => void;
  insertLink: (href: string) => void;
  insertLinkWithText: (href: string, text: string) => void;
  // 插入
  insertImage: (src: string, alt: string) => void;
  insertTable: (rows: number, cols: number) => void;
  insertHr: () => void;
  tableAddRow: () => void;
  tableAddColumn: () => void;
  tableDeleteRow: () => void;
  tableDeleteColumn: () => void;
  tableDelete: () => void;
  inTable: () => boolean;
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

/** 插入一个节点（inline 或 block），插入后把焦点交还编辑器。 */
function insertNode(view: EditorView | null, target: ProseNode | null): void {
  if (!view || !target) return;
  const tr = view.state.tr.replaceSelectionWith(target);
  view.dispatch(tr.scrollIntoView());
  view.focus();
}

export function useEditorCommands(getView: () => EditorView | null): EditorCommands {
  /* 插入链接：给当前选区套 link 标记。URL 由 LinkDialog 提供，
     不弹网页原生对话框（UI 铁律）。 */
  const insertLink = (href: string): void => {
    const m = mark(getView(), "link");
    if (m) run(getView(), toggleMark(m, { href }));
  };

  /* 公式块：以 code_block + language=math 承载；公式引擎在 S0-7 裁决后换实现。
     导出时 exporter.ts 会把 language=math 渲染为独立公式块。 */
  const mathBlock = (): void => {
    const n = node(getView(), "code_block");
    if (n) run(getView(), setBlockType(n, { language: "math" }));
  };

  /* 表格节点：gfm 的 table 结构是 table_header_row + 若干 table_row，
     单元格内容是一个 paragraph。构造后整表作为一个事务插入，可一次撤销。 */
  const insertTable = (rows: number, cols: number): void => {
    const view = getView();
    if (!view) return;
    const schema = view.state.schema;
    const rowCount = Math.max(1, Math.min(12, Math.floor(rows)));
    const colCount = Math.max(1, Math.min(8, Math.floor(cols)));
    const headerType = schema.nodes.table_header;
    const cellType = schema.nodes.table_cell;
    const headerRowType = schema.nodes.table_header_row;
    const rowType = schema.nodes.table_row;
    const tableType = schema.nodes.table;
    const paragraphType = schema.nodes.paragraph;
    if (!headerType || !cellType || !headerRowType || !rowType || !tableType || !paragraphType) {
      return;
    }
    const emptyParagraph = (): ProseNode => paragraphType.create();
    const headerCells: ProseNode[] = Array.from({ length: colCount }, () =>
      headerType.create(null, emptyParagraph())
    );
    const headerRow = headerRowType.create(null, headerCells);
    const bodyRows: ProseNode[] = Array.from({ length: rowCount }, () =>
      rowType.create(
        null,
        Array.from({ length: colCount }, () => cellType.create(null, emptyParagraph()))
      )
    );
    insertNode(view, tableType.create(null, [headerRow, ...bodyRows]));
  };

  const inTable = (): boolean => {
    const view = getView();
    return view ? isInTable(view.state) : false;
  };

  const tableCommand = (cmd: Command): void => {
    const view = getView();
    if (!view || !isInTable(view.state)) return;
    run(view, cmd);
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

    /* 清除格式：去掉选区上所有标记，不动文本内容。 */
    clearFormat: () => {
      const view = getView();
      if (!view) return;
      const { from, to, empty } = view.state.selection;
      if (empty) return;
      view.dispatch(view.state.tr.removeMark(from, to));
      view.focus();
    },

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
    insertLink,

    /* 空选区时先写入显示文本，再在同一个事务里套 link 标记，一次撤销可回退。 */
    insertLinkWithText: (href: string, text: string) => {
      const view = getView();
      const m = mark(view, "link");
      if (!view || !m) return;
      const { from, to, empty } = view.state.selection;
      let tr = view.state.tr;
      let end = to;
      if (empty && text) {
        tr = tr.insertText(text, from);
        end = from + text.length;
      }
      view.dispatch(tr.addMark(from, end, m.create({ href })));
      view.focus();
    },

    insertImage: (src: string, alt: string) => {
      const view = getView();
      const imageType = node(view, "image");
      insertNode(view, imageType ? imageType.create({ src, alt, title: alt }) : null);
    },
    insertTable,
    insertHr: () => {
      const view = getView();
      const hrType = node(view, "hr");
      insertNode(view, hrType ? hrType.create() : null);
    },
    tableAddRow: () => tableCommand(addRowAfter),
    tableAddColumn: () => tableCommand(addColumnAfter),
    tableDeleteRow: () => tableCommand(deleteRow),
    tableDeleteColumn: () => tableCommand(deleteColumn),
    tableDelete: () => tableCommand(deleteTable),
    inTable,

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
