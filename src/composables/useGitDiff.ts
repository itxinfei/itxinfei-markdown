/*
 * CR-44 Git diff 视图（v1.3 简约稿）→ CR-45 状态栏常驻化改造：
 * - Rust 只读命令 git_head_text 取 HEAD 旧文本（见 src-tauri/src/lib.rs）；
 * - 前端 jsdiff diffLines 行级对比，只有三种行：context / del / add；
 * - 性能规则（设计 §7）三条：过大跳过、相似度守卫、防抖 1s。
 * CR-45：模块级共享 store——状态栏统计字段与浮层共用同一份计算结果；
 * 防抖重算不再依赖侧栏标签可见（统计字段常驻），非仓库/无 git 结果按
 * 文档路径缓存，避免每次键入都 spawn git 进程。
 * 依赖：diff（jsdiff）。安全口径：diff 内容一律作为文本节点渲染，不经 HTML。
 */
import { diffLines } from "diff";
import { invoke } from "@tauri-apps/api/core";
import { ref } from "vue";

export type DiffRow = { type: "context" | "del" | "add"; text: string };
export type DiffKind =
  | "idle"      /* 无文档 / 未计算 */
  | "loading"
  | "ok"        /* 有差异，rows 可渲染 */
  | "empty"     /* 与上次提交一致 */
  | "rewritten" /* 大变更守卫命中：整篇替换单块 */
  | "too-large" /* 文件过大跳过 */
  | "not-repo"  /* 当前文件夹不是 Git 仓库 */
  | "no-git"    /* 未检测到 Git */
  | "error";

/* CR-45：状态栏统计（+新增行数 / -删除行数）；null = 不渲染字段 */
export type GitStats = { add: number; del: number; hasChanges: boolean } | null;

const MAX_CHARS = 1_000_000; /* 设计 §7：>1MB 不计算 */
const MAX_LINES = 20_000;    /* 设计 §7：>2 万行不计算 */
const SIMILARITY_FLOOR = 0.3;/* 设计 §7：行集合交集占比低于该值按整篇替换呈现 */

/* 编辑器文本 → 行数组（保留空行；忽略末尾换行差异由 diffLines 按 \n 处理） */
function toLines(text: string): string[] {
  return text.split("\n");
}

function linesOf(value: string): string[] {
  const arr = value.split("\n");
  /* diffLines 的块通常以 \n 结尾，最后空串不渲染成行 */
  if (arr.length > 0 && arr[arr.length - 1] === "") arr.pop();
  return arr;
}

export function computeDiffRows(
  oldText: string,
  newText: string,
): { kind: DiffKind; rows: DiffRow[] } {
  if (oldText === newText) return { kind: "empty", rows: [] };

  const oldLines = toLines(oldText);
  const newLines = toLines(newText);
  const totalChars = oldText.length + newText.length;
  if (totalChars > MAX_CHARS || oldLines.length > MAX_LINES || newLines.length > MAX_LINES) {
    return { kind: "too-large", rows: [] };
  }

  /* 未跟踪 / 无 HEAD（旧文本为空）→ 整篇新增；反向同理。不走相似度守卫。 */
  if (oldText === "") {
    return { kind: "ok", rows: linesOf(newText).map((t) => ({ type: "add" as const, text: t })) };
  }
  if (newText === "") {
    return { kind: "ok", rows: linesOf(oldText).map((t) => ({ type: "del" as const, text: t })) };
  }

  /* 相似度守卫：行集合交集占比（便宜的 O(n) 粗算），过低直接整篇替换单块，
     避免 Myers O(ND) 在全文重写场景卡死 UI（预验证实测 2000 行 3.4s）。 */
  const oldSet = new Set(oldLines);
  const newSet = new Set(newLines);
  let common = 0;
  for (const line of newSet) if (oldSet.has(line)) common += 1;
  const union = oldSet.size + newSet.size - common;
  if (union === 0 || common / union < SIMILARITY_FLOOR) {
    return {
      kind: "rewritten",
      rows: [
        { type: "del", text: oldText.replace(/\n$/, "") },
        { type: "add", text: newText.replace(/\n$/, "") },
      ],
    };
  }

  const parts = diffLines(oldText, newText);
  const rows: DiffRow[] = [];
  for (const part of parts) {
    const type: DiffRow["type"] = part.added ? "add" : part.removed ? "del" : "context";
    for (const line of linesOf(part.value)) rows.push({ type, text: line });
  }
  return { kind: "ok", rows };
}

