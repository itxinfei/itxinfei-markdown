import { $markSchema, $remark } from "@milkdown/kit/utils";
import { remarkStringifyOptionsCtx } from "@milkdown/kit/core";
import type { Ctx, MilkdownPlugin } from "@milkdown/kit/ctx";

/**
 * 自定义下划线标记：DOM 渲染为 <u>，Markdown 序列化为 <u>text</u>。
 * 模式对齐 preset-commonmark 的 strong schema：parseDOM + toDOM + parseMarkdown + toMarkdown。
 * runner/match 不写显式类型注解，由 $markSchema 的 GetMarkSchema 上下文类型推断，
 * 保证与 ParserState/SerializerState/MarkdownNode/Mark 等库类型一致，避免 any。
 */
export const underlineSchema = $markSchema("underline", () => ({
  parseDOM: [{ tag: "u" }],
  toDOM: () => ["u"],
  parseMarkdown: {
    match: (node) => node.type === "underline",
    runner: (state, node, markType) => {
      state.openMark(markType, {});
      state.next(node.children);
      state.closeMark(markType);
    },
  },
  toMarkdown: {
    match: (mark) => mark.type.name === "underline",
    runner: (state, mark) => {
      state.withMark(mark, "underline", void 0, {});
    },
  },
}));

/**
 * 自定义高亮标记：DOM 渲染为 <mark>，Markdown 序列化为 ==text==。
 * 与 underline 同构，仅 tag 与序列化标记不同。
 */
export const highlightSchema = $markSchema("highlight", () => ({
  parseDOM: [{ tag: "mark" }],
  toDOM: () => ["mark"],
  parseMarkdown: {
    match: (node) => node.type === "highlight",
    runner: (state, node, markType) => {
      state.openMark(markType, {});
      state.next(node.children);
      state.closeMark(markType);
    },
  },
  toMarkdown: {
    match: (mark) => mark.type.name === "highlight",
    runner: (state, mark) => {
      state.withMark(mark, "highlight", void 0, {});
    },
  },
}));

/* ---- mdast 树类型（最小结构，避免引入完整 mdast 类型） ---- */
interface MdastNode {
  type: string;
  value?: string;
  children?: MdastNode[];
}

/**
 * 将 mdast 树中的 <u>...</u> html 节点转为 underline 节点，
 * 将 ==...== 文本节点拆分为 highlight 节点与普通文本节点。
 * 在 remark-parse 之后、Milkdown schema 解析之前运行，保证自定义标记可被识别。
 */
function transformChildren(children: MdastNode[]): void {
  for (let i = 0; i < children.length; i++) {
    const node = children[i];

    // <u>text</u> → underline 节点
    if (node.type === "html" && typeof node.value === "string") {
      const m = /^<u>([\s\S]*)<\/u>$/.exec(node.value);
      if (m) {
        children[i] = { type: "underline", children: [{ type: "text", value: m[1] }] };
        continue;
      }
    }

    // ==text== → highlight 节点（拆分连续标记与普通文本）
    if (node.type === "text" && typeof node.value === "string" && node.value.includes("==")) {
      const parts = node.value.split(/(==[^=]+==)/g);
      if (parts.length > 1) {
        const replacements: MdastNode[] = parts
          .filter((p) => p !== "")
          .map((p) => {
            const hm = /^==([^=]+)==/.exec(p);
            if (hm) return { type: "highlight", children: [{ type: "text", value: hm[1] }] };
            return { type: "text", value: p };
          });
        if (replacements.length > 0) {
          children.splice(i, 1, ...replacements);
          i += replacements.length - 1;
        }
      }
    }

    if (Array.isArray(node.children)) {
      transformChildren(node.children);
    }
  }
}

function transformTree(node: unknown): void {
  if (!node || typeof node !== "object") return;
  const n = node as MdastNode;
  if (Array.isArray(n.children)) {
    transformChildren(n.children);
  }
}

/** remark 插件：在解析阶段把自定义标记语法转为对应 mdast 节点类型。 */
export const customMarksRemark = $remark("customMarksRemark", () => () => (tree) => {
  transformTree(tree);
});

/**
 * 注册 remark-stringify 自定义 handler。
 * remarkStringifyOptionsCtx 在 init 插件 setup 阶段注入默认 handler，
 * config 的 configure(ctx) 随后执行，此处合并自定义 handler，
 * init 异步阶段读取时即可生效，保证自定义标记在序列化时正确输出。
 */
export function registerStringifyHandlers(ctx: Ctx): void {
  const opts = ctx.get(remarkStringifyOptionsCtx);
  const containerPhrasing = (state: unknown, node: unknown, info: unknown): string =>
    (state as { containerPhrasing: (n: unknown, i: unknown) => string }).containerPhrasing(node, info);

  const merged = {
    ...opts,
    handlers: {
      ...opts.handlers,
      underline: (node: unknown, _parent: unknown, state: unknown, info: unknown) =>
        `<u>${containerPhrasing(state, node, info)}</u>`,
      highlight: (node: unknown, _parent: unknown, state: unknown, info: unknown) =>
        `==${containerPhrasing(state, node, info)}==`,
    },
  };
  ctx.set(remarkStringifyOptionsCtx, merged as unknown as typeof opts);
}

/**
 * 组合插件：$MarkSchema 本身是 [schemaCtx, markSchema] 二元组，
 * 必须整体展开注册，不能只取 .mark —— 漏掉 schemaCtx 会让
 * markSchema 内部的 ctx.get(schemaCtx.key) 抛 "Context not found"，
 * 导致 editor.create() reject、editorRef 永不赋值、get() 恒 null（所有编辑命令失效）。
 * $Remark 同样返回 [optionsCtx, plugin] 二元组，plugin 内部 ctx.get(options.key)，
 * 也必须整体展开，否则抛 "Context customMarksRemark not found"。
 */
export const customMarksPlugin: MilkdownPlugin[] = [
  ...underlineSchema,
  ...highlightSchema,
  ...customMarksRemark,
];
