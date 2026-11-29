/*
 * CR-96 / F-21：英文拼写检查 Worker。
 * 内置公开英文词表（MIT），不联网、不上传正文；中文/CJK 不参与。
 * 输入去重后的英文候选词，返回每个词是否命中词典。
 */
import words from "an-array-of-english-words";

const DICT = new Set((words as string[]).map((word) => word.toLowerCase()));

self.onmessage = (event: MessageEvent<{ id: number; words: string[] }>) => {
  const { id, words: candidates } = event.data || { id: 0, words: [] };
  const misses = candidates.map((word) => !DICT.has(word.toLowerCase()));
  (self as unknown as Worker).postMessage({ id, misses });
};
