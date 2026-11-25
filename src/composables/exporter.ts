/*
 * 导出动作层（T-012 / T-016）：把标准 Markdown 交给 markdownToHtml.ts 渲染，
 * 再按环境分流：桌面「选路径 + 原子写盘」，浏览器「Blob 下载」；
 * 打印复用同一份带样式 HTML，交给浏览器 / WebView2 的打印对话框另存为 PDF。
 * 渲染层是零依赖纯函数，见 markdownToHtml.ts。
 */
import {
  baseName,
  downloadFile,
  pickExportPath,
  writeExportFile,
} from "./platform";
import { renderMarkdown, wrapHtml } from "./markdownToHtml";

export {
  escapeHtml,
  renderInline,
  renderMarkdown,
  readThemeVars,
  wrapHtml,
} from "./markdownToHtml";

/** 导出 HTML：桌面选路径写盘，预览直接下载；返回状态栏文案。 */
export async function exportHtml(
  markdown: string,
  fileName: string,
  styled: boolean
): Promise<string> {
  const stem = fileName.replace(/\.md$/i, "") || "untitled";
  const name = `${stem}.html`;
  const html = wrapHtml(fileName, renderMarkdown(markdown), styled);
  const path = await pickExportPath(name, "HTML 文档", ["html", "htm"]);
  if (path) {
    const ok = await writeExportFile(path, html);
    return ok ? `已导出 ${baseName(path)}` : "导出失败：写入文件未成功";
  }
  downloadFile(name, html, "text/html;charset=utf-8");
  return `已导出 ${name}（预览模式为下载）`;
}

/** 打印 / 另存为 PDF：隐藏 iframe 承载同一份带样式 HTML，调起原生打印对话框。 */
export function printDocument(markdown: string, title: string): void {
  if (typeof document === "undefined") return;
  const html = wrapHtml(title, renderMarkdown(markdown), true, true);
  const frame = document.createElement("iframe");
  frame.setAttribute("aria-hidden", "true");
  frame.style.position = "fixed";
  frame.style.right = "0";
  frame.style.bottom = "0";
  frame.style.width = "0";
  frame.style.height = "0";
  frame.style.border = "0";
  frame.onload = () => {
    const target = frame.contentWindow;
    if (!target) return;
    target.focus();
    target.print();
    window.setTimeout(() => frame.remove(), 1500);
  };
  frame.srcdoc = html;
  document.body.appendChild(frame);
}
