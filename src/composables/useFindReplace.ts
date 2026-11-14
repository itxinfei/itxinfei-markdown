import { computed, ref, watch, type ComputedRef, type Ref } from "vue";
import type { EditorView } from "@milkdown/kit/prose/view";
import type { Node as ProseMirrorNode } from "@milkdown/kit/prose/model";
import { TextSelection } from "@milkdown/kit/prose/state";

/**
 * 文档内查找 / 替换（T-028 / F-14）。
 *
 * 匹配在 ProseMirror 文档的单个 text 节点内进行，不跨块拼接文本：
 * 跨块命中会把段落边界一起替换掉，破坏文档结构。位置用 descendants 给出的
 * 绝对 pos 映射回 doc 坐标，替换从后往前写入同一个事务，保证一次撤销可回退。
 *
 * 纯匹配逻辑（escapeRegExp / buildPattern / collectMatches / expandReplacement）
 * 与 Vue 状态、EditorView 解耦，便于单独验证。
 */
export interface FindOptions {
  regex: boolean;
  caseSensitive: boolean;
  wholeWord: boolean;
}

export interface FindMatch {
  from: number;
  to: number;
  raw: string;
  groups: string[];
}

export interface FindReplace {
  visible: Ref<boolean>;
  replaceMode: Ref<boolean>;
  query: Ref<string>;
  replacement: Ref<string>;
  regex: Ref<boolean>;
  caseSensitive: Ref<boolean>;
  wholeWord: Ref<boolean>;
  matches: Ref<FindMatch[]>;
  currentIndex: Ref<number>;
  /** 每次 open 自增，供浮层重新聚焦输入框（已打开时再按 Ctrl+F 也生效）。 */
  focusToken: Ref<number>;
  matchCount: ComputedRef<number>;
  patternError: ComputedRef<boolean>;
  open: (withReplace: boolean) => void;
  close: () => void;
  refresh: () => void;
  findNext: () => void;
  findPrev: () => void;
  replaceCurrent: () => void;
  replaceAll: () => void;
}

/* 单次查找的命中上限，避免超大文档把 UI 卡死。 */
const MAX_MATCHES = 2000;

