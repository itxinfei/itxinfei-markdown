/* F-21 / P-12：状态栏与写作统计共用同一口径。
   中文按字符计 1，连续英文/数字串计 1；阅读时长按 300 字/分钟估算。 */
export interface TextStats {
  words: number;
  chars: number;
  charsNoSpace: number;
  lines: number;
  paragraphs: number;
  headings: number;
  readingMinutes: number;
}

export function countWords(md: string): number {
  const cjk = (md.match(/[一-鿿㐀-䶿]/g) || []).length;
  const words = (md.match(/[A-Za-z0-9]+(?:['-][A-Za-z0-9]+)*/g) || []).length;
  return cjk + words;
}

export function analyzeText(md: string): TextStats {
  const words = countWords(md);
  const lines = md.length ? md.split(/\r?\n/).length : 0;
  const paragraphs = md
    .split(/\r?\n\s*\r?\n/)
    .map((block) => block.trim())
    .filter((block) => block.length > 0 && !block.startsWith("```")).length;
  const headings = (md.match(/^#{1,6}\s+/gm) || []).length;
  return {
    words,
    chars: md.length,
    charsNoSpace: md.replace(/\s/g, "").length,
    lines,
    paragraphs,
    headings,
    readingMinutes: words > 0 ? Math.max(1, Math.round(words / 300)) : 0,
  };
}

export function formatLocalDate(date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}
