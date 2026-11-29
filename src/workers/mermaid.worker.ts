/*
 * CR-94：Mermaid 语法门禁 Worker。
 *
 * 这里不直接调用 mermaid.parse：Mermaid 的解析链依赖 DOMPurify 的 window/document，
 * Web Worker 没有 DOM，直接 parse 会在含文本标签的图上抛 `sanitize is not a function`。
 * 因此 Worker 负责「图类型白名单 + 括号/引号配平 + 空块」这类无 DOM 的快速门禁；
 * 真正的语法/语义校验与 SVG 渲染由主线程 mermaid.render 异步完成，错误仍只影响当前块。
 */
interface ParseRequest {
  id: number;
  code: string;
}

const TYPES = [
  "flowchart", "graph", "sequenceDiagram", "classDiagram", "classDiagram-v2",
  "stateDiagram", "stateDiagram-v2", "erDiagram", "journey", "gantt", "pie",
  "quadrantChart", "requirementDiagram", "gitGraph", "C4Context", "C4Container",
  "C4Component", "C4Dynamic", "C4Deployment", "mindmap", "timeline", "sankey-beta",
  "xychart-beta", "block-beta", "packet-beta", "kanban", "architecture-beta",
  "radar-beta", "treemap-beta", "venn-beta", "ishikawa-beta", "zenuml",
  "eventmodeling", "railroad", "treeView", "wardley", "cynefin", "info",
];

function firstKeyword(code: string): string {
  const lines = code.split(/\r?\n/);
  for (const raw of lines) {
    const line = raw.trim();
    if (!line || line.startsWith("%%") || line === "---" || line.startsWith("title:")) continue;
    if (line.startsWith("---")) continue;
    return line.split(/\s+/)[0].replace(/;$/, "");
  }
  return "";
}

function balanced(code: string): string | null {
  const pairs: Record<string, string> = { ")": "(", "]": "[", "}": "{" };
  const stack: string[] = [];
  let quote = false;
  for (const ch of code) {
    if (ch === '"') { quote = !quote; continue; }
    if (quote) continue;
    if ("([{".includes(ch)) stack.push(ch);
    else if (")]}".includes(ch)) {
      if (stack.pop() !== pairs[ch]) return "括号不配平";
    }
  }
  if (quote) return "引号未闭合";
  if (stack.length) return "括号未闭合";
  return null;
}

self.onmessage = (event: MessageEvent<ParseRequest>) => {
  const { id, code } = event.data || { id: 0, code: "" };
  const keyword = firstKeyword(code);
  if (!code.trim()) {
    (self as unknown as Worker).postMessage({ id, ok: false, error: "Mermaid 代码块为空" });
    return;
  }
  if (!TYPES.includes(keyword)) {
    (self as unknown as Worker).postMessage({ id, ok: false, error: `不支持的 Mermaid 图类型：${keyword}` });
    return;
  }
  const bracketError = balanced(code);
  if (bracketError) {
    (self as unknown as Worker).postMessage({ id, ok: false, error: bracketError });
    return;
  }
  (self as unknown as Worker).postMessage({ id, ok: true });
};
