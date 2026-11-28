import { $prose } from "@milkdown/kit/utils";
import { columnResizing } from "prosemirror-tables";

/**
 * UI-F08：表格列宽拖拽。
 * GFM 表已由 preset-gfm 注册 tableEditing，这里只补 columnResizing；
 * 视觉线统一由 editor.css 的 .column-resize-handle 收为 1px --accent。
 */
export const tableColumnResizePlugin = $prose(() =>
  columnResizing({
    handleWidth: 5,
    cellMinWidth: 50,
    lastColumnResizable: true,
  })
);