/* 从 rows 聚合行数统计：块内可能含多行（rewritten 单块），按 \n 拆分计 */
function statsOf(kind: DiffKind, rows: DiffRow[]): GitStats {
  if (kind === "too-large" || kind === "error") return { add: 0, del: 0, hasChanges: false };
  let add = 0;
  let del = 0;
  for (const row of rows) {
    const n = row.text.split("\n").length;
    if (row.type === "add") add += n;
    else if (row.type === "del") del += n;
  }
  return { add, del, hasChanges: add + del > 0 };
}

function isTauri(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

interface GitHeadResult {
  repo_root: string | null;
  tracked: boolean;
  text: string | null;
  error: string | null;
}

/* ===== CR-45：模块级共享状态（状态栏字段与浮层同一份结果，不重复计算） ===== */
const kind = ref<DiffKind>("idle");
const rows = ref<DiffRow[]>([]);
const stats = ref<GitStats>(null);

/* 仓库判定缓存：key = 文档绝对路径。not-repo / no-git 是目录级稳定结论，
   缓存后防抖重算不再 spawn git；"in-repo" 仅表示目录在仓库内，HEAD 文本仍每次取。 */
type RepoCacheValue = "in-repo" | "not-repo" | "no-git";
const repoCache = new Map<string, RepoCacheValue>();

let debounceTimer: ReturnType<typeof setTimeout> | null = null;

async function refresh(editorText: string, filePath: string): Promise<void> {
  if (!filePath) {
    kind.value = "idle";
    rows.value = [];
    stats.value = null;
    return;
  }
  const cached = repoCache.get(filePath);
  if (cached === "not-repo" || cached === "no-git") {
    kind.value = cached;
    rows.value = [];
    stats.value = null;
    return;
  }
  kind.value = "loading";
  let head: GitHeadResult | null = null;
  if (isTauri()) {
    try {
      head = await invoke<GitHeadResult>("git_head_text", { docPath: filePath });
    } catch {
      head = { repo_root: null, tracked: false, text: null, error: "invoke-failed" };
    }
  } else {
    /* headless 浏览器：无法取 HEAD 文本，按非仓库口径呈现（不报错） */
    head = { repo_root: null, tracked: false, text: null, error: "not-repo" };
  }
  if (head.error === "no-git") {
    repoCache.set(filePath, "no-git");
    kind.value = "no-git";
    rows.value = [];
    stats.value = null;
    return;
  }
  if (!head.repo_root) {
    repoCache.set(filePath, "not-repo");
    kind.value = "not-repo";
    rows.value = [];
    stats.value = null;
    return;
  }
  repoCache.set(filePath, "in-repo");
  /* 未跟踪 / 无 HEAD：旧文本为空 → 整篇新增 */
  const oldText = head.text ?? "";
  const result = computeDiffRows(oldText, editorText);
  kind.value = result.kind;
  rows.value = result.rows;
  stats.value = statsOf(result.kind, result.rows);
}

/* CR-45：编辑器变更 / 切换文档入口——防抖 1s 重算（统计常驻，不要求任何面板可见） */
function notify(editorText: string, filePath: string, delayMs = 1000): void {
  if (debounceTimer) clearTimeout(debounceTimer);
  debounceTimer = setTimeout(() => { void refresh(editorText, filePath); }, delayMs);
}

/* 打开浮层等需要立即结果的场景 */
function refreshNow(editorText: string, filePath: string): Promise<void> {
  if (debounceTimer) { clearTimeout(debounceTimer); debounceTimer = null; }
  return refresh(editorText, filePath);
}

function reset(): void {
  if (debounceTimer) { clearTimeout(debounceTimer); debounceTimer = null; }
  kind.value = "idle";
  rows.value = [];
  stats.value = null;
}

export function useGitDiff() {
  return { kind, rows, stats, refresh, refreshNow, notify, reset };
}
