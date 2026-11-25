/*
 * Markdown → HTML 渲染层（T-012 / T-016）。
 * 全部为纯函数，无相对依赖、不触碰 DOM（readThemeVars 在无 document 时返回空表），
 * 因此可以在 Node 里直接做行为验证。导出动作在 exporter.ts。
 */

/** HTML 转义：导出内容不能把原文里的尖括号当标签执行。 */
export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** 阻断脚本类 URL；图片 data URL 与本地相对路径保持可用。 */
function safeUrl(url: string): string {
  const value = url.trim();
  if (/^(?:javascript|vbscript):/i.test(value)) return "#";
  if (/^data:/i.test(value) && !/^data:image\//i.test(value)) return "#";
  return value;
}

const CODE_TOKEN = (index: number): string => `\u0000C${index}\u0000`;

/**
 * 行内渲染。先用占位符摘出行内代码，避免后续强调/链接正则破坏代码内容，
 * 最后再还原。支持：代码、图片、链接、粗体、斜体、删除线、高亮、行内公式。
 */
export function renderInline(raw: string): string {
  const codeTokens: string[] = [];
  let text = escapeHtml(raw).replace(/`([^`]+)`/g, (_match, code: string) => {
    const index = codeTokens.push(`<code>${code}</code>`) - 1;
    return CODE_TOKEN(index);
  });

  text = text.replace(
    /!\[([^\]]*)\]\(\s*([^\s)]+)(?:\s+&quot;[^&]*&quot;)?\s*\)/g,
    (_match, alt: string, src: string) => `<img src="${safeUrl(src)}" alt="${alt}" />`
  );
  text = text.replace(
    /\[([^\]]+)\]\(\s*([^\s)]+)(?:\s+&quot;([^&]*)&quot;)?\s*\)/g,
    (_match, label: string, href: string, title: string | undefined) =>
      `<a href="${safeUrl(href)}"${title ? ` title="${title}"` : ""}>${label}</a>`
  );
  text = text.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
  text = text.replace(/__([^_]+)__/g, "<strong>$1</strong>");
  text = text.replace(/(?<!\*)\*([^*]+)\*(?!\*)/g, "<em>$1</em>");
  text = text.replace(/(?<!_)_([^_]+)_(?!_)/g, "<em>$1</em>");
  text = text.replace(/~~([^~]+)~~/g, "<del>$1</del>");
  text = text.replace(/==([^=]+)==/g, "<mark>$1</mark>");
  text = text.replace(/\$([^$\n]+)\$/g, '<code class="math-inline">$1</code>');

  return text.replace(/\u0000C(\d+)\u0000/g, (_match, index: string) =>
    codeTokens[Number(index)] ?? ""
  );
}

function splitTableRow(line: string): string[] {
  return line
    .trim()
    .replace(/^\|/, "")
    .replace(/\|$/, "")
    .split("|")
    .map((cell) => cell.trim());
}

function isTableSeparator(line: string | undefined): boolean {
  if (!line || !line.trim().startsWith("|")) return false;
  return /^\s*\|?\s*:?-{1,}:?\s*(\|\s*:?-{1,}:?\s*)*\|?\s*$/.test(line);
}

/** 块级渲染：标题、段落、列表、任务列表、引用、代码块、公式块、表格、图片、分割线。 */
export function renderMarkdown(markdown: string): string {
  const lines = markdown.replace(/\r\n?/g, "\n").split("\n");
  const out: string[] = [];
  let index = 0;

  // YAML frontmatter 不进入导出正文
  if (lines[0]?.trim() === "---") {
    index = 1;
    while (index < lines.length && lines[index].trim() !== "---") index++;
    if (index < lines.length) index++;
  }

  let paragraph: string[] = [];
  const flushParagraph = (): void => {
    if (!paragraph.length) return;
    out.push(`<p>${renderInline(paragraph.join(" "))}</p>`);
    paragraph = [];
  };

  while (index < lines.length) {
    const line = lines[index];
    const trimmed = line.trim();

    // 围栏代码块
    const fence = trimmed.match(/^(`{3,}|~{3,})\s*([\w+-]*)\s*$/);
    if (fence) {
      flushParagraph();
      const language = fence[2] || "";
      const buffer: string[] = [];
      const closing = new RegExp(`^\\s*\\${fence[1][0]}{${fence[1].length},}\\s*$`);
      index++;
      while (index < lines.length && !closing.test(lines[index])) {
        buffer.push(lines[index]);
        index++;
      }
      index++;
      if (language === "math") {
        out.push(`<div class="math-block">${buffer.map(escapeHtml).join("<br />")}</div>`);
      } else {
        const cls = language ? ` class="language-${escapeHtml(language)}"` : "";
        out.push(`<pre><code${cls}>${escapeHtml(buffer.join("\n"))}</code></pre>`);
      }
      continue;
    }

    // $$ 公式块
    if (trimmed === "$$") {
      flushParagraph();
      const buffer: string[] = [];
      index++;
      while (index < lines.length && lines[index].trim() !== "$$") {
        buffer.push(lines[index]);
        index++;
      }
      index++;
      out.push(`<div class="math-block">${buffer.map(escapeHtml).join("<br />")}</div>`);
      continue;
    }

    if (trimmed === "") {
      flushParagraph();
      index++;
      continue;
    }

    // 分割线（注意 frontmatter 已在开头消费，这里不会误吞）
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed.replace(/\s/g, ""))) {
      flushParagraph();
      out.push("<hr />");
      index++;
      continue;
    }

    // 标题
    const heading = trimmed.match(/^(#{1,6})\s+(.+)$/);
    if (heading) {
      flushParagraph();
      const level = heading[1].length;
      out.push(`<h${level}>${renderInline(heading[2])}</h${level}>`);
      index++;
      continue;
    }

    // 引用（连续 > 行合并为一个 blockquote）
    if (/^>\s?/.test(trimmed)) {
      flushParagraph();
      const buffer: string[] = [];
      while (index < lines.length && /^\s*>\s?/.test(lines[index])) {
        buffer.push(lines[index].replace(/^\s*>\s?/, ""));
        index++;
      }
      out.push(`<blockquote>${renderInline(buffer.join(" "))}</blockquote>`);
      continue;
    }

    // 表格：表头行 + 分隔行 + 若干数据行
    if (trimmed.startsWith("|") && isTableSeparator(lines[index + 1])) {
      flushParagraph();
      const head = splitTableRow(lines[index]);
      index += 2;
      const rows: string[][] = [];
      while (index < lines.length && lines[index].trim().startsWith("|")) {
        rows.push(splitTableRow(lines[index]));
        index++;
      }
      const th = head.map((cell) => `<th>${renderInline(cell)}</th>`).join("");
      const body = rows
        .map(
          (row) =>
            `<tr>${head
              .map((_, col) => `<td>${renderInline(row[col] ?? "")}</td>`)
              .join("")}</tr>`
        )
        .join("");
      out.push(`<table><thead><tr>${th}</tr></thead><tbody>${body}</tbody></table>`);
      continue;
    }

    // 列表：无序 / 有序 / 任务，连续同族行聚合
    const listMatch = trimmed.match(/^([-*+]|\d+[.)])\s+(.*)$/);
    if (listMatch) {
      flushParagraph();
      const ordered = /^\d/.test(listMatch[1]);
      const items: { text: string; checked: boolean | null }[] = [];
      while (index < lines.length) {
        const current = lines[index].trim();
        const match = current.match(/^([-*+]|\d+[.)])\s+(.*)$/);
        if (!match || /^\d/.test(match[1]) !== ordered) break;
        const task = match[2].match(/^\[([ xX])\]\s*(.*)$/);
        items.push({
          text: task ? task[2] : match[2],
          checked: task ? task[1].toLowerCase() === "x" : null,
        });
        index++;
      }
      const hasTask = items.some((item) => item.checked !== null);
      const tag = ordered ? "ol" : "ul";
      const cls = hasTask ? ' class="task-list"' : "";
      const body = items
        .map((item) => {
          if (item.checked === null) return `<li>${renderInline(item.text)}</li>`;
          return `<li class="task-item"><span class="task-box">${item.checked ? "☑" : "☐"}</span>${renderInline(item.text)}</li>`;
        })
        .join("");
      out.push(`<${tag}${cls}>${body}</${tag}>`);
      continue;
    }

    // 独立成行的图片居中呈现
    if (/^!\[[^\]]*\]\([^)]+\)$/.test(trimmed)) {
      flushParagraph();
      out.push(`<p class="image-block">${renderInline(trimmed)}</p>`);
      index++;
      continue;
    }

    paragraph.push(trimmed);
    index++;
  }

  flushParagraph();
  return out.join("\n");
}

