/* P-07：看板直接读写文档里的第一张 Markdown 表格，不引入私有存储。
   只改目标行/单元格，表格之外的正文原样保留；视图与源码双向一致。 */

export interface BoardTable {
  headers: string[];
  rows: string[][];
  startLine: number;
  endLine: number;
  statusCol: number;
  titleCol: number;
}

function splitRow(line: string): string[] {
  let text = line.trim();
  if (text.startsWith("|")) text = text.slice(1);
  if (text.endsWith("|") && !text.endsWith("\\|")) text = text.slice(0, -1);
  const cells: string[] = [];
  let cell = "";
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    if (char === "\\" && text[i + 1] === "|") {
      cell += "|";
      i += 1;
    } else if (char === "|") {
      cells.push(cell.trim());
      cell = "";
    } else {
      cell += char;
    }
  }
  cells.push(cell.trim());
  return cells;
}

function isSeparator(line: string): boolean {
  const cells = splitRow(line);
  return cells.length > 0 && cells.every((cell) => /^:?-{3,}:?$/.test(cell));
}

function pickColumn(headers: string[], names: string[], fallback: number): number {
  const index = headers.findIndex((header) => names.some((name) => header.toLowerCase().includes(name)));
  return index >= 0 ? index : fallback;
}

export function parseBoard(md: string): BoardTable | null {
  const lines = md.split(/\r?\n/);
  for (let i = 0; i < lines.length - 1; i += 1) {
    if (!lines[i].trim().startsWith("|") || !isSeparator(lines[i + 1])) continue;
    const headers = splitRow(lines[i]);
    const rows: string[][] = [];
    let end = i + 1;
    for (let j = i + 2; j < lines.length; j += 1) {
      if (!lines[j].trim().startsWith("|")) break;
      const cells = splitRow(lines[j]);
      if (cells.length < headers.length) break;
      rows.push(cells.slice(0, headers.length));
      end = j;
    }
    return {
      headers,
      rows,
      startLine: i,
      endLine: end,
      statusCol: pickColumn(headers, ["状态", "status", "阶段"], 0),
      titleCol: pickColumn(headers, ["任务", "标题", "名称", "title", "task"], Math.min(1, headers.length - 1)),
    };
  }
  return null;
}

export function boardStatuses(board: BoardTable): string[] {
  const values = board.rows.map((row) => row[board.statusCol] || "").filter(Boolean);
  const unique = [...new Set(values)];
  if (!unique.length) return ["待办", "进行中", "已完成"];
  /* 只要用了内置三态之一，就固定保留三列，拖空一列也不会消失导致拖不回来；
     自定义状态原样追加在后。 */
  const canonical = ["待办", "进行中", "已完成"];
  const usedCanonical = canonical.some((status) => unique.includes(status));
  if (!usedCanonical) return unique;
  return [...canonical, ...unique.filter((status) => !canonical.includes(status))];
}

/* 把第 rowIndex 行第 col 列改成 value；只重写该行，其他行与正文不动。 */
export function setBoardCell(md: string, rowIndex: number, col: number, value: string): string {
  const board = parseBoard(md);
  if (!board || rowIndex < 0 || rowIndex >= board.rows.length) return md;
  const lines = md.split(/\r?\n/);
  const target = board.startLine + 2 + rowIndex;
  const cells = [...board.rows[rowIndex]];
  cells[col] = value.replace(/\|/g, "\\|").replace(/\r?\n/g, " ");
  lines[target] = `| ${cells.join(" | ")} |`;
  return lines.join("\n");
}

/* 在表格末尾追加一张卡片；列数按表头补齐。 */
export function addBoardCard(md: string, status: string): string {
  const board = parseBoard(md);
  if (!board) return md;
  const lines = md.split(/\r?\n/);
  const cells = board.headers.map((_, index) => {
    if (index === board.statusCol) return status;
    if (index === board.titleCol) return "新卡片";
    return "";
  });
  lines.splice(board.endLine + 1, 0, `| ${cells.join(" | ")} |`);
  return lines.join("\n");
}

export const BOARD_TEMPLATE = [
  "| 状态 | 任务 | 负责人 |",
  "| --- | --- | --- |",
  "| 待办 | 示例任务 | 我 |",
].join("\n");
