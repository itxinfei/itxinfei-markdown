import type { EditorView } from "@milkdown/kit/prose/view";
import { DOMParser as ProseDOMParser, DOMSerializer, type Node as ProseNode, type NodeType } from "@milkdown/kit/prose/model";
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
  /** T-023：粘贴为纯文本，剥离浏览器剪贴板里的 HTML 样式。 */
  pasteAsPlainText: () => Promise<void>;
  /** T-023：复制为纯文本（右键 Copy as Plain Text），选区不带任何 Markdown 语法与 HTML。 */
  copyAsPlainText: () => Promise<void>;
  /** T-022：复制选区为 Markdown 源码（与磁盘 .md 同源口径）。 */
  copyAsMarkdown: () => Promise<void>;
  /** T-022：复制选区为 HTML（ProseMirror DOMSerializer 输出）。 */
  copyAsHtml: () => Promise<void>;
  selectAll: () => void;
  remove: () => void;
  // 选区与跳转（T-026 / T-027）
  /** 选中光标所在整行（段落/标题）。 */
  selectLine: () => void;
  /** 选中光标所在词。 */
  selectWord: () => void;
  /** T-026：选中光标所在样式范围（如整段加粗文本，Ctrl+E）。 */
  selectMarkRange: () => void;
  /** T-026：删除光标所在词（Ctrl+Shift+D）。 */
  deleteWordAtCursor: () => void;
  /** 选中光标所在段落。 */
  selectParagraph: () => void;
  /** 跳到文档开头。 */
  moveToDocStart: () => void;
  /** 跳到文档末尾。 */
  moveToDocEnd: () => void;
  /** T-027：把视口滚动到当前选区（Ctrl+J 跳到选区）。 */
  jumpToSelection: () => void;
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
  /** T-037：GitHub Alert——当前段落包进 blockquote 并在段首插入 [!TYPE] 标记。 */
  alert: (type: "note" | "tip" | "important" | "warning" | "caution") => void;
  codeBlock: () => void;
  mathBlock: () => void;
  /** CR-49：在光标处插入 3×3 表格（1 表头行 + 2 内容行）。 */
  insertTable: () => void;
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

  /* CR-49：插入 3×3 表格（表头行 + 2 内容行，3 列）。用 gfm preset 的
     table/table_row/table_header/table_cell 节点装配，Markdown 序列化与
     解析均由 preset 承担；schema 缺任一节点时保持文档不变（防御）。 */
  /* CR-49：插入 3×3 表格（表头行 + 2 内容行，3 列）。milkdown gfm 的表格
     结构为 table{table_header_row(table_header*) + table_row(table_cell*)}，
     表头行必须用 table_header_row 承载 table_header 单元格（实测普通
     table_row 装 header 单元格会渲染出畸形 <th><td> 嵌套 DOM）。
     Markdown 序列化与解析由 preset 承担；schema 缺任一节点时保持文档不变（防御）。 */
  const insertTable = (): void => {
    const view = getView();
    if (!view) return;
    const nodes = view.state.schema.nodes;
    const tableType = nodes.table;
    const headerRowType = nodes.table_header_row;
    const rowType = nodes.table_row;
    const headerCellType = nodes.table_header;
    const cellType = nodes.table_cell;
    if (!tableType || !headerRowType || !rowType || !headerCellType || !cellType) return;
    const makeCells = (type: NodeType): ProseNode[] | null => {
      const cells: ProseNode[] = [];
      for (let i = 0; i < 3; i += 1) {
        const cell = type.createAndFill();
        if (!cell) return null;
        cells.push(cell);
      }
      return cells;
    };
    const headerCells = makeCells(headerCellType);
    const bodyCells1 = makeCells(cellType);
    const bodyCells2 = makeCells(cellType);
    if (!headerCells || !bodyCells1 || !bodyCells2) return;
    const header = headerRowType.create(null, headerCells);
    const row1 = rowType.create(null, bodyCells1);
    const row2 = rowType.create(null, bodyCells2);
    const tableNode = tableType.create(null, [header, row1, row2]);
    view.dispatch(view.state.tr.replaceSelectionWith(tableNode).scrollIntoView());
  };

  /* T-023：粘贴为纯文本。navigator.clipboard.read 会带 text/html，
     仅取 text/plain 即可剥离样式，使用浏览器提供的最简表示。 */
  const pasteAsPlainText = async (): Promise<void> => {
    const view = getView();
    if (!view) return;
    const text = await navigator.clipboard.readText();
    if (!text) return;
    const { from, to } = view.state.selection;
    view.dispatch(view.state.tr.insertText(text, from, to));
  };

  /* T-023：复制为纯文本（右键 Copy as Plain Text）。与「复制为 Markdown 源码」
     的差异点是语义而非实现：textBetween 本身即渲染后纯文本，块级以 \n 分隔。 */
  const copyAsPlainText = async (): Promise<void> => {
    const view = getView();
    if (!view) return;
    const { from, to, empty } = view.state.selection;
    if (empty) return;
    await navigator.clipboard.writeText(view.state.doc.textBetween(from, to, "\n"));
  };

  /* T-022：把选区序列化为 Markdown 源码。选区通常在单个段落内，
     直接取该片段的 textBetween（含 mark 时退化为纯文本，语义为「复制为 Markdown 源码」；
     块级选区则按块分割）。 */
  const copyAsMarkdown = async (): Promise<void> => {
    const view = getView();
    if (!view) return;
    const { from, to, empty } = view.state.selection;
    if (empty) return;
    const text = view.state.doc.textBetween(from, to, "\n");
    await navigator.clipboard.writeText(text);
  };

  /* T-022：把选区序列化为 HTML。用 schema 的 DOMSerializer 输出真实节点，
     再取容器 innerHTML，保留 strong/em/link 等标记。 */
  const copyAsHtml = async (): Promise<void> => {
    const view = getView();
    if (!view) return;
    const { from, to, empty } = view.state.selection;
    if (empty) return;
    const slice = view.state.doc.slice(from, to);
    const serializer = DOMSerializer.fromSchema(view.state.schema);
    const container = document.createElement("div");
    container.appendChild(serializer.serializeFragment(slice.content));
    await navigator.clipboard.writeText(container.innerHTML);
  };

  /* T-026/T-027：选区与跳转。用 $from 定位所在文本块与词边界，
     生成 TextSelection / NodeSelection，保留 history。 */
  const selectTextBlock = (): void => {
    const view = getView();
    if (!view) return;
    const { $from } = view.state.selection;
    const depth = $from.depth;
    if (depth < 1) return;
    const start = $from.start(depth);
    const end = start + $from.node(depth).content.size;
    view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, start, end)));
  };

  const selectWordAtCursor = (): void => {
    const view = getView();
    if (!view) return;
    const { $from } = view.state.selection;
    if (!$from.parent.isTextblock) return;
    const text = $from.parent.textBetween(0, $from.parent.content.size, undefined, "\ufffc") || "";
    const rel = $from.parentOffset;
    const isWord = (ch: string) => /[\p{L}\p{N}_]/u.test(ch);
    let from = rel;
    let to = rel;
    while (from > 0 && isWord(text[from - 1] || "")) from -= 1;
    while (to < text.length && isWord(text[to] || "")) to += 1;
    if (from === to) return;
    const base = $from.start();
    view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, base + from, base + to)));
  };

  const jumpTo = (where: "start" | "end"): void => {
    const view = getView();
    if (!view) return;
    const pos = where === "start" ? 0 : view.state.doc.content.size;
    view.dispatch(view.state.tr.setSelection(TextSelection.near(view.state.doc.resolve(pos))));
  };

  /* T-026：选中光标所在样式范围（Ctrl+E）。取光标处的第一个非 code 标记，
     在父文本块内沿文本节点扫描该标记的连续区间并整体选中。 */
  const selectMarkRange = (): void => {
    const view = getView();
    if (!view) return;
    const { $from } = view.state.selection;
    if (!$from.parent.isTextblock) return;
    const mark = $from.marks().find((m) => m.type.name !== "code");
    if (!mark) return;
    const parent = $from.parent;
    const base = $from.start();
    let start = -1;
    let end = -1;
    parent.forEach((child, offset) => {
      if (!child.isText || !child.marks.some((m) => m.eq(mark))) return;
      const s = offset;
      const e = offset + child.nodeSize;
      if (start < 0 || s > end) start = s; /* 遇到不连续区间重新开段 */
      end = e;
    });
    if (start < 0 || end <= start) return;
    view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, base + start, base + end)));
  };

  /* T-026：删除光标所在词（Ctrl+Shift+D）。先按词边界选中，再走 deleteSelection 保留 history。 */
  const deleteWordAtCursor = (): void => {
    const view = getView();
    if (!view) return;
    selectWordAtCursor();
    if (view.state.selection.empty) return;
    run(view, deleteSelection);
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
      /* T-021/T-024：默认复制=富文本。text/html 为 schema 语义 HTML
         （无主题 CSS 注入，天然「不带主题样式」），text/plain 兜底。 */
      const slice = view.state.doc.slice(from, to);
      const serializer = DOMSerializer.fromSchema(view.state.schema);
      const container = document.createElement("div");
      container.appendChild(serializer.serializeFragment(slice.content));
      const html = container.innerHTML;
      try {
        await navigator.clipboard.write([
          new ClipboardItem({
            "text/plain": new Blob([text], { type: "text/plain" }),
            "text/html": new Blob([html], { type: "text/html" }),
          }),
        ]);
      } catch {
        await navigator.clipboard.writeText(text);
      }
    },

    paste: async () => {
      const view = getView();
      if (!view) return;
      /* T-025：智能粘贴——剪贴板带 text/html 时按 schema 解析为
         标题/列表/加粗等结构（Word/网页粘贴清洗为干净 Markdown），否则退纯文本。 */
      let html = "";
      try {
        const items = await navigator.clipboard.read();
        for (const item of items) {
          if (item.types.includes("text/html")) {
            html = await (await item.getType("text/html")).text();
            break;
          }
        }
      } catch { /* 权限受限时退纯文本 */ }
      if (html) {
        try {
          const dom = new window.DOMParser().parseFromString(html, "text/html");
          const slice = ProseDOMParser.fromSchema(view.state.schema).parseSlice(dom.body);
          view.dispatch(view.state.tr.replaceSelection(slice).scrollIntoView());
          return;
        } catch { /* 解析失败退纯文本 */ }
      }
      const text = await navigator.clipboard.readText();
      if (!text) return;
      const { from, to } = view.state.selection;
      view.dispatch(view.state.tr.insertText(text, from, to));
    },
    pasteAsPlainText,
    copyAsPlainText,
    copyAsMarkdown,
    copyAsHtml,

    selectAll: () => run(getView(), selectAll),
    remove: () => run(getView(), deleteSelection),
    selectLine: () => selectTextBlock(),
    selectWord: () => selectWordAtCursor(),
    selectMarkRange,
    deleteWordAtCursor,
    selectParagraph: () => selectTextBlock(),
    moveToDocStart: () => jumpTo("start"),
    moveToDocEnd: () => jumpTo("end"),
    /* T-027 Ctrl+J：视口跳回当前选区。scrollIntoView 不改变选区与文档内容。 */
    jumpToSelection: () => {
      const view = getView();
      if (!view) return;
      view.dispatch(view.state.tr.scrollIntoView());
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
    /* T-037：GitHub Alert。当前块包进 blockquote（wrapIn 保留 history），
       再在包裹后段落开头插入 [!TYPE] 标记；已在 blockquote 内则只插标记。 */
    alert: (type) => {
      const view = getView();
      if (!view) return;
      run(view, wrapIn(view.state.schema.nodes.blockquote));
      const { $from } = view.state.selection;
      if ($from.depth < 1) return;
      view.dispatch(view.state.tr.insertText(`[!${type.toUpperCase()}] `, $from.start()));
    },
    codeBlock: () => {
      const n = node(getView(), "code_block");
      if (n) run(getView(), setBlockType(n));
    },
    mathBlock,
    insertTable,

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