const THEME_KEYS = [
  "--bg-app",
  "--bg-chrome",
  "--bg-code",
  "--fg-primary",
  "--fg-secondary",
  "--fg-muted",
  "--border",
  "--border-table",
  "--accent",
  "--font-ui",
  "--font-mono",
  "--fs-content",
  "--lh-content",
];

/** 从当前主题读取 token 值；无 DOM 时返回空表（纯函数测试用）。 */
export function readThemeVars(): Record<string, string> {
  if (typeof document === "undefined") return {};
  const style = getComputedStyle(document.documentElement);
  const vars: Record<string, string> = {};
  for (const key of THEME_KEYS) {
    const value = style.getPropertyValue(key).trim();
    if (value) vars[key] = value;
  }
  return vars;
}

function styleBlock(vars: Record<string, string>, forPrint: boolean): string {
  const root = Object.entries(vars)
    .map(([key, value]) => `${key}:${value};`)
    .join("");
  return `:root{${root}}
    body{margin:0 auto;max-width:860px;padding:32px 30px 64px;background:var(--bg-app);color:var(--fg-primary);
      font-family:var(--font-ui);font-size:var(--fs-content);line-height:var(--lh-content);}
    h1,h2,h3,h4,h5,h6{line-height:1.3;margin:1.5em 0 .5em;font-weight:700;}
    h1{font-size:2.25em;border-bottom:1px solid var(--border);padding-bottom:.3em;}
    h2{font-size:1.75em;border-bottom:1px solid var(--border);padding-bottom:.3em;}
    h3{font-size:1.5em;}h4{font-size:1.25em;}
    p,ul,ol,blockquote,table,pre{margin:.8em 0;}
    a{color:var(--accent);}code{font-family:var(--font-mono);background:var(--bg-code);
      padding:2px 4px;border-radius:3px;font-size:.9em;}
    pre{background:var(--bg-code);border:1px solid var(--border);border-radius:3px;padding:12px 16px;overflow:auto;}
    pre code{padding:0;background:none;border:0;}
    blockquote{border-left:4px solid var(--border);color:var(--fg-secondary);padding:0 15px;}
    table{border-collapse:collapse;width:100%;}th,td{border:1px solid var(--border-table);padding:6px 13px;text-align:left;}
    th{background:var(--bg-chrome);font-weight:600;}
    img{max-width:100%;border-radius:4px;}.image-block{text-align:center;}
    hr{border:0;border-top:1px solid var(--border);margin:24px 0;}
    .task-list{list-style:none;padding-left:0;}.task-box{margin-right:8px;color:var(--accent);}
    .math-block,.math-inline{font-family:var(--font-mono);background:var(--bg-code);border:1px solid var(--border);
      border-radius:3px;padding:8px 12px;overflow-x:auto;}
    .math-inline{padding:0 4px;}
    mark{background:var(--bg-chrome);color:inherit;}
    ${forPrint ? "@media print{body{max-width:none;padding:0;}h1,h2,h3{break-after:avoid;}pre,table,blockquote,.math-block{break-inside:avoid;}a{text-decoration:none;}@page{margin:18mm;}}" : ""}`;
}

/** 生成完整 HTML 文档；styled=false 输出无样式版本（T-012「HTML 无样式」）。 */
export function wrapHtml(
  title: string,
  body: string,
  styled: boolean,
  forPrint = false,
  vars: Record<string, string> = readThemeVars()
): string {
  const head = `<meta charset="utf-8" /><meta name="viewport" content="width=device-width,initial-scale=1" /><title>${escapeHtml(title)}</title>`;
  const css = styled ? `<style>${styleBlock(vars, forPrint)}</style>` : "";
  return `<!doctype html><html lang="zh-CN"><head>${head}${css}</head><body>${body}</body></html>`;
}
