/*
 * CR-96 / F-21：英文拼写检查（视图层装饰，不改 Markdown）。
 * - 仅 ASCII 英文词参与，CJK 不切词、不检查；
 * - 词表在 Web Worker 内，正文不出渲染进程、不联网；
 * - 300ms 合并检查，结果以 Decoration 波浪线呈现，导出时剔除该 class；
 * - 偏好键 xinfeimd-spellcheck=0 可整体关闭。
 */
import { Plugin, PluginKey } from "@milkdown/kit/prose/state";
import type { Node as PMNode } from "@milkdown/kit/prose/model";
import { Decoration, DecorationSet } from "@milkdown/kit/prose/view";
import { $prose } from "@milkdown/kit/utils";

const KEY = "xinfeimd-spell";
const EVENT = "xinfeimd:spellcheck-change";
const META = "xinfeimd-spell-result";
const MAX_WORDS = 4000;

interface SpellWorker {
  worker: Worker;
  seq: number;
  pending: Map<number, (misses: boolean[]) => void>;
}

let spellWorker: SpellWorker | null = null;
const missCache = new Map<string, boolean>();
let misspelled = new Set<string>();

function enabled(): boolean {
  return localStorage.getItem("xinfeimd-spellcheck") === "1";
}

function workerInstance(): SpellWorker {
  if (!spellWorker) {
    const worker = new Worker(new URL("../workers/spellcheck.worker.ts", import.meta.url), { type: "module" });
    const instance: SpellWorker = { worker, seq: 0, pending: new Map() };
    worker.onmessage = (event: MessageEvent<{ id: number; misses: boolean[] }>) => {
      const pending = instance.pending.get(event.data.id);
      if (pending) {
        instance.pending.delete(event.data.id);
        pending(event.data.misses);
      }
    };
    worker.onerror = () => {
      for (const resolve of instance.pending.values()) resolve([]);
      instance.pending.clear();
    };
    spellWorker = instance;
  }
  return spellWorker;
}

function normaliseWord(raw: string): string {
  return raw.toLowerCase().replace(/’/g, "'").replace(/'s$/, "").replace(/^'/, "").replace(/'$/, "");
}

function collectWords(doc: PMNode): { word: string; from: number; to: number }[] {
  const found: { word: string; from: number; to: number }[] = [];
  doc.descendants((node, pos) => {
    if (node.type.name === "code_block" || node.type.name === "math_block") return false;
    if (!node.isText) return;
    if (node.marks.some((mark) => mark.type.name === "code" || mark.type.name === "link")) return;
    const text = node.text ?? "";
    const re = /[A-Za-z][A-Za-z'’\-]*[A-Za-z]/g;
    let match: RegExpExecArray | null;
    while ((match = re.exec(text))) {
      const raw = match[0];
      if (raw.length < 3 || raw.length > 60) continue;
      if (/^[A-Z]{3,}$/.test(raw)) continue; /* 全大写缩写不检查 */
      const word = normaliseWord(raw);
      if (!word || !/[a-z]/.test(word)) continue;
      found.push({ word, from: pos + match.index, to: pos + match.index + raw.length });
    }
  });
  return found;
}

function checkWords(words: string[]): Promise<boolean[]> {
  const instance = workerInstance();
  return new Promise((resolve) => {
    const id = ++instance.seq;
    const timer = setTimeout(() => {
      instance.pending.delete(id);
      resolve(words.map(() => false));
    }, 15000);
    instance.pending.set(id, (misses) => {
      clearTimeout(timer);
      resolve(misses);
    });
    instance.worker.postMessage({ id, words });
  });
}

export const spellcheckPlugin = $prose(
  () =>
    new Plugin({
      key: new PluginKey(KEY),
      props: {
        decorations(state) {
          if (!misspelled.size) return null;
          const decos: Decoration[] = [];
          state.doc.descendants((node, pos) => {
            if (node.type.name === "code_block" || node.type.name === "math_block") return false;
            if (!node.isText) return;
            if (node.marks.some((mark) => mark.type.name === "code" || mark.type.name === "link")) return;
            const text = node.text ?? "";
            const re = /[A-Za-z][A-Za-z'’\-]*[A-Za-z]/g;
            let match: RegExpExecArray | null;
            while ((match = re.exec(text))) {
              const raw = match[0];
              if (raw.length < 3 || raw.length > 60) continue;
              if (/^[A-Z]{3,}$/.test(raw)) continue;
              const word = normaliseWord(raw);
              if (misspelled.has(word)) {
                decos.push(Decoration.inline(pos + match.index, pos + match.index + raw.length, { class: "spell-error" }));
              }
            }
          });
          return DecorationSet.create(state.doc, decos);
        },
      },
      view(editorView) {
        let timer: ReturnType<typeof setTimeout> | null = null;
        let token = 0;

        const refresh = (): void => {
          if (!enabled()) {
            misspelled = new Set();
            editorView.dispatch(editorView.state.tr.setMeta(META, true));
            return;
          }
          const doc = editorView.state.doc;
          const items = collectWords(doc);
          if (!items.length) {
            misspelled = new Set();
            editorView.dispatch(editorView.state.tr.setMeta(META, true));
            return;
          }
          const unique = [...new Set(items.map((item) => item.word))].slice(0, MAX_WORDS);
          const unknown = unique.filter((word) => !missCache.has(word));
          const apply = (): void => {
            misspelled = new Set(unique.filter((word) => missCache.get(word) === true));
            editorView.dispatch(editorView.state.tr.setMeta(META, true));
          };
          const current = ++token;
          if (!unknown.length) {
            apply();
            return;
          }
          void checkWords(unknown).then((misses) => {
            if (current !== token || !editorView.dom.isConnected) return;
            unknown.forEach((word, index) => missCache.set(word, Boolean(misses[index])));
            apply();
          });
        };

        const schedule = (): void => {
          if (timer) clearTimeout(timer);
          timer = setTimeout(() => {
            timer = null;
            refresh();
          }, 300);
        };

        const onChange = (): void => {
          missCache.clear();
          schedule();
        };
        window.addEventListener(EVENT, onChange);
        schedule();

        return {
          update(view, prevState) {
            if (view.state.doc !== prevState.doc) schedule();
          },
          destroy() {
            if (timer) clearTimeout(timer);
            window.removeEventListener(EVENT, onChange);
          },
        };
      },
    })
);