export function escapeRegExp(source: string): string {
  return source.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** 构造查找正则；查询为空或正则非法时返回 null，由调用方给出提示。 */
export function buildPattern(query: string, options: FindOptions): RegExp | null {
  if (!query) return null;
  const body = options.regex ? query : escapeRegExp(query);
  /* 不用 \b：JS 正则里中文不属于 \w，\b 会让「全词 + 中文」永远匹配不到。
     改以 ASCII 字母/数字/下划线为词字符做前后断言，中文两侧视为边界。 */
  const source = options.wholeWord
    ? `(?<![A-Za-z0-9_])(?:${body})(?![A-Za-z0-9_])`
    : `(?:${body})`;
  const flags = options.caseSensitive ? "g" : "gi";
  try {
    return new RegExp(source, flags);
  } catch {
    return null;
  }
}

/** 逐 text 节点收集命中，返回 doc 绝对坐标区间（不跨块）。 */
export function collectMatches(
  doc: ProseMirrorNode,
  query: string,
  options: FindOptions
): FindMatch[] {
  const pattern = buildPattern(query, options);
  if (!pattern) return [];
  const matches: FindMatch[] = [];
  doc.descendants((node, pos) => {
    if (matches.length >= MAX_MATCHES) return false;
    if (!node.isText || !node.text) return true;
    const text = node.text;
    pattern.lastIndex = 0;
    let hit: RegExpExecArray | null;
    while ((hit = pattern.exec(text)) !== null) {
      /* 零宽匹配（如 ^ 或 .*）会让 lastIndex 停滞，手动推进避免死循环。 */
      if (hit[0].length === 0) {
        pattern.lastIndex += 1;
        continue;
      }
      matches.push({
        from: pos + hit.index,
        to: pos + hit.index + hit[0].length,
        raw: hit[0],
        groups: hit.slice(1),
      });
      if (matches.length >= MAX_MATCHES) break;
    }
    return true;
  });
  return matches;
}

/** 正则模式下展开 $& / $1..$9 / $$，其余按字面替换。 */
export function expandReplacement(
  match: FindMatch,
  replacement: string,
  regex: boolean
): string {
  if (!regex) return replacement;
  return replacement.replace(/\$(\$|&|\d)/g, (_token, key: string) => {
    if (key === "$") return "$";
    if (key === "&") return match.raw;
    const index = Number(key) - 1;
    return match.groups[index] ?? "";
  });
}

export function useFindReplace(
  getView: () => EditorView | null,
  isSourceMode: () => boolean = () => false
): FindReplace {
  const visible = ref(false);
  const replaceMode = ref(false);
  const query = ref("");
  const replacement = ref("");
  const regex = ref(false);
  const caseSensitive = ref(false);
  const wholeWord = ref(false);
  const matches = ref<FindMatch[]>([]);
  const currentIndex = ref(-1);
  const focusToken = ref(0);

  const matchCount = computed(() => matches.value.length);
  const patternError = computed(
    () => query.value.length > 0 && buildPattern(query.value, options()) === null
  );

  function options(): FindOptions {
    return {
      regex: regex.value,
      caseSensitive: caseSensitive.value,
      wholeWord: wholeWord.value,
    };
  }

  /* 重新计算命中列表；不改变编辑器选区，避免输入查询时光标乱跳。 */
  function refresh(): void {
    const view = getView();
    if (!view || isSourceMode()) {
      matches.value = [];
      currentIndex.value = -1;
      return;
    }
    matches.value = collectMatches(view.state.doc, query.value, options());
    currentIndex.value = -1;
  }

  function selectMatch(index: number): void {
    const view = getView();
    const hit = matches.value[index];
    if (!view || !hit) return;
    const transaction = view.state.tr
      .setSelection(TextSelection.create(view.state.doc, hit.from, hit.to))
      .scrollIntoView();
    /* 不调用 view.focus()，否则查找栏输入框会失焦，无法连续按 Enter / F3。 */
    view.dispatch(transaction);
    currentIndex.value = index;
  }

  function findNext(): void {
    const list = matches.value;
    if (!list.length) return;
    let next: number;
    if (currentIndex.value < 0) {
      const from = getView()?.state.selection.from ?? 0;
      next = list.findIndex((hit) => hit.from >= from);
      if (next < 0) next = 0;
    } else {
      next = (currentIndex.value + 1) % list.length;
    }
    selectMatch(next);
  }

  function findPrev(): void {
    const list = matches.value;
    if (!list.length) return;
    let next = list.length - 1;
    if (currentIndex.value < 0) {
      const from = getView()?.state.selection.from ?? 0;
      for (let i = list.length - 1; i >= 0; i -= 1) {
        if (list[i].from < from) {
          next = i;
          break;
        }
      }
    } else {
      next = (currentIndex.value - 1 + list.length) % list.length;
    }
    selectMatch(next);
  }

  function replaceCurrent(): void {
    const view = getView();
    if (!view || isSourceMode()) return;
    refresh();
    const hit = matches.value[currentIndex.value];
    if (!hit) {
      findNext();
      return;
    }
    const text = expandReplacement(hit, replacement.value, regex.value);
    view.dispatch(view.state.tr.insertText(text, hit.from, hit.to));
    matches.value = collectMatches(view.state.doc, query.value, options());
    currentIndex.value = -1;
    findNext();
  }

  function replaceAll(): void {
    const view = getView();
    if (!view || isSourceMode()) return;
    refresh();
    const list = matches.value;
    if (!list.length) return;
    const transaction = view.state.tr;
    /* 从后往前替换，前面的 doc 坐标不受影响；单事务 = 单步可撤销。 */
    for (let i = list.length - 1; i >= 0; i -= 1) {
      const hit = list[i];
      transaction.insertText(
        expandReplacement(hit, replacement.value, regex.value),
        hit.from,
        hit.to
      );
    }
    view.dispatch(transaction.scrollIntoView());
    refresh();
  }

  function open(withReplace: boolean): void {
    replaceMode.value = withReplace;
    visible.value = true;
    focusToken.value += 1;
    refresh();
  }

  function close(): void {
    visible.value = false;
    matches.value = [];
    currentIndex.value = -1;
  }

  watch([query, regex, caseSensitive, wholeWord], refresh);

  return {
    visible,
    replaceMode,
    query,
    replacement,
    regex,
    caseSensitive,
    wholeWord,
    matches,
    currentIndex,
    focusToken,
    matchCount,
    patternError,
    open,
    close,
    refresh,
    findNext,
    findPrev,
    replaceCurrent,
    replaceAll,
  };
}
